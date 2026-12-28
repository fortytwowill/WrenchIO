/** The Costs and Times export of a company with many work orders. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startServer, TEST_DATABASE_URL, type TestServer } from "./support.ts";

describe.skipIf(!TEST_DATABASE_URL)("costs and times export", () => {
  let server: TestServer;
  beforeAll(async () => {
    server = await startServer();
  }, 130_000);
  afterAll(async () => {
    await server?.stop();
  });

  it("lists each order's costs, then its times, without holding up other requests", async () => {
    const { client, user } = await server.signUp("export");
    const ids = [];
    for (const title of ["First", "Second"]) ids.push((await client.post<{ id: number }>("/work-orders", { title })).body.id);
    for (const [order, description] of [[1, "late"], [0, "a"], [0, "b"]] as const) {
      expect((await client.post("/additional-costs", { workOrder: { id: ids[order] }, cost: 5, description })).status).toBe(200);
    }
    for (const id of ids) {
      expect((await client.post("/labors", { workOrder: { id }, startedAt: "2030-01-01T00:00:00Z", duration: 3600, hourlyRate: 10, assignedTo: { id: user.id } })).status).toBe(200);
    }
    // Dynamic: server modules read the environment that startServer() sets. The route only stores what this returns.
    const { exportCsv } = await import("../../server/services/csv-export.ts");
    const { loadActor, runAs } = await import("../../server/lib/context.ts");
    const { asSystem } = await import("../../server/db/scope.ts");
    const me = (await asSystem(() => loadActor(user.id)))!;
    const lines = async () => (await runAs(me, () => exportCsv("costs-times"))).content.trim().split("\r\n").slice(1);
    expect((await lines()).map((l) => l.split(",").slice(1, 7).toSpliced(1, 4).join())).toEqual(["First,Cost", "First,Cost", "First,Time", "Second,Cost", "Second,Time"]);

    const { systemDb: db, workOrder, additionalCost } = await import("../../server/db/index.ts");
    const { eq } = await import("drizzle-orm");
    const [order] = await db.select().from(workOrder).where(eq(workOrder.id, ids[1]!));
    const [cost] = await db.select().from(additionalCost).where(eq(additionalCost.workOrderId, ids[1]!));
    for (let made = 0; made < 30_000; made += 500) {
      await db.insert(workOrder).values(Array(500).fill({ ...order!, id: undefined }));
      await db.insert(additionalCost).values(Array(500).fill({ ...cost!, id: undefined }));
    }

    let longest = 0;
    let last = performance.now();
    const beat = () => {
      const now = performance.now();
      longest = Math.max(longest, now - last);
      last = now;
    };
    const timer = setInterval(beat, 5);
    const exported = await lines();
    // The work ends in one go, before the timer gets a turn.
    beat();
    clearInterval(timer);
    expect(exported).toHaveLength(30_005);
    expect(longest).toBeLessThan(700);
  }, 90_000);
});
