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
});
