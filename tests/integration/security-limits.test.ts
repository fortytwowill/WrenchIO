/**
 * The last of the "Known limits" in SECURITY.md: vendor and customer pick lists, public sign-up beside
 * single sign-on, accounts from before addresses were proven, and rate limits shared between processes.
 */
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Client, PASSWORD, startServer, TEST_DATABASE_URL, type TestServer } from "./support.ts";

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
      INVITATION_VIA_EMAIL: "false",
      ALLOWED_ORGANIZATION_ADMINS: listed,
    });
  });
  afterAll(async () => {
    await server?.stop();
  });

  /** Dynamic: server modules read the environment that startServer() sets. */
  const database = async () => ({ ...(await import("../../server/db/index.ts")), ...(await import("drizzle-orm")) });

  it("with single sign-on and no confirmation mail, only a listed address can sign up", async () => {
    const company = { password: PASSWORD, firstName: "Some", lastName: "One", companyName: "Co" };
    const stranger = await server.client().post("/auth/signup", { ...company, email: `stranger-${run}@example.test` });
    expect(stranger.status).toBe(406);
    boss = server.client();
    expect((await boss.post("/auth/signup", { ...company, email: listed })).status).toBe(200);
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
    await prune.handler();
    expect(await db.select().from(rateLimitBucket)).toHaveLength(1);
    await age("2 days");
    await prune.handler();
    expect(await db.select().from(rateLimitBucket)).toHaveLength(0);

    // Health and images answer without the database.
    expect(await tryConsume("publicRead", key)).toBe(true);
    expect(await db.select().from(rateLimitBucket)).toHaveLength(0);
  });
});
