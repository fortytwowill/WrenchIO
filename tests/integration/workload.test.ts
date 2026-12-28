/** The workload overview: what it shows, and that a long range costs one date conversion for each order. */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { startServer, TEST_DATABASE_URL, type TestServer } from "./support.ts";

type Day = { date: string; teamAllocatedMinutes: number; users: { userId: number; capacityMinutes: number; allocatedMinutes: number; workOrders: { title: string }[] }[] };

describe.skipIf(!TEST_DATABASE_URL)("workload overview", () => {
  let server: TestServer;
  beforeAll(async () => {
    server = await startServer();
  }, 120_000);
  afterAll(async () => {
    await server?.stop();
  });

  it("puts each order on its company-local day, whatever the length of the range", async () => {
    const { client: admin, user } = await server.signUp("planner");
    // Dynamic: server modules read the environment that startServer() sets.
    const { systemDb: db, workOrder, generalPreferences, companySettings } = await import("../../server/db/index.ts");
    const { eq } = await import("drizzle-orm");
    const [mine] = await db.select().from(companySettings).where(eq(companySettings.id, user.companySettingsId));
    await db.update(generalPreferences).set({ timeZone: "America/Toronto" }).where(eq(generalPreferences.id, mine!.generalPreferencesId!));

    const order = (title: string, estimatedStartDate: Date) => ({
      title, estimatedStartDate, estimatedDuration: 1, status: 0, companyId: user.companyId, primaryUserId: user.id, createdBy: user.id, archived: false, isDemo: false, requiredSignature: false,
    });
    await db.insert(workOrder).values([
      // Still the evening of 1 March in Toronto.
      order("late", new Date("2030-03-02T03:00:00Z")),
      ...Array.from({ length: 200 }, (_, i) => order(`job ${i}`, new Date(Date.UTC(2030, 5, 1 + (i % 20), 15)))),
    ]);

    const day = (dayOfWeek: string) => ({ dayOfWeek, availabilityMinutes: 480, enabled: true });
    const shift = await admin.patch(`/shift-configurations/user/${user.id}`, {
      enabled: true,
      days: ["MONDAY", "TUESDAY"].map(day),
      exceptions: [
        { exceptionDate: "2030-06-03", availabilityMinutes: 60, enabled: true },
        { exceptionDate: "2030-06-04", availabilityMinutes: 60, enabled: false },
      ],
    });
    expect(shift.status).toBe(200);

    const conversions = vi.spyOn(Intl.DateTimeFormat.prototype, "formatToParts");
    const reply = await admin.get<{ days: Day[]; teamAllocatedMinutes: number }>("/workload/overview?startDate=2030-01-01&endDate=2030-12-31");
    const converted = conversions.mock.calls.length;
    conversions.mockRestore();

    expect(reply.status).toBe(200);
    expect(reply.body.days).toHaveLength(365);
    const on = (date: string) => reply.body.days.find((d) => d.date === date)!.users[0]!;
    expect(on("2030-03-01")).toMatchObject({ allocatedMinutes: 60, workOrders: [{ title: "late" }] });
    expect(on("2030-03-02").workOrders).toEqual([]);
    expect(on("2030-06-01").workOrders).toHaveLength(10);
    expect(reply.body.teamAllocatedMinutes).toBe(201 * 60);
    // Monday and Tuesday with an exception, the next Monday without one, a day off.
    expect(["2030-06-03", "2030-06-04", "2030-06-10", "2030-06-12"].map((date) => on(date).capacityMinutes)).toEqual([60, 0, 480, 0]);
    // 201 orders on 365 days were 73,365 conversions.
    expect(converted).toBeLessThan(500);
  });
});
