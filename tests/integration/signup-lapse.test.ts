/** A sign-up nobody confirmed in time does not keep its address from the person who owns it. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Mailbox, startMailbox } from "./mailbox.ts";
import { ORIGIN, PASSWORD, startServer, TEST_DATABASE_URL, type TestServer } from "./support.ts";

describe.skipIf(!TEST_DATABASE_URL)("sign-ups that were never confirmed", () => {
  let server: TestServer;
  let box: Mailbox;
  beforeAll(async () => {
    box = await startMailbox();
    server = await startServer({ APP_URL: "https://cmms.example.test", TRUSTED_ORIGINS: ORIGIN, SMTP_URL: box.url, EMAIL_NOTIFICATIONS: "true", INVITATION_VIA_EMAIL: "true" });
  }, 120_000);
  afterAll(async () => {
    await server?.stop();
    box?.stop();
  });

  const address = (who: string) => `${who}-${randomUUID().slice(0, 8)}@example.test`;
  /** Signs up. Without an invitation it waits for the mail, which follows the answer. */
  async function register(email: string, password = PASSWORD, invitation?: object) {
    const before = box.to(email).length;
    const reply = await server.client().post("/auth/signup", { email, password, firstName: "Ada", lastName: "Byron", companyName: `${email} Inc`, ...invitation });
    if (!invitation) await expect.poll(() => box.to(email).length).toBe(before + 1);
    return reply;
  }
  const signIn = async (email: string, password = PASSWORD) => {
    const client = server.client();
    return { client, status: (await client.post("/auth/sign-in/email", { email, password })).status };
  };
  const linkIn = (email: string) => new URL(/<a href="([^"]+)"/.exec(box.to(email).at(-1)!.html)![1]!.replaceAll("&#38;", "&"));
  const activate = (email: string) => server.client().post("/auth/activate-account", { token: linkIn(email).searchParams.get("token") });
  // Dynamic: server modules read the environment that startServer() sets.
  const database = async () => ({ ...(await import("../../server/db/index.ts")), ...(await import("drizzle-orm")) });
  async function person(email: string) {
    const { systemDb: db, ownUser, eq } = await database();
    return (await db.select().from(ownUser).where(eq(ownUser.email, email)))[0];
  }
  /** As if the 20 minutes of the activation link were over. */
  async function lapse(email: string) {
    const { systemDb: db, verificationToken, eq } = await database();
    const past = new Date(Date.now() - 1000);
    expect(await db.update(verificationToken).set({ expiryDate: past }).where(eq(verificationToken.userId, (await person(email))!.id)).returning()).toHaveLength(1);
  }
  async function inviter() {
    const email = address("boss");
    await register(email);
    await activate(email);
    const { client } = await signIn(email);
    const role = { id: (await client.get<{ id: number; code: string }[]>("/roles")).body.find((r) => r.code === "TECHNICIAN")!.id };
    return { role, invite: (guest: string) => client.post("/users/invite", { role, emails: [guest] }) };
  }

  it("give way to a new sign-up once the link has expired, and not before", async () => {
    const email = address("owner");
    await register(email, `${PASSWORD}-squatter`);
    const squatted = (await person(email))!;
    await register(email);
    expect((await person(email))!.id).toBe(squatted.id);

    await lapse(email);
    box.clear();
    expect((await register(email)).status).toBe(200);
    expect((await activate(email)).status).toBe(200);
    expect((await signIn(email, `${PASSWORD}-squatter`)).status).toBe(401);
    expect((await signIn(email)).status).toBe(200);
    const { systemDb: db, company, eq } = await database();
    expect(await db.select().from(company).where(eq(company.id, squatted.companyId!))).toEqual([]);
  });

  it("do not stop an invitation once the link has expired", async () => {
    const { role, invite } = await inviter();
    const email = address("guest");
    await register(email);
    expect((await invite(email)).status).toBe(406);
    await lapse(email);
    expect((await invite(email)).status).toBe(200);
    // Someone signs up with the address again before the guest opens the link.
    await register(email);
    await lapse(email);
    const invitationToken = box.to(email).map((m) => /token=([\w-]{43})/.exec(m.html)?.[1]).find(Boolean);
    expect((await register(email, PASSWORD, { role, invitationToken })).status).toBe(200);
    expect((await signIn(email)).status).toBe(200);
  });

  it("are told apart from accounts that were used, which stay", async () => {
    const email = address("used");
    await register(email);
    await activate(email);
    expect((await signIn(email)).status).toBe(200);
    const { systemDb: db, ownUser, verificationToken, eq } = await database();
    const before = (await person(email))!;
    // Disabled later, with a stale activation link still on record.
    await db.update(ownUser).set({ enabled: false }).where(eq(ownUser.id, before.id));
    await db.insert(verificationToken).values({ token: randomUUID(), userId: before.id, payload: "activate", createdAt: new Date(), expiryDate: new Date(Date.now() - 1000) });
    await register(email);
    expect((await person(email))!.id).toBe(before.id);
    const { invite } = await inviter();
    expect((await invite(email)).status).toBe(406);
  });
});
