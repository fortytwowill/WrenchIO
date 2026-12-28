/**
 * Accounts and sessions: sign-up, invitations, passwords, disabled people, API keys, the origin
 * check, the super admin, single sign-on (against a mock OIDC provider) and LDAP.
 * Replaces Java's AuthControllerTest, ApiKeyAuthFilterTest, LdapServiceTest and the security tests.
 *
 * The LDAP tests need a directory they may write to, and are skipped without one:
 *   kiri run -d --name wrenchio-test-ldap -p 127.0.0.1:3389:389 -e LDAP_ORGANISATION=Test \
 *     -e LDAP_DOMAIN=example.test -e LDAP_ADMIN_PASSWORD=admin osixia/openldap:1.5.0
 *   TEST_LDAP_URL=ldap://127.0.0.1:3389 bun --bun vitest run tests/integration/auth.test.ts
 */
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { createServer, type Server } from "node:http";
import { eq } from "drizzle-orm";
import { Client as Ldap } from "ldapts";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { hashToken } from "../../server/lib/tokens.ts";
import { beforeSso, type Client, ORIGIN, PASSWORD, startServer, TEST_DATABASE_URL, type TestServer } from "./support.ts";
import { asSystem } from "../../server/db/scope.ts";

const LDAP_URL = process.env.TEST_LDAP_URL;
const LDAP_ADMIN = process.env.TEST_LDAP_ADMIN_DN ?? "cn=admin,dc=example,dc=test";
const LDAP_PASSWORD = process.env.TEST_LDAP_ADMIN_PASSWORD ?? "admin";
const LDAP_BASE = process.env.TEST_LDAP_BASE_DN ?? "dc=example,dc=test";
const run = randomUUID().slice(0, 8);
const LDAP_OWNER = `ldap-owner-${run}@example.test`;
const NEW_PASSWORD = "Another-long-secret-2!";

/** An identity provider that signs in whoever `identity` currently names. */
let identity = { sub: "", email: "", name: "" };
let nonce = "";
const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });

function idToken(): string {
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const signed = `${part({ alg: "RS256", kid: "test" })}.${part({ ...identity, email_verified: true, iss: issuer, aud: "wrenchio", nonce, iat: now, exp: now + 300 })}`;
  return `${signed}.${sign("sha256", Buffer.from(signed), keys.privateKey).toString("base64url")}`;
}
let provider: Server;
let issuer: string;

async function startProvider(): Promise<void> {
  provider = createServer((req, res) => {
    const json = (body: unknown) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(body));
    const path = req.url!.split("?")[0];
    if (path === "/.well-known/openid-configuration")
      return json({
        issuer,
        authorization_endpoint: `${issuer}/authorize`,
        token_endpoint: `${issuer}/token`,
        userinfo_endpoint: `${issuer}/userinfo`,
        jwks_uri: `${issuer}/jwks`,
        id_token_signing_alg_values_supported: ["RS256"],
      });
    if (path === "/jwks") return json({ keys: [{ ...keys.publicKey.export({ format: "jwk" }), kid: "test", alg: "RS256", use: "sig" }] });
    if (path === "/token") return json({ access_token: "mock-access", token_type: "Bearer", id_token: idToken() });
    if (path === "/userinfo" && req.headers.authorization === "Bearer mock-access") return json({ ...identity, email_verified: true });
    res.writeHead(404).end();
  });
  const listening = Promise.withResolvers<void>();
  provider.listen(0, "127.0.0.1", () => listening.resolve());
  await listening.promise;
  const address = provider.address();
  issuer = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
}

let server: TestServer;

beforeAll(async () => {
  if (!TEST_DATABASE_URL) return;
  await startProvider();
  server = await startServer({
    EMAIL_NOTIFICATIONS: "true",
    OAUTH2_PROVIDER: "mock",
    OAUTH2_CLIENT_ID: "wrenchio",
    OAUTH2_CLIENT_SECRET: "mock-secret",
    OAUTH2_DISCOVERY_URL: `${issuer}/.well-known/openid-configuration`,
    ...(LDAP_URL && {
      LDAP_URL,
      LDAP_BASE_DN: LDAP_BASE,
      LDAP_MANAGER_DN: LDAP_ADMIN,
      LDAP_MANAGER_PASSWORD: LDAP_PASSWORD,
      LDAP_USER_SEARCH_BASE: `ou=test-${run}`,
      LDAP_GROUP_ROLE_MAPPINGS: "viewers=VIEW_ONLY",
      LDAP_ORG_ADMIN: LDAP_OWNER,
      LDAP_SYNC_ENABLED: "true",
      LDAP_SYNC_DISABLE: "true",
    }),
  });
}, 120_000);
afterAll(async () => {
  await server?.stop();
  provider?.close();
});

// Server modules are imported late: they read the environment startServer() sets.
const database = async () => {
  const module = await import("../../server/db/index.ts");
  // Tests look across companies: the system handle.
  return { ...module, db: module.systemDb };
};

async function signIn(email: string, password = PASSWORD): Promise<{ client: Client; status: number }> {
  const client = server.client();
  const reply = await client.post("/auth/sign-in/email", { email, password });
  return { client, status: reply.status };
}

const person = (email: string, extra: Record<string, unknown> = {}) => ({ email, password: PASSWORD, firstName: "Some", lastName: "One", ...extra });

async function roleId(admin: Client, code: string): Promise<number> {
  const roles = (await admin.get<{ id: number; code: string }[]>("/roles")).body;
  return roles.find((r) => r.code === code)!.id;
}

async function invite(admin: Client, role: number, email: string): Promise<string> {
  const reply = await admin.post<{ links: { url: string }[] }>("/users/invite", { role: { id: role }, emails: [email] });
  expect(reply.status).toBe(200);
  return new URL(reply.body.links[0]!.url).searchParams.get("token")!;
}

/** A fresh member of `admin`'s company, signed in. */
async function member(admin: Client, code = "TECHNICIAN") {
  const email = `member-${randomUUID().slice(0, 8)}@example.test`;
  const role = await roleId(admin, code);
  const client = server.client();
  const reply = await client.post<{ user: { id: number } }>("/auth/signup", person(email, { role: { id: role }, invitationToken: await invite(admin, role, email) }));
  expect(reply.status).toBe(200);
  return { client, email, id: reply.body.user.id };
}

describe.skipIf(!TEST_DATABASE_URL)("sign-up and invitations", () => {
  it("creates a company with its administrator and never returns the password hash", async () => {
    const owner = await server.signUp("owner");
    const me = await owner.client.get<{ ownsCompany: boolean; role: { code: string } }>("/auth/me");
    expect(me.body).toMatchObject({ ownsCompany: true, role: { code: "ADMIN" } });
    expect(JSON.stringify(me.body)).not.toContain("$argon");
    const again = () => server.client().post("/auth/signup", person(owner.email.toUpperCase(), { companyName: "x" }));
    expect((await beforeSso(again)).status).toBe(422);
  });

  it("takes no field longer than its use, so a stranger cannot fill the database", async () => {
    const form = () => ({ email: `long-${randomUUID()}@example.test`, password: PASSWORD, firstName: "Ada", lastName: "Byron", companyName: "Long" });
    const signUp = async (more: object) => (await beforeSso(() => server.client().post("/auth/signup", { ...form(), ...more }))).status;
    const long = "x".repeat(3000);
    for (const more of [{ firstName: long }, { companyName: long }, { phone: long }, { utmParams: { gclid: long } }, { utmParams: { referrer: long } }])
      expect(await signUp(more), JSON.stringify(more).slice(0, 40)).toBe(400);
    expect(await signUp({ utmParams: { gclid: "x".repeat(200), referrer: `https://example.test/?q=${"x".repeat(1000)}` } })).toBe(200);
  });

  it("applies the password policy", async () => {
    for (const password of ["short", "password1234", "aaaaaaaaaaaaaaaa", "x1!".repeat(60)]) {
      const reply = await server.client().post("/auth/signup", person(`weak-${randomUUID()}@example.test`, { password }));
      expect(reply.status, password).toBe(400);
    }
  });

  it("requires the secret of an unexpired, unused invitation for that address and role", async () => {
    const a = await server.signUp("inviter");
    const b = await server.signUp("other");
    const technician = await roleId(a.client, "TECHNICIAN");
    const admin = await roleId(a.client, "ADMIN");
    const email = `invitee-${run}@example.test`;
    const old = await invite(a.client, technician, email);
    const token = await invite(a.client, technician, email);
    const join = (over: Record<string, unknown>) => server.client().post("/auth/signup", person(email, { role: { id: technician }, invitationToken: token, ...over }));

    for (const [why, over] of [
      ["no token", { invitationToken: null }],
      ["a guess", { invitationToken: "guess" }],
      ["a replaced token", { invitationToken: old }],
      ["a better role than invited", { role: { id: admin } }],
      ["another address", { email: `thief-${run}@example.test` }],
    ] as const) {
      expect((await join(over)).status, why).toBe(406);
    }

    const { db, userInvitation } = await database();
    const { eq } = await import("drizzle-orm");
    const where = eq(userInvitation.email, email);
    const [{ expiresAt }] = await db.select().from(userInvitation).where(where);
    await db.update(userInvitation).set({ expiresAt: new Date(Date.now() - 1000) }).where(where);
    expect((await join({})).status, "expired").toBe(406);
    await db.update(userInvitation).set({ expiresAt }).where(where);

    const joined = await server.client().post<{ user: { id: number; companyId: number } }>("/auth/signup", person(email, { role: { id: technician }, invitationToken: token }));
    expect(joined.status).toBe(200);
    expect(joined.body).toMatchObject({ user: { companyId: a.user.companyId } });
    expect(await db.select().from(userInvitation).where(where)).toEqual([]);

    // Spent: not even after the account it made is gone.
    const { id } = joined.body.user;
    expect((await a.client.patch(`/users/soft-delete/${id}`)).status).toBe(200);
    expect((await join({})).status, "used").toBe(406);

    // A company cannot invite anyone into another company's role.
    const custom = await b.client.post<{ id: number }>("/roles", { name: "custom", viewPermissions: ["ASSETS"] });
    expect((await a.client.post("/users/invite", { role: { id: custom.body.id }, emails: [`x-${run}@example.test`] })).status).toBe(404);
  });

  it("does not let an inviter hand out the platform's super admin role", async () => {
    const owner = await server.signUp("climber");
    const { db, role } = await database();
    const { eq } = await import("drizzle-orm");
    const { RoleType } = await import("../../server/lib/enums.ts");
    const [platform] = await db.select().from(role).where(eq(role.roleType, RoleType.indexOf("ROLE_SUPER_ADMIN")));
    const someone = await member(owner.client);
    expect((await owner.client.post("/users/invite", { role: { id: platform!.id }, emails: [`s-${run}@example.test`] })).status).toBe(404);
    expect((await owner.client.patch(`/users/${someone.id}/role?role=${platform!.id}`)).status).toBe(404);
  });
});

describe.skipIf(!TEST_DATABASE_URL)("passwords and sessions", () => {
  it("signs in with the right password only, and locks an account after repeated guesses", async () => {
    const owner = await server.signUp("guess");
    expect((await signIn(owner.email.toUpperCase())).status).toBe(200);
    for (let i = 0; i < 5; i++) expect((await signIn(owner.email, "wrong-password-123")).status).toBe(401);
    // Even the right password waits now, whatever address it comes from.
    expect((await signIn(owner.email)).status).toBe(429);
    expect((await server.client({ "x-forwarded-for": "203.0.113.9" }).post("/auth/sign-in/email", { email: owner.email, password: PASSWORD })).status).toBe(429);
  });

  it("stores only the hash of a session token, and sign-out removes the row", async () => {
    const owner = await server.signUp("hashed");
    const reply = await server.client().post("/auth/sign-in/email", { email: owner.email, password: PASSWORD });
    const cookie = reply.headers.getSetCookie().find((c) => c.startsWith("wrenchio.session_token="))!;
    const raw = decodeURIComponent(cookie.slice(cookie.indexOf("=") + 1, cookie.indexOf(";"))).split(".")[0]!;
    const { db, session, user } = await database();
    const tokens = async () =>
      (await db.select({ token: session.token }).from(session).innerJoin(user, eq(user.id, session.userId)).where(eq(user.email, owner.email))).map((r) => r.token);
    expect(await tokens()).toContain(hashToken(raw));
    expect(await tokens()).not.toContain(raw);
    const browser = server.client({ cookie: cookie.slice(0, cookie.indexOf(";")) });
    expect((await browser.get("/auth/me")).status).toBe(200);
    expect((await browser.post("/auth/sign-out")).status).toBe(200);
    expect(await tokens()).not.toContain(hashToken(raw));
    expect((await browser.get("/auth/me")).status).toBe(401);
    for (const path of ["/auth/list-sessions", "/auth/revoke-session"]) expect((await owner.client.post(path)).status).toBe(404);
  });

  it("ends every other session when the password changes", async () => {
    const owner = await server.signUp("change");
    const path = "/auth/updatepwd";
    const body = { oldPassword: PASSWORD, newPassword: NEW_PASSWORD };
    const here = (await signIn(owner.email, PASSWORD)).client;
    const there = (await signIn(owner.email, PASSWORD)).client;
    expect((await here.post(path, { ...body, newPassword: "short" })).status).toBeGreaterThanOrEqual(400);
    expect((await here.post(path, body)).status).toBe(200);
    expect((await there.get("/auth/me")).status).toBe(401);
    expect((await here.get("/auth/me")).status).toBe(200);
    expect((await signIn(owner.email, PASSWORD)).status).toBe(401);
    expect((await signIn(owner.email, NEW_PASSWORD)).status).toBe(200);
    // Better Auth's own change route would overwrite a reset that finished while it ran, so it is not served.
    expect((await here.post("/auth/change-password", { currentPassword: NEW_PASSWORD, newPassword: PASSWORD })).status).toBe(404);
  });

  it("opens no session with a password that is being replaced at that moment", async () => {
    const { db, account, session, user } = await database();
    const { config } = await import("../../server/config.ts");
    const { hashPassword } = await import("../../server/auth/password.ts");
    const directory = config.LDAP_URL;
    for (const [path, name] of [["/auth/sign-in/email", "email"], ["/auth/signin-ldap", "username"]] as const) {
      const owner = await server.signUp("replaced");
      const [{ id }] = await db.select({ id: user.id }).from(user).where(eq(user.email, owner.email));
      const next = await hashPassword(NEW_PASSWORD);
      const browser = server.client();
      let answered = false;
      let reply: Promise<{ status: number }> | undefined;
      config.LDAP_URL = "ldap://directory.invalid";
      try {
        await db.transaction(async (tx) => {
          await tx.update(account).set({ password: next }).where(eq(account.userId, id));
          await tx.delete(session).where(eq(session.userId, id));
          reply = browser.post(path, { [name]: owner.email, password: PASSWORD }).finally(() => (answered = true));
          while (!answered && !(await server.lockWaits())) continue;
        });
        expect((await reply!).status, path).toBeGreaterThanOrEqual(400);
      } finally {
        config.LDAP_URL = directory;
      }
      expect((await browser.get("/auth/me")).status, path).toBe(401);
    }
  });

  it("leaves nobody signed in whose password change a reset overtook", async () => {
    const owner = await server.signUp("overtaken");
    const { db, account, apiKey, session, user } = await database();
    const { hashPassword } = await import("../../server/auth/password.ts");
    const [{ id }] = await db.select({ id: user.id }).from(user).where(eq(user.email, owner.email));
    expect((await owner.client.post("/api-keys", { label: "held" })).status).toBe(200);
    const recovered = await hashPassword(`${NEW_PASSWORD}-owner`);
    let answered = false;
    let reply: Promise<{ status: number }> | undefined;
    await db.transaction(async (tx) => {
      // Holds the change up after its password is saved and before it opens the new session.
      await tx.select({ id: apiKey.id }).from(apiKey).where(eq(apiKey.userId, owner.user.id)).for("update");
      reply = owner.client
        .post("/auth/updatepwd", { oldPassword: PASSWORD, newPassword: NEW_PASSWORD, revokeApiKeys: true })
        .finally(() => (answered = true));
      while (!answered && !(await server.lockWaits())) continue;
      expect(answered).toBe(false);
      await db.update(account).set({ password: recovered }).where(eq(account.userId, id));
      await db.delete(session).where(eq(session.userId, id));
    });
    expect((await reply!).status).toBe(406);
    expect(await db.$count(session, eq(session.userId, id))).toBe(0);
    expect((await signIn(owner.email, `${NEW_PASSWORD}-owner`)).status).toBe(200);
  });

  it("lets a stolen session guess the current password only a few times", async () => {
    const { client } = await server.signUp("guesser");
    const change = async (oldPassword: string, newPassword = NEW_PASSWORD) => (await client.post("/auth/updatepwd", { oldPassword, newPassword })).status;
    for (let i = 0; i < 4; i++) expect(await change("wrong-password-123")).toBe(406);
    // The right one starts the count again.
    expect(await change(PASSWORD)).toBe(200);
    for (let i = 0; i < 5; i++) expect(await change("wrong-password-123")).toBe(406);
    expect(await change(NEW_PASSWORD, PASSWORD)).toBe(429);
  });

  it("ends all sessions on a reset, whose link works once", async () => {
    const owner = await server.signUp("reset");
    expect((await server.client().post("/auth/resetpwd", { email: owner.email })).status).toBe(200);
    const { db, verification, user } = await database();
    const { eq } = await import("drizzle-orm");
    const [account] = await db.select().from(user).where(eq(user.email, owner.email));
    // The token is only in the mail (see account-mail.test.ts); the link it made is replaced by one known here.
    expect(await db.delete(verification).where(eq(verification.value, account!.id)).returning()).toHaveLength(1);
    const token = randomUUID();
    await db.insert(verification).values({ id: randomUUID(), identifier: `reset-password:${token}`, value: account!.id, expiresAt: new Date(Date.now() + 60_000) });
    const reset = (newPassword: string) => server.client().post("/auth/reset-password", { token, newPassword });
    expect((await reset("password1234")).status).toBe(400);
    expect((await reset(NEW_PASSWORD)).status).toBe(200);
    expect((await owner.client.get("/auth/me")).status).toBe(401);
    expect((await signIn(owner.email)).status).toBe(401);
    expect((await signIn(owner.email, NEW_PASSWORD)).status).toBe(200);
    expect((await reset(PASSWORD)).status).toBe(400);
  });

  it("ends the reset links mailed before a password was changed, set or reset", async () => {
    const { db, user, verification } = await database();
    const admin = await server.signUp("links");
    const [{ id }] = await db.select({ id: user.id }).from(user).where(eq(user.email, admin.email));
    const link = async () => {
      const token = randomUUID();
      await db.insert(verification).values({ id: randomUUID(), identifier: `reset-password:${token}`, value: id, expiresAt: new Date(Date.now() + 60_000) });
      return (newPassword: string) => server.client().post("/auth/reset-password", { token, newPassword });
    };
    const first = await link();
    expect((await admin.client.post("/auth/updatepwd", { oldPassword: PASSWORD, newPassword: NEW_PASSWORD })).status).toBe(200);
    expect((await first(PASSWORD)).status).toBe(400);

    const [second, third] = [await link(), await link()];
    expect((await second(`${NEW_PASSWORD}-2`)).status).toBe(200);
    expect((await third(PASSWORD)).status).toBe(400);
    expect((await signIn(admin.email, `${NEW_PASSWORD}-2`)).status).toBe(200);
  });

  it("lets the owner back in with a reset after strangers used up the account's sign-in attempts", async () => {
    const owner = await server.signUp("locked");
    const { db, user, verification } = await database();
    const { resetLimit, tryConsume } = await import("../../server/lib/rate-limit.ts");
    expect(await tryConsume("loginAccount", owner.email, 50)).toBe(true);
    try {
      expect((await signIn(owner.email)).status).toBe(429);
      const [{ id }] = await db.select({ id: user.id }).from(user).where(eq(user.email, owner.email));
      const token = randomUUID();
      await db.insert(verification).values({ id: randomUUID(), identifier: `reset-password:${token}`, value: id, expiresAt: new Date(Date.now() + 60_000) });
      expect((await server.client().post("/auth/reset-password", { token, newPassword: NEW_PASSWORD })).status).toBe(200);
      expect((await signIn(owner.email, NEW_PASSWORD)).status).toBe(200);
    } finally {
      await resetLimit("loginAccount", owner.email);
    }
  });

  it("logs mail it cannot send without the address or the subject", async () => {
    const owner = await server.signUp("unsent");
    const logged = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      expect((await server.client().post("/auth/resetpwd", { email: owner.email })).status).toBe(200);
      const lines = () => logged.mock.calls.join("\n");
      await expect.poll(lines).toContain("[mail] reset-password to 1 recipient(s)");
      expect(lines()).not.toContain(owner.email);
    } finally {
      logged.mockRestore();
    }
  });

  it("does not reveal which addresses have accounts, and limits reset mail per address", async () => {
    const email = `nobody-${run}@example.test`;
    const own = await server.client().post("/auth/resetpwd", { email });
    expect(own.status).toBe(200);
    for (let i = 0; i < 2; i++) await server.client().post("/auth/resetpwd", { email });
    expect((await server.client().post("/auth/resetpwd", { email })).status).toBe(429);
    // The sign-in library's own endpoint has the same ceiling.
    const direct = `direct-${run}@example.test`;
    for (let i = 0; i < 3; i++) await server.client().post("/auth/request-password-reset", { email: direct });
    expect((await server.client().post("/auth/request-password-reset", { email: direct })).status).toBe(429);
  });

  it("signs a person out when their role changes", async () => {
    const owner = await server.signUp("demote");
    const tech = await member(owner.client);
    const role = await roleId(owner.client, "VIEW_ONLY");
    expect((await owner.client.patch(`/users/${tech.id}/role?role=${role}`)).status).toBe(200);
    expect((await tech.client.get("/auth/me")).status).toBe(401);
  });

  it("takes access away the moment a person is disabled, keys included", async () => {
    const owner = await server.signUp("disable");
    const admin = await member(owner.client, "ADMIN");
    const key = (await admin.client.post<{ code: string }>("/api-keys", { label: "theirs" })).body.code;
    const withKey = server.client({ "x-api-key": key });
    expect((await withKey.get("/auth/me")).status).toBe(200);

    expect((await owner.client.patch(`/users/${admin.id}/disable`)).status).toBe(200);
    expect((await admin.client.get("/auth/me")).status).toBe(401);
    expect((await withKey.get("/auth/me")).status).toBe(401);
    expect((await signIn(admin.email)).status).toBe(403);

    expect((await owner.client.patch(`/users/${admin.id}/enable`)).status).toBe(200);
    expect((await signIn(admin.email)).status).toBe(200);
    // A revoked key stays revoked.
    expect((await withKey.get("/auth/me")).status).toBe(401);
  });

  it("signs out everywhere", async () => {
    const owner = await server.signUp("everywhere");
    const second = (await signIn(owner.email)).client;
    expect((await owner.client.post("/auth/logout-all")).status).toBe(200);
    expect((await second.get("/auth/me")).status).toBe(401);
    expect((await owner.client.get("/auth/me")).status).toBe(401);
  });
});

describe.skipIf(!TEST_DATABASE_URL)("API keys", () => {
  it("authenticate as their owner until revoked, rotated or expired, and are stored hashed", async () => {
    const owner = await server.signUp("keys");
    const issue = async (body: Record<string, unknown>) => (await owner.client.post<{ id: number; code: string }>("/api-keys", body)).body;
    const me = (code: string) => server.client({ "x-api-key": code }).get<{ email: string; message: string }>("/auth/me");

    const first = await issue({ label: "one" });
    expect((await me(first.code)).body.email).toBe(owner.email);
    const { db, apiKey } = await database();
    const { eq } = await import("drizzle-orm");
    const [{ code: stored }] = (await db.select({ code: apiKey.code }).from(apiKey).where(eq(apiKey.id, first.id))) as [{ code: string }];
    expect(stored).not.toBe(first.code);
    expect((await me(stored)).status).toBe(401);
    expect((await me("made-up")).status).toBe(401);

    const second = (await owner.client.post<{ code: string }>(`/api-keys/${first.id}/rotate`)).body;
    expect((await me(first.code)).status).toBe(401);
    expect((await me(second.code)).status).toBe(200);

    const expiring = await issue({ label: "two", expiresAt: new Date(Date.now() + 60_000) });
    await db.update(apiKey).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(apiKey.id, expiring.id));
    expect((await me(expiring.code)).status).toBe(401);
    expect((await owner.client.post("/api-keys", { label: "past", expiresAt: "2001-01-01" })).status).toBe(406);

    const third = await issue({ label: "three" });
    expect((await owner.client.del(`/api-keys/${third.id}`)).status).toBe(200);
    expect((await me(third.code)).status).toBe(401);
  });
});

describe.skipIf(!TEST_DATABASE_URL)("origin check", () => {
  it("refuses state changes sent from another site", async () => {
    const owner = await server.signUp("origin");
    const evil = { origin: "https://evil.example" };
    expect((await owner.client.request("POST", "/auth/logout-all", {}, evil)).status).toBe(403);
    expect((await owner.client.request("DELETE", "/teams/1", undefined, evil)).status).toBe(403);
    expect((await server.client().request("POST", "/auth/sign-in/email", { email: owner.email, password: PASSWORD }, evil)).status).toBe(403);
    expect((await server.client().request("POST", "/auth/signup", person(`o-${run}@example.test`), evil)).status).toBe(403);
    expect((await owner.client.get("/auth/me")).status).toBe(200);
    expect((await owner.client.request("GET", "/auth/me", undefined, evil)).headers.get("access-control-allow-origin")).toBeNull();
    expect((await owner.client.post("/auth/logout-all")).status).toBe(200);
  });
});

describe.skipIf(!TEST_DATABASE_URL)("super admin password", () => {
  const EMAIL = "superadmin@test.com";

  it("refuses weak or public passwords, and applies and rotates a good one", async () => {
    const { config } = await import("../../server/config.ts");
    const { initialize } = await import("../../server/startup.ts");
    // Nothing anyone knows is set by default.
    expect((await signIn(EMAIL, "pls_change_me")).status).toBe(401);

    try {
      for (const bad of ["short", "pls_change_me", "é".repeat(37)]) {
        config.SUPER_ADMIN_PASSWORD = bad;
        await expect(initialize(), bad).rejects.toThrow(/SUPER_ADMIN_PASSWORD/);
      }
      config.SUPER_ADMIN_PASSWORD = "Operator-chosen-secret-9";
      await initialize();
      const admin = await signIn(EMAIL, "Operator-chosen-secret-9");
      expect(admin.status).toBe(200);
      config.SUPER_ADMIN_PASSWORD = "Operator-rotated-secret-9";
      await initialize();
      expect((await admin.client.get("/auth/me")).status).toBe(401);
      const platform = (await signIn(EMAIL, "Operator-rotated-secret-9")).client;
      const owner = await server.signUp("platform-delete");
      const { db, ownUser } = await database();
      const [{ username }] = (await db.select({ username: ownUser.username }).from(ownUser).where(eq(ownUser.id, owner.user.id))) as [{ username: string }];
      expect((await platform.del(`/auth/${username}`)).status).toBe(406);
      expect((await owner.client.get("/auth/me")).status).toBe(200);
    } finally {
      config.SUPER_ADMIN_PASSWORD = undefined;
    }
  });
});

async function ssoSignIn(email: string, name = "Sso Person", sub = email) {
  identity = { sub, email, name };
  const client = server.client();
  const start = await client.post<{ url: string }>("/auth/sign-in/social", { provider: "mock", callbackURL: `${ORIGIN}/app`, errorCallbackURL: `${ORIGIN}/login` });
  expect(start.status).toBe(200);
  const asked = new URL(start.body.url).searchParams;
  const state = asked.get("state")!;
  nonce = asked.get("nonce") ?? "";
  const back = await client.get(`/auth/callback/mock?code=ok&state=${encodeURIComponent(state)}`);
  expect(back.status).toBe(302);
  const me = await client.get<{ id: number; companyId: number; email: string; role: { code: string } }>("/auth/me");
  return { client, me, location: back.headers.get("location")! };
}

describe.skipIf(!TEST_DATABASE_URL)("single sign-on", () => {
  it("creates a company on first sign-in, finds the same account later, and then requires invitations on that domain", async () => {
    const email = `first@sso-${run}.test`;
    const first = await ssoSignIn(email);
    expect(first.me.body).toMatchObject({ email, role: { code: "ADMIN" } });
    const again = await ssoSignIn(email);
    expect(again.me.body.id).toBe(first.me.body.id);

    const colleague = await ssoSignIn(`second@sso-${run}.test`);
    expect(colleague.me.status).toBe(401);
    expect(colleague.location).toContain("error");
  });

  it("keeps a disabled person out", async () => {
    const email = `gone@sso2-${run}.test`;
    const first = await ssoSignIn(email);
    const { db, ownUser } = await database();
    const { eq } = await import("drizzle-orm");
    await db.update(ownUser).set({ enabled: false }).where(eq(ownUser.id, first.me.body.id));
    expect((await first.client.get("/auth/me")).status).toBe(401);
    expect((await ssoSignIn(email)).me.status).toBe(401);
  });

  it("sends a failed callback to the sign-in page, not to the library's page", async () => {
    for (const path of ["/auth/callback/mock?code=ok", "/auth/error?error=state_not_found"]) {
      const reply = await server.client().get(path);
      expect(reply.status).toBe(302);
      expect(reply.headers.get("location")).toBe("http://localhost:5190/sign-in?sso=error&error=state_not_found");
    }
  });

  it("refuses a callback that this browser did not start", async () => {
    identity = { sub: "forged", email: `forged@sso3-${run}.test`, name: "Forged" };
    const reply = await server.client().get("/auth/callback/mock?code=ok&state=forged");
    expect(reply.headers.getSetCookie().join()).not.toContain("session_token");
    const { db, user } = await database();
    const { eq } = await import("drizzle-orm");
    expect(await db.select().from(user).where(eq(user.email, identity.email))).toEqual([]);
  });
});

describe.skipIf(!TEST_DATABASE_URL || !LDAP_URL)("LDAP", () => {
  const root = `ou=test-${run},${LDAP_BASE}`;
  const dn = (uid: string, ou?: string) => `uid=${uid},${ou ? `ou=${ou},` : ""}${root}`;
  let owner: { id: number; companyId: number };
  let localEmail: string;

  async function directory(work: (ldap: Ldap) => Promise<void>): Promise<void> {
    const ldap = new Ldap({ url: LDAP_URL! });
    await ldap.bind(LDAP_ADMIN, LDAP_PASSWORD);
    try {
      await work(ldap);
    } finally {
      await ldap.unbind();
    }
  }
  const entry = (uid: string, mail: string) => ({ objectClass: "inetOrgPerson", uid, cn: uid, sn: "Directory", givenName: uid, mail, userPassword: `${uid}-directory-pw` });

  async function ldapSignIn(username: string, password = `${username}-directory-pw`) {
    const client = server.client();
    const reply = await client.post("/auth/signin-ldap", { username, password });
    const me = await client.get<{ id: number; companyId: number; email: string; role: { code: string } }>("/auth/me");
    return { status: reply.status, client, me };
  }

  beforeAll(async () => {
    const made = server.client();
    const reply = await beforeSso(() =>
      made.post<{ user: { id: number; companyId: number } }>("/auth/signup", person(LDAP_OWNER, { companyName: "Directory Inc" })),
    );
    owner = reply.body.user;
    localEmail = (await server.signUp("local")).email;
    await directory(async (ldap) => {
      await ldap.add(root, { objectClass: "organizationalUnit", ou: `test-${run}` });
      await ldap.add(`ou=viewers,${root}`, { objectClass: "organizationalUnit", ou: "viewers" });
      await ldap.add(dn("alice"), entry("alice", `alice-${run}@example.test`));
      await ldap.add(dn("victor", "viewers"), entry("victor", `victor-${run}@example.test`));
      await ldap.add(dn("mallory"), entry("mallory", localEmail));
    });
  });
  afterAll(async () => {
    await directory(async (ldap) => {
      for (const name of [dn("alice"), dn("bob"), dn("carol"), dn("victor", "viewers"), dn("mallory"), `ou=viewers,${root}`, root]) await ldap.del(name).catch(() => {});
    });
  });

  it("signs a directory user into the organisation's company with the role their group maps to", async () => {
    const alice = await ldapSignIn("alice");
    expect(alice.status).toBe(200);
    expect(alice.me.body).toMatchObject({ companyId: owner.companyId, email: `alice-${run}@example.test`, role: { code: "TECHNICIAN" } });
    expect((await ldapSignIn("victor")).me.body.role.code).toBe("VIEW_ONLY");
    expect((await ldapSignIn("alice")).me.body.id).toBe(alice.me.body.id);
    expect((await ldapSignIn(`alice-${run}@example.test`, "alice-directory-pw")).me.body.id).toBe(alice.me.body.id);
  });

  it("refuses wrong or empty passwords, unknown names and filter injection", async () => {
    for (const [username, password] of [["alice", "wrong"], ["nobody", "x"], ["*", "alice-directory-pw"], ["al*", "alice-directory-pw"], ["alice)(uid=*", "alice-directory-pw"]]) {
      const reply = await ldapSignIn(username!, password);
      expect(reply.status, username).toBe(403);
      expect(reply.me.status).toBe(401);
    }
    expect((await ldapSignIn("alice", "")).status).toBe(400);
  });

  it("never hands a local account to a directory entry that claims its address", async () => {
    const byName = await ldapSignIn("mallory");
    expect(byName.status).toBeGreaterThanOrEqual(400);
    expect(byName.me.status).toBe(401);
    // By address the local password is checked, not the directory's.
    expect((await ldapSignIn(localEmail, "mallory-directory-pw")).status).toBe(403);
    expect((await ldapSignIn(localEmail, PASSWORD)).me.body.email).toBe(localEmail);
  });

  it("still disables someone who left the directory after also using single sign-on", async () => {
    const mail = `carol-${run}@example.test`;
    await directory((ldap) => ldap.add(dn("carol"), entry("carol", mail)));
    const carol = await ldapSignIn("carol");
    const joined = await ssoSignIn(mail);
    expect(joined.me.body.id).toBe(carol.me.body.id);
    expect((await ldapSignIn("carol")).me.body.id).toBe(carol.me.body.id);

    await directory((ldap) => ldap.del(dn("carol")));
    const { syncLdapUsers } = await import("../../server/services/ldap.ts");
    await asSystem(() => syncLdapUsers());
    expect((await joined.client.get("/auth/me")).status).toBe(401);
    expect((await ssoSignIn(mail)).me.status).toBe(401);
  });

  it("adds new directory users and disables removed ones when synchronising", async () => {
    const alice = await ldapSignIn("alice");
    await directory(async (ldap) => {
      await ldap.del(dn("alice"));
      await ldap.add(dn("bob"), entry("bob", `bob-${run}@example.test`));
    });
    const { syncLdapUsers } = await import("../../server/services/ldap.ts");
    await asSystem(() => syncLdapUsers());
    expect((await alice.client.get("/auth/me")).status).toBe(401);
    const { db, ownUser } = await database();
    const { eq } = await import("drizzle-orm");
    const [bob] = await db.select().from(ownUser).where(eq(ownUser.email, `bob-${run}@example.test`));
    expect(bob).toMatchObject({ companyId: owner.companyId, enabled: true, ssoProvider: "LDAP" });
  });
});
