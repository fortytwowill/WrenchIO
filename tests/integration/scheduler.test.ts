/** Scheduler guarantees against a real database. */
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { startServer, TEST_DATABASE_URL, type TestServer } from "./support.ts";
import { asSystem } from "../../server/db/scope.ts";

const DAY = 86_400_000;

describe.skipIf(!TEST_DATABASE_URL)("scheduler", () => {
  let server: TestServer;
  let companyId: number;
  // Loaded after the server has set the environment they read.
  let data: typeof import("../../server/db/index.ts");
  let schedules: typeof import("../../server/services/schedules.ts");
  beforeAll(async () => {
    server = await startServer();
    companyId = (await server.signUp("scheduler")).user.companyId;
    data = await import("../../server/db/index.ts");
    schedules = await import("../../server/services/schedules.ts");
  }, 90_000);
  afterAll(async () => await server?.stop());

  /** A daily maintenance that started three days ago. */
  async function maintenance(armed: boolean) {
    const { systemDb: db, preventiveMaintenance, schedule, workOrder } = data;
    const [pm] = await db
      .insert(preventiveMaintenance)
      .values({ companyId, title: "Scheduler test", name: "Scheduler test", estimatedDuration: 1, priority: 0, requiredSignature: false, isDemo: false })
      .returning();
    const [plan] = await db
      .insert(schedule)
      .values({
        preventiveMaintenanceId: pm!.id,
        disabled: false,
        startsOn: new Date(Date.now() - 3 * DAY),
        frequency: 1,
        recurrenceType: "DAILY",
        recurrenceBasedOn: "SCHEDULED_DATE",
        isDemo: false,
        createdAt: new Date(Date.now() - 3 * DAY),
      })
      .returning();
    await db.update(preventiveMaintenance).set({ scheduleId: plan!.id }).where(eq(preventiveMaintenance.id, pm!.id));
    if (armed) await asSystem(() => schedules.armSchedule(plan!.id));
    const orders = () => db.select().from(workOrder).where(eq(workOrder.parentPreventiveMaintenanceId, pm!.id));
    return { scheduleId: plan!.id, orders };
  }

  test("a due schedule creates one work order, however often and concurrently the job runs", async () => {
    const { scheduleId, orders } = await maintenance(true);
    await Promise.all([asSystem(() => schedules.runSchedules([scheduleId])), asSystem(() => schedules.runSchedules([scheduleId]))]);
    expect(await orders()).toHaveLength(1);
    await asSystem(() => schedules.runSchedules([scheduleId]));
    expect(await orders()).toHaveLength(1);
  });

  test("an upgraded schedule does not repeat runs from before the upgrade", async () => {
    const { scheduleId, orders } = await maintenance(false);
    await asSystem(() => schedules.runSchedules([scheduleId]));
    expect(await orders()).toHaveLength(0);
    // The next day's run happens, once, even after the server was down for two days.
    await asSystem(() => schedules.runSchedules([scheduleId], new Date(Date.now() + 3 * DAY)));
    expect(await orders()).toHaveLength(1);
  });
});
