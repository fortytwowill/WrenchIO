/**
 * Tenant isolation, low-privilege roles and the public routes.
 * Replaces Java's TenantAspectTest, the permission checks of the controller tests and RateLimitFilterTest.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Client, ORIGIN, PASSWORD, startServer, TEST_DATABASE_URL, type TestServer } from "./support.ts";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Ids = Record<string, any>;
type Call = [method: string, path: (o: Ids) => string, body?: (r: Ids) => unknown];

const RANGE = { start: "2020-01-01T00:00:00Z", end: "2030-01-01T00:00:00Z" };
const ref = (id: number) => ({ id });
const png = () =>
  new File([Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64")], "pixel.png", { type: "image/png" });

async function made<T = any>(client: Client, method: string, path: string, body?: unknown): Promise<T> {
  const reply = await client.request<T>(method, path, body);
  if (reply.status !== 200) throw new Error(`${method} ${path}: ${reply.status} ${JSON.stringify(reply.body)}`);
  return reply.body;
}

async function upload(client: Client, extra = ""): Promise<number> {
  const form = new FormData();
  form.append("files", png());
  return (await made<any[]>(client, "POST", `/files/upload?type=IMAGE&hidden=false${extra}`, form))[0].id;
}

/** A member of `admin`'s company with a default role, signed in. */
async function join(server: TestServer, admin: Client, code: string, email: string) {
  const roles = await made<any[]>(admin, "GET", "/roles");
  const role = roles.find((r) => r.code === code);
  const invited = await made(admin, "POST", "/users/invite", { role: ref(role.id), emails: [email] });
  const token = new URL(invited.links[0].url).searchParams.get("token");
  const client = server.client();
  const signed = await made(client, "POST", "/auth/signup", {
    email,
    password: PASSWORD,
    firstName: email.split("@")[0],
    lastName: "Member",
    role: ref(role.id),
    invitationToken: token,
  });
  return { client, id: signed.user.id as number, roleId: role.id as number };
}

interface Seeded {
  client: Client;
  ids: Ids;
}

/** One of everything a company can own. Every name carries `tag`, so a leak is visible in any reply. */
async function seed(server: TestServer, tag: string): Promise<Seeded> {
  const { client: c, user } = await server.signUp(tag);
  // Server modules are imported late: they read the environment startServer() sets.
  const { systemDb: db, notification, workOrderHistory } = await import("../../server/db/index.ts");
  const { eq } = await import("drizzle-orm");
  const id = async (method: string, path: string, body?: unknown) => (await made(c, method, path, body)).id as number;
  const tech = await join(server, c, "TECHNICIAN", `${tag}-tech-${randomUUID().slice(0, 6)}@example.test`);
  const o: Ids = { me: user.id, company: user.companyId, companySettings: user.companySettingsId, tech: tech.id };
  const n = (what: string) => `${tag} ${what}`;

  o.role = await id("POST", "/roles", { name: n("role"), viewPermissions: ["ASSETS"] });
  o.defaultRole = tech.roleId;
  o.file = await upload(c);
  o.location = await id("POST", "/locations", { name: n("location") });
  o.vendor = await id("POST", "/vendors", { name: n("vendor"), companyName: n("vendorco"), rate: 1, customFields: [] });
  o.customer = await id("POST", "/customers", { name: n("customer"), rate: 1, email: `${tag}-cust@example.test`, customFields: [] });
  o.team = await id("POST", "/teams", { name: n("team"), users: [ref(o.tech)] });
  o.assetCategory = await id("POST", "/asset-categories", { name: n("assetcat") });
  o.meterCategory = await id("POST", "/meter-categories", { name: n("metercat") });
  o.partCategory = await id("POST", "/part-categories", { name: n("partcat") });
  o.poCategory = await id("POST", "/purchase-order-categories", { name: n("pocat") });
  o.woCategory = await id("POST", "/work-order-categories", { name: n("wocat") });
  o.timeCategory = await id("POST", "/time-categories", { name: n("timecat") });
  o.costCategory = await id("POST", "/cost-categories", { name: n("costcat") });
  o.part = await id("POST", "/parts", { name: n("part"), cost: 3, quantity: 100, minQuantity: 0, barcode: n("partbar"), customFields: [] });
  o.part2 = await id("POST", "/parts", { name: n("part2"), cost: 1, quantity: 100, minQuantity: 0, customFields: [] });
  o.multiPart = await id("POST", "/multi-parts", { name: n("multi"), parts: [ref(o.part)] });
  o.asset = await id("POST", "/assets", {
    name: n("asset"),
    location: ref(o.location),
    parts: [ref(o.part)],
    nfcId: n("nfc"),
    barCode: n("bar"),
    inServiceDate: "2020-01-01",
  });
  o.downtime = await id("POST", "/asset-downtimes", { asset: ref(o.asset), startsOn: "2024-01-01T00:00:00Z", duration: 60 });
  o.floorPlan = await id("POST", "/floor-plans", { name: n("floor"), location: ref(o.location), image: ref(o.file) });
  o.meter = await id("POST", "/meters", { name: n("meter"), asset: ref(o.asset), updateFrequency: 1 });
  o.reading = await id("POST", "/readings", { value: 1, meter: ref(o.meter) });
  o.trigger = await id("POST", "/work-order-meter-triggers", {
    name: n("trigger"),
    title: n("triggered"),
    triggerCondition: "MORE_THAN",
    value: 1000000,
    meter: ref(o.meter),
  });
  o.checklist = await id("POST", "/checklists", { name: n("checklist"), taskBases: [{ label: n("checkitem") }] });
  o.workOrder = await id("POST", "/work-orders", { title: n("workorder"), asset: ref(o.asset), location: ref(o.location), files: [ref(o.file)] });
  o.workOrder2 = await id("POST", "/work-orders", { title: n("workorder2") });
  o.workOrder3 = await id("POST", "/work-orders", { title: n("workorder3") });
  o.task = (await made<any[]>(c, "PATCH", `/tasks/work-order/${o.workOrder}`, [{ label: n("task"), taskType: "TEXT" }]))[0].id;
  o.labor = await id("POST", "/labors", { workOrder: ref(o.workOrder), startedAt: "2024-01-01T00:00:00Z", duration: 60 });
  o.cost = await id("POST", "/additional-costs", { workOrder: ref(o.workOrder), cost: 5, description: n("cost") });
  o.relation = await id("POST", "/relations", { parent: ref(o.workOrder), child: ref(o.workOrder2) });
  o.comment = await id("POST", "/comments", { workOrder: ref(o.workOrder), content: n("comment") });
  o.woLine = await id("POST", "/part-quantities", { quantity: 1, part: ref(o.part), workOrder: ref(o.workOrder) });
  o.purchaseOrder = await id("POST", "/purchase-orders", { name: n("po"), vendor: ref(o.vendor) });
  o.poLine = await id("POST", "/part-quantities", { quantity: 1, part: ref(o.part), purchaseOrder: ref(o.purchaseOrder) });
  const pm = await made(c, "POST", "/preventive-maintenances", {
    name: n("pm"),
    title: n("pmtitle"),
    frequency: 1,
    recurrenceType: "DAILY",
    recurrenceBasedOn: "SCHEDULED_DATE",
    startsOn: "2030-01-01",
  });
  o.pm = pm.id;
  o.schedule = pm.schedule.id;
  o.request = await id("POST", "/requests", { title: n("request"), asset: ref(o.asset) });
  o.request2 = await id("POST", "/requests", { title: n("request2") });
  const portal = await made(c, "POST", "/request-portals", { title: n("portal"), fields: [{ type: "ASSET" }, { type: "FILES" }] });
  o.portal = portal.id;
  o.portalUuid = portal.uuid;
  o.customField = await id("POST", "/custom-fields", { label: n("field"), fieldType: "SHORT_TEXT", entityType: "ASSET" });
  o.apiKey = await id("POST", "/api-keys", { label: n("key") });
  o.webhook = await id("POST", "/webhook-endpoints", { url: "http://93.184.216.34/hook", event: "NEW_WORK_ORDER" });
  o.workflow = await id("POST", "/workflows", {
    title: n("workflow"),
    mainCondition: "WORK_ORDER_ARCHIVED",
    action: { workOrderAction: "ASSIGN_PRIORITY", priority: "LOW" },
  });
  const [note] = await db
    .insert(notification)
    .values({ userId: o.me, message: n("notification"), seen: false, notificationType: 0, resourceId: o.asset })
    .returning({ id: notification.id });
  o.notification = note!.id;
  const [history] = await db.select({ id: workOrderHistory.id }).from(workOrderHistory).where(eq(workOrderHistory.workOrderId, o.workOrder)).limit(1);
  o.history = history?.id ?? (await db.insert(workOrderHistory).values({ name: n("history"), userId: o.me, workOrderId: o.workOrder }).returning())[0]!.id;
  await made(c, "PATCH", `/shift-configurations/user/${o.tech}`, {
    enabled: true,
    days: ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"].map((dayOfWeek) => ({ dayOfWeek, availabilityMinutes: 1440 })),
  });
  const me = await made(c, "GET", "/auth/me");
  const settings = await made(c, "GET", `/company-settings/${o.companySettings}`);
  o.preferences = settings.generalPreferences.id;
  o.userSettings = me.userSettingsId ?? me.userSettings?.id;
  o.woConfiguration = settings.workOrderConfiguration.id;
  o.requestConfiguration = settings.workOrderRequestConfiguration.id;
  o.fieldConfiguration = settings.workOrderConfiguration.workOrderFieldConfigurations[0].id;
  return { client: c, ids: o };
}

const contact = (name: string, ids: Ids) => ({ email: "cust@example.test", name, companyName: name, rate: 1, customFields: [], billingCurrency: ids.currency ? ref(ids.currency) : null });
const assetBody = (r: Ids, name: string) => ({
  name,
  status: "OPERATIONAL",
  inServiceDate: "2020-01-01",
  location: ref(r.location),
  parentAsset: r.parentAsset ? ref(r.parentAsset) : null,
  image: ref(r.file),
  files: [ref(r.file)],
  category: ref(r.assetCategory),
  primaryUser: ref(r.tech),
  assignedTo: [ref(r.tech)],
  teams: [ref(r.team)],
  vendors: [ref(r.vendor)],
  customers: [ref(r.customer)],
  parts: [ref(r.part)],
  customFields: [{ id: r.customField, value: "x" }],
});
const locationBody = (r: Ids, name: string) => ({
  name,
  parentLocation: r.parentLocation ? ref(r.parentLocation) : null,
  image: ref(r.file),
  files: [ref(r.file)],
  workers: [ref(r.tech)],
  teams: [ref(r.team)],
  vendors: [ref(r.vendor)],
  customers: [ref(r.customer)],
});
const meterBody = (r: Ids, name: string) => ({
  name,
  updateFrequency: 1,
  meterCategory: ref(r.meterCategory),
  image: ref(r.file),
  location: ref(r.location),
  users: [ref(r.tech)],
});
const partBody = (r: Ids, name: string) => ({
  name,
  cost: 1,
  quantity: 100,
  minQuantity: 0,
  category: ref(r.partCategory),
  image: ref(r.file),
  files: [ref(r.file)],
  assignedTo: [ref(r.tech)],
  teams: [ref(r.team)],
  vendors: [ref(r.vendor)],
  customers: [ref(r.customer)],
  customFields: [],
});
const planning = (r: Ids, title: string) => ({
  title,
  image: ref(r.file),
  files: [ref(r.file)],
  category: ref(r.woCategory),
  location: ref(r.location),
  asset: ref(r.asset),
  team: ref(r.team),
  primaryUser: ref(r.tech),
  assignedTo: [ref(r.tech)],
  customers: [ref(r.customer)],
});
const triggerBody = (r: Ids, name: string) => ({ ...planning(r, name), name, triggerCondition: "MORE_THAN", value: 1000000 });
const workflowBody = (r: Ids, title: string) => ({
  title,
  mainCondition: "WORK_ORDER_ARCHIVED",
  action: {
    workOrderAction: "ASSIGN_ASSET",
    asset: ref(r.asset),
    location: ref(r.location),
    user: ref(r.tech),
    team: ref(r.team),
    vendor: ref(r.vendor),
    workOrderCategory: ref(r.woCategory),
    purchaseOrderCategory: ref(r.poCategory),
    checklist: ref(r.checklist),
  },
  secondaryConditions: [{ workOrderCondition: "ASSET_IS", asset: ref(r.asset), part: ref(r.part), user: ref(r.tech) }],
});
const taskBases = (r: Ids) => [{ label: "linked", user: ref(r.tech), asset: ref(r.asset), meter: ref(r.meter) }];
const report = { customers: [] };

/** Reads. Path ids come from `o`. */
const reads: Call[] = [
  ...(
    [
      ["assets", "asset"],
      ["locations", "location"],
      ["meters", "meter"],
      ["parts", "part"],
      ["workflows", "workflow"],
    ["multi-parts", "multiPart"],
      ["purchase-orders", "purchaseOrder"],
      ["vendors", "vendor"],
      ["customers", "customer"],
      ["teams", "team"],
      ["users", "tech"],
      ["roles", "role"],
      ["work-orders", "workOrder"],
      ["requests", "request"],
      ["request-portals", "portal"],
      ["preventive-maintenances", "pm"],
      ["schedules", "schedule"],
      ["tasks", "task"],
      ["labors", "labor"],
      ["additional-costs", "cost"],
      ["comments", "comment"],
      ["files", "file"],
      ["floor-plans", "floorPlan"],
      ["asset-downtimes", "downtime"],
      ["work-order-meter-triggers", "trigger"],
      ["custom-fields", "customField"],
      ["checklists", "checklist"],
      ["api-keys", "apiKey"],
      ["workflows", "workflow"],
      ["notifications", "notification"],
      ["asset-categories", "assetCategory"],
      ["meter-categories", "meterCategory"],
      ["part-categories", "partCategory"],
      ["purchase-order-categories", "poCategory"],
      ["work-order-categories", "woCategory"],
      ["time-categories", "timeCategory"],
      ["cost-categories", "costCategory"],
      ["companies", "company"],
      ["company-settings", "companySettings"],
      ["general-preferences", "preferences"],
      ["user-settings", "userSettings"],
      ["work-order-configurations", "woConfiguration"],
      ["work-order-request-configurations", "requestConfiguration"],
      ["work-order-histories", "history"],
      ["part-quantities", "woLine"],
      ["part-quantities", "poLine"],
    ] as const
  ).map(([path, key]): Call => ["GET", (o) => `/${path}/${o[key]}`]),
  ["GET", (o) => `/assets/location/${o.location}`],
  ["GET", (o) => `/assets/part/${o.part}`],
  ["GET", (o) => `/assets/children/${o.asset}`],
  ["GET", (o) => `/assets/children/${o.asset}/paginated`],
  ["GET", (o) => `/assets/nfc?nfcId=${encodeURIComponent(`${o.tag} nfc`)}`],
  ["GET", (o) => `/assets/barcode?data=${encodeURIComponent(`${o.tag} bar`)}`],
  ["GET", (o) => `/assets/mini?locationId=${o.location}`],
  ["GET", (o) => `/locations/children/${o.location}`],
  ["GET", (o) => `/locations/children/${o.location}/paginated`],
  ["GET", (o) => `/meters/asset/${o.asset}`],
  ["GET", (o) => `/readings/meter/${o.meter}`],
  ["POST", (o) => `/readings/meter/${o.meter}/histogram`, () => RANGE],
  ["GET", (o) => `/asset-downtimes/asset/${o.asset}`],
  ["GET", (o) => `/floor-plans/location/${o.location}`],
  ["GET", (o) => `/part-quantities/work-order/${o.workOrder}`],
  ["GET", (o) => `/part-quantities/purchase-order/${o.purchaseOrder}`],
  ["GET", (o) => `/work-orders/asset/${o.asset}`],
  ["GET", (o) => `/work-orders/location/${o.location}`],
  ["GET", (o) => `/work-orders/part/${o.part}`],
  ["GET", (o) => `/work-order-histories/work-order/${o.workOrder}`],
  ["GET", (o) => `/preventive-maintenances/${o.pm}/recent-work-orders`],
  ["GET", (o) => `/tasks/work-order/${o.workOrder}`],
  ["GET", (o) => `/tasks/preventive-maintenance/${o.pm}`],
  ["GET", (o) => `/labors/work-order/${o.workOrder}`],
  ["GET", (o) => `/additional-costs/work-order/${o.workOrder}`],
  ["GET", (o) => `/relations/work-order/${o.workOrder}`],
  ["GET", (o) => `/comments/count/${o.workOrder}`],
  ["POST", (o) => `/comments/search/${o.workOrder}`, () => ({})],
  ["GET", (o) => `/work-order-meter-triggers/meter/${o.meter}`],
  ["GET", (o) => `/work-orders/report/${o.workOrder}`],
  ["GET", (o) => `/analytics/users/two-weeks/work-orders/${o.tech}`],
  ["POST", (o) => `/analytics/assets/${o.asset}/overview`, () => RANGE],
];

/** Writes that keep their target. Path ids come from `o`, ids in the body from `r`. */
const writes: Call[] = [
  ["POST", () => "/assets", (r) => assetBody(r, "new asset")],
  ["PATCH", (o) => `/assets/${o.asset}`, (r) => assetBody(r, "renamed asset")],
  ["POST", () => "/locations", (r) => locationBody(r, "new location")],
  ["PATCH", (o) => `/locations/${o.location}`, (r) => locationBody(r, "renamed location")],
  ["POST", () => "/meters", (r) => ({ ...meterBody(r, "new meter"), asset: ref(r.asset) })],
  ["PATCH", (o) => `/meters/${o.meter}`, (r) => meterBody(r, "renamed meter")],
  ["POST", () => "/parts", (r) => partBody(r, `new part ${randomUUID()}`)],
  ["PATCH", (o) => `/parts/${o.part}`, (r) => partBody(r, "renamed part")],
  ["POST", (o) => `/parts/${o.part}/restock`, () => ({ quantity: 1 })],
  ["POST", () => "/multi-parts", (r) => ({ name: "set", parts: [ref(r.part)] })],
  ["PATCH", (o) => `/multi-parts/${o.multiPart}`, (r) => ({ name: "set2", parts: [ref(r.part)] })],
  ["POST", () => "/vendors", (r) => contact("new vendor", r)],
  ["PATCH", (o) => `/vendors/${o.vendor}`, (r) => contact("renamed vendor", r)],
  ["POST", () => "/customers", (r) => contact("new customer", r)],
  ["PATCH", (o) => `/customers/${o.customer}`, (r) => contact("renamed customer", r)],
  ["POST", () => "/teams", (r) => ({ name: "new team", users: [ref(r.tech)] })],
  ["PATCH", (o) => `/teams/${o.team}`, (r) => ({ name: "renamed team", users: [ref(r.tech)] })],
  ["POST", () => "/purchase-orders", (r) => ({ name: "new po", vendor: ref(r.vendor), category: ref(r.poCategory), partQuantities: [{ quantity: 1, part: ref(r.part) }] })],
  ["PATCH", (o) => `/purchase-orders/${o.purchaseOrder}`, (r) => ({ name: "renamed po", vendor: ref(r.vendor), category: ref(r.poCategory) })],
  ["POST", () => "/part-quantities", (r) => ({ quantity: 1, part: ref(r.part), workOrder: ref(r.workOrder) })],
  ["POST", () => "/part-quantities", (r) => ({ quantity: 1, part: ref(r.part), purchaseOrder: ref(r.purchaseOrder) })],
  ["PATCH", (o) => `/part-quantities/${o.woLine}`, () => ({ quantity: 2 })],
  ["PATCH", (o) => `/part-quantities/${o.poLine}`, () => ({ quantity: 2 })],
  ["PATCH", (o) => `/part-quantities/work-order/${o.workOrder}`, (r) => [r.part, r.part2]],
  ["PATCH", (o) => `/part-quantities/purchase-order/${o.purchaseOrder}`, (r) => [{ quantity: 2, part: ref(r.part) }]],
  ["PATCH", (o) => `/purchase-orders/${o.purchaseOrder}/respond?approved=true`, () => ({})],
  ["POST", () => "/work-orders", (r) => ({ ...planning(r, "new wo"), parentPreventiveMaintenance: ref(r.pm) })],
  ["PATCH", (o) => `/work-orders/${o.workOrder}`, (r) => planning(r, "renamed wo")],
  ["PATCH", (o) => `/work-orders/files/${o.workOrder}/add`, (r) => [ref(r.file)]],
  ["DELETE", (o) => `/work-orders/files/${o.workOrder}/${o.file}/remove`],
  ["PATCH", (o) => `/work-orders/${o.workOrder}/change-status`, () => ({ status: "IN_PROGRESS" })],
  ["PATCH", (o) => `/workload/work-orders/${o.workOrder}/schedule`, (r) => ({ localDate: "2030-02-04", primaryUserId: r.tech, estimatedDuration: 1 })],
  ["POST", (o) => `/work-orders/report/${o.workOrder}`, () => ({})],
  ["POST", (o) => `/work-orders/report/${o.workOrder}/stream`, () => ({})],
  ["POST", (o) => `/work-orders/${o.workOrder}/report/send`, (r) => ({ ...report, customers: [ref(r.customer)] })],
  ["PATCH", (o) => `/tasks/work-order/${o.workOrder3}`, (r) => taskBases(r)],
  ["PATCH", (o) => `/tasks/preventive-maintenance/${o.pm}`, (r) => taskBases(r)],
  ["PATCH", (o) => `/tasks/${o.task}`, () => ({ value: "done", notes: "n" })],
  ["POST", (o) => `/labors/work-order/${o.workOrder}?start=true`, () => ({})],
  ["POST", () => "/labors", (r) => ({ workOrder: ref(r.workOrder), assignedTo: ref(r.tech), timeCategory: ref(r.timeCategory), startedAt: "2024-01-01T00:00:00Z" })],
  ["PATCH", (o) => `/labors/${o.labor}`, (r) => ({ assignedTo: ref(r.tech), timeCategory: ref(r.timeCategory), duration: 5 })],
  ["POST", () => "/additional-costs", (r) => ({ workOrder: ref(r.workOrder), assignedTo: ref(r.tech), category: ref(r.costCategory), cost: 1 })],
  ["PATCH", (o) => `/additional-costs/${o.cost}`, (r) => ({ assignedTo: ref(r.tech), category: ref(r.costCategory), cost: 9 })],
  ["POST", () => "/relations", (r) => ({ parent: ref(r.workOrder), child: ref(r.workOrder3) })],
  ["PATCH", (o) => `/relations/${o.relation}`, (r) => ({ parent: ref(r.workOrder), child: ref(r.workOrder2) })],
  ["POST", () => "/comments", (r) => ({ workOrder: ref(r.workOrder), content: "hello", files: [ref(r.file)] })],
  ["PATCH", (o) => `/comments/${o.comment}`, (r) => ({ content: "edited", files: [ref(r.file)] })],
  ["PATCH", (o) => `/files/${o.file}`, () => ({ name: "renamed.png" })],
  ["POST", () => "/floor-plans", (r) => ({ name: "f", location: ref(r.location) })],
  ["PATCH", (o) => `/floor-plans/${o.floorPlan}`, (r) => ({ name: "f2", image: ref(r.file) })],
  ["POST", () => "/asset-downtimes", (r) => ({ asset: ref(r.asset), startsOn: "2023-01-01T00:00:00Z", duration: 5 })],
  ["PATCH", (o) => `/asset-downtimes/${o.downtime}`, () => ({ startsOn: "2024-02-01T00:00:00Z", duration: 9 })],
  ["POST", () => "/readings", (r) => ({ value: 2, meter: ref(r.freshMeter) })],
  ["PATCH", (o) => `/readings/${o.reading}`, () => ({ value: 7 })],
  ["POST", () => "/work-order-meter-triggers", (r) => ({ ...triggerBody(r, "new trigger"), meter: ref(r.meter) })],
  ["PATCH", (o) => `/work-order-meter-triggers/${o.trigger}`, (r) => triggerBody(r, "renamed trigger")],
  ["POST", () => "/preventive-maintenances", (r) => ({ ...planning(r, "new pm"), name: "new pm", frequency: 1, recurrenceType: "DAILY", recurrenceBasedOn: "SCHEDULED_DATE", startsOn: "2030-01-01" })],
  ["PATCH", (o) => `/preventive-maintenances/${o.pm}`, (r) => ({ ...planning(r, "renamed pm"), name: "renamed pm" })],
  ["PATCH", (o) => `/schedules/${o.schedule}`, () => ({ frequency: 2, recurrenceType: "DAILY", recurrenceBasedOn: "SCHEDULED_DATE" })],
  ["POST", (o) => `/preventive-maintenances/${o.pm}/trigger-work-order`, () => ({})],
  ["POST", () => "/requests", (r) => ({ ...planning(r, "new request"), customers: [], image: null, files: [] })],
  ["PATCH", (o) => `/requests/${o.request2}`, (r) => ({ ...planning(r, "renamed request"), audioDescription: ref(r.file) })],
  ["PATCH", (o) => `/requests/${o.request}/approve`, () => ({})],
  ["PATCH", (o) => `/requests/${o.request2}/cancel?reason=no`, () => ({})],
  ["POST", () => "/request-portals", (r) => ({ title: "p", fields: [{ type: "ASSET", asset: ref(r.asset) }, { type: "LOCATION", location: ref(r.location) }] })],
  ["PATCH", (o) => `/request-portals/${o.portal}`, (r) => ({ title: "p2", fields: [{ type: "ASSET", asset: ref(r.asset) }, { type: "LOCATION", location: ref(r.location) }] })],
  ["POST", () => "/workflows", (r) => workflowBody(r, "wf")],
  ["PATCH", (o) => `/workflows/${o.ownWorkflow ?? o.workflow}`, (r) => workflowBody(r, "wf2")],
  ["POST", () => "/checklists", (r) => ({ name: "c", taskBases: taskBases(r) })],
  ["PATCH", (o) => `/checklists/${o.checklist}`, (r) => ({ name: "c2", taskBases: taskBases(r) })],
  ["POST", () => "/webhook-endpoints", (r) => ({ url: "http://93.184.216.34/h2", event: "NEW_WORK_ORDER", workOrderCategories: [ref(r.woCategory)] })],
  ["PATCH", (o) => `/webhook-endpoints/${o.webhook}`, (r) => ({ url: "http://93.184.216.34/h3", event: "NEW_WORK_ORDER", workOrderCategories: [ref(r.woCategory)] })],
  ["PATCH", (o) => `/webhook-endpoints/${o.webhook}/rotate-secret`, () => ({})],
  ["PATCH", (o) => `/custom-fields/${o.customField}`, () => ({ label: "renamed field", fieldType: "SHORT_TEXT" })],
  ["PATCH", () => "/custom-fields/reorder", (r) => [r.customField]],
  ["PATCH", (o) => `/asset-categories/${o.assetCategory}`, () => ({ name: "ac" })],
  ["PATCH", (o) => `/meter-categories/${o.meterCategory}`, () => ({ name: "mc" })],
  ["PATCH", (o) => `/part-categories/${o.partCategory}`, () => ({ name: "pc" })],
  ["PATCH", (o) => `/purchase-order-categories/${o.poCategory}`, () => ({ name: "poc" })],
  ["PATCH", (o) => `/work-order-categories/${o.woCategory}`, () => ({ name: "woc" })],
  ["PATCH", (o) => `/time-categories/${o.timeCategory}`, () => ({ name: "tc" })],
  ["PATCH", (o) => `/cost-categories/${o.costCategory}`, () => ({ name: "cc" })],
  ["PATCH", (o) => `/companies/${o.company}`, (r) => ({ name: `${r.tag} Inc`, logo: ref(r.file) })],
  ["PATCH", (o) => `/general-preferences/${o.preferences}`, () => ({ timeZone: "Europe/Paris", currency: ref(1) })],
  ["PATCH", (o) => `/user-settings/${o.userSettings}`, () => ({ emailNotified: false })],
  ["PATCH", (o) => `/field-configurations/${o.fieldConfiguration}`, () => ({ fieldType: "REQUIRED" })],
  ["PATCH", (o) => `/notifications/${o.notification}`, () => ({ seen: true })],
  ["PATCH", (o) => `/roles/${o.role}`, () => ({ name: "renamed role" })],
  ["POST", () => "/users/invite", (r) => ({ role: ref(r.role), emails: [`${randomUUID()}@example.test`] })],
  ["PATCH", (o) => `/users/${o.tech}`, (r) => ({ firstName: `${r.tag} tech`, lastName: "Member", location: ref(r.location), image: ref(r.file), rate: 3 })],
  ["PATCH", (o) => `/users/${o.tech}/role?role=${o.defaultRole}`, () => ({})],
  ["PATCH", (o) => `/shift-configurations/user/${o.tech}`, () => ({ enabled: false })],
  ["PATCH", (o) => `/users/${o.tech}/disable`, () => ({})],
  ["PATCH", (o) => `/users/${o.tech}/enable`, () => ({})],
  ["POST", (o) => `/api-keys/${o.apiKey}/rotate`, () => ({})],
];

/** Removals, children before parents. */
const removals: Call[] = (
  [
    ["comments", "comment"],
    ["relations", "relation"],
    ["additional-costs", "cost"],
    ["labors", "labor"],
    ["tasks", "task"],
    ["part-quantities", "woLine"],
    ["part-quantities", "poLine"],
    ["purchase-orders", "purchaseOrder"],
    ["readings", "reading"],
    ["work-order-meter-triggers", "trigger"],
    ["floor-plans", "floorPlan"],
    ["asset-downtimes", "downtime"],
    ["meters", "meter"],
    ["work-orders", "workOrder"],
    ["requests", "request2"],
    ["request-portals", "portal"],
    ["schedules", "schedule"],
    ["preventive-maintenances", "pm"],
    ["workflows", "workflow"],
    ["multi-parts", "multiPart"],
    ["assets", "asset"],
    ["parts", "part"],
    ["locations", "location"],
    ["vendors", "vendor"],
    ["customers", "customer"],
    ["teams", "team"],
    ["checklists", "checklist"],
    ["webhook-endpoints", "webhook"],
    ["custom-fields", "customField"],
    ["files", "file"],
    ["asset-categories", "assetCategory"],
    ["meter-categories", "meterCategory"],
    ["part-categories", "partCategory"],
    ["purchase-order-categories", "poCategory"],
    ["work-order-categories", "woCategory"],
    ["time-categories", "timeCategory"],
    ["cost-categories", "costCategory"],
    ["api-keys", "apiKey"],
    ["roles", "role"],
  ] as const
)
  .map(([path, key]): Call => ["DELETE", (o) => `/${path}/${o[key]}`])
  .concat([["PATCH", (o) => `/users/soft-delete/${o.tech}`, () => ({})]]);

const analyticsPaths = [
  ...["time-cost", "overview", "downtimes", "mtbf", "meantimes", "repair-times", "downtimes/meantime/date", "costs/overview", "downtimes/costs", "downtimes/costs/date"].map((p) => `assets/${p}`),
  ...["consumptions/overview", "consumptions/pareto", "consumptions/assets", "consumptions/parts-category", "consumptions/work-order-category", "consumptions/date"].map((p) => `parts/${p}`),
  ...["overview", "priority", "cycle-time/date", "counts/category", "received-and-resolved"].map((p) => `requests/${p}`),
  ...["complete/overview", "incomplete/overview", "incomplete/priority", "incomplete/statuses", "incomplete/age/assets", "incomplete/age/users", "hours", "complete/counts/primaryUser", "complete/counts/completedBy", "complete/counts/priority", "complete/counts/category", "complete/costs-time", "complete/costs/date", "statuses"].map((p) => `work-orders/${p}`),
];
const exportsList = ["work-orders", "assets", "locations", "parts", "meters", "preventive-maintenances", "part-transactions", "costs-times"];
const searches = ["work-orders", "work-orders/search/mini", "assets", "locations", "meters", "parts", "purchase-orders", "vendors", "customers", "teams", "users", "requests", "request-portals", "preventive-maintenances", "notifications", "files"].map(
  (s) => (s.includes("/search") ? `/${s}` : `/${s}/search`),
);
const lists = [
  "/assets/mini", "/locations/mini", "/meters/mini", "/parts/mini", "/multi-parts", "/multi-parts/mini", "/vendors/mini", "/customers/mini", "/teams/mini", "/users/mini",
  "/users/mini/disabled", "/users/invitations/last-week", "/roles", "/checklists", "/custom-fields", "/workflows", "/webhook-endpoints", "/notifications",
  "/asset-categories", "/meter-categories", "/part-categories", "/purchase-order-categories", "/work-order-categories", "/time-categories", "/cost-categories",
  "/general-preferences", "/requests/pending", "/work-orders/urgent", "/auth/me", "/shift-configurations/users", "/currencies",
  "/workload/overview?startDate=2030-01-01&endDate=2030-03-01", "/workload/unscheduled",
  "/analytics/users/me/work-orders/overview", "/analytics/work-orders/mobile/overview", "/analytics/work-orders/complete/counts/week", "/analytics/work-orders/complete/time/week",
];

let server: TestServer;
let a: Seeded;
let b: Seeded;

/** Every row of every table, to prove a batch of requests changed nothing. */
async function snapshot(): Promise<Map<string, string[]>> {
  const { systemDb } = await import("../../server/db/index.ts");
  const { sql } = await import("drizzle-orm");
  const tables = await systemDb.execute<{ name: string }>(sql`select tablename as name from pg_tables where schemaname = 'public'`);
  const out = new Map<string, string[]>();
  for (const { name } of tables) {
    // Sign-in bookkeeping moves on its own.
    if (name === "session") continue;
    const rows = await systemDb.execute<{ row: string }>(sql.raw(`select (to_jsonb(t) - 'last_used' - 'last_login')::text as row from "${name}" t`));
    out.set(name, rows.map((r) => r.row).sort());
  }
  return out;
}

function difference(before: Map<string, string[]>, after: Map<string, string[]>): string[] {
  const out: string[] = [];
  for (const [table, rows] of after) {
    const old = new Set(before.get(table));
    const now = new Set(rows);
    for (const row of rows) if (!old.has(row)) out.push(`+ ${table} ${row}`);
    for (const row of old) if (!now.has(row)) out.push(`- ${table} ${row}`);
  }
  return out;
}

const line = (method: string, path: string, body: unknown) => `${method} ${path}${body === undefined ? "" : ` ${JSON.stringify(body)}`}`;

beforeAll(async () => {
  if (!TEST_DATABASE_URL) return;
  server = await startServer();
  a = await seed(server, "zza");
  b = await seed(server, "zzb");
  a.ids.tag = "zza";
  b.ids.tag = "zzb";
  // A second meter nobody has read yet, so a reading can be posted today.
  for (const s of [a, b]) {
    s.ids.freshMeter = (await made(s.client, "POST", "/meters", { name: `${s.ids.tag} fresh`, asset: ref(s.ids.asset), updateFrequency: 1 })).id;
    s.ids.parentAsset = (await made(s.client, "POST", "/assets", { name: `${s.ids.tag} parent asset` })).id;
    s.ids.parentLocation = (await made(s.client, "POST", "/locations", { name: `${s.ids.tag} parent location` })).id;
    s.ids.currency = 1;
  }
}, 180_000);
afterAll(async () => {
  await server?.stop();
});

describe.skipIf(!TEST_DATABASE_URL)("another company", () => {
  /**
   * Every id of company A, tried by company B: A's ids in the path, then each id in the body swapped
   * for A's, one at a time. Nothing may come back and nothing may change.
   */
  function foreignAttempts(calls: Call[]): [string, string, unknown][] {
    const out: [string, string, unknown][] = [];
    for (const [method, path, body] of calls) {
      const own = [method, path(b.ids), body?.(b.ids)] as [string, string, unknown];
      const plain = (v: unknown) => JSON.stringify(v ?? null).replace(/[0-9a-f-]{36}/g, "");
      if (path(a.ids) !== own[1]) out.push([method, path(a.ids), own[2]]);
      if (!body) continue;
      for (const key of Object.keys(a.ids)) {
        // Currencies, default roles and tags are shared by every company.
        if (key === "currency" || key === "defaultRole" || key === "tag") continue;
        const mixed = body({ ...b.ids, [key]: a.ids[key] });
        if (plain(mixed) !== plain(own[2])) out.push([method, own[1], mixed]);
      }
    }
    return out;
  }

  async function attack(calls: [string, string, unknown][]) {
    const leaks: string[] = [];
    const accepted: string[] = [];
    const crashes: string[] = [];
    for (const [method, path, body] of calls) {
      const reply = await b.client.request(method, path, body);
      const text = JSON.stringify(reply.body);
      if (/zza/i.test(text)) leaks.push(`${line(method, path, body)} -> ${reply.status} ${text.slice(0, 300)}`);
      if (reply.status < 300) accepted.push(`${line(method, path, body)} -> ${reply.status} ${text.slice(0, 200)}`);
      if (reply.status >= 500) crashes.push(`${line(method, path, body)} -> ${reply.status} ${text.slice(0, 200)}`);
    }
    return { leaks, accepted, crashes };
  }

  it("cannot read A's records by id", async () => {
    const before = await snapshot();
    const { leaks, crashes, accepted } = await attack(foreignAttempts(reads));
    expect({ leaks, crashes }).toEqual({ leaks: [], crashes: [] });
    // A tag lookup by someone else's name, or a list filtered by someone else's location, is just empty.
    expect(accepted.filter((c) => !/-> 200 (\[\]|\{"content":\[\])/.test(c))).toEqual([]);
    expect(difference(before, await snapshot())).toEqual([]);
  }, 120_000);

  it("sees nothing of A in lists, searches, exports and analytics, even when asking for it", async () => {
    const filters = [
      {},
      ...["id", "asset", "location", "createdBy", "company", "workOrder", "part"].map((field) => ({
        filterFields: [{ field, operation: "eq", value: a.ids[field === "id" ? "workOrder" : field === "createdBy" ? "me" : field] }],
        pageSize: 100,
      })),
    ];
    const calls: [string, string, unknown][] = [
      ...lists.map((path): [string, string, unknown] => ["GET", path, undefined]),
      ...searches.flatMap((path) => filters.map((f): [string, string, unknown] => ["POST", path, f])),
      ...analyticsPaths.map((p): [string, string, unknown] => ["POST", `/analytics/${p}`, RANGE]),
      ...analyticsPaths.map((p): [string, string, unknown] => ["POST", `/analytics/${p}?companyId=${a.ids.company}`, RANGE]),
      ["POST", `/work-orders/events?companyId=${a.ids.company}`, RANGE],
      ["POST", "/work-orders/events", RANGE],
      ["GET", `/shift-configurations/users?userIds=${a.ids.tech}`, undefined],
      ["GET", `/workload/overview?startDate=2030-01-01&endDate=2030-01-02&userIds=${a.ids.tech}`, undefined],
    ];
    const { leaks, crashes } = await attack(calls);
    expect({ leaks, crashes }).toEqual({ leaks: [], crashes: [] });
    for (const entity of exportsList) {
      const exported = await made(b.client, "GET", `/export/${entity}`);
      const csv = await (await fetch(exported.message.replace(ORIGIN, server.url))).text();
      expect(csv, entity).not.toMatch(/zza/i);
    }
  }, 120_000);

  it("cannot change, link or delete anything of A", async () => {
    const before = await snapshot();
    const calls = foreignAttempts([...writes, ...removals, ["POST", (o) => `/auth/switch-account?id=${o.tech}`]]);
    const { leaks, accepted, crashes } = await attack(calls);
    const changed = difference(before, await snapshot());
    expect({ leaks, crashes, accepted, changed }).toEqual({ leaks: [], crashes: [], accepted: [], changed: [] });
  }, 240_000);

  it("cannot reach A through an import", async () => {
    const before = await snapshot();
    const rows = [
      ["assets", { id: a.ids.asset, name: "stolen", locationName: "zza location" }],
      ["locations", { id: a.ids.location, name: "stolen" }],
      ["parts", { id: a.ids.part, name: "stolen" }],
      ["meters", { id: a.ids.meter, name: "stolen", assetName: "zza asset" }],
      ["work-orders", { id: a.ids.workOrder, title: "stolen" }],
      ["preventive-maintenances", { id: a.ids.pm, name: "stolen", title: "stolen", frequency: 1, recurrenceType: "DAILY", recurrenceBasedOn: "SCHEDULED_DATE" }],
    ] as const;
    for (const [path, row] of rows) {
      const reply = await b.client.post(`/import/${path}`, [row]);
      expect(reply.status, path).toBeLessThan(500);
    }
    const changed = difference(before, await snapshot());
    // Whatever the import did, A's rows stay as they were and nothing new points at them.
    expect(changed.filter((c) => c.startsWith("-") && c.includes("zza"))).toEqual([]);
    const { systemDb: db, asset, workOrder } = await import("../../server/db/index.ts");
    const { and, eq, or } = await import("drizzle-orm");
    expect(await db.select().from(asset).where(and(eq(asset.companyId, b.ids.company), eq(asset.locationId, a.ids.location)))).toEqual([]);
    expect(await db.select().from(workOrder).where(and(eq(workOrder.companyId, b.ids.company), or(eq(workOrder.assetId, a.ids.asset), eq(workOrder.locationId, a.ids.location))))).toEqual([]);
  });

  it("accepts the same requests for one's own records, so the refusals above are about ownership", async () => {
    const refused: string[] = [];
    for (const [method, path, body] of [...reads, ...writes, ...removals]) {
      const sent = body?.(b.ids);
      const reply = await b.client.request(method, path(b.ids), sent);
      // Saving a workflow replaces it.
      if (method === "PATCH" && path(b.ids).startsWith("/workflows/")) b.ids.workflow = (reply.body as Ids).id;
      // A record with history, or one other records point at, is kept: the owner got past every access check.
      if (reply.status === 409 && method === "DELETE" && /^\/(assets|locations|parts|part-categories|work-orders)\/\d+$/.test(path(b.ids))) continue;
      // So are the lines of the purchase order approved above.
      if (reply.status === 406 && method === "DELETE" && path(b.ids) === `/part-quantities/${b.ids.poLine}`) continue;
      if (reply.status >= 300) refused.push(`${line(method, path(b.ids), sent)} -> ${reply.status} ${JSON.stringify(reply.body).slice(0, 200)}`);
    }
    expect(refused).toEqual([]);
  }, 180_000);
});

describe.skipIf(!TEST_DATABASE_URL)("low-privilege roles", () => {
  let c: Seeded;

  beforeAll(async () => {
    c = await seed(server, "zzc");
    Object.assign(c.ids, { tag: "zzc", currency: 1 });
    c.ids.freshMeter = (await made(c.client, "POST", "/meters", { name: "fresh", asset: ref(c.ids.asset), updateFrequency: 1 })).id;
    c.ids.parentAsset = (await made(c.client, "POST", "/assets", { name: "parent asset" })).id;
    c.ids.parentLocation = (await made(c.client, "POST", "/locations", { name: "parent location" })).id;
  }, 120_000);

  /**
   * What each default role may write on records an administrator made. A view-only member writes
   * nothing; a requester may file requests only; a limited technician may write nothing it does not own.
   * Downloading a report stays open to anyone who may see the work order.
   */
  const allowed = (code: string, o: Ids): string[] =>
    ({
      VIEW_ONLY: [`POST /work-orders/report/${o.workOrder}`, `POST /work-orders/report/${o.workOrder}/stream`],
      REQUESTER: ["POST /requests"],
      LIMITED_TECHNICIAN: [],
    })[code]!;

  const forbiddenReads = (code: string, o: Ids): string[] => {
    const settings = [`/roles/${o.role}`, `/api-keys/${o.apiKey}`, `/workflows/${o.workflow}`, `/request-portals/${o.portal}`];
    const byCode: Record<string, string[]> = {
      VIEW_ONLY: settings,
      REQUESTER: [...settings, `/work-orders/${o.workOrder}`, `/assets/${o.asset}`, `/locations/${o.location}`, `/meters/${o.meter}`, `/parts/${o.part}`, `/users/${o.tech}`, `/requests/${o.request}`, `/files/${o.file}`, `/vendors/${o.vendor}`],
      LIMITED_TECHNICIAN: [...settings, `/work-orders/${o.workOrder}`, `/requests/${o.request}`, `/users/${o.tech}`, `/teams/${o.team}`, `/vendors/${o.vendor}`, `/customers/${o.customer}`, `/purchase-orders/${o.purchaseOrder}`, `/files/${o.file}`],
    };
    return byCode[code]!;
  };

  it.each(["VIEW_ONLY", "REQUESTER", "LIMITED_TECHNICIAN"])("%s writes and reads only what its role allows", async (code) => {
    const member = await join(server, c.client, code, `${code.toLowerCase()}-${randomUUID().slice(0, 6)}@example.test`);
    for (const path of forbiddenReads(code, c.ids)) {
      expect((await member.client.get(path)).status, path).toBe(403);
    }
    const accepted: string[] = [];
    for (const [method, path, body] of [...writes, ...removals]) {
      const reply = await member.client.request(method, path(c.ids), body?.(c.ids));
      expect(reply.status, `${method} ${path(c.ids)}`).toBeLessThan(500);
      if (method !== "GET" && reply.status < 300) accepted.push(`${method} ${path(c.ids).split("?")[0]}`);
    }
    expect(accepted.sort()).toEqual(allowed(code, c.ids).sort());
    // Attaching would hand back the file's link, so someone who cannot see it cannot attach it.
    if (code === "REQUESTER") {
      const taken = await member.client.post("/requests", { ...planning(c.ids, "taken"), customers: [], files: [ref(c.ids.file)] });
      expect(taken.status).toBe(403);
    }
  }, 120_000);
});

describe.skipIf(!TEST_DATABASE_URL)("public routes", () => {
  let other: string;

  beforeAll(async () => {
    other = (await made(b.client, "POST", "/request-portals", { title: "zzb public", fields: [] })).uuid;
  });

  const submit = (uuid: string, body: Record<string, unknown>) => server.client().post(`/requests/portal/${uuid}`, { title: "from outside", ...body });

  it("refuses references to anything the portal's company does not own", async () => {
    // B's portal, A's records. An asset or location a portal has no field for is ignored, not checked (security-accounts).
    for (const body of [{ files: [ref(a.ids.file)] }, { image: ref(a.ids.file) }]) {
      const reply = await submit(other, body);
      expect(reply.status, JSON.stringify(body)).toBe(400);
      expect(JSON.stringify(reply.body)).not.toMatch(/zza/i);
    }
  });

  it("validates input and hides unknown portals", async () => {
    expect((await submit(other, { title: "" })).status).toBe(400);
    expect((await submit(other, { title: "x".repeat(300) })).status).toBe(400);
    for (const path of ["/request-portals/public/nope", "/assets/public/mini/nope", "/locations/public/mini/nope"]) {
      expect((await server.client().get(path)).status, path).toBe(404);
    }
    expect((await submit(randomUUID(), {})).status).toBe(404);
    expect((await server.client().post(`/files/upload/request-portal/${randomUUID()}?type=IMAGE`)).status).toBe(404);
  });

  it("shows only its own company's records, and no accounts or secrets", async () => {
    // The portal asks for an asset but has no location field, so it lists no locations.
    expect((await server.client().get(`/locations/public/mini/${a.ids.portalUuid}`)).status).toBe(403);
    for (const path of [`/request-portals/public/${a.ids.portalUuid}`, `/assets/public/mini/${a.ids.portalUuid}`]) {
      const reply = await server.client().get(path);
      expect(reply.status, path).toBe(200);
      const text = JSON.stringify(reply.body);
      expect(text, path).not.toMatch(/zzb|@example\.test|password|"secret"/i);
    }
  });

  it("lets an upload be attached once, to a request of the same portal only", async () => {
    const form = new FormData();
    form.append("files", png());
    const sent = await server.client().request<{ id: number }[]>("POST", `/files/upload/request-portal/${a.ids.portalUuid}?type=IMAGE`, form);
    expect(sent.status).toBe(200);
    const [file] = sent.body;
    expect((await submit(other, { files: [ref(file!.id)] })).status).toBe(400);
    expect((await submit(a.ids.portalUuid, { files: [ref(file!.id)] })).status).toBe(200);
    expect((await submit(a.ids.portalUuid, { files: [ref(file!.id)] })).status).toBe(400);
  });

  it("limits how often one address can call any anonymous route", async () => {
    // Server modules are imported late: they read the environment startServer() sets.
    const { config } = await import("../../server/config.ts");
    const routes: [string, string][] = [
      ["POST", "/auth/signup"],
      ["POST", "/auth/signin-ldap"],
      ["GET", "/auth/activate-account?token=x"],
      ["GET", "/auth/delete-account-confirm?token=x"],
      ["POST", "/auth/activate-account"],
      ["POST", "/auth/delete-account-confirm"],
      ["GET", "/auth/resetpwd?email=nobody@example.test"],
      ["POST", "/auth/resetpwd"],
      ["GET", `/request-portals/public/${a.ids.portalUuid}`],
      ["POST", `/requests/portal/${a.ids.portalUuid}`],
    ];
    config.RATE_LIMIT_ENABLED = "true";
    try {
      const anonymous = server.client();
      let status = 0;
      for (let i = 0; i < 40 && status !== 429; i++) status = (await anonymous.get(`/request-portals/public/${a.ids.portalUuid}`)).status;
      expect(status).toBe(429);
      // The budget is shared, so every one of them is now closed to this address.
      for (const [method, path] of routes) {
        expect((await anonymous.request(method, path, method === "POST" ? {} : undefined)).status, path).toBe(429);
      }
    } finally {
      config.RATE_LIMIT_ENABLED = "false";
    }
  });
});

describe.skipIf(!TEST_DATABASE_URL)("review findings", () => {
  it("keeps someone who manages people from taking over a stronger account", async () => {
    const owner = (await made(a.client, "GET", "/auth/me")).id as number;
    const roles = await made<any[]>(a.client, "GET", "/roles");
    const manager = await made(a.client, "POST", "/roles", {
      name: `managers ${randomUUID().slice(0, 6)}`,
      viewPermissions: ["PEOPLE_AND_TEAMS"],
      createPermissions: ["PEOPLE_AND_TEAMS"],
      editOtherPermissions: ["PEOPLE_AND_TEAMS"],
    });
    const email = `manager-${randomUUID().slice(0, 6)}@example.test`;
    const invited = await made(a.client, "POST", "/users/invite", { role: ref(manager.id), emails: [email] });
    const client = server.client();
    const token = new URL(invited.links[0].url).searchParams.get("token");
    const signed = await made(client, "POST", "/auth/signup", {
      email, password: PASSWORD, firstName: "Mana", lastName: "Ger", role: ref(manager.id), invitationToken: token,
    });
    const admin = ref(roles.find((r) => r.code === "ADMIN").id);

    expect((await client.post("/users/invite", { role: admin, emails: [`x${email}`] })).status).toBe(403);
    expect((await client.patch(`/users/${owner}/role?role=${manager.id}`)).status).toBe(403);
    expect((await client.patch(`/users/${owner}`, { firstName: "a", lastName: "b", newPassword: PASSWORD })).status).toBe(403);
    expect((await client.patch(`/users/${owner}/disable`)).status).toBe(403);
    expect((await client.patch(`/users/${owner}/enable`)).status).toBe(403);
    expect((await client.patch(`/users/${signed.user.id}`, { firstName: "a", lastName: "b", newPassword: PASSWORD })).status).toBe(406);
  });

  it("asks an import that changes a record for the right to edit it", async () => {
    const technician = await join(server, a.client, "TECHNICIAN", `tech-${randomUUID().slice(0, 6)}@example.test`);
    const reply = await technician.client.post("/import/work-orders", [{ id: a.ids.workOrder, title: "rewritten", status: "OPEN" }]);
    expect(reply.status).toBe(403);
    expect((await made(a.client, "GET", `/work-orders/${a.ids.workOrder}`)).title).not.toBe("rewritten");
  });

  it("neutralises a spreadsheet formula followed by a line break", async () => {
    await made(a.client, "POST", "/work-orders", { title: "=1+1\nx" });
    const link = new URL((await made(a.client, "GET", "/export/work-orders")).message);
    const csv = await (await fetch(`${server.url}${link.pathname}${link.search}`)).text();
    expect(csv).toContain(`"'=1+1`);
  });

  it("neutralises a formula behind white space or in full-width signs, and leaves plain text alone", async () => {
    const barcodes = [" =1+1", "\u00A0@SUM(1)", "\n+1", "\uFF1D1+1", " plain", "a=b"];
    for (const [i, barcode] of barcodes.entries()) await made(a.client, "POST", "/parts", { name: `Formula ${i}`, barcode });
    const link = new URL((await made(a.client, "GET", "/export/parts")).message);
    const csv = await (await fetch(`${server.url}${link.pathname}${link.search}`)).text();
    for (const barcode of barcodes.slice(0, 4)) expect(csv).toContain(`"'${barcode}`);
    for (const barcode of barcodes.slice(4)) {
      expect(csv).toContain(barcode);
      expect(csv).not.toContain(`'${barcode}`);
    }
    // The guard comes off again when the file is imported.
    const form = new FormData();
    form.append("file", new File([csv], "parts.csv", { type: "text/csv" }));
    const reply = await a.client.request("POST", "/import/parts", form);
    expect(reply.status, JSON.stringify(reply.body)).toBe(200);
    const found = await made(a.client, "POST", "/parts/search", { filterFields: [{ field: "name", operation: "eq", value: "Formula 0" }], pageNum: 0, pageSize: 10 });
    expect(found.content[0].barcode).not.toContain("'");
  });

  it("does not let a dot segment reach the rest of Better Auth", async () => {
    const { connect } = await import("node:net");
    const { hostname, port } = new URL(server.url);
    const answer = await new Promise<string>((resolve, reject) => {
      let text = "";
      const socket = connect(Number(port), hostname, () =>
        socket.write(`POST /api/auth/sign-out/%2e%2e/update-user HTTP/1.1\r\nHost: ${hostname}\r\nOrigin: ${ORIGIN}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n`),
      );
      socket.on("data", (chunk) => (text += chunk));
      socket.on("end", () => resolve(text));
      socket.on("error", reject);
    });
    // The app's own sign-in refusal, not Better Auth's.
    expect(answer).toContain('"success":false');
  });

  it("limits the number of files in one upload", async () => {
    const form = new FormData();
    for (let i = 0; i < 51; i++) form.append("files", png());
    expect((await a.client.request("POST", "/files/upload?type=IMAGE&hidden=false", form)).status).toBe(400);
  });
});

describe.skipIf(!TEST_DATABASE_URL)("sign-up settings", () => {
  it("tells the forms how long a password must be", async () => {
    expect((await made(server.client(), "GET", "/instance-config")).passwordMinLength).toBe(12);
  });
});
