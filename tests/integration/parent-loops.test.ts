/** Assets and locations never become their own ancestor, and a loop stored earlier blocks nothing. */
import { eq } from "drizzle-orm";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { type Client, startServer, TEST_DATABASE_URL, type TestServer } from "./support.ts";

describe.skipIf(!TEST_DATABASE_URL)("parent loops", () => {
  let server: TestServer;
  let client: Client;
  let owner: postgres.Sql;
  let data: typeof import("../../server/db/index.ts");

  beforeAll(async () => {
    server = await startServer();
    // Dynamic: server modules read the environment that startServer() sets.
    data = await import("../../server/db/index.ts");
    client = (await server.signUp("loops")).client;
    owner = postgres(process.env.MIGRATION_DATABASE_URL!, { max: 1, onnotice: () => {} });
  }, 60_000);
  afterAll(async () => {
    await owner?.end();
    await server?.stop();
  });

  const make = async (path: string, body: object) => {
    const reply = await client.post<{ id: number }>(path, body);
    expect(reply.status, JSON.stringify(reply.body)).toBe(200);
    return reply.body.id;
  };
  const makeAsset = (parent?: number) => make("/assets", { name: "Pump", parentAsset: parent ? { id: parent } : null });

  /** Two assets that are each other's parent, as the race could store before the triggers took a lock. */
  const storedLoop = async () => {
    const a = await makeAsset();
    const b = await makeAsset(a);
    await owner.begin(async (tx) => {
      await tx`ALTER TABLE asset DISABLE TRIGGER asset_no_cycle`;
      await tx`UPDATE asset SET parent_asset_id = ${b} WHERE id = ${a}`;
      await tx`ALTER TABLE asset ENABLE TRIGGER asset_no_cycle`;
    });
    return [a, b] as const;
  };

  test.each(["asset", "location"] as const)("two %s moves at the same moment do not close a loop", async (kind) => {
    const isAsset = kind === "asset";
    const create = () => (isAsset ? makeAsset() : make("/locations", { name: "Site", address: "1 Main St" }));
    const [a, b] = [await create(), await create()];
    const second = await data.systemDb.transaction(async (tx) => {
      if (isAsset) await tx.update(data.asset).set({ parentAssetId: b }).where(eq(data.asset.id, a));
      else await tx.update(data.location).set({ parentLocationId: b }).where(eq(data.location.id, a));
      let settled = false;
      const reply = client
        .patch(isAsset ? `/assets/${b}` : `/locations/${b}`, isAsset ? { parentAsset: { id: a } } : { parentLocation: { id: a } })
        .finally(() => (settled = true));
      // Commit once the other move has been answered or waits for this one.
      while (!settled && !(await server.lockWaits()));
      return { reply };
    });
    expect((await second.reply).status).toBe(406);
  });

  test.each(["asset", "location"] as const)("a bulk move and an edit or import of the same %s wait for each other", async (kind) => {
    const isAsset = kind === "asset";
    const table = isAsset ? data.asset : data.location;
    const path = isAsset ? "/assets" : "/locations";
    const create = (name: string) => make(path, isAsset ? { name } : { name, address: "1 Main St" });
    const [parent, moved, first, second] = [await create("Parent"), await create("Moved"), await create("First"), await create("Second")];
    const place = (id: number) => (isAsset ? { parentAssetId: id } : { parentLocationId: id }) as never;
    const cells = isAsset ? { parentAssetName: "Parent" } : { address: "1 Main St", parentLocationName: "Parent" };
    const requests = [
      () => client.patch(`${path}/${first}`, isAsset ? { parentAsset: { id: parent } } : { parentLocation: { id: parent } }),
      () => client.post(`/import${path}`, [{ id: first, name: "First", address: "1 Main St" }, { id: second, name: "Second", ...cells }]),
    ];
    for (const request of requests) {
      await owner`UPDATE ${owner(kind)} SET ${owner(isAsset ? "parent_asset_id" : "parent_location_id")} = NULL WHERE id IN (${moved}, ${first}, ${second})`;
      const { reply } = await data.systemDb.transaction(async (tx) => {
        await tx.update(table).set(place(parent)).where(eq(table.id, moved));
        let settled = false;
        const reply = request().finally(() => (settled = true));
        while (!settled && !(await server.lockWaits()));
        // The row the request is about to change, or has changed already.
        await tx.update(table).set({ name: "First" }).where(eq(table.id, first));
        return { reply };
      });
      expect((await reply).status).toBe(200);
    }
  });

  test("an asset in a stored loop can go down and up again", async () => {
    const [a, b] = await storedLoop();
    for (const status of ["DOWN", "OPERATIONAL"]) {
      expect((await client.patch(`/assets/${a}`, { status })).status).toBe(200);
      expect((await client.get(`/assets/${b}`)).body.status).toBe(status);
    }
  });

  test("a stored loop can be opened again, and an asset can be added below it", async () => {
    const [a] = await storedLoop();
    await makeAsset(a);
    expect((await client.patch(`/assets/${a}`, { parentAsset: null })).status).toBe(200);
  });

  test("a stored loop can be deleted", async () => {
    const [a, b] = await storedLoop();
    expect((await client.del(`/assets/${a}`)).status).toBe(200);
    expect((await client.get(`/assets/${b}`)).status).toBe(404);
  });
});
