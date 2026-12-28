/**
 * The last of the "Known limits" in SECURITY.md: vendor and customer names, public sign-up beside single
 * sign-on, proof of addresses, and rate limits shared between processes.
 */
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { beforeSso, type Client, PASSWORD, startServer, TEST_DATABASE_URL, type TestServer } from "./support.ts";
import { asSystem } from "../../server/db/scope.ts";

const run = randomUUID().slice(0, 8);
const listed = `listed-${run}@example.test`;

describe.skipIf(!TEST_DATABASE_URL)("remaining known limits", () => {
  let server: TestServer;
  let boss: Client;

  beforeAll(async () => {
    server = await startServer({
      OAUTH2_PROVIDER: "google",
      OAUTH2_CLIENT_ID: "test-client",
      OAUTH2_CLIENT_SECRET: "test-secret",
      ALLOWED_ORGANIZATION_ADMINS: listed,
    });
  });
  afterAll(async () => {
    await server?.stop();
  });

  /** Dynamic: server modules read the environment that startServer() sets. */
  const database = async () => {
    const module = await import("../../server/db/index.ts");
    // Tests look across companies: the system handle.
    return { ...module, db: module.systemDb, ...(await import("drizzle-orm")) };
  };

  it("beside single sign-on, no password opens a company, not even for a listed address", async () => {
    const company = { password: PASSWORD, firstName: "Some", lastName: "One", companyName: "Co" };
    expect((await server.client().post("/auth/signup", { ...company, email: listed })).status).toBe(406);
    boss = server.client();
    expect((await beforeSso(() => boss.post("/auth/signup", { ...company, email: listed }))).status).toBe(200);
  });

  it("counts an IPv6 /64 as one client, and reset mail per account and address", async () => {
    const { addressKey } = await import("../../server/lib/client-ip.ts");
    expect(addressKey("2001:db8:1:2:aaaa::1")).toBe(addressKey("2001:0db8:0001:0002::ffff"));
    expect(addressKey("2001:db8:1:3::1")).not.toBe(addressKey("2001:db8:1:2::1"));
    expect(addressKey("::ffff:198.51.100.7")).toBe("198.51.100.7");
    expect(addressKey("::1")).toBe("0:0:0:0::/64");

    const { tryReset } = await import("../../server/lib/rate-limit.ts");
    const account = `reset-${run}@example.test`;
    for (let i = 0; i < 3; i++) expect(await tryReset(account, "198.51.100.1")).toBe(true);
    expect(await tryReset(account, "198.51.100.1")).toBe(false);
    // Another address, the owner's, is not used up.
    expect(await tryReset(account, "198.51.100.2")).toBe(true);
  });

  it("lets a listed address open a company on a domain that already uses single sign-on", async () => {
    const { auth } = await import("../../server/auth/auth.ts");
    const { db, ownUser, eq } = await database();
    const before = auth.options.databaseHooks!.user!.create!.before!;
    const attempt = (email: string) => asSystem(() => before({ email } as never));
    await db.update(ownUser).set({ createdViaSso: true }).where(eq(ownUser.email, listed));
    await expect(attempt(`other-${run}@example.test`)).rejects.toThrow();
    const { config } = await import("../../server/config.ts");
    const admins = config.ALLOWED_ORGANIZATION_ADMINS;
    config.ALLOWED_ORGANIZATION_ADMINS = `second-${run}@example.test`;
    try {
      await expect(attempt(`second-${run}@example.test`)).resolves.not.toThrow();
    } finally {
      config.ALLOWED_ORGANIZATION_ADMINS = admins;
      await db.update(ownUser).set({ createdViaSso: false }).where(eq(ownUser.email, listed));
    }
  });

  it("refuses a sort key that only an object inherits, and a page far past any list", async () => {
    for (const body of [{ sortField: "constructor" }, { sortField: "__proto__" }, { pageNum: 1e15 }]) {
      expect((await boss.post("/vendors/search", body)).status).toBe(400);
    }
    const site = await boss.post<{ id: number }>("/locations", { name: `Paged ${run}` });
    expect((await boss.get(`/locations/children/${site.body.id}/paginated?page=1e30`)).status).toBe(200);
  });

  it("vendor and customer pick lists show only one's own without view other", async () => {
    expect((await boss.post("/vendors", { name: "Acme", companyName: "Acme", rate: 0 })).status).toBe(200);
    expect((await boss.post("/customers", { name: "Globex", rate: 0 })).status).toBe(200);

    const roles = await boss.get<{ id: number; code: string }[]>("/roles");
    const roleId = roles.body.find((r) => r.code === "TECHNICIAN")!.id;
    const email = `tech-${run}@example.test`;
    const invited = await boss.post<{ links: { url: string }[] }>("/users/invite", { role: { id: roleId }, emails: [email] });
    const tech = server.client();
    const joined = await tech.post("/auth/signup", {
      email,
      password: PASSWORD,
      firstName: "Tech",
      lastName: "Nician",
      role: { id: roleId },
      invitationToken: new URL(invited.body.links[0]!.url).searchParams.get("token"),
    });
    expect(joined.status).toBe(200);

    for (const list of ["vendors", "customers"]) {
      expect((await boss.get<unknown[]>(`/${list}/mini`)).body, list).toHaveLength(1);
      const own = await tech.get<unknown[]>(`/${list}/mini`);
      expect(own.status, list).toBe(200);
      expect(own.body, list).toEqual([]);
    }

    // Nor can a name be had by putting its id on a record.
    const vendorId = (await boss.get<{ id: number }[]>("/vendors/mini")).body[0]!.id;
    const customerId = (await boss.get<{ id: number }[]>("/customers/mini")).body[0]!.id;
    expect((await tech.post("/locations", { name: "Shed", vendors: [{ id: vendorId }] })).status).toBe(403);
    expect((await tech.post("/work-orders", { title: "Fix", customers: [{ id: customerId }] })).status).toBe(403);

    // One that is already on the record stays; another cannot be added beside it.
    const made = await tech.post<{ id: number }>("/locations", { name: "Shed" });
    expect((await boss.patch(`/locations/${made.body.id}`, { name: "Shed", vendors: [{ id: vendorId }] })).status).toBe(200);
    expect((await tech.patch(`/locations/${made.body.id}`, { name: "Barn", vendors: [{ id: vendorId }] })).status).toBe(200);
    const added = { name: "Barn", vendors: [{ id: vendorId }], customers: [{ id: customerId }] };
    expect((await tech.patch(`/locations/${made.body.id}`, added)).status).toBe(403);

    // An import skips a name the person may not pick, and keeps the one already on the record.
    const row = { id: made.body.id, name: "Barn", vendorsNames: "Acme", customersNames: "Globex" };
    expect((await tech.post("/import/locations", [row])).status).toBe(200);
    const fresh = { name: `Yard ${run}`, vendorsNames: "Acme", customersNames: "Globex" };
    expect((await tech.post("/import/locations", [fresh])).status).toBe(200);
    const all = await boss.post<{ content: { name: string; vendors: unknown[]; customers: unknown[] }[] }>("/locations/search", { pageNum: 0, pageSize: 50 });
    const linkCounts = (name: string) => {
      const found = all.body.content.find((l) => l.name === name)!;
      return [found.vendors.length, found.customers.length];
    };
    expect(linkCounts("Barn")).toEqual([1, 0]);
    expect(linkCounts(`Yard ${run}`)).toEqual([0, 0]);
  });

  it("counts sign-in attempts per address, so one stranger cannot lock the owner out", async () => {
    const { tryLogin } = await import("../../server/lib/rate-limit.ts");
    const account = `victim-${run}@example.test`;
    const from = async (address: string, times: number) => {
      let allowed = 0;
      for (let i = 0; i < times; i++) if (await tryLogin(account, address)) allowed++;
      return allowed;
    };
    expect(await from("198.51.100.1", 30)).toBe(5);
    expect(await from("198.51.100.2", 1)).toBe(1);
    // Many addresses still share one ceiling for the account.
    let total = 6;
    for (let i = 3; i < 16; i++) total += await from(`198.51.100.${i}`, 5);
    expect(total).toBe(50);
  });

  it("limits the conditions of a whole search, however they are nested", async () => {
    const named = (value: unknown, more: object = {}) => ({ field: "name", operation: "cn", value, ...more });
    const search = async (filterFields: object[]) => (await boss.post("/locations/search", { filterFields })).status;
    const many = (n: number, item: object) => Array.from({ length: n }, () => item);

    expect(await search([named("a", { alternatives: many(20, named("b")) })])).toBe(200);
    expect(await search(many(4, named("a", { alternatives: many(20, named("b")) })))).toBe(200);
    expect(await search(many(5, named("a", { alternatives: many(20, named("b")) })))).toBe(400);
    expect(await search([named("a", { alternatives: [named("b", { alternatives: [named("c")] })] })])).toBe(400);
    expect(await search([named("a".repeat(1001))])).toBe(400);
    expect(await search([named(["a".repeat(100_000)])])).toBe(400);
    const ids = { field: "id", operation: "in", values: Array(1000).fill(1) };
    expect(await search(many(5, ids))).toBe(200);
    expect(await search(many(6, ids))).toBe(400);
  });

  it("takes a Google link as proof, so an older account keeps its keys and link at its first reset", async () => {
    const { claimAccount, resetDeletesKeys } = await import("../../server/auth/credentials.ts");
    const { auth } = await import("../../server/auth/auth.ts");
    const { db, user, account, apiKey, ownUser, eq } = await database();
    const [person] = await db.select().from(ownUser).where(eq(ownUser.email, listed));
    const id = person!.authUserId!;
    await db.update(user).set({ emailVerified: false }).where(eq(user.id, id));
    await db.insert(account).values({ id: `${id}-google`, accountId: "subject", providerId: "google", userId: id });
    expect((await boss.post("/api-keys", { label: "kept" })).status).toBe(200);

    expect(await asSystem(() => resetDeletesKeys(id))).toBe(false);
    await asSystem(() => claimAccount(id, { deleteKeys: true }));
    expect(await db.select().from(apiKey).where(eq(apiKey.userId, person!.id))).toHaveLength(1);
    expect(await db.select().from(account).where(eq(account.userId, id))).toHaveLength(2);
    expect((await db.select().from(user).where(eq(user.id, id)))[0]!.emailVerified).toBe(true);
    await db.delete(account).where(eq(account.id, `${id}-google`));

    // And a company opened through Google starts proven.
    const made = await asSystem(() => auth.options.databaseHooks!.user!.create!.before!({ email: listed, emailVerified: false } as never));
    expect(made).toMatchObject({ data: { emailVerified: true } });
  });

  it("lets the operator mark an address proven", async () => {
    const { proveAddress } = await import("../../server/auth/credentials.ts");
    const { db, user, eq } = await database();
    const email = `vouched-${run}@example.test`;
    await db.insert(user).values({ id: `vouched-${run}`, name: "v", email, emailVerified: false });
    expect(await asSystem(() => proveAddress(` ${email.toUpperCase()} `))).toBe("proven");
    expect((await db.select().from(user).where(eq(user.email, email)))[0]!.emailVerified).toBe(true);
    expect(await asSystem(() => proveAddress(`nobody-${run}@example.test`))).toBe("unknown");
  });

  it("the upgrade marks password-only accounts unproven, and leaves directory and provider accounts", async () => {
    const { db, user, account, ownUser, sql, eq } = await database();
    const made = async (tag: string) => {
      const id = `${tag}-${run}`;
      await db.insert(user).values({ id, name: tag, email: `${tag}-old-${run}@example.test`, emailVerified: true });
      await db.insert(account).values({ id: `${id}-password`, accountId: id, providerId: "credential", userId: id });
      return id;
    };
    const passwordOnly = await made("password");
    const provider = await made("provider");
    await db.insert(account).values({ id: `${provider}-sso`, accountId: "subject", providerId: "google", userId: provider });
    const directory = await made("directory");
    const [person] = await db.select().from(ownUser).where(eq(ownUser.email, listed));
    await db.update(ownUser).set({ authUserId: directory, ssoProvider: "LDAP" }).where(eq(ownUser.id, person!.id));

    const migration = readFileSync(new URL("../../server/drizzle/0004_deep_jackal.sql", import.meta.url), "utf8");
    await db.execute(sql.raw(migration.split("--> statement-breakpoint").at(-1)!));

    const proven = async (id: string) => (await db.select().from(user).where(eq(user.id, id)))[0]!.emailVerified;
    expect(await proven(passwordOnly)).toBe(false);
    expect(await proven(provider)).toBe(true);
    expect(await proven(directory)).toBe(true);
  });

  it("counts limits in the database: no extra token under concurrency, refill, reset and prune", async () => {
    const { tryConsume, resetLimit } = await import("../../server/lib/rate-limit.ts");
    const { db, rateLimitBucket, sql } = await database();
    const key = `key-${run}`;
    await db.delete(rateLimitBucket);
    const take = (times: number) => Promise.all(Array.from({ length: times }, () => tryConsume("login", key)));
    const age = (interval: string) => db.update(rateLimitBucket).set({ at: sql.raw(`at - interval '${interval}'`) });

    // login: 5 per 15 minutes and 20 per day.
    expect((await take(12)).filter(Boolean)).toHaveLength(5);
    expect(await db.select().from(rateLimitBucket)).toHaveLength(1);
    // A third of the short window back is one token and a bit; a refused try takes nothing.
    await age("4 minutes");
    expect(await take(1)).toEqual([true]);
    expect(await take(1)).toEqual([false]);

    await resetLimit("login", key);
    expect((await take(6)).filter(Boolean)).toHaveLength(5);

    const { default: prune } = await import("../../server/jobs/rate-limit-prune.job.ts");
    await asSystem(() => prune.handler());
    expect(await db.select().from(rateLimitBucket)).toHaveLength(1);
    await age("2 days");
    await asSystem(() => prune.handler());
    expect(await db.select().from(rateLimitBucket)).toHaveLength(0);

    // Health and images answer without the database.
    expect(await tryConsume("publicRead", key)).toBe(true);
    expect(await db.select().from(rateLimitBucket)).toHaveLength(0);
  });
});
