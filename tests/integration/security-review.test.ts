/**
 * The findings of the second security review: a sign-in left behind by whoever registered an address
 * first, passwords an administrator may not choose, the directory's many spellings of one name, keys
 * made while a reset runs, and contact names in exports.
 */
import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { beforeSso, type Client, PASSWORD, startServer, TEST_DATABASE_URL, type TestServer } from "./support.ts";

const directoryEntry = vi.hoisted(() => ({ dn: "uid=johnsmith,dc=example", uid: "johnsmith" as string | undefined, mail: "john@directory.test", givenName: "John", sn: "Smith" }));

/** A directory that, like a real one, reads case and full-width letters as the same name. */
vi.mock("ldapts", () => ({
  Client: class {
    async search(_base: string, { filter }: { filter: string }) {
      const [, attribute, typed = ""] = /\((uid|mail)=(.*)\)/.exec(filter) ?? [];
      const wanted = attribute === "mail" ? directoryEntry.mail : "johnsmith";
      return { searchEntries: typed.normalize("NFKC").toLowerCase() === wanted ? [{ ...directoryEntry }] : [] };
    }
    async bind(_dn: string, password: string) {
      if (password !== "directory-password") throw new Error("invalid credentials");
    }
    async unbind() {}
  },
}));

const run = randomUUID().slice(0, 8);
const listed = `boss-${run}@example.test`;
const ssoOwner = `sso-${run}@example.test`;

/** An OpenID provider that says what each test tells it to about an address. */
const claims = new Map<string, { sub: string; email: string; email_verified: boolean }>();
interface Provider {
  url: string;
  server: Server;
}

async function provider(): Promise<Provider> {
  let url = "";
  const server = createServer((req, res) => {
    const send = (body: unknown) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(body));
    if (req.url!.startsWith("/token")) {
      let form = "";
      req.on("data", (chunk) => (form += chunk));
      req.on("end", () => send({ access_token: new URLSearchParams(form).get("code"), token_type: "Bearer" }));
    } else if (req.url!.startsWith("/userinfo")) {
      const claim = claims.get(req.headers.authorization!.slice("Bearer ".length));
      send({ name: "Some One", id: claim?.sub, ...claim });
    } else {
      send({ issuer: url, authorization_endpoint: `${url}/authorize`, token_endpoint: `${url}/token`, userinfo_endpoint: `${url}/userinfo` });
    }
  });
  const listening = Promise.withResolvers<void>();
  server.listen(0, "127.0.0.1", () => listening.resolve());
  await listening.promise;
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("no port");
  url = `http://127.0.0.1:${address.port}`;
  return { url, server };
}

describe.skipIf(!TEST_DATABASE_URL)("second security review", () => {
  let idp: Provider;
  let server: TestServer;
  let boss: Client;
  let bossId: number;

  beforeAll(async () => {
    idp = await provider();
    server = await startServer({
      OAUTH2_PROVIDER: "acme",
      OAUTH2_CLIENT_ID: "test-client",
      OAUTH2_CLIENT_SECRET: "test-secret",
      OAUTH2_DISCOVERY_URL: `${idp.url}/.well-known/openid-configuration`,
      ALLOWED_ORGANIZATION_ADMINS: `${listed},${ssoOwner}`,
      LDAP_URL: "ldap://directory.invalid",
      LDAP_ORG_ADMIN: listed,
    });
    boss = server.client();
    const made = await beforeSso(() =>
      boss.post<{ user: { id: number } }>("/auth/signup", { email: listed, password: PASSWORD, firstName: "Bo", lastName: "Ss", companyName: "Co" }),
    );
    bossId = made.body.user.id;
  });
  afterAll(async () => {
    await server?.stop();
    idp?.server.close();
  });

  /** Dynamic: server modules read the environment that startServer() sets. */
  const database = async () => ({ ...(await import("../../server/db/index.ts")), ...(await import("drizzle-orm")) });

  /** Signs in through the provider and returns the client with whatever session it got. */
  async function throughProvider(sub: string, email: string, verified: boolean): Promise<{ client: Client; userId: string | undefined; location: string }> {
    const client = server.client();
    const code = randomUUID();
    claims.set(code, { sub, email, email_verified: verified });
    const begun = await client.post<{ url: string }>("/auth/sign-in/social", { provider: "acme", callbackURL: "/" });
    const state = new URL(begun.body.url).searchParams.get("state");
    const back = await client.get(`/auth/callback/acme?code=${code}&state=${encodeURIComponent(state!)}`);
    const session = await client.get<{ user: { id: string } } | null>("/auth/get-session");
    return { client, userId: session.body?.user.id, location: back.headers.get("location") ?? "" };
  }

  async function resetPassword(authUserId: string): Promise<void> {
    const { db, verification } = await database();
    const token = randomUUID();
    await db.insert(verification).values({ id: randomUUID(), identifier: `reset-password:${token}`, value: authUserId, expiresAt: new Date(Date.now() + 60_000) });
    expect((await server.client().post("/auth/reset-password", { token, newPassword: PASSWORD })).status).toBe(200);
  }

  const makeKey = async (client: Client) => {
    const made = await client.post<{ id: number; code: string }>("/api-keys", { label: "integration" });
    expect(made.status, JSON.stringify(made.body)).toBe(200);
    return made.body;
  };
  const keyStatus = async (code: string) => (await server.client({ "x-api-key": code }).get("/auth/me")).status;
  const links = async (authUserId: string) => {
    const { db, account, eq } = await database();
    return (await db.select().from(account).where(eq(account.userId, authUserId))).map((a) => a.providerId).sort();
  };

  it("opens nothing for an address the provider has not verified, listed or not", async () => {
    const { db, user, eq } = await database();
    const refused = await throughProvider("attacker", ssoOwner, false);
    expect(refused.userId).toBeUndefined();
    expect(refused.location).toContain("error");
    expect(await db.select().from(user).where(eq(user.email, ssoOwner))).toEqual([]);
  });

  it("keeps the keys of a company opened through the provider at its first password reset", async () => {
    const owner = await throughProvider("owner", ssoOwner, true);
    expect(owner.userId).toBeDefined();
    const key = await makeKey(owner.client);
    await resetPassword(owner.userId!);
    expect(await keyStatus(key.code)).toBe(200);
    expect(await links(owner.userId!)).toEqual(["acme", "credential"]);
  });

  it("drops an unproven account's provider sign-in and keys when its owner resets the password", async () => {
    const { db, user, ownUser, eq } = await database();
    const squatter = await throughProvider("owner", ssoOwner, true);
    const id = squatter.userId!;
    const key = await makeKey(squatter.client);
    // As an account opened before unverified addresses were refused.
    await db.update(user).set({ emailVerified: false }).where(eq(user.id, id));

    await resetPassword(id);
    expect(await keyStatus(key.code)).toBe(401);
    expect(await links(id)).toEqual(["credential"]);
    expect((await db.select().from(ownUser).where(eq(ownUser.authUserId, id)))[0]!.ssoProvider).toBeNull();
    expect((await throughProvider("owner", ssoOwner, false)).userId).toBeUndefined();
    // The owner's verified sign-in joins the same account.
    expect((await throughProvider("real-owner", ssoOwner, true)).userId).toBe(id);
  });

  it("lets the operator prove an address: the provider sign-in goes, the keys stay", async () => {
    const { db, user, eq } = await database();
    const before = await throughProvider("real-owner", ssoOwner, true);
    const id = before.userId!;
    const key = await makeKey(before.client);
    await db.update(user).set({ emailVerified: false }).where(eq(user.id, id));

    const { proveAddress } = await import("../../server/auth/credentials.ts");
    expect(await proveAddress(ssoOwner)).toBe("proven");
    expect(await links(id)).toEqual(["credential"]);
    expect(await keyStatus(key.code)).toBe(200);
    expect((await before.client.get("/auth/me")).status).toBe(401);
  });

  it("lets no administrator choose a password for the owner or a provider sign-in", async () => {
    const { db, ownUser, eq } = await database();
    const roles = await boss.get<{ id: number; code: string }[]>("/roles");
    const roleId = roles.body.find((r) => r.code === "ADMIN")!.id;
    const join = async (tag: string) => {
      const email = `${tag}-${run}@example.test`;
      const invited = await boss.post<{ links: { url: string }[] }>("/users/invite", { role: { id: roleId }, emails: [email] });
      const client = server.client();
      const joined = await client.post<{ user: { id: number } }>("/auth/signup", {
        email,
        password: PASSWORD,
        firstName: tag,
        lastName: "Admin",
        role: { id: roleId },
        invitationToken: new URL(invited.body.links[0]!.url).searchParams.get("token"),
      });
      return { client, id: joined.body.user.id };
    };
    const admin = await join("admin");
    const other = await join("other");
    const set = async (id: number) => (await admin.client.patch(`/users/${id}`, { firstName: "A", lastName: "B", newPassword: "Another-pass-2!" })).status;

    expect(await set(bossId)).toBe(406);
    expect(await set(other.id)).toBe(200);
    await db.update(ownUser).set({ ssoProvider: "acme" }).where(eq(ownUser.id, other.id));
    expect(await set(other.id)).toBe(406);
  });

  it("makes no key for a request whose session a reset ended meanwhile", async () => {
    const { db, apiKey, ownUser, session, eq, count, sql } = await database();
    const [me] = await db.select().from(ownUser).where(eq(ownUser.id, bossId));
    const keys = async () => (await db.select({ n: count() }).from(apiKey).where(eq(apiKey.userId, bossId)))[0]!.n;
    const before = await keys();

    let pending: Promise<{ status: number }> | undefined;
    await db.transaction(async (tx) => {
      // What claimAccount does: lock the person, then end the sessions.
      await tx.select().from(ownUser).where(eq(ownUser.id, bossId)).for("update");
      let answered = false;
      pending = boss.post("/api-keys", { label: "too late" }).finally(() => (answered = true));
      // Until the request is waiting for that lock, or has answered without taking it.
      const waiting = sql`select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`;
      while (!answered && !(await db.execute(waiting)).length) continue;
      await tx.delete(session).where(eq(session.userId, me!.authUserId!));
    });
    expect((await pending!).status).toBe(401);
    expect(await keys()).toBe(before);
    expect((await boss.post("/auth/sign-in/email", { email: listed, password: PASSWORD })).status).toBe(200);
  });

  it("rotates the very key that asks for it", async () => {
    const key = await makeKey(boss);
    const rotated = await server.client({ "x-api-key": key.code }).post<{ code: string }>(`/api-keys/${key.id}/rotate`);
    expect(rotated.status, JSON.stringify(rotated.body)).toBe(200);
    expect(await keyStatus(key.code)).toBe(401);
    expect(await keyStatus(rotated.body.code)).toBe(200);
  });

  it("makes one successor when a key is rotated twice at once", async () => {
    const { db, apiKey, ownUser, eq, count, sql } = await database();
    const key = await makeKey(boss);
    const keys = async () => (await db.select({ n: count() }).from(apiKey).where(eq(apiKey.userId, bossId)))[0]!.n;
    const before = await keys();

    let answered = 0;
    let pending: Promise<{ status: number }>[] = [];
    await db.transaction(async (tx) => {
      // Holds both rotations after they have read the key as live.
      await tx.select().from(ownUser).where(eq(ownUser.id, bossId)).for("update");
      pending = [1, 2].map(() => boss.post(`/api-keys/${key.id}/rotate`).finally(() => answered++));
      const waiting = sql`select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`;
      while (answered < 2 && (await db.execute(waiting)).length < 2) continue;
    });
    expect((await Promise.all(pending)).map((r) => r.status).sort()).toEqual([200, 400]);
    expect(await keys()).toBe(before + 1);
  });

  it("exports a vendor by company name, not by contact name", async () => {
    const vendor = await boss.post<{ id: number }>("/vendors", { name: "Jane Secret", companyName: "Hidden Ltd", rate: 0 });
    expect((await boss.post("/locations", { name: "Depot", vendors: [{ id: vendor.body.id }] })).status).toBe(200);
    const reply = await boss.get<{ message: string }>("/export/locations");
    const { pathname, search } = new URL(reply.body.message);
    const csv = await (await fetch(`${server.url}${pathname}${search}`)).text();
    expect(csv).toContain("Hidden Ltd");
    expect(csv).not.toContain("Jane Secret");
  });

  it("imports its own export without losing vendors whose names hold a comma or are shared", async () => {
    const vendor = async (name: string, companyName: string) => (await boss.post<{ id: number }>("/vendors", { name, companyName, rate: 0 })).body.id;
    const ids = [await vendor("Ann", "Acme, Inc."), await vendor("Bo", "Bolt Ltd"), await vendor("Cy", "Bolt Ltd"), await vendor("Di", "Acme")];
    const made = await boss.post<{ id: number }>("/locations", { name: "Annex", vendors: ids.slice(0, 3).map((id) => ({ id })) });
    const linked = async () => (await boss.get<{ vendors: { id: number }[] }>(`/locations/${made.body.id}`)).body.vendors.map((v) => v.id).sort((a, b) => a - b);

    const reply = await boss.get<{ message: string }>("/export/locations");
    const { pathname, search } = new URL(reply.body.message);
    const form = new FormData();
    form.set("file", new File([await (await fetch(`${server.url}${pathname}${search}`)).text()], "locations.csv", { type: "text/csv" }));
    expect((await boss.post("/import/locations", form)).status).toBe(200);
    expect(await linked()).toEqual(ids.slice(0, 3));
  });

  it("serves a password change that cannot overwrite a reset finishing meanwhile", async () => {
    const { db, account, ownUser, eq, and, sql } = await database();
    const [me] = await db.select().from(ownUser).where(eq(ownUser.id, bossId));
    const credential = and(eq(account.userId, me!.authUserId!), eq(account.providerId, "credential"));
    const theirs = await Bun.password.hash("Owners-new-pass-3!");
    const before = (await db.select().from(account).where(credential))[0]!.password;

    let answered = false;
    let pending: Promise<{ status: number }> | undefined;
    await db.transaction(async (tx) => {
      // What a reset does first: write the new hash.
      await tx.update(account).set({ password: theirs }).where(credential);
      pending = boss.post("/auth/updatepwd", { oldPassword: PASSWORD, newPassword: "Squatter-pass-4!" }).finally(() => (answered = true));
      const waiting = sql`select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`;
      while (!answered && !(await db.execute(waiting)).length) continue;
    });
    expect((await pending!).status).toBe(406);
    expect((await db.select().from(account).where(credential))[0]!.password).toBe(theirs);
    await db.update(account).set({ password: before }).where(credential);
  });

  it("opens no session for a password that was replaced while it was being checked", async () => {
    const { db, account, session, ownUser, eq, and, count } = await database();
    const [me] = await db.select().from(ownUser).where(eq(ownUser.id, bossId));
    const credential = and(eq(account.userId, me!.authUserId!), eq(account.providerId, "credential"));
    const before = (await db.select().from(account).where(credential))[0]!.password!;
    const theirs = await Bun.password.hash("Owners-new-pass-3!");
    const sessions = async () => (await db.select({ n: count() }).from(session).where(eq(session.userId, me!.authUserId!)))[0]!.n;
    const open = await sessions();

    // The reset lands between the password check and the session.
    const { auth } = await import("../../server/auth/auth.ts");
    const { password } = await auth.$context;
    const verify = password.verify;
    password.verify = async (input) => {
      const right = await verify(input);
      await db.update(account).set({ password: theirs }).where(credential);
      return right;
    };
    try {
      expect((await server.client().post("/auth/sign-in/email", { email: listed, password: PASSWORD })).status).toBe(401);
      expect(await sessions()).toBe(open);
    } finally {
      password.verify = verify;
      await db.update(account).set({ password: before }).where(credential);
    }
    expect((await server.client().post("/auth/sign-in/email", { email: listed, password: PASSWORD })).status).toBe(200);
  });

  it("opens no second account for an entry with neither a user name attribute nor mail", async () => {
    const { config } = await import("../../server/config.ts");
    const { db, ownUser, rateLimitBucket, eq } = await database();
    const names = { username: config.LDAP_ATTR_USERNAME, mail: config.LDAP_EMAIL_ATTRIBUTE };
    await db.delete(rateLimitBucket);
    config.LDAP_EMAIL_ATTRIBUTE = "absent";
    // The username attribute is read once at start, so take it from the entry instead.
    directoryEntry.uid = undefined;
    try {
      const before = (await db.select().from(ownUser).where(eq(ownUser.ssoProvider, "LDAP"))).length;
      expect((await server.client().post("/auth/signin-ldap", { username: "ＪＯＨＮsmith", password: "directory-password" })).status).toBe(500);
      expect(await db.select().from(ownUser).where(eq(ownUser.ssoProvider, "LDAP"))).toHaveLength(before);
    } finally {
      config.LDAP_EMAIL_ATTRIBUTE = names.mail;
      directoryEntry.uid = "johnsmith";
    }
  });

  it("keeps signing in someone whose filter matches the mail, not the user name", async () => {
    const { db, rateLimitBucket } = await database();
    const { config } = await import("../../server/config.ts");
    const filter = config.LDAP_USER_SEARCH_FILTER;
    config.LDAP_USER_SEARCH_FILTER = "(mail={0})";
    try {
      for (let i = 0; i < 3; i++) {
        await db.delete(rateLimitBucket);
        expect((await server.client().post("/auth/signin-ldap", { username: "john@directory.test", password: "directory-password" })).status).toBe(200);
      }
    } finally {
      config.LDAP_USER_SEARCH_FILTER = filter;
    }
  });

  it("counts directory sign-ins on the person found, however the name is spelled", async () => {
    const { db, ownUser, rateLimitBucket, eq } = await database();
    const signIn = async (username: string, password: string) => (await server.client().post("/auth/signin-ldap", { username, password })).status;
    const fullWidth = "ｊｏｈｎｓｍｉｔｈ";

    for (let i = 0; i < 5; i++) expect(await signIn("johnsmith", "wrong")).toBe(403);
    expect(await signIn(fullWidth, "wrong")).toBe(429);
    expect(await signIn(fullWidth, "directory-password")).toBe(429);

    await db.delete(rateLimitBucket);
    expect(await signIn(fullWidth, "directory-password")).toBe(200);
    expect(await signIn("JohnSmith", "directory-password")).toBe(200);
    const made = await db.select().from(ownUser).where(eq(ownUser.ssoProvider, "LDAP"));
    expect(made.map((p) => p.ssoProviderId)).toContain("johnsmith");
    expect(made.filter((p) => p.email === "john@directory.test")).toHaveLength(1);
  });
});
