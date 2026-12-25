/** The work order lifecycle, ported from the Java integration and service tests. */
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { asSystem } from "../../server/db/scope.ts";
import type { ReportConfig } from "../../server/services/work-order-report.ts";
import { type Client, startServer, TEST_DATABASE_URL, type TestServer } from "./support.ts";

const DAY = 86_400_000;
type Row = Record<string, any>;

describe.skipIf(!TEST_DATABASE_URL)("work orders", () => {
  let server: TestServer;
  let admin: Client;
  let me: { id: number; companyId: number; companySettingsId: number };
  let data: typeof import("../../server/db/index.ts");

  beforeAll(async () => {
    server = await startServer();
    ({ client: admin, user: me } = await server.signUp("orders"));
    data = await import("../../server/db/index.ts");
  }, 90_000);
  afterAll(async () => await server?.stop());

  const ok = async <T = Row>(reply: Promise<{ status: number; body: unknown }>): Promise<T> => {
    const { status, body } = await reply;
    expect({ status, body: status === 200 ? "" : body }).toEqual({ status: 200, body: "" });
    return body as T;
  };
  const create = (fields: Row = {}) => ok(admin.post("/work-orders", { title: "Fix pump", ...fields }));
  const read = (id: number) => ok(admin.get(`/work-orders/${id}`));
  const change = (id: number, status: string, extra: Row = {}) => admin.patch(`/work-orders/${id}/change-status`, { status, ...extra });
  const history = (id: number) => ok<Row[]>(admin.get(`/work-order-histories/work-order/${id}`));

  test("numbers work orders in sequence per company, without collisions", async () => {
    const made = await Promise.all(Array.from({ length: 5 }, () => create()));
    const numbers = made.map((w) => Number(/\d+$/.exec(w.customId)![0])).sort((a, b) => a - b);
    expect(numbers).toEqual(numbers.map((_, i) => numbers[0]! + i));
    const other = await server.signUp("numbering");
    const theirs = await ok(other.client.post("/work-orders", { title: "First" }));
    expect(Number(/\d+$/.exec(theirs.customId)![0])).toBe(1);
  });

  test("keeps what was created, records history and refuses bad input", async () => {
    const made = await create({ description: "Leaking", priority: "HIGH", estimatedDuration: 2.5, assignedTo: [{ id: me.id }] });
    expect(await read(made.id)).toMatchObject({ title: "Fix pump", priority: "HIGH", status: "OPEN", description: "Leaking", estimatedDuration: 2.5 });
    expect((await read(made.id)).assignedTo.map((u: Row) => u.id)).toEqual([me.id]);
    // As in Java, history lists changes, not the creation.
    expect(await history(made.id)).toEqual([]);
    await ok(change(made.id, "ON_HOLD"));
    expect(await history(made.id)).toHaveLength(1);
    expect((await admin.post("/work-orders", { title: "" })).status).toBe(400);
    expect((await admin.post("/work-orders", { title: "x", estimatedDuration: -1 })).status).toBe(406);

    const stranger = await server.signUp("stranger");
    expect([403, 404]).toContain((await stranger.client.get(`/work-orders/${made.id}`)).status);
    expect([403, 404]).toContain((await stranger.client.patch(`/work-orders/${made.id}/change-status`, { status: "COMPLETE" })).status);
    const foreign = await stranger.client.post("/work-orders", { title: "x", assignedTo: [{ id: me.id }] });
    expect(foreign.status).toBeGreaterThanOrEqual(400);
  });

  test("moves through statuses, stamping and clearing completion, and refuses a stale revision", async () => {
    const { id } = await create();
    for (const status of ["IN_PROGRESS", "ON_HOLD"]) {
      await ok(change(id, status));
      expect((await read(id)).status).toBe(status);
    }
    await ok(change(id, "COMPLETE", { feedback: "Done" }));
    const done = await read(id);
    expect(done).toMatchObject({ status: "COMPLETE", feedback: "Done" });
    expect(done.completedBy.id).toBe(me.id);
    expect(done.completedOn).toBeTruthy();
    await ok(change(id, "OPEN"));
    expect(await read(id)).toMatchObject({ status: "OPEN", completedOn: null, completedBy: null });
    expect((await change(id, "COMPLETE", { baseRevision: 0, activeTimerRuns: [] })).status).toBe(409);
    expect((await admin.patch(`/work-orders/${id}/change-status`, {})).status).toBe(406);
    expect((await history(id)).length).toBeGreaterThanOrEqual(4);
  });

  test("runs tasks and checklists, keeping values", async () => {
    const checklist = await ok(admin.post("/checklists", { name: "Monthly", taskBases: [{ label: "Oil", taskType: "SUBTASK" }, { label: "Pressure", taskType: "NUMBER" }] }));
    const { id } = await create();
    const bases = checklist.taskBases.map((b: Row) => ({ label: b.label, taskType: b.taskType }));
    const tasks = await ok<Row[]>(admin.patch(`/tasks/work-order/${id}`, bases));
    expect(tasks.map((t) => t.taskBase.label).sort()).toEqual(["Oil", "Pressure"]);
    const pressure = tasks.find((t) => t.taskBase.label === "Pressure")!;
    expect((await admin.patch(`/tasks/${pressure.id}`, { value: "not a number" })).status).toBeGreaterThanOrEqual(400);
    await ok(admin.patch(`/tasks/${pressure.id}`, { value: "4.5", notes: "ok" }));
    const after = await ok<Row[]>(admin.get(`/tasks/work-order/${id}`));
    expect(after.find((t) => t.id === pressure.id)).toMatchObject({ value: "4.5", notes: "ok" });
  });

  test("times labor, stops running timers on completion and totals costs", async () => {
    const { id } = await create();
    const running = await ok(admin.post(`/labors/work-order/${id}?start=true`));
    expect(running.status).toBe("RUNNING");
    await ok(change(id, "ON_HOLD"));
    expect((await ok<Row[]>(admin.get(`/labors/work-order/${id}`))).map((l) => l.status)).toEqual(["STOPPED"]);

    const manual = await ok(admin.post("/labors", { workOrder: { id }, startedAt: new Date(), duration: 3600, hourlyRate: 40 }));
    expect(manual).toMatchObject({ duration: 3600, hourlyRate: 40 });
    const edited = await ok(admin.patch(`/labors/${manual.id}`, { duration: 7200, hourlyRate: 40, startedAt: new Date(), version: manual.version }));
    expect(edited.duration).toBe(7200);
    expect((await admin.patch(`/labors/${manual.id}`, { duration: 1, version: manual.version })).status).toBe(409);
    await ok(admin.del(`/labors/${manual.id}`));
    expect(await ok<Row[]>(admin.get(`/labors/work-order/${id}`))).toHaveLength(1);

    const cost = await ok(admin.post("/additional-costs", { workOrder: { id }, cost: 125, description: "Seal" }));
    await ok(admin.patch(`/additional-costs/${cost.id}`, { cost: 130, description: "Seal" }));
    expect(await ok<Row[]>(admin.get(`/additional-costs/work-order/${id}`))).toMatchObject([{ cost: 130, description: "Seal" }]);
    await ok(admin.del(`/additional-costs/${cost.id}`));
    expect(await ok<Row[]>(admin.get(`/additional-costs/work-order/${id}`))).toEqual([]);
  });

  test("demands what the company requires before completion", async () => {
    const own = await server.signUp("closure");
    const { systemDb: db, companySettings, fieldConfiguration, generalPreferences } = data;
    const [settings] = await db.select().from(companySettings).where(eq(companySettings.id, own.user.companySettingsId));
    const rows = await db.select().from(fieldConfiguration).where(eq(fieldConfiguration.workOrderConfigurationId, settings!.workOrderConfigurationId!));
    const require = async (name: string) => {
      const row = rows.find((r) => r.fieldName === name)!;
      expect(row, name).toBeDefined();
      await ok(own.client.patch(`/field-configurations/${row.id}`, { fieldType: "REQUIRED" }));
    };
    const { id } = await ok(own.client.post("/work-orders", { title: "Strict", requiredSignature: true }));
    for (const name of ["completeTasks", "completeTime", "completeCost"]) await require(name);
    const [task] = await ok<Row[]>(own.client.patch(`/tasks/work-order/${id}`, [{ label: "Check", taskType: "TEXT" }]));
    await db.update(generalPreferences).set({ askFeedBackOnwoclosed: true }).where(eq(generalPreferences.id, settings!.generalPreferencesId!));

    const finish = (extra: Row) => own.client.patch<Row>(`/work-orders/${id}/change-status`, { status: "COMPLETE", ...extra });
    const signature = "data:image/png;base64,AAAA";
    const refused = async (extra: Row, about: RegExp) => {
      const reply = await finish(extra);
      expect(reply.status).toBe(400);
      expect(String(reply.body.message)).toMatch(about);
    };
    await refused({}, /signature/i);
    await refused({ signature }, /feedback/i);
    const full = { signature, feedback: "Fine" };
    await refused(full, /task/i);
    await ok(own.client.patch(`/tasks/${task!.id}`, { value: "Checked" }));
    await refused(full, /labor|time/i);
    await ok(own.client.post("/labors", { workOrder: { id }, startedAt: new Date(), duration: 60 }));
    await refused(full, /cost/i);
    await ok(own.client.post("/additional-costs", { workOrder: { id }, cost: 1 }));
    await ok(finish(full));
    expect((await own.client.get<Row>(`/work-orders/${id}`)).body).toMatchObject({ status: "COMPLETE", signature });
  });

  test("links related work orders once, in both directions", async () => {
    const a = await create({ title: "A" });
    const b = await create({ title: "B" });
    const link = { parent: { id: a.id }, child: { id: b.id }, relationType: "BLOCKS" };
    const made = await ok(admin.post("/relations", link));
    expect((await admin.post("/relations", link)).status).toBeGreaterThanOrEqual(400);
    expect((await admin.post("/relations", { ...link, child: { id: a.id } })).status).toBe(406);
    expect(await ok<Row[]>(admin.get(`/relations/work-order/${b.id}`))).toHaveLength(1);
    await ok(admin.del(`/relations/${made.id}`));
    expect(await ok<Row[]>(admin.get(`/relations/work-order/${a.id}`))).toEqual([]);
  });

  test("shows due work orders on the calendar and hides archived ones from searches", async () => {
    const due = new Date(Date.now() + 40 * DAY);
    const made = await create({ title: "Calendar", dueDate: due, estimatedStartDate: due });
    const events = await ok<Row[]>(admin.post("/work-orders/events", { start: new Date(due.getTime() - DAY), end: new Date(due.getTime() + DAY) }));
    expect(events.map((e) => e.event.id)).toEqual([made.id]);

    const search = async () => {
      const page = await ok(admin.post("/work-orders/search", { filterFields: [{ field: "title", operation: "cn", value: "Calendar" }, { field: "archived", operation: "eq", value: false }], pageSize: 10, pageNum: 0 }));
      return page.content.map((w: Row) => w.id);
    };
    expect(await search()).toEqual([made.id]);
    await ok(admin.patch(`/work-orders/${made.id}`, { title: "Calendar", archived: true }));
    expect((await read(made.id)).archived).toBe(true);
    expect(await search()).toEqual([]);
  });

  test("links only work orders of one company, under that company, for a super account", async () => {
    const child = await server.signUp("orders-child");
    const theirs = async (title: string) => (await ok(child.client.post("/work-orders", { title }))).id as number;
    const [first, second] = [await theirs("Child one"), await theirs("Child two")];
    const own = await create();
    await data.systemDb.insert(data.superAccountRelation).values({ superUserId: me.id, childUserId: child.user.id });
    expect((await admin.post("/relations", { parent: { id: own.id }, child: { id: first } , relationType: "BLOCKS" })).status).toBe(400);
    const link = await ok(admin.post("/relations", { parent: { id: first }, child: { id: second }, relationType: "BLOCKS" }));
    expect((await admin.patch(`/relations/${link.id}`, { parent: { id: first }, child: { id: own.id } })).status).toBe(400);
    // The link belongs to the child company, so its own people can remove it.
    await ok(child.client.del(`/relations/${link.id}`));
  });

  /** `me` supervising a new company, with a place of the supervising company to put on its records. */
  const supervised = async () => {
    const child = await server.signUp("supervised");
    await data.systemDb.insert(data.superAccountRelation).values({ superUserId: me.id, childUserId: child.user.id });
    const theirs = async (path: string, body: Row) => ok(child.client.post(path, body));
    const meter = await theirs("/meters", { name: "Hours", updateFrequency: 1, asset: { id: (await theirs("/assets", { name: "Press" })).id } });
    const site = await ok(admin.post("/locations", { name: `Head office ${child.user.id}` }));
    const comesFromAbove = { primaryUser: { id: me.id }, location: { id: site.id }, assignedTo: [{ id: me.id }] };
    return { child, meter, comesFromAbove };
  };
  const ofWorkOrder = async (client: typeof admin, id: number) => {
    // The child company reads it too.
    await ok(client.get(`/work-orders/${id}`));
    const [stored] = await data.systemDb.select().from(data.workOrder).where(eq(data.workOrder.id, id));
    const assigned = await data.systemDb.select().from(data.workOrderAssignedTo).where(eq(data.workOrderAssignedTo.workOrderId, id));
    return { companyId: stored!.companyId, primaryUserId: stored!.primaryUserId, locationId: stored!.locationId, assignedTo: assigned.map((a) => a.assignedToId) };
  };

  test("lets a child company approve a request that names its supervising company's person and place", async () => {
    const { child, comesFromAbove } = await supervised();
    const request = await ok(child.client.post("/requests", { title: "Door" }));
    await ok(admin.patch(`/requests/${request.id}`, { title: "Door", ...comesFromAbove }));
    const made = await ok(child.client.patch(`/requests/${request.id}/approve`, {}));
    expect(await ofWorkOrder(child.client, made.id)).toEqual({
      companyId: child.user.companyId, primaryUserId: me.id, locationId: comesFromAbove.location.id, assignedTo: [me.id],
    });
  });

  test("lets a child company's reading fire a trigger that names its supervising company's person and place", async () => {
    const { child, meter, comesFromAbove } = await supervised();
    await ok(admin.post("/work-order-meter-triggers", { name: "Service", title: "Service", triggerCondition: "MORE_THAN", value: 10, meter: { id: meter.id }, ...comesFromAbove }));
    await ok(child.client.post("/readings", { value: 11, meter: { id: meter.id } }));
    const [fired] = await data.systemDb.select({ id: data.workOrder.id }).from(data.workOrder).where(eq(data.workOrder.companyId, child.user.companyId));
    expect(await ofWorkOrder(child.client, fired!.id)).toEqual({
      companyId: child.user.companyId, primaryUserId: me.id, locationId: comesFromAbove.location.id, assignedTo: [me.id],
    });
  });

  test("does not call a supervising company's author a deleted user to the child company", async () => {
    const { child } = await supervised();
    const { id } = await ok(child.client.post("/work-orders", { title: "Boiler" }));
    await ok(admin.post("/comments", { workOrder: { id }, content: "Ordered the valve" }));
    // A child user cannot see the parent's person, who still exists.
    const [seen] = await ok<Row[]>(child.client.post(`/comments/search/${id}`));
    expect(seen).toMatchObject({ content: "Ordered the valve", user: null, authorDeleted: false });
    // Dynamic: these modules read the environment startServer() sets.
    const { loadActor, runAs } = await import("../../server/lib/context.ts");
    const { reportDefinition } = await import("../../server/services/work-order-report.ts");
    const { viewableWorkOrder } = await import("../../server/services/work-order-access.ts");
    const who = (await asSystem(() => loadActor(child.user.id)))!;
    const report = await runAs(who, async () => reportDefinition(await viewableWorkOrder(id), { comments: true } as ReportConfig));
    expect(JSON.stringify(report)).toContain("Ordered the valve");
    expect(JSON.stringify(report)).not.toContain("Deleted user");
  });

  test("deletes a work order without time, costs or parts, with everything else on it, keeping its revisions", async () => {
    const { id } = await create({ assignedTo: [{ id: me.id }] });
    const other = await create();
    await ok(admin.post("/relations", { parent: { id }, child: { id: other.id } }));
    await ok(admin.patch(`/tasks/work-order/${id}`, [{ label: "T", taskType: "SUBTASK" }]));
    await ok(admin.post("/comments", { workOrder: { id }, content: "note" }));
    await ok(admin.del(`/work-orders/${id}`));
    expect((await admin.get(`/work-orders/${id}`)).status).toBe(404);
    expect(await ok<Row[]>(admin.get(`/relations/work-order/${other.id}`))).toEqual([]);
    const { systemDb: db, workOrderAud } = data;
    if (workOrderAud) expect((await db.select().from(workOrderAud).where(eq(workOrderAud.id, id))).length).toBeGreaterThanOrEqual(2);
  });
});
