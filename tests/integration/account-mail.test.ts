/** Account e-mails: what the links in them do, and what the database keeps of them. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Mailbox, startMailbox } from "./mailbox.ts";
import { type Client, ORIGIN, PASSWORD, startServer, TEST_DATABASE_URL, type TestServer } from "./support.ts";

const APP = "https://cmms.example.test";
const run = randomUUID().slice(0, 8);

describe.skipIf(!TEST_DATABASE_URL)("account e-mails", () => {
  let server: TestServer;
  let box: Mailbox;
  beforeAll(async () => {
    box = await startMailbox();
    // An address people can reach, so a sign-up has to be confirmed by e-mail.
    server = await startServer({ APP_URL: APP, TRUSTED_ORIGINS: ORIGIN, SMTP_URL: box.url, EMAIL_NOTIFICATIONS: "true", INVITATION_VIA_EMAIL: "true" });
  }, 90_000);
  afterAll(async () => {
    await server?.stop();
    box?.stop();
  });

  /** Dynamic: server modules read the environment that startServer() sets. */
  const database = async () => ({ ...(await import("../../server/db/index.ts")), ...(await import("drizzle-orm")) });
  const address = (who: string) => `${who}-${run}@example.test`;
  const register = (email: string, password = PASSWORD) =>
    server.client().post<{ message: string }>("/auth/signup", { email, password, firstName: "Ada", lastName: "Byron", companyName: `${email} Inc` });
  /** The token of the button in the newest mail to this address. */
  const tokenFor = (email: string) => {
    const link = /<a href="([^"]+)"/.exec(box.to(email).at(-1)!.html)![1]!.replaceAll("&#38;", "&");
    const url = new URL(link);
    return url.searchParams.get("token") ?? url.pathname.split("/").at(-1)!;
  };
  const signIn = async (email: string, password = PASSWORD) => {
    const client = server.client();
    return { client, reply: await client.post("/auth/sign-in/email", { email, password }) };
  };
  async function person(email: string) {
    const { db, ownUser, eq } = await database();
    const [found] = await db.select().from(ownUser).where(eq(ownUser.email, email));
    return found;
  }
  /** Signs up and confirms the address. */
  async function activated(who: string): Promise<{ email: string; client: Client }> {
    const email = address(who);
    expect((await register(email)).status).toBe(200);
    await activate(tokenFor(email));
    const { client, reply } = await signIn(email);
    expect(reply.status).toBe(200);
    return { email, client };
  }
  const activate = (token: string) => server.client().get(`/auth/activate-account?token=${token}`);

  it("keeps no usable token of an activation, deletion or reset link", async () => {
    const { db, verificationToken, verification, eq } = await database();
    const email = address("hashed");
    expect((await register(email)).status).toBe(200);
    const id = (await person(email))!.id;
    const stored = async () => (await db.select().from(verificationToken).where(eq(verificationToken.userId, id))).map((r) => r.token!);

    const activation = tokenFor(email);
    const [kept] = await stored();
    expect(kept).not.toContain(activation);
    // What the database holds does not open the link.
    await activate(kept!);
    expect((await person(email))!.enabled).toBe(false);
    await activate(activation);
    expect((await person(email))!.enabled).toBe(true);

    const { client } = await signIn(email);
    expect((await client.post("/auth/delete-account-request")).status).toBe(200);
    expect(await stored()).toHaveLength(1);
    expect(await stored()).not.toContain(tokenFor(email));

    expect((await server.client().post("/auth/request-password-reset", { email })).status).toBe(200);
    const reset = tokenFor(email);
    expect(reset.length).toBeGreaterThan(10);
    expect((await db.select().from(verification)).filter((r) => r.identifier.includes(reset))).toEqual([]);
    const next = `${PASSWORD}-next`;
    expect((await server.client().post("/auth/reset-password", { token: reset, newPassword: next })).status).toBe(200);
    expect((await signIn(email, next)).reply.status).toBe(200);
  });
});
