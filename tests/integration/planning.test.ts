/** Preventive maintenance, requests, the request portal, workflows and meter triggers. */
import { connect } from "node:net";
import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { type Client, startServer, TEST_DATABASE_URL, type TestServer } from "./support.ts";
import { asSystem } from "../../server/db/scope.ts";

const DAY = 86_400_000;
type Row = Record<string, any>;
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpEqQAAAABJRU5ErkJggg==", "base64");

describe.skipIf(!TEST_DATABASE_URL)("planning", () => {
  let server: TestServer;
  let admin: Client;
  let me: { id: number; companyId: number };
  let data: typeof import("../../server/db/index.ts");
  let schedules: typeof import("../../server/services/schedules.ts");

  beforeAll(async () => {
    server = await startServer();
    ({ client: admin, user: me } = await server.signUp("planning"));
    data = await import("../../server/db/index.ts");
    schedules = await import("../../server/services/schedules.ts");
  }, 90_000);
  afterAll(async () => await server?.stop());

  const ok = async <T = Row>(reply: Promise<{ status: number; body: unknown }>): Promise<T> => {
    const { status, body } = await reply;
    expect({ status, body: status === 200 ? "" : body }).toEqual({ status: 200, body: "" });
    return body as T;
  };
  const workOrder = (id: number, as = admin) => ok(as.get(`/work-orders/${id}`));
  const company = async (label: string) => (await server.signUp(label)).client;

  test("the calendar shows the runs of the days asked for, whatever a schedule's duration and delay", async () => {
    const planner = await company("pm-calendar");
    const plan = { title: "Daily", name: "Daily", frequency: 1, recurrenceType: "DAILY", recurrenceBasedOn: "SCHEDULED_DATE", startsOn: new Date(Date.now() - 60_000) };
    const make = (more: Row) => ok(planner.post("/preventive-maintenances", { ...plan, ...more }));
    const daily = await make({ estimatedDuration: 48, dueDateDelay: 4 });
    // A century of work, then more hours and days than a date can hold.
    await make({ estimatedDuration: 876_000 });
    const start = new Date(Date.now() + 100 * DAY);
    const end = new Date(start.getTime() + 7 * DAY);
    const shown = async () => ok<Row[]>(planner.post("/work-orders/events", { start, end }));
    const events = await shown();
    // Of the short job, seven that begin in the week and the two that began before it and are due in it.
    const short = events.filter((e) => e.event.id === daily.id);
    expect(short.length).toBeGreaterThanOrEqual(8);
    expect(short.length).toBeLessThanOrEqual(10);
    // The century-long one begins a run every day until the week ends.
    expect(events.length - short.length).toBeGreaterThanOrEqual(105);
    expect(events.length - short.length).toBeLessThanOrEqual(108);
    for (const event of events) {
      expect(new Date(event.date).getTime()).toBeLessThanOrEqual(end.getTime());
      expect(new Date(event.endDate).getTime()).toBeGreaterThanOrEqual(start.getTime());
    }
    await make({ estimatedDuration: 1e12 });
    await make({ dueDateDelay: 2_000_000_000, startsOn: new Date(Date.now() + DAY) });
    // As many hours as the delay has days: each run would begin when it fires, and be due after the last date.
    await make({ estimatedDuration: 24 * 2_000_000_000, dueDateDelay: 2_000_000_000, startsOn: new Date(Date.now() + DAY) });
    expect(await shown()).toHaveLength(events.length);
  });

  test("one calendar request returns a bounded number of runs, and says when it left some out", async () => {
    const planner = await company("pm-calendar-many");
    const row = { name: "Daily", title: "Daily", frequency: 1, recurrenceType: "DAILY", recurrenceBasedOn: "SCHEDULED_DATE", startsOn: new Date(Date.now() + DAY).toISOString().slice(0, 10) };
    await ok(planner.post("/import/preventive-maintenances", Array.from({ length: 25 }, () => row)));
    const shown = (end: Date) => planner.post<Row[]>("/work-orders/events", { start: new Date(), end });
    const cut = await shown(new Date("9999-01-01"));
    expect(cut.body).toHaveLength(20_000);
    expect(cut.headers.get("x-events-truncated")).toBe("true");
    const whole = await shown(new Date(Date.now() + 7 * DAY));
    expect(whole.body.length).toBeGreaterThanOrEqual(25 * 5);
    expect(whole.headers.has("x-events-truncated")).toBe(false);
  });

  test("one calendar request returns a bounded number of work orders, and says when it left some out", async () => {
    const planner = await company("calendar-orders");
    const { id } = await ok(planner.post("/work-orders", { title: "Rounds", dueDate: new Date(Date.now() + 2 * DAY) }));
    const shown = () => planner.post<Row[]>("/work-orders/events", { start: new Date(), end: new Date(Date.now() + 7 * DAY) });
    const copies = (count: number) =>
      data.systemDb.execute(sql`INSERT INTO work_order (created_at, updated_at, due_date, estimated_duration, required_signature, title, archived, status, priority, company_id, is_demo)
        SELECT created_at, updated_at, due_date, estimated_duration, required_signature, title, archived, status, priority, company_id, is_demo FROM work_order, generate_series(1, ${count}::int) WHERE id = ${id}`);
    await copies(19_999);
    const whole = await shown();
    expect(whole.body).toHaveLength(20_000);
    expect(whole.headers.has("x-events-truncated")).toBe(false);
    await copies(1);
    const cut = await shown();
    expect(cut.body).toHaveLength(20_000);
    expect(cut.headers.get("x-events-truncated")).toBe("true");
  }, 60_000);

  test("a maintenance creates its work order with the planned content, numbers itself and can be run by hand", async () => {
    const body = { title: "Grease bearings", name: "Greasing", frequency: 1, recurrenceType: "DAILY", recurrenceBasedOn: "SCHEDULED_DATE", priority: "MEDIUM", estimatedDuration: 2, dueDateDelay: 3, assignedTo: [{ id: me.id }] };
    const later = await ok(admin.post("/preventive-maintenances", { ...body, startsOn: new Date(Date.now() + 30 * DAY) }));
    expect(await ok<Row[]>(admin.get(`/preventive-maintenances/${later.id}/recent-work-orders`))).toEqual([]);

    const now = await ok(admin.post("/preventive-maintenances", { ...body, startsOn: new Date(Date.now() - 60_000) }));
    expect(Number(/\d+$/.exec(now.customId)![0])).toBe(Number(/\d+$/.exec(later.customId)![0]) + 1);
    const [made] = await ok<Row[]>(admin.get(`/preventive-maintenances/${now.id}/recent-work-orders`));
    const order = await workOrder(made!.id);
    expect(order).toMatchObject({ title: "Grease bearings", priority: "MEDIUM", estimatedDuration: 2 });
    expect(order.assignedTo.map((u: Row) => u.id)).toEqual([me.id]);
    expect(new Date(order.dueDate).getTime()).toBeGreaterThan(Date.now() + 2 * DAY);

    await ok(admin.patch(`/tasks/preventive-maintenance/${now.id}`, [{ label: "Purge old grease", taskType: "SUBTASK" }]));
    const manual = await ok(admin.post(`/preventive-maintenances/${now.id}/trigger-work-order`));
    expect((await ok<Row[]>(admin.get(`/tasks/work-order/${manual.id}`))).map((t) => t.taskBase.label)).toEqual(["Purge old grease"]);

    expect((await admin.post("/preventive-maintenances", { ...body, frequency: 0 })).status).toBe(406);
    expect((await admin.post("/preventive-maintenances", { ...body, recurrenceType: "WEEKLY", daysOfWeek: [] })).status).toBe(400);
    const stranger = await company("pm-stranger");
    expect([403, 404]).toContain((await stranger.get(`/preventive-maintenances/${now.id}`)).status);
    expect([403, 404]).toContain((await stranger.post(`/preventive-maintenances/${now.id}/trigger-work-order`)).status);

    await ok(admin.del(`/preventive-maintenances/${now.id}`));
    expect((await admin.get(`/preventive-maintenances/${now.id}`)).status).toBe(404);
    expect((await workOrder(made!.id)).title).toBe("Grease bearings");
  });

  test("an edited schedule runs on its new terms", async () => {
    const pm = await ok(admin.post("/preventive-maintenances", { title: "Inspect", name: "Inspect", frequency: 1, recurrenceType: "DAILY", recurrenceBasedOn: "SCHEDULED_DATE", startsOn: new Date(Date.now() + 2 * DAY) }));
    const scheduleId = pm.schedule.id;
    const orders = () => data.systemDb.select().from(data.workOrder).where(eq(data.workOrder.parentPreventiveMaintenanceId, pm.id));
    const plan = { frequency: 1, recurrenceType: "DAILY", recurrenceBasedOn: "SCHEDULED_DATE", startsOn: pm.schedule.startsOn };
    await ok(admin.patch(`/schedules/${scheduleId}`, { ...plan, endsOn: new Date(Date.now() + DAY) }));
    await asSystem(() => schedules.runSchedules([scheduleId], new Date(Date.now() + 3 * DAY)));
    expect(await orders()).toHaveLength(0);
    await ok(admin.patch(`/schedules/${scheduleId}`, { ...plan, endsOn: null }));
    await asSystem(() => schedules.runSchedules([scheduleId], new Date(Date.now() + 3 * DAY)));
    expect(await orders()).toHaveLength(1);
  });

  test("a request is approved into one work order that carries its content", async () => {
    const asset = await ok(admin.post("/assets", { name: "Compressor" }));
    const made = await ok(admin.post("/requests", { title: "Noise", description: "Rattles", priority: "HIGH", asset: { id: asset.id }, assignedTo: [{ id: me.id }] }));
    const second = await ok(admin.post("/requests", { title: "Another" }));
    expect(Number(/\d+$/.exec(second.customId)![0])).toBe(Number(/\d+$/.exec(made.customId)![0]) + 1);
    const pending = async () => Number((await ok(admin.get("/requests/pending"))).message);
    const before = await pending();

    await ok(admin.patch(`/requests/${made.id}`, { title: "Loud noise", description: "Rattles", priority: "HIGH", asset: { id: asset.id }, assignedTo: [{ id: me.id }] }));
    const stranger = await company("request-stranger");
    expect((await stranger.patch(`/requests/${made.id}/approve`, {})).status).toBe(404);

    const both = await Promise.all([1, 2].map(() => admin.patch(`/requests/${made.id}/approve`, {})));
    expect(both.map((r) => r.status).sort()).toEqual([200, 406]);
    const order = both.find((r) => r.status === 200)!.body as Row;
    expect(order).toMatchObject({ title: "Loud noise", description: "Rattles", priority: "HIGH", status: "OPEN" });
    expect(order.asset.id).toBe(asset.id);
    expect((await ok(admin.get(`/requests/${made.id}`))).workOrder.id).toBe(order.id);
    expect(await pending()).toBe(before - 1);
    expect((await admin.patch(`/requests/${made.id}`, { title: "Late" })).status).toBe(406);
    expect((await admin.patch(`/requests/${made.id}/cancel?reason=no`)).status).toBe(406);
    expect((await admin.patch("/requests/999999/approve", {})).status).toBe(404);

    // The requester hears about progress, if the company wants that.
    await ok(admin.del(`/work-orders/${order.id}`));
    expect((await ok(admin.get(`/requests/${made.id}`))).workOrder).toBeNull();
  });

  test("a completion-based maintenance whose next run no date can hold leaves the lists working", async () => {
    const plan = { name: "Never", title: "Never", frequency: 2_000_000_000, recurrenceType: "DAILY", recurrenceBasedOn: "COMPLETED_DATE", startsOn: "2040-01-01" };
    const { id } = await ok(admin.post("/preventive-maintenances", plan));
    await ok(admin.post("/work-orders", { title: "Done", status: "COMPLETE", parentPreventiveMaintenance: { id } }));
    const list = await ok(admin.post("/preventive-maintenances/search", { pageSize: 100 }));
    expect(list.content.find((row: Row) => row.id === id)).toMatchObject({ nextWorkOrderDate: null });
    await ok(admin.del(`/preventive-maintenances/${id}`));
  });

  test("a request can be cancelled once, with a reason, and deleted", async () => {
    const { id } = await ok(admin.post("/requests", { title: "Paint" }));
    expect((await admin.patch(`/requests/${id}/cancel?reason=`)).status).toBe(406);
    const cancelled = await ok(admin.patch(`/requests/${id}/cancel?reason=Duplicate`));
    expect(cancelled).toMatchObject({ cancelled: true, cancellationReason: "Duplicate" });
    expect((await admin.patch(`/requests/${id}/cancel?reason=again`)).status).toBe(406);
    expect((await admin.patch(`/requests/${id}/approve`, {})).status).toBe(406);
    await ok(admin.del(`/requests/${id}`));
    expect((await admin.get(`/requests/${id}`)).status).toBe(404);
  });

  const claimOf = ({ id, claim }: Row) => ({ id, claim });

  test("the public portal takes a request with uploaded files, and nothing else", async () => {
    const asset = await ok(admin.post("/assets", { name: "Lift" }));
    const portal = await ok(admin.post("/request-portals", { title: "Tenants", fields: [{ type: "ASSET", asset: { id: asset.id }, required: true }, { type: "FILES" }] }));
    const anyone = server.client();
    const upload = async () => {
      const form = new FormData();
      form.append("files", new File([PNG], "photo.png", { type: "image/png" }));
      return (await ok<Row[]>(anyone.request("POST", `/files/upload/request-portal/${portal.uuid}?type=IMAGE`, form)))[0]!;
    };
    const photo = await upload();
    const sent = await ok(anyone.post(`/requests/portal/${portal.uuid}`, { title: "Stuck", contact: "tenant@example.test", files: [claimOf(photo)] }));
    // The anonymous sender gets the id and nothing else.
    expect(Object.keys(sent)).toEqual(["id"]);
    const saved = await ok(admin.get(`/requests/${sent.id}`));
    expect(saved).toMatchObject({ title: "Stuck", contact: "tenant@example.test" });
    expect(saved.asset.id).toBe(asset.id);
    expect(saved.files.map((f: Row) => f.id)).toEqual([photo.id]);
    expect(saved.requestPortal.id).toBe(portal.id);

    // Its number can be guessed, so only the reply to the upload lets anyone attach it.
    const theirs = await upload();
    const guess = (file: object) => anyone.post(`/requests/portal/${portal.uuid}`, { title: "Guess", files: [file] });
    expect((await guess({ id: theirs.id })).status).toBe(400);
    expect((await guess({ id: theirs.id, claim: photo.claim })).status).toBe(400);
    expect((await anyone.post(`/requests/portal/${portal.uuid}`, { title: "Guess", image: { id: theirs.id } })).status).toBe(400);
    expect((await guess(claimOf(theirs))).status).toBe(200);

    // A file already attached, or one of the company's own, cannot be claimed.
    expect((await anyone.post(`/requests/portal/${portal.uuid}`, { title: "Again", files: [claimOf(photo)] })).status).toBe(400);
    const form = new FormData();
    form.append("files", new File([PNG], "private.png", { type: "image/png" }));
    const [own] = await ok<Row[]>(admin.request("POST", "/files/upload?hidden=true&type=IMAGE", form));
    const { portalClaim } = await import("../../server/lib/portal-uploads.ts");
    expect((await anyone.post(`/requests/portal/${portal.uuid}`, { title: "Steal", files: [{ id: own!.id, claim: portalClaim(own!.id) }] })).status).toBe(400);
    expect((await anyone.post("/requests/portal/nope", { title: "x" })).status).toBe(404);

    const order = await ok(admin.patch(`/requests/${sent.id}/approve`, {}));
    expect(order.files.map((f: Row) => f.id)).toEqual([photo.id]);
  });

  const portalUpload = (uuid: string, size?: number) => {
    const form = new FormData();
    form.append("files", new File([size ? Buffer.alloc(size) : PNG], "photo.png", { type: "image/png" }));
    return server.client().request<Row[]>("POST", `/files/upload/request-portal/${uuid}?type=IMAGE`, form);
  };
  /** Forgets every allowance, so only the one a test uses up is in play. */
  const freshAllowances = () => asSystem(() => data.db.delete(data.rateLimitBucket));

  test("each portal takes only so many megabytes, whoever sends them", async () => {
    // Server modules are imported late: they read the environment startServer() sets.
    const { tryConsume } = await import("../../server/lib/rate-limit.ts");
    const [full, open] = [await ok(admin.post("/request-portals", { title: "Full", fields: [{ type: "FILES" }] })), await ok(admin.post("/request-portals", { title: "Open", fields: [{ type: "FILES" }] }))];
    await freshAllowances();
    expect(await tryConsume("portalUploadTotal", full.uuid, 495)).toBe(true);
    // 5 MB are left: 11 MB do not fit and take nothing, then one small upload counts as all 5.
    expect((await portalUpload(full.uuid, 10 * 1024 * 1024)).status).toBe(429);
    expect((await portalUpload(full.uuid)).status).toBe(200);
    expect((await portalUpload(full.uuid)).status).toBe(429);
    expect((await portalUpload(open.uuid)).status).toBe(200);
  });

  test("a portal that asks for no files takes none", async () => {
    const [silent, photos] = [await ok(admin.post("/request-portals", { title: "Silent", fields: [{ type: "CONTACT" }] })), await ok(admin.post("/request-portals", { title: "Photos", fields: [{ type: "IMAGE" }] }))];
    await freshAllowances();
    expect((await portalUpload(silent.uuid)).status).toBe(403);
    expect((await portalUpload(photos.uuid)).status).toBe(200);
  });

  test("an upload that is announced but never sent leaves a portal's allowance alone", async () => {
    const { tryConsume } = await import("../../server/lib/rate-limit.ts");
    const portal = await ok(admin.post("/request-portals", { title: "Announced", fields: [{ type: "FILES" }] }));
    await freshAllowances();
    const held = async () => (await asSystem(() => data.db.select({ tokens: data.rateLimitBucket.tokens }).from(data.rateLimitBucket))).map((b) => Math.min(...b.tokens));
    expect(await tryConsume("portalUploadTotal", portal.uuid, 5)).toBe(true);
    expect(await held()).toEqual([495]);
    const { hostname, port } = new URL(server.url);
    const socket = connect(Number(port), hostname);
    socket.on("error", () => {});
    socket.write(
      `POST /api/files/upload/request-portal/${portal.uuid}?type=IMAGE HTTP/1.1\r\nHost: x\r\nContent-Type: multipart/form-data; boundary=b\r\nContent-Length: ${90 * 1024 * 1024}\r\n\r\n--b\r\n`,
    );
    // Taken while it lasts, so many at once cannot pass the limit either.
    await expect.poll(async () => Math.max(...(await held()))).toBeLessThan(410);
    socket.destroy();
    await expect.poll(async () => Math.max(...(await held()))).toBeGreaterThanOrEqual(495);
  });

  test("portal uploads nothing points at are removed after a day", async () => {
    const { default: cleanUp } = await import("../../server/jobs/portal-upload-cleanup.job.ts");
    const { readObject } = await import("../../server/lib/storage.ts");
    const portal = await ok(admin.post("/request-portals", { title: "Clean", fields: [{ type: "FILES" }] }));
    await freshAllowances();
    const upload = async () => (await ok<Row[]>(portalUpload(portal.uuid)))[0]!;
    const uploads = [await upload(), await upload(), await upload(), await upload()];
    const [claimed, onAsset, abandoned, recent] = uploads.map((f) => f.id as number) as [number, number, number, number];
    const form = new FormData();
    form.append("files", new File([PNG], "own.png", { type: "image/png" }));
    const [own] = await ok<Row[]>(admin.request("POST", "/files/upload?hidden=true&type=IMAGE", form));
    await ok(server.client().post(`/requests/portal/${portal.uuid}`, { title: "Kept", files: [claimOf(uploads[0]!)] }));
    await ok(admin.post("/assets", { name: "Pictured", image: { id: onAsset } }));

    const age = (ids: number[], hours: number) =>
      asSystem(() => data.db.update(data.file).set({ createdAt: new Date(Date.now() - hours * 3_600_000) }).where(inArray(data.file.id, ids)));
    await age([claimed, onAsset, abandoned, own!.id], 25);
    await age([recent], 23.5);
    // Too old to claim, not yet old enough to remove.
    expect((await server.client().post(`/requests/portal/${portal.uuid}`, { title: "Late", files: [claimOf(uploads[3]!)] })).status).toBe(400);

    const all = [claimed, onAsset, abandoned, recent, own!.id as number];
    const rows = () => asSystem(() => data.db.select({ id: data.file.id, path: data.file.path }).from(data.file).where(inArray(data.file.id, all)));
    const gone = (await rows()).find((row) => row.id === abandoned)!;
    await asSystem(() => cleanUp.handler());
    expect((await rows()).map((row) => row.id).sort()).toEqual(all.filter((id) => id !== abandoned).sort());
    await expect(readObject(gone.path)).rejects.toThrow();
  });

  test("workflows act on creation, completion, archiving, requests and task answers", async () => {
    const own = await company("workflows");
    const flow = (mainCondition: string, action: Row, secondaryConditions: Row[] = []) => ok(own.post("/workflows", { title: mainCondition, mainCondition, action, secondaryConditions }));
    const created = await flow("WORK_ORDER_CREATED", { workOrderAction: "ASSIGN_PRIORITY", priority: "HIGH" });
    const asset = await ok(own.post("/assets", { name: "Boiler" }));
    const first = await ok(own.post("/work-orders", { title: "A" }));
    expect((await workOrder(first.id, own)).priority).toBe("HIGH");

    await ok(own.del(`/workflows/${created.id}`));
    await flow("WORK_ORDER_CLOSED", { workOrderAction: "ASSIGN_ASSET", asset: { id: asset.id } }, [{ workOrderCondition: "PRIORITY_IS", priority: "LOW" }]);
    const low = await ok(own.post("/work-orders", { title: "Low", priority: "LOW" }));
    const none = await ok(own.post("/work-orders", { title: "None" }));
    for (const { id } of [low, none]) await ok(own.patch(`/work-orders/${id}/change-status`, { status: "COMPLETE", feedback: "ok" }));
    expect((await workOrder(low.id, own)).asset?.id).toBe(asset.id);
    expect((await workOrder(none.id, own)).asset).toBeNull();

    await flow("WORK_ORDER_ARCHIVED", { workOrderAction: "ASSIGN_PRIORITY", priority: "MEDIUM" });
    await ok(own.patch(`/work-orders/${none.id}`, { title: "None", archived: true }));
    expect((await workOrder(none.id, own)).priority).toBe("MEDIUM");

    await flow("REQUEST_CREATED", { requestAction: "APPROVE" }, [{ requestCondition: "PRIORITY_IS", priority: "HIGH" }]);
    const urgent = await ok(own.post("/requests", { title: "Urgent", priority: "HIGH" }));
    const calm = await ok(own.post("/requests", { title: "Calm", priority: "LOW" }));
    expect((await ok(own.get(`/requests/${urgent.id}`))).workOrder).toBeTruthy();
    expect((await ok(own.get(`/requests/${calm.id}`))).workOrder).toBeNull();

    await flow("TASK_UPDATED", { taskAction: "SET_ASSET_STATUS", assetStatus: "DOWN" }, [{ taskCondition: "NUMBER_VALUE_SUPERIOR", numberValue: 90 }]);
    const [task] = await ok<Row[]>(own.patch(`/tasks/work-order/${low.id}`, [{ label: "Temperature", taskType: "NUMBER" }]));
    await ok(own.patch(`/tasks/${task!.id}`, { value: "80" }));
    expect((await ok(own.get(`/assets/${asset.id}`))).status).toBe("OPERATIONAL");
    await ok(own.patch(`/tasks/${task!.id}`, { value: "95" }));
    expect((await ok(own.get(`/assets/${asset.id}`))).status).toBe("DOWN");
  });

  test("a location rule covers the places inside it, and only those", async () => {
    const own = await company("locations");
    const building = await ok(own.post("/locations", { name: "Building" }));
    const room = await ok(own.post("/locations", { name: "Room", parentLocation: { id: building.id } }));
    const elsewhere = await ok(own.post("/locations", { name: "Elsewhere" }));
    await ok(own.post("/workflows", { title: "auto", mainCondition: "REQUEST_CREATED", action: { requestAction: "APPROVE" }, secondaryConditions: [{ requestCondition: "LOCATION_IS", location: { id: building.id } }] }));
    const inside = await ok(own.post("/requests", { title: "In", location: { id: room.id } }));
    const outside = await ok(own.post("/requests", { title: "Out", location: { id: elsewhere.id } }));
    expect((await ok(own.get(`/requests/${inside.id}`))).workOrder).toBeTruthy();
    expect((await ok(own.get(`/requests/${outside.id}`))).workOrder).toBeNull();
  });

  test("a meter reading past its trigger makes a work order", async () => {
    const gauge = await ok(admin.post("/assets", { name: "Generator" }));
    const meter = await ok(admin.post("/meters", { name: "Hours", unit: "h", updateFrequency: 1, asset: { id: gauge.id }, users: [{ id: me.id }] }));
    await ok(admin.post("/work-order-meter-triggers", { name: "Service", title: "Service at 100 h", triggerCondition: "MORE_THAN", value: 100, priority: "HIGH", meter: { id: meter.id } }));
    const orders = () => data.systemDb.select().from(data.workOrder).where(eq(data.workOrder.title, "Service at 100 h"));
    const reading = await ok(admin.post("/readings", { value: 100, meter: { id: meter.id } }));
    expect(await orders()).toHaveLength(0);
    // One reading per period.
    expect((await admin.post("/readings", { value: 200, meter: { id: meter.id } })).status).toBe(406);
    await ok(admin.patch(`/readings/${reading.id}`, { value: 101 }));
    expect(await orders()).toHaveLength(1);
    await ok(admin.patch(`/readings/${reading.id}`, { value: 99 }));
    expect(await orders()).toHaveLength(1);
    expect(await ok<Row[]>(admin.get(`/readings/meter/${meter.id}`))).toMatchObject([{ value: 99 }]);
    expect((await (await company("meter-stranger")).post("/readings", { value: 500, meter: { id: meter.id } })).status).toBeGreaterThanOrEqual(400);
  });
});
