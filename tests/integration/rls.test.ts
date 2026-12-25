/** Row-level security on the real schema, as the server's login. */
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TEST_DATABASE_URL, type TestServer, startServer } from "./support.ts";

const denied = { cause: { code: "42501" } };

describe.skipIf(!TEST_DATABASE_URL)("row-level security", () => {
  let server: TestServer;
  let database: typeof import("../../server/db/index.ts");
  let scope: typeof import("../../server/db/scope.ts");
  let a: { companyId: number };
  let b: { companyId: number };
  let ownAsset: number;
  let otherFile: number;

  beforeAll(async () => {
    server = await startServer();
    // Dynamic: the modules read the environment startServer() sets.
    database = await import("../../server/db/index.ts");
    scope = await import("../../server/db/scope.ts");
    const first = await server.signUp("rls-a");
    const second = await server.signUp("rls-b");
    a = first.user;
    b = second.user;
    const { asset, file, systemDb } = database;
    const [made] = await systemDb.insert(asset).values({ name: "A pump", companyId: a.companyId, archived: false, isDemo: false }).returning({ id: asset.id });
    await systemDb.insert(asset).values({ name: "B pump", companyId: b.companyId, archived: false, isDemo: false });
    const [theirs] = await systemDb
      .insert(file)
      .values({ name: "b.txt", path: "b.txt", companyId: b.companyId, hidden: false })
      .returning({ id: file.id });
    ownAsset = made!.id;
    otherFile = theirs!.id;
  });
  afterAll(async () => {
    await server?.stop();
  });

  const asA = <T>(run: () => PromiseLike<T>) => scope.asCompanies([a.companyId], run);

  it("refuses a query that has no scope", async () => {
    await expect(database.db.select().from(database.asset)).rejects.toMatchObject(denied);
  });

  it("shows an unfiltered select one company's rows", async () => {
    const rows = await asA(() => database.db.select({ companyId: database.asset.companyId }).from(database.asset));
    expect(rows).toEqual([{ companyId: a.companyId }]);
  });

  it("refuses writing another company's row, or linking to it", async () => {
    await expect(asA(() => database.db.insert(database.asset).values({ name: "Forged", companyId: b.companyId, archived: false, isDemo: false }))).rejects.toMatchObject(denied);
    await expect(
      asA(() => database.db.insert(database.tAssetFileAssociations).values({ idAsset: ownAsset, idFile: otherFile })),
    ).rejects.toMatchObject(denied);
  });

  it("refuses a direct reference outside the writing scope", async () => {
    const { asset, location, systemDb, db } = database;
    const [theirs] = await systemDb.insert(location).values({ name: "B yard", companyId: b.companyId, isDemo: false, hidden: false, archived: false }).returning({ id: location.id });
    const [theirAsset] = await systemDb.select({ id: asset.id }).from(asset).where(sql`company_id = ${b.companyId}`);
    const mine = { name: "Placed", companyId: a.companyId, archived: false, isDemo: false };
    await expect(asA(() => db.insert(asset).values({ ...mine, locationId: theirs!.id }))).rejects.toMatchObject(denied);
    await expect(asA(() => db.update(asset).set({ parentAssetId: theirAsset!.id }).where(sql`id = ${ownAsset}`))).rejects.toMatchObject(denied);
    // A parent company's scope holds both.
    await scope.asCompanies([a.companyId, b.companyId], () => db.update(asset).set({ parentAssetId: theirAsset!.id }).where(sql`id = ${ownAsset}`));
    // The stored value of an old row does not stop other changes to it.
    await expect(asA(() => db.update(asset).set({ name: "Renamed", parentAssetId: theirAsset!.id }).where(sql`id = ${ownAsset}`).returning({ id: asset.id }))).resolves.toHaveLength(1);
    await systemDb.update(asset).set({ parentAssetId: null }).where(sql`id = ${ownAsset}`);
  });

  it("lets a company read the default roles and change none", async () => {
    const found = await asA(() => database.db.execute(sql`select id from role where company_settings_id is null limit 1`));
    expect(found).toHaveLength(1);
    const changed = await asA(() => database.db.execute(sql`update role set name = 'mine' where company_settings_id is null returning id`));
    expect(changed).toHaveLength(0);
  });

  it("keeps work order history unchangeable", async () => {
    await expect(asA(() => database.db.execute(sql`update work_order_aud set id = id`))).rejects.toMatchObject(denied);
  });

  it("enables row-level security everywhere and runs as an ordinary login", async () => {
    const [unprotected] = await database.systemDb.execute<{ count: number }>(
      sql`select count(*)::int as count from pg_class c join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`,
    );
    expect(unprotected!.count).toBe(0);
    await expect(database.assertRuntimeRole()).resolves.toBeUndefined();
  });
});
