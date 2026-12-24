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
  const activate = (token: string) => server.client().post<{ email: string }>("/auth/activate-account", { token });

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

  it("changes nothing when a link is only opened, and leads to the page that asks", async () => {
    const email = address("opened");
    expect((await register(email)).status).toBe(200);
    const token = tokenFor(email);
    expect(box.to(email).at(-1)!.html).toContain(`${APP}/confirm-account?action=activate`);
    // The address mails sent earlier hold.
    const opened = await server.client().get(`/auth/activate-account?token=${token}`);
    expect(opened.status).toBe(302);
    expect(opened.headers.get("location")).toBe(`${APP}/confirm-account?action=activate&token=${token}`);
    expect((await person(email))!.enabled).toBe(false);

    const confirmed = await activate(token);
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.email).toBe(email);
    expect((await person(email))!.enabled).toBe(true);
    expect((await activate(token)).status).toBe(400);

    const { client } = await signIn(email);
    expect((await client.post("/auth/delete-account-request")).status).toBe(200);
    const deletion = tokenFor(email);
    expect(box.to(email).at(-1)!.html).toContain(`${APP}/confirm-account?action=delete`);
    const seen = await server.client().get(`/auth/delete-account-confirm?token=${deletion}`);
    expect(seen.headers.get("location")).toBe(`${APP}/confirm-account?action=delete&token=${deletion}`);
    expect(await person(email)).toBeDefined();
    expect((await server.client().post("/auth/delete-account-confirm", { token: deletion })).status).toBe(200);
    expect(await person(email)).toBeUndefined();
  });

  it("sends no reset mail for an opened address, and none for another site", async () => {
    const { email } = await activated("reset-get");
    const before = box.to(email).length;
    const opened = await server.client().get(`/auth/resetpwd?email=${encodeURIComponent(email)}`);
    expect(opened.status).toBe(302);
    expect(opened.headers.get("location")).toBe(`${APP}/recover-password?email=${encodeURIComponent(email)}`);
    expect((await server.client({ origin: "https://elsewhere.test" }).post("/auth/resetpwd", { email })).status).toBe(403);
    expect(box.to(email)).toHaveLength(before);
    expect((await server.client().post("/auth/resetpwd", { email })).status).toBe(200);
    expect(box.to(email)).toHaveLength(before + 1);
  });

  it("switches to a linked account on a write only", async () => {
    const parent = await activated("parent");
    const child = await activated("child");
    const { db, superAccountRelation } = await database();
    const [superUserId, childUserId] = [(await person(parent.email))!.id, (await person(child.email))!.id];
    await db.insert(superAccountRelation).values({ superUserId, childUserId });
    const me = async () => (await parent.client.get<{ id: number }>("/auth/me")).body.id;
    expect((await parent.client.get(`/auth/switch-account?id=${childUserId}`)).status).toBe(403);
    expect(await me()).toBe(superUserId);
    expect((await parent.client.post(`/auth/switch-account?id=${childUserId}`)).status).toBe(200);
    expect(await me()).toBe(childUserId);
  });
});
