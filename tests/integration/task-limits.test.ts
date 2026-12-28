/** Task lists are bounded wherever they are sent, and are matched to the saved ones by definition. */
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { type Client, startServer, TEST_DATABASE_URL, type TestServer } from "./support.ts";

type Row = Record<string, unknown>;

describe.skipIf(!TEST_DATABASE_URL)("task limits", () => {
  let server: TestServer;
  let admin: Client;
  let workOrder: number;
  let plan: number;

  const planBody = { name: "Plan", title: "Plan", frequency: 1, recurrenceType: "DAILY", recurrenceBasedOn: "SCHEDULED_DATE" };
  const make = async (path: string, body: Row) => {
    const reply = await admin.post<{ id: number }>(path, body);
    expect(reply.status, JSON.stringify(reply.body)).toBe(200);
    return reply.body.id;
  };

  beforeAll(async () => {
    server = await startServer();
    ({ client: admin } = await server.signUp("task-limits"));
    workOrder = await make("/work-orders", { title: "Order" });
    plan = await make("/preventive-maintenances", planBody);
  }, 90_000);
  afterAll(async () => await server?.stop());

  const tooMany: [string, Row[]][] = [
    ["tasks", Array.from({ length: 501 }, (_, i) => ({ label: `${i}` }))],
    ["options", [1, 2].map((n) => ({ label: `${n}`, taskType: "MULTIPLE", options: Array.from({ length: 2501 }, (_, i) => `${i}`) }))],
  ];

  test.each(tooMany)("refuses a list with too many %s on every route that takes one", async (_, tasks) => {
    const replies = [
      await admin.patch(`/tasks/work-order/${workOrder}`, tasks),
      await admin.patch(`/tasks/preventive-maintenance/${plan}`, tasks),
      await admin.post("/work-orders", { title: "Order", tasks }),
      await admin.post("/preventive-maintenances", { ...planBody, tasks }),
      await admin.post("/checklists", { name: "List", taskBases: tasks }),
    ];
    expect(replies.map((r) => r.status)).toEqual([400, 400, 400, 400, 400]);
  });

  test("keeps the tasks whose definition is unchanged, repeated ones included", async () => {
    const save = async (tasks: Row[]) => {
      const reply = await admin.patch<{ id: number; taskBase: { label: string; options: { label: string }[] } }[]>(`/tasks/work-order/${workOrder}`, tasks);
      expect(reply.status).toBe(200);
      return reply.body;
    };
    const same = { label: "Same", taskType: "SUBTASK" };
    const choice = { label: "Pick", taskType: "MULTIPLE", options: ["b", "a"] };
    const [first, second, picked] = await save([same, same, choice]);
    const after = await save([{ ...choice, options: ["a", "b"] }, same, same, same]);
    expect(after.slice(0, 3).map((t) => t.id)).toEqual([picked!.id, first!.id, second!.id]);
    expect([first!.id, second!.id]).not.toContain(after[3]!.id);
    expect(after[0]!.taskBase.options.map((o) => o.label)).toEqual(["b", "a"]);
    const [changed] = await save([{ ...choice, options: ["a", "c"] }]);
    expect(changed!.id).not.toBe(picked!.id);
  });
});
