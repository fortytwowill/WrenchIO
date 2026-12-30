/** LDAP synchronisation and which account an entry gets. Needs a directory to write to, as in auth.test.ts. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Attribute, Change, Client as Ldap } from "ldapts";
import { asSystem } from "../../server/db/scope.ts";
import { PASSWORD, startServer, TEST_DATABASE_URL, type TestServer } from "./support.ts";

const LDAP_URL = process.env.TEST_LDAP_URL;
const LDAP_ADMIN = process.env.TEST_LDAP_ADMIN_DN ?? "cn=admin,dc=example,dc=test";
const LDAP_PASSWORD = process.env.TEST_LDAP_ADMIN_PASSWORD ?? "admin";
const LDAP_BASE = process.env.TEST_LDAP_BASE_DN ?? "dc=example,dc=test";
const run = randomUUID().slice(0, 8);
const root = `ou=ldap-${run},${LDAP_BASE}`;
const OWNER = `ldap-owner-${run}@example.test`;

describe.skipIf(!TEST_DATABASE_URL || !LDAP_URL)("directory accounts", () => {
  let server: TestServer;
  let ldap: Ldap;

  beforeAll(async () => {
    server = await startServer({
      LDAP_URL: LDAP_URL!,
      LDAP_BASE_DN: LDAP_BASE,
      LDAP_MANAGER_DN: LDAP_ADMIN,
      LDAP_MANAGER_PASSWORD: LDAP_PASSWORD,
      LDAP_USER_SEARCH_BASE: `ou=ldap-${run}`,
      // The second attribute is one that people may edit themselves in many directories.
      LDAP_USER_SEARCH_FILTER: "(|(uid={0})(displayName={0}))",
      LDAP_ORG_ADMIN: OWNER,
      LDAP_SYNC_ENABLED: "true",
      LDAP_SYNC_DISABLE: "true",
    });
    const made = await server.client().post("/auth/signup", { email: OWNER, password: PASSWORD, firstName: "Dee", lastName: "Owner", companyName: "Directory Inc" });
    expect(made.status).toBe(200);
    ldap = new Ldap({ url: LDAP_URL! });
    await ldap.bind(LDAP_ADMIN, LDAP_PASSWORD);
    await ldap.add(root, { objectClass: "organizationalUnit", ou: `ldap-${run}` });
  }, 120_000);
  afterAll(async () => {
    const { searchEntries } = await ldap.search(root, { scope: "one" });
    for (const { dn } of [...searchEntries, { dn: root }]) await ldap.del(dn);
    await ldap.unbind();
    await server?.stop();
  });

  const dn = (uid: string) => `uid=${uid},${root}`;
  const mailOf = (uid: string) => `${uid}-${run}@example.test`;
  const add = (uid: string, extra: Record<string, string> = {}) =>
    ldap.add(dn(uid), { objectClass: "inetOrgPerson", uid, cn: uid, sn: "Directory", givenName: uid, mail: mailOf(uid), userPassword: `${uid}-pw`, ...extra });
  const set = (uid: string, type: string, value: string) => ldap.modify(dn(uid), new Change({ operation: "replace", modification: new Attribute({ type, values: [value] }) }));
  /** Signs in with a directory password; the person's id, or the status of the refusal. */
  async function signIn(username: string, password = `${username}-pw`) {
    const client = server.client();
    const reply = await client.post("/auth/signin-ldap", { username, password });
    return reply.status === 200 ? { id: (await client.get<{ id: number }>("/auth/me")).body.id } : { refused: reply.status };
  }
  async function account(uid: string) {
    // Dynamic: server modules read the environment that startServer() sets.
    const { systemDb: db, ownUser } = await import("../../server/db/index.ts");
    const { eq } = await import("drizzle-orm");
    const [found] = await db.select().from(ownUser).where(eq(ownUser.email, mailOf(uid)));
    return found;
  }
  async function sync() {
    const { syncLdapUsers } = await import("../../server/services/ldap.ts");
    await asSystem(() => syncLdapUsers());
  }

  it("goes on synchronising after someone whose new address is taken", async () => {
    for (const uid of ["anna", "bert", "cleo"]) {
      await add(uid);
      expect(await signIn(uid)).toHaveProperty("id");
    }
    await set("anna", "mail", OWNER);
    await ldap.del(dn("bert"));
    await set("cleo", "sn", "Renamed");
    await add("dora");

    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    await sync();
    expect(logged.mock.calls.join(" ")).toContain("could not update anna");
    logged.mockRestore();

    expect(await account("anna")).toMatchObject({ enabled: true });
    expect(await account("bert")).toMatchObject({ enabled: false });
    expect(await account("cleo")).toMatchObject({ lastName: "Renamed" });
    expect(await account("dora")).toMatchObject({ enabled: true });
  });

  it("signs a person into the account of their own entry, not one named by the text they typed", async () => {
    await add("victim");
    const victim = await signIn("victim");
    await ldap.del(dn("victim"));
    // A display name is something people edit themselves.
    await add("mallory", { displayName: "victim" });
    const byName = await signIn("victim", "mallory-pw");
    expect(byName).toHaveProperty("id");
    expect(byName).not.toEqual(victim);
    expect(await signIn("mallory")).toEqual(byName);

    // The same through the address of someone who left.
    await set("mallory", "displayName", "victim");
    expect(await signIn(mailOf("victim"), "mallory-pw")).toEqual(byName);
  });

  it("gives the next holder of a user name an account of their own", async () => {
    await add("smith");
    const former = await signIn("smith");
    await ldap.del(dn("smith"));
    // Hired later: another entry with the name, and at first the address too.
    await add("smith", { userPassword: "new-pw" });
    expect(await signIn("smith", "new-pw")).toHaveProperty("refused");
    await sync();
    expect(await account("smith")).toMatchObject({ ...former, enabled: false });

    await set("smith", "mail", mailOf("smith2"));
    const next = await signIn("smith", "new-pw");
    expect(next).toHaveProperty("id");
    expect(next).not.toEqual(former);
    await sync();
    expect(await account("smith")).toMatchObject({ ...former, enabled: false });
    expect(await account("smith2")).toMatchObject({ ...next, enabled: true });
  });

  it("keeps a person's account when their user name changes, and enables it when their entry is back", async () => {
    await add("jones");
    const jones = await signIn("jones");
    await ldap.modifyDN(dn("jones"), `uid=jones-new,${root}`);
    expect(await signIn("jones-new", "jones-pw")).toEqual(jones);
    await ldap.modifyDN(dn("jones-new"), `uid=jones,${root}`);
    await sync();
    expect(await account("jones")).toMatchObject({ ...jones, ssoProviderId: "jones", enabled: true });

    // Outside the part of the directory that is read, then back.
    await ldap.modifyDN(dn("jones"), `uid=jones,${LDAP_BASE}`);
    await sync();
    expect(await account("jones")).toMatchObject({ enabled: false });
    await ldap.modifyDN(`uid=jones,${LDAP_BASE}`, dn("jones"));
    await sync();
    expect(await account("jones")).toMatchObject({ enabled: true });
    expect(await signIn("jones")).toEqual(jones);
  });

  it("ends the API keys of someone who left, for good", async () => {
    await add("keyed");
    const client = server.client();
    expect((await client.post("/auth/signin-ldap", { username: "keyed", password: "keyed-pw" })).status).toBe(200);
    const { systemDb: db, apiKey } = await import("../../server/db/index.ts");
    const { hashApiKey } = await import("../../server/auth/require-actor.ts");
    const raw = `key-${run}`;
    const person = (await account("keyed"))!;
    await db.insert(apiKey).values({ userId: person.id, companyId: person.companyId!, label: "leaked", code: hashApiKey(raw) });
    const me = async () => (await server.client({ "x-api-key": raw }).get("/auth/me")).status;
    expect(await me()).toBe(200);
    await ldap.modifyDN(dn("keyed"), `uid=keyed,${LDAP_BASE}`);
    await sync();
    await ldap.modifyDN(`uid=keyed,${LDAP_BASE}`, dn("keyed"));
    await sync();
    expect(await account("keyed")).toMatchObject({ enabled: true });
    expect(await me()).toBe(401);
  });

  it("leaves someone an administrator disabled disabled", async () => {
    await add("barred");
    await signIn("barred");
    const owner = server.client();
    expect((await owner.post("/auth/sign-in/email", { email: OWNER, password: PASSWORD })).status).toBe(200);
    const { id } = (await account("barred"))!;
    expect((await owner.patch(`/users/${id}/disable`)).status).toBe(200);
    await sync();
    expect(await account("barred")).toMatchObject({ enabled: false });
    expect((await owner.patch(`/users/${id}/enable`)).status).toBe(200);
    await sync();
    expect(await account("barred")).toMatchObject({ enabled: true });
  });

  it("goes on knowing a person's entry after their address is proven", async () => {
    const { systemDb: db, account: signIns, user } = await import("../../server/db/index.ts");
    const { eq } = await import("drizzle-orm");
    const { proveAddress } = await import("../../server/auth/credentials.ts");
    await add("proven");
    await signIn("proven");
    const id = (await account("proven"))!.authUserId!;
    await db.update(user).set({ emailVerified: false }).where(eq(user.id, id));
    expect(await asSystem(() => proveAddress(mailOf("proven")))).toBe("proven");
    const ways = await db.select().from(signIns).where(eq(signIns.userId, id));
    expect(ways.map((w) => w.providerId).sort()).toEqual(["credential", "ldap-entry"]);
  });

  it("adopts an account from before entries were remembered only while it is enabled", async () => {
    const { systemDb: db, account: signIns, ownUser } = await import("../../server/db/index.ts");
    const { and, eq } = await import("drizzle-orm");
    const forget = async (uid: string) => db.delete(signIns).where(and(eq(signIns.userId, (await account(uid))!.authUserId!), eq(signIns.providerId, "ldap-entry"))).returning();
    for (const uid of ["early", "gone"]) {
      await add(uid);
      await signIn(uid);
      expect(await forget(uid)).toHaveLength(1);
    }
    await db.update(ownUser).set({ enabled: false }).where(eq(ownUser.email, mailOf("gone")));

    expect(await signIn("early")).toEqual({ id: (await account("early"))!.id });
    expect(await signIn("gone")).toHaveProperty("refused");
    await sync();
    expect(await account("gone")).toMatchObject({ enabled: false });
    expect(await forget("early")).toHaveLength(1);
    await sync();
    expect(await forget("early")).toHaveLength(1);
  });

  it("disables nobody when the directory answers with no entries at all", async () => {
    await add("silent");
    expect(await signIn("silent")).toHaveProperty("id");
    const { searchEntries } = await ldap.search(root, { scope: "one" });
    for (const { dn: entry } of searchEntries) await ldap.del(entry);

    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    await sync();
    expect(logged.mock.calls.join(" ")).toContain("no entry read from the directory");
    logged.mockRestore();

    expect(await account("silent")).toMatchObject({ enabled: true });
  });
});
