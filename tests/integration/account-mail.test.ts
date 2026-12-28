/** Account e-mails: what the links in them do, and what the database keeps of them. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { asSystem } from "../../server/db/scope.ts";
import { type Mailbox, startMailbox, untranslated } from "./mailbox.ts";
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
  const database = async () => {
    const module = await import("../../server/db/index.ts");
    // Tests look across companies: the system handle.
    return { ...module, db: module.systemDb, ...(await import("drizzle-orm")) };
  };
  const address = (who: string) => `${who}-${run}@example.test`;
  const register = (email: string, password = PASSWORD) =>
    server.client().post<{ message: string }>("/auth/signup", { email, password, firstName: "Ada", lastName: "Byron", companyName: `${email} Inc` });
  /** Signs up and waits for the mail, which follows the answer. */
  async function registered(email: string, password = PASSWORD) {
    const before = box.to(email).length;
    const reply = await register(email, password);
    expect(reply.status).toBe(200);
    await expect.poll(() => box.to(email).length).toBe(before + 1);
    return reply;
  }
  /** The token of the button in the newest mail to this address. */
  const tokenFor = (email: string) => {
    const link = /<a href="([^"]+)"/.exec(box.to(email).at(-1)!.html)![1]!.replaceAll("&#38;", "&");
    const url = new URL(link);
    return url.searchParams.get("token") ?? url.pathname.split("/").at(-1)!;
  };
  /** Asks for a reset and waits for its mail, which follows the answer. */
  async function requestReset(email: string, path = "/auth/request-password-reset"): Promise<void> {
    const before = box.to(email).length;
    expect((await server.client().post(path, { email })).status).toBe(200);
    await expect.poll(() => box.to(email).length).toBe(before + 1);
  }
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
    await registered(email);
    await activate(tokenFor(email));
    const { client, reply } = await signIn(email);
    expect(reply.status).toBe(200);
    return { email, client };
  }
  const activate = (token: string) => server.client().post<{ email: string }>("/auth/activate-account", { token });

  it("logs a refused mail without the address or the subject", async () => {
    const { sendMail } = await import("../../server/lib/emails.ts");
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await sendMail({ to: [address("refused")], subjectKey: "email.resetSubject", template: "reset-password", params: { url: APP }, locale: "en-CA" });
      const line = logged.mock.calls.join(" ");
      expect(line).toContain("[mail] reset-password failed");
      expect(line).toContain("<address>");
      expect(line).not.toContain("@");
    } finally {
      logged.mockRestore();
    }
  });

  it("sends each address its own message, also when several were typed as one", async () => {
    const { sendMail } = await import("../../server/lib/emails.ts");
    const [one, two, three] = [address("one"), address("two"), address("three")];
    const { asSystem } = await import("../../server/db/scope.ts");
    await asSystem(() => sendMail({ to: [`${one}, Bea <${two}>; ${three}`], subjectKey: "email.resetSubject", template: "reset-password", params: { url: APP }, locale: "en-CA" }));
    for (const who of [one, two, three]) expect(box.to(who).map((m) => m.to)).toEqual([[who]]);
  });

  it("keeps no usable token of an activation, deletion or reset link", async () => {
    const { db, verificationToken, verification, eq } = await database();
    const email = address("hashed");
    await registered(email);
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

    await requestReset(email);
    const reset = tokenFor(email);
    expect(reset.length).toBeGreaterThan(10);
    expect((await db.select().from(verification)).filter((r) => r.identifier.includes(reset))).toEqual([]);
    const next = `${PASSWORD}-next`;
    expect((await server.client().post("/auth/reset-password", { token: reset, newPassword: next })).status).toBe(200);
    expect((await signIn(email, next)).reply.status).toBe(200);
  });

  it("changes nothing when a link is only opened, and leads to the page that asks", async () => {
    const email = address("opened");
    await registered(email);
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

  it("mails a few account deletion links an hour, not one for every request", async () => {
    const { email, client } = await activated("delete-flood");
    const before = box.to(email).length;
    for (let i = 0; i < 3; i++) expect((await client.post("/auth/delete-account-request")).status).toBe(200);
    expect((await client.post("/auth/delete-account-request")).status).toBe(429);
    expect(box.to(email)).toHaveLength(before + 3);
  });

  it("sends no reset mail for an opened address, and none for another site", async () => {
    const { email } = await activated("reset-get");
    const before = box.to(email).length;
    const opened = await server.client().get(`/auth/resetpwd?email=${encodeURIComponent(email)}`);
    expect(opened.status).toBe(302);
    expect(opened.headers.get("location")).toBe(`${APP}/recover-password?email=${encodeURIComponent(email)}`);
    expect((await server.client({ origin: "https://elsewhere.test" }).post("/auth/resetpwd", { email })).status).toBe(403);
    expect(box.to(email)).toHaveLength(before);
    await requestReset(email, "/auth/resetpwd");
    expect(box.to(email)).toHaveLength(before + 1);
  });

  it("answers a reset request before its mail is sent, as for an address without an account", async () => {
    const { email } = await activated("reset-time");
    const before = box.to(email).length;
    const held = Promise.withResolvers<void>();
    box.hold = held.promise;
    try {
      const asked = server.client().post("/auth/request-password-reset", { email }).then((r) => r.status);
      expect(await Promise.race([asked, Bun.sleep(2000).then(() => "waiting for the mail server")])).toBe(200);
      expect(box.to(email)).toHaveLength(before);
    } finally {
      box.hold = undefined;
      held.resolve();
    }
    await expect.poll(() => box.to(email).length).toBe(before + 1);
  });

  it("gives an account the directory or provider manages no password of its own", async () => {
    const { email } = await activated("managed");
    const { db, ownUser, user, eq, sql } = await database();
    const { config } = await import("../../server/config.ts");
    const manage = (ssoProvider: string | null, createdViaSso = true) =>
      db.update(ownUser).set({ createdViaSso, ssoProvider }).where(eq(ownUser.email, email));
    const verified = (emailVerified: boolean) => db.update(user).set({ emailVerified }).where(eq(user.email, email));
    /** Whether a reset is mailed, and what password sign-in answers. */
    const ways = async () => {
      await db.execute(sql`DELETE FROM rate_limit_bucket`);
      const before = box.to(email).length;
      expect((await server.client().post("/auth/request-password-reset", { email })).status).toBe(200);
      // The mail follows the answer, if one goes out.
      await Bun.sleep(300);
      return [box.to(email).length - before, (await signIn(email)).reply.status];
    };
    const { LDAP_URL, OAUTH2_PROVIDER, OAUTH2_CLIENT_ID, OAUTH2_CLIENT_SECRET } = config;
    try {
      await manage("LDAP");
      // With the directory switched off, a password is the only way in.
      expect(await ways()).toEqual([1, 200]);
      config.LDAP_URL = "ldap://directory.invalid";
      expect(await ways()).toEqual([0, 401]);
      expect((await server.client().post("/auth/signin-ldap", { username: email, password: PASSWORD })).status).not.toBe(200);

      Object.assign(config, { OAUTH2_PROVIDER: "acme", OAUTH2_CLIENT_ID: "id", OAUTH2_CLIENT_SECRET: "secret" });
      await manage("acme");
      // A reset is how the owner of an unproven address removes a stranger's provider link.
      expect(await ways()).toEqual([1, 200]);
      await verified(true);
      expect(await ways()).toEqual([0, 401]);
      expect((await server.client().post("/auth/signin-ldap", { username: email, password: PASSWORD })).status).toBe(403);
      // Joined to the provider later: it keeps the password it had.
      await manage("acme", false);
      expect(await ways()).toEqual([1, 200]);
    } finally {
      Object.assign(config, { LDAP_URL, OAUTH2_PROVIDER, OAUTH2_CLIENT_ID, OAUTH2_CLIENT_SECRET });
    }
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

  describe("a session switched to a linked account", () => {
    /** A super account with a second sign-in switched to its child, and the child's own sign-in. */
    async function switched(who: string) {
      const parent = await activated(`${who}-parent`);
      const child = await activated(`${who}-child`);
      const { db, superAccountRelation } = await database();
      const [superUserId, childUserId] = [(await person(parent.email))!.id, (await person(child.email))!.id];
      await db.insert(superAccountRelation).values({ superUserId, childUserId });
      const { client } = await signIn(parent.email);
      expect((await client.post(`/auth/switch-account?id=${childUserId}`)).status).toBe(200);
      return { parent, child, client, superUserId, childUserId };
    }
    const status = async (client: Client) => (await client.get("/auth/me")).status;

    it("goes back to the super account, which the child's own sign-in cannot open", async () => {
      const { child, client, superUserId, childUserId } = await switched("back");
      const me = async (who: Client) => (await who.get<{ id: number; parentSuperAccount: unknown }>("/auth/me")).body;

      expect((await child.client.post(`/auth/switch-account?id=${superUserId}`)).status).toBe(403);
      expect(await me(child.client)).toMatchObject({ id: childUserId, parentSuperAccount: null });

      expect((await me(client)).parentSuperAccount).toMatchObject({ superUserId });
      expect((await client.post(`/auth/switch-account?id=${superUserId}`)).status).toBe(200);
      expect((await me(client)).id).toBe(superUserId);
    });

    it("offers only the way back it can take, in a chain and with two super accounts", async () => {
      const { client, superUserId, childUserId } = await switched("chain");
      const [last, other] = [await activated("chain-last"), await activated("chain-other")];
      const { db, superAccountRelation } = await database();
      const [lastId, otherId] = [(await person(last.email))!.id, (await person(other.email))!.id];
      await db.insert(superAccountRelation).values({ superUserId: childUserId, childUserId: lastId });
      const parentOf = async (who: Client) => (await who.get<{ parentSuperAccount: { superUserId: number } | null }>("/auth/me")).body.parentSuperAccount;

      // The account in the middle is a child and a super account at once.
      expect(await parentOf(client)).toMatchObject({ superUserId });
      expect((await client.post(`/auth/switch-account?id=${superUserId}`)).status).toBe(200);
      expect((await client.post(`/auth/switch-account?id=${childUserId}`)).status).toBe(200);

      expect((await client.post(`/auth/switch-account?id=${lastId}`)).status).toBe(200);
      expect((await client.post(`/auth/switch-account?id=${childUserId}`)).status).toBe(403);
      expect(await parentOf(client)).toBeNull();

      await db.insert(superAccountRelation).values({ superUserId: otherId, childUserId });
      expect((await other.client.post(`/auth/switch-account?id=${childUserId}`)).status).toBe(200);
      expect(await parentOf(other.client)).toMatchObject({ superUserId: otherId });
    });

    it("leaves no working API key once the super account is disabled", async () => {
      const { child, client, superUserId } = await switched("keys");
      const make = async (who: Client) => {
        const made = await who.post<{ id: number; code: string }>("/api-keys", { label: "integration" });
        expect(made.status, JSON.stringify(made.body)).toBe(200);
        return made.body;
      };
      const [direct, old, own] = [await make(client), await make(client), await make(child.client)];
      // A key that replaces itself stays tied to whoever made the first.
      const rotated = await server.client({ "x-api-key": old.code }).post<{ code: string }>(`/api-keys/${old.id}/rotate`);
      expect(rotated.status).toBe(200);
      const answers = () => Promise.all([direct.code, rotated.body.code, own.code].map((code) => status(server.client({ "x-api-key": code }))));
      expect(await answers()).toEqual([200, 200, 200]);

      const { db, ownUser, eq } = await database();
      await db.update(ownUser).set({ enabled: false }).where(eq(ownUser.id, superUserId));
      expect(await answers()).toEqual([401, 401, 200]);
    });

    it("ends when the super account signs out everywhere, and the child's own does not", async () => {
      const { parent, child, client } = await switched("everywhere");
      expect((await parent.client.post("/auth/logout-all")).status).toBe(200);
      expect(await status(client)).toBe(401);
      expect(await status(child.client)).toBe(200);
    });

    it("ends when the super account is disabled", async () => {
      const { child, client, superUserId } = await switched("disabled");
      const admin = await activated("disabled-admin");
      const { db, ownUser, eq } = await database();
      // Someone else in the super account's company, who may disable its people.
      const { companyId, roleId } = (await person(admin.email))!;
      await db.update(ownUser).set({ companyId, roleId, ownsCompany: false }).where(eq(ownUser.id, superUserId));
      expect((await admin.client.patch(`/users/${superUserId}/disable`)).status).toBe(200);
      expect(await status(client)).toBe(401);
      expect(await status(child.client)).toBe(200);
    });

    it("ends when the super account's password is reset", async () => {
      const { parent, child, client } = await switched("reset");
      await requestReset(parent.email);
      const reset = await server.client().post("/auth/reset-password", { token: tokenFor(parent.email), newPassword: `${PASSWORD}-new` });
      expect(reset.status).toBe(200);
      expect(await status(client)).toBe(401);
      expect(await status(child.client)).toBe(200);
    });
  });

  it("lets an API key make no other key or session of its owner's accounts", async () => {
    const parent = await activated("key-parent");
    const child = await activated("key-child");
    const { db, superAccountRelation } = await database();
    const [superUserId, childUserId] = [(await person(parent.email))!.id, (await person(child.email))!.id];
    await db.insert(superAccountRelation).values({ superUserId, childUserId });
    const make = async (expiresAt?: Date) => (await parent.client.post<{ id: number; code: string }>("/api-keys", { label: "integration", expiresAt })).body;
    const [short, lasting] = [await make(new Date(Date.now() + 3_600_000)), await make()];
    const holder = server.client({ "x-api-key": short.code });

    expect((await holder.post("/api-keys", { label: "successor" })).status).toBe(403);
    expect((await holder.post(`/api-keys/${lasting.id}/rotate`)).status).toBe(403);
    const switching = await holder.post(`/auth/switch-account?id=${childUserId}`);
    expect(switching.status).toBe(403);
    expect(switching.headers.getSetCookie()).toEqual([]);

    const replaced = await holder.post<{ expiresAt: string }>(`/api-keys/${short.id}/rotate`);
    expect(replaced.status).toBe(200);
    expect(new Date(replaced.body.expiresAt).getTime()).toBeLessThanOrEqual(Date.now() + 3_600_000);
  });

  describe("API keys of an account someone else had got into", () => {
    async function withKey(who: string) {
      const { client, email } = await activated(who);
      const { code } = (await client.post<{ code: string }>("/api-keys", { label: "planted" })).body;
      return { client, email, works: async () => (await server.client({ "x-api-key": code }).get("/auth/me")).status === 200 };
    }

    it("end with a mailed reset, which says so", async () => {
      const { email, works } = await withKey("keys-reset");
      // Proven before, so this reset is not the first proof, which deletes keys anyway.
      const { db, user, eq } = await database();
      await db.update(user).set({ emailVerified: true }).where(eq(user.email, email));
      await requestReset(email);
      expect(box.to(email).at(-1)!.html).toContain("deletes your API keys");
      expect(await works()).toBe(true);
      expect((await server.client().post("/auth/reset-password", { token: tokenFor(email), newPassword: `${PASSWORD}-new` })).status).toBe(200);
      expect(await works()).toBe(false);
    });

    it("end with signing out everywhere, and with a password change that asks for it", async () => {
      const left = await withKey("keys-everywhere");
      expect((await left.client.post("/auth/logout-all")).status).toBe(200);
      expect(await left.works()).toBe(false);

      const changed = await withKey("keys-changed");
      expect((await changed.client.post("/auth/updatepwd", { oldPassword: PASSWORD, newPassword: `${PASSWORD}-2` })).status).toBe(200);
      expect(await changed.works()).toBe(true);
      expect((await changed.client.post("/auth/updatepwd", { oldPassword: `${PASSWORD}-2`, newPassword: `${PASSWORD}-3`, revokeApiKeys: true })).status).toBe(200);
      expect(await changed.works()).toBe(false);
    });

    it("end with a password an administrator sets", async () => {
      const admin = await activated("keys-admin");
      const { email, works } = await withKey("keys-set");
      const { db, ownUser, eq } = await database();
      const { companyId, roleId } = (await person(admin.email))!;
      const id = (await person(email))!.id;
      await db.update(ownUser).set({ companyId, roleId, ownsCompany: false }).where(eq(ownUser.id, id));
      const { config } = await import("../../server/config.ts");
      const before = config.INVITATION_VIA_EMAIL;
      expect((await server.client().post("/auth/request-password-reset", { email })).status).toBe(200);
      await expect.poll(() => box.to(email).at(-1)!.html).toContain("/reset-password/");
      const link = tokenFor(email);
      config.INVITATION_VIA_EMAIL = false;
      try {
        const set = await admin.client.patch(`/users/${id}`, { newPassword: `${PASSWORD}-set` });
        expect(set.status, JSON.stringify(set.body)).toBe(200);
      } finally {
        config.INVITATION_VIA_EMAIL = before;
      }
      // Nor does a reset link mailed before still work.
      expect((await server.client().post("/auth/reset-password", { token: link, newPassword: PASSWORD })).status).toBe(400);
      expect(await works()).toBe(false);
    });

    it("end also where they were made in a linked account", async () => {
      const parent = await activated("ending-parent");
      const child = await activated("ending-child");
      const { db, superAccountRelation } = await database();
      const [superUserId, childUserId] = [(await person(parent.email))!.id, (await person(child.email))!.id];
      await db.insert(superAccountRelation).values({ superUserId, childUserId });
      const { client } = await signIn(parent.email);
      expect((await client.post(`/auth/switch-account?id=${childUserId}`)).status).toBe(200);
      const code = (await client.post<{ code: string }>("/api-keys", { label: "planted" })).body.code;
      const own = (await child.client.post<{ code: string }>("/api-keys", { label: "own" })).body.code;
      const works = async (key: string) => (await server.client({ "x-api-key": key }).get("/auth/me")).status;
      expect(await works(code)).toBe(200);
      expect((await parent.client.post("/auth/logout-all")).status).toBe(200);
      expect(await works(code)).toBe(401);
      expect(await works(own)).toBe(200);
    });

    /** Replaces a key as the server does, but holds the commit until `meanwhile` waits for it or is done. */
    async function replacedDuring(old: string, meanwhile: () => Promise<unknown>): Promise<string> {
      const { db, apiKey, ownUser, eq } = await database();
      const { hashApiKey } = await import("../../server/auth/require-actor.ts");
      const code = randomUUID();
      let pending: Promise<unknown> | undefined;
      await db.transaction(async (tx) => {
        const [key] = await tx.select().from(apiKey).where(eq(apiKey.code, hashApiKey(old)));
        await tx.select().from(ownUser).where(eq(ownUser.id, key!.userId!)).for("update");
        await tx.update(apiKey).set({ revokedAt: new Date() }).where(eq(apiKey.id, key!.id));
        const { id: _, ...same } = key!;
        await tx.insert(apiKey).values({ ...same, revokedAt: null, code: hashApiKey(code) });
        let done = false;
        pending = meanwhile().finally(() => (done = true));
        while (!done && !(await server.lockWaits())) continue;
      });
      await pending;
      return code;
    }
    const answer = async (code: string) => (await server.client({ "x-api-key": code }).get("/auth/me")).status;

    it("end when they are being replaced at that moment", async () => {
      const { client, email } = await activated("keys-race");
      const { code } = (await client.post<{ code: string }>("/api-keys", { label: "planted" })).body;
      const { revokeKeys } = await import("../../server/auth/credentials.ts");
      const owner = (await person(email))!;
      expect(await answer(await replacedDuring(code, () => asSystem(() => revokeKeys(owner))))).toBe(401);
    });

    it("end when they are being replaced in a linked account, however far down", async () => {
      const [top, middle, last] = [await activated("race-top"), await activated("race-middle"), await activated("race-last")];
      const [topId, middleId, lastId] = [(await person(top.email))!.id, (await person(middle.email))!.id, (await person(last.email))!.id];
      const { db, superAccountRelation, apiKey, eq } = await database();
      await db.insert(superAccountRelation).values([{ superUserId: topId, childUserId: middleId }, { superUserId: middleId, childUserId: lastId }]);
      const { client } = await signIn(top.email);
      for (const id of [middleId, lastId]) expect((await client.post(`/auth/switch-account?id=${id}`)).status).toBe(200);
      const { code } = (await client.post<{ code: string }>("/api-keys", { label: "planted" })).body;
      expect(await answer(await replacedDuring(code, () => top.client.post("/auth/logout-all")))).toBe(401);

      // A first key, so that no earlier one shows whose row to wait for.
      const { hashApiKey } = await import("../../server/auth/require-actor.ts");
      const own = (await last.client.post<{ code: string }>("/api-keys", { label: "own" })).body.code;
      const again = (await signIn(top.email)).client;
      const from = (await person(top.email))!.authUserId!;
      const first = await replacedDuring(own, async () => {});
      await db.update(apiKey).set({ switchedFrom: from, revokedAt: new Date() }).where(eq(apiKey.code, hashApiKey(first)));
      expect(await answer(await replacedDuring(first, () => again.post("/auth/logout-all")))).toBe(401);
    });
  });

  describe("signing up with an address that has an account", () => {
    it("answers as for a new address, changes nothing and tells the owner by mail", async () => {
      const { email } = await activated("taken");
      const before = await person(email);
      box.clear();
      const fresh = await registered(address("fresh"));
      const taken = await register(email.toUpperCase(), `${PASSWORD}-other`);
      await expect.poll(() => box.to(email).length).toBe(1);
      expect({ status: taken.status, body: taken.body }).toEqual({ status: fresh.status, body: fresh.body });
      expect(taken.status).toBe(200);
      expect(taken.headers.getSetCookie()).toEqual(fresh.headers.getSetCookie());
      expect(await person(email)).toEqual(before);

      const [notice, ...more] = box.to(email);
      expect(more).toEqual([]);
      expect(notice!.html).toContain(`${APP}/sign-in?email=`);
      expect(notice!.html).not.toContain("confirm-account");
      expect(untranslated(notice!.html + notice!.subject)).toEqual([]);
      // Repeating it does not fill the mailbox.
      expect((await register(email)).body).toEqual(fresh.body);
      await Bun.sleep(300);
      expect(box.to(email)).toHaveLength(1);
      expect((await signIn(email)).reply.status).toBe(200);
    });

    it("answers before either mail is sent", async () => {
      const { email } = await activated("taken-time");
      const fresh = address("fresh-time");
      const held = Promise.withResolvers<void>();
      box.hold = held.promise;
      box.clear();
      try {
        for (const who of [fresh, email]) {
          const answered = register(who).then((r) => r.status);
          expect(await Promise.race([answered, Bun.sleep(3000).then(() => "waiting for the mail server")]), who).toBe(200);
          expect(box.to(who)).toEqual([]);
        }
      } finally {
        box.hold = undefined;
        held.resolve();
      }
      await expect.poll(() => [box.to(fresh).length, box.to(email).length]).toEqual([1, 1]);
    });

    it("signing in afterwards tells no more: an unconfirmed account answers like a wrong password", async () => {
      const { email } = await activated("probe");
      const pending = address("probe-new");
      const guess = `${PASSWORD}-guess`;
      await register(email, guess);
      await registered(pending, guess);
      const answer = async (path: string, body: unknown) => {
        const { status, body: said } = await server.client().post(path, body);
        return { status, said };
      };
      const wrong = await answer("/auth/sign-in/email", { email, password: guess });
      expect(wrong.status).toBe(401);
      expect(await answer("/auth/sign-in/email", { email: pending, password: guess })).toEqual(wrong);

      const other = await answer("/auth/signin-ldap", { username: address("nobody"), password: guess });
      expect(await answer("/auth/signin-ldap", { username: email, password: guess })).toEqual(other);
      expect(await answer("/auth/signin-ldap", { username: pending, password: guess })).toEqual(other);

      await activate(tokenFor(pending));
      expect((await signIn(pending, guess)).reply.status).toBe(200);
    });

    it("an invitation that is not valid does not say so either", async () => {
      const { email, client } = await activated("inviter");
      const roles = (await client.get<{ id: number; code: string }[]>("/roles")).body;
      const role = { id: roles.find((r) => r.code === "TECHNICIAN")!.id };
      const join = (who: string) =>
        server.client().post("/auth/signup", { email: who, password: PASSWORD, firstName: "Ada", lastName: "Byron", role, invitationToken: "made-up" });
      const unknown = await join(address("nobody"));
      const known = await join(email);
      expect(unknown.status).toBe(406);
      expect({ status: known.status, body: known.body }).toEqual({ status: unknown.status, body: unknown.body });
    });

    it("sends nothing to the platform administrator's placeholder address", async () => {
      expect((await register("superadmin@test.com")).status).toBe(200);
      await Bun.sleep(300);
      expect(box.to("superadmin@test.com")).toEqual([]);
    });
  });
});
