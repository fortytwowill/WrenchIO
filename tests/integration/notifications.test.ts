/** Notifications, e-mails in every language, the PDF report and webhooks. */
import { createHmac } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import type * as Webhooks from "../../server/lib/webhooks.ts";
import { type Mailbox, pdfText, startMailbox, untranslated } from "./mailbox.ts";
import { type Client, PASSWORD, startServer, TEST_DATABASE_URL, type TestServer } from "./support.ts";
import { asSystem } from "../../server/db/scope.ts";

// Delivery connects to the checked address itself; a test points that at its own receiver.
const reroute = vi.hoisted(() => ({ port: 0 }));
vi.mock("../../server/lib/webhooks.ts", async (importOriginal) => {
  const real = await importOriginal<typeof Webhooks>();
  const postToTarget: typeof real.postToTarget = (target, ...rest) =>
    real.postToTarget(
      reroute.port ? { url: new URL(`http://127.0.0.1:${reroute.port}${target.url.pathname}`), address: "127.0.0.1", family: 4 } : target,
      ...rest,
    );
  return { ...real, postToTarget };
});

const DAY = 86_400_000;
type Row = Record<string, any>;
interface Person {
  client: Client;
  id: number;
  email: string;
}

const LANGUAGES = [
  { locale: "en-CA", language: "EN", workOrder: "New work order", report: "Work order report", file: "Work Order Report", assigned: "assigned" },
  { locale: "fr-CA", language: "FR", workOrder: "bon de travail", report: "Rapport de bon de travail", file: "Rapport", assigned: "assign" },
  { locale: "es-419", language: "ES", workOrder: "orden de trabajo", report: "Informe de orden de trabajo", file: "Informe", assigned: "asign" },
] as const;

describe("message catalogs", () => {
  test("every language has every key, with the same placeholders", async () => {
    const { messages } = await import("../../server/i18n/index.ts");
    const shape = (locale: keyof typeof messages) =>
      Object.entries(messages[locale])
        .flatMap(([area, entries]) => Object.entries(entries).map(([key, text]) => `${area}.${key} ${[...new Set(text.match(/\{\{\w+\}\}/g))].sort().join("")}`))
        .sort();
    for (const locale of ["fr-CA", "es-419"] as const) expect(shape(locale)).toEqual(shape("en-CA"));
  });
});

describe.skipIf(!TEST_DATABASE_URL)("notifications", () => {
  let server: TestServer;
  let box: Mailbox;
  let data: typeof import("../../server/db/index.ts");

  beforeAll(async () => {
    box = await startMailbox();
    server = await startServer({ SMTP_URL: box.url, EMAIL_NOTIFICATIONS: "true", INVITATION_VIA_EMAIL: "true" });
    data = await import("../../server/db/index.ts");
  }, 90_000);
  afterAll(async () => {
    await server?.stop();
    box?.stop();
  });

  const ok = async <T = Row>(reply: Promise<{ status: number; body: unknown }>): Promise<T> => {
    const { status, body } = await reply;
    expect({ status, body: status === 200 ? "" : body }).toEqual({ status: 200, body: "" });
    return body as T;
  };

  /** A company of the given language and a colleague who joins through the mailed invitation. */
  async function team(language: string) {
    const email = `boss-${crypto.randomUUID().slice(0, 8)}@example.test`;
    const client = server.client();
    const made = await ok(client.post("/auth/signup", { email, password: PASSWORD, firstName: "Boss", lastName: "Admin", phone: "5550100", companyName: `${language} Inc`, employeesCount: 3, language }));
    const boss: Person = { client, id: made.user.id, email };
    const preferences = async () => (await data.systemDb.select().from(data.companySettings).where(eq(data.companySettings.id, made.user.companySettingsId)))[0]!.generalPreferencesId!;
    return { boss, preferences, join: (as: string, code = "LIMITED_ADMIN") => invite(boss, as, code) };
  }

  async function invite(boss: Person, language: string, code: string): Promise<Person> {
    const email = `mate-${crypto.randomUUID().slice(0, 8)}@example.test`;
    const roles = await ok<Row[]>(boss.client.get("/roles"));
    const role = { id: roles.find((r) => r.code === code)!.id };
    await ok(boss.client.post("/users/invite", { role, emails: [email] }));
    const link = /href="([^"]*\/sign-up[^"]*)"/.exec(box.to(email)[0]!.html)![1]!.replace(/&#38;/g, "&");
    const client = server.client();
    const made = await ok(
      client.post("/auth/signup", { email, password: PASSWORD, firstName: `Mate ${language}`, lastName: "Member", phone: "5550101", role, invitationToken: new URL(link).searchParams.get("token"), language }),
    );
    return { client, id: made.user.id, email };
  }

  /** Every mail must be complete in its language: no keys, no placeholders, no holes. */
  function clean() {
    for (const mail of box.mails) expect({ subject: mail.subject, left: untranslated(`${mail.subject}\n${mail.html.replace(/https?:[^"<\s]+/g, "")}`) }).toEqual({ subject: mail.subject, left: [] });
  }
  const langOf = (mail: { html: string }) => /<html lang="([^"]+)"/.exec(mail.html)![1];
  const notices = async (person: Person) => (await data.systemDb.select().from(data.notification).where(eq(data.notification.userId, person.id))).map((n) => n.message);

  test("an address left on a public request form gets only so many status mails", async () => {
    const { boss } = await team("EN");
    const portal = await ok(boss.client.post("/request-portals", { title: "Tenants", fields: [{ type: "CONTACT" }] }));
    const contact = `stranger-${crypto.randomUUID().slice(0, 8)}@example.test`;
    await ok(server.client().post(`/requests/portal/${portal.uuid}`, { title: "Door", contact }));
    const [wanted] = await data.systemDb.select().from(data.request).where(eq(data.request.contact, contact));
    const order = await ok(boss.client.patch(`/requests/${wanted!.id}/approve`, {}));
    box.clear();
    for (let i = 0; i < 12; i++) await ok(boss.client.patch(`/work-orders/${order.id}/change-status`, { status: i % 2 ? "ON_HOLD" : "IN_PROGRESS" }));
    expect(box.to(contact)).toHaveLength(10);

    // Written another way it is still that address.
    const other = `${contact},again`;
    await ok(server.client().post(`/requests/portal/${portal.uuid}`, { title: "Door", contact: other }));
    const [again] = await data.systemDb.select().from(data.request).where(eq(data.request.contact, other));
    const next = await ok(boss.client.patch(`/requests/${again!.id}/approve`, {}));
    await ok(boss.client.patch(`/work-orders/${next.id}/change-status`, { status: "IN_PROGRESS" }));
    expect(box.to(contact)).toHaveLength(10);
  }, 60_000);

  for (const spec of LANGUAGES) {
    test(`${spec.locale}: every mail of a work order's and a request's life arrives translated`, async () => {
      box.clear();
      const { boss, preferences, join } = await team(spec.language);
      const mate = await join(spec.language);
      expect(box.to(mate.email).map(langOf)).toEqual([spec.locale]);
      clean();
      box.clear();

      const order = await ok(boss.client.post("/work-orders", { title: "Pump", assignedTo: [{ id: mate.id }] }));
      expect(box.to(mate.email)).toHaveLength(1);
      expect(box.to(mate.email)[0]!.subject.toLowerCase()).toContain(spec.workOrder.toLowerCase());
      await ok(mate.client.post("/comments", { workOrder: { id: order.id }, content: `@[Boss](user:${boss.id}) look` }));
      const comment = await ok<Row[] | Row>(boss.client.post("/comments/search/" + order.id, { filterFields: [], pageNum: 0, pageSize: 5 }));
      await ok(mate.client.patch(`/comments/${(Array.isArray(comment) ? comment : comment.content)[0].id}`, { content: "looked" }));
      await ok(boss.client.patch(`/work-orders/${order.id}/change-status`, { status: "COMPLETE", feedback: "ok" }));
      await ok(boss.client.del(`/work-orders/${order.id}`));

      await data.systemDb.update(data.generalPreferences).set({ woUpdateForRequesters: true }).where(eq(data.generalPreferences.id, await preferences()));
      const tenant = await join(spec.language, "REQUESTER");
      const wanted = await ok(tenant.client.post("/requests", { title: "Door" }));
      const unwanted = await ok(tenant.client.post("/requests", { title: "Window" }));
      const made = await ok(boss.client.patch(`/requests/${wanted.id}/approve`, {}));
      await ok(boss.client.patch(`/work-orders/${made.id}/change-status`, { status: "IN_PROGRESS" }));
      await ok(boss.client.patch(`/requests/${unwanted.id}/cancel?reason=no`));

      const part = await ok(boss.client.post("/parts", { name: "Belt", quantity: 10, minQuantity: 5, cost: 2, assignedTo: [{ id: mate.id }] }));
      await ok(boss.client.patch(`/parts/${part.id}`, { name: "Belt", quantity: 1, minQuantity: 5, cost: 2, assignedTo: [{ id: mate.id }] }));

      const templates = new Set(box.mails.map((m) => m.subject));
      expect(templates.size).toBeGreaterThanOrEqual(8);
      expect(new Set(box.mails.map(langOf))).toEqual(new Set([spec.locale]));
      clean();
      const inbox = await notices(mate);
      expect(inbox.length).toBeGreaterThanOrEqual(3);
      expect(inbox.flatMap(untranslated)).toEqual([]);
      expect(inbox.join("\n").toLowerCase()).toContain(spec.assigned);
    }, 60_000);

    test(`${spec.locale}: the PDF report is complete and is mailed to the customer`, async () => {
      box.clear();
      const { boss } = await team(spec.language);
      const customer = await ok(boss.client.post("/customers", { name: "Acme", email: `acme-${spec.locale}@example.test` }));
      const location = await ok(boss.client.post("/locations", { name: "Hall", address: "1 Main St" }));
      const order = await ok(boss.client.post("/work-orders", { title: "Boiler overhaul", description: "Full service", priority: "HIGH", location: { id: location.id }, customers: [{ id: customer.id }], primaryUser: { id: boss.id }, estimatedDuration: 2, dueDate: new Date() }));
      const other = await ok(boss.client.post("/work-orders", { title: "Second job" }));
      await ok(boss.client.post("/relations", { parent: { id: order.id }, child: { id: other.id }, relationType: "BLOCKS" }));
      await ok(boss.client.patch(`/tasks/work-order/${order.id}`, [{ label: "Check valve", taskType: "SUBTASK" }]));
      await ok(boss.client.post("/labors", { workOrder: { id: order.id }, startedAt: new Date(), duration: 93_600, hourlyRate: 10, assignedTo: { id: boss.id } }));
      await ok(boss.client.post("/additional-costs", { workOrder: { id: order.id }, cost: 12, description: "Gasket" }));
      await ok(boss.client.post("/comments", { workOrder: { id: order.id }, content: "All good" }));
      await ok(boss.client.patch(`/work-orders/${order.id}/change-status`, { status: "ON_HOLD" }));
      await ok(boss.client.patch(`/work-orders/${order.id}/change-status`, { status: "COMPLETE", feedback: "Done", signature: null }));
      box.clear();

      await ok(boss.client.post(`/work-orders/${order.id}/report/send`, { customers: [{ id: customer.id }], message: "See attached" }));
      const [mail] = box.to(`acme-${spec.locale}@example.test`);
      expect(mail!.subject).toBe(spec.report);
      expect(mail!.html).toContain("See attached");
      clean();
      const [attachment] = mail!.attachments;
      expect(attachment!.filename).toContain(spec.file);
      const text = pdfText(attachment!.bytes);
      for (const piece of ["Boiler overhaul", "Full service", "Check valve", "Gasket", "All good", "Second job", "Hall", "Acme"]) expect(text).toContain(piece);
      expect(untranslated(text)).toEqual([]);

      const stream = await boss.client.post<string>(`/work-orders/report/${order.id}/stream`, {});
      expect(stream.status).toBe(200);
      expect(stream.headers.get("content-type")).toContain("application/pdf");
      const stored = await ok(boss.client.get(`/work-orders/report/${order.id}`));
      const fetched = await fetch(new URL(new URL(stored.message).pathname + new URL(stored.message).search, server.url));
      expect(Buffer.from(await fetched.arrayBuffer()).subarray(0, 4).toString()).toBe("%PDF");
      expect((await (await server.signUp("report-stranger")).client.get(`/work-orders/report/${order.id}`)).status).toBeGreaterThanOrEqual(403);
    }, 60_000);
  }

  test("one assignment to people of different languages reaches each in their own", async () => {
    const { boss, join } = await team("EN");
    const french = await join("FR", "TECHNICIAN");
    const spanish = await join("ES", "TECHNICIAN");
    box.clear();
    await ok(boss.client.post("/work-orders", { title: "Shared", assignedTo: [{ id: french.id }, { id: spanish.id }] }));
    expect(box.to(french.email).map(langOf)).toEqual(["fr-CA"]);
    expect(box.to(spanish.email).map(langOf)).toEqual(["es-419"]);
    expect(box.to(boss.email)).toEqual([]);
    expect(await notices(french)).not.toEqual(await notices(spanish));

    box.clear();
    await ok(server.client().post("/auth/request-password-reset", { email: french.email, redirectTo: "/reset-password" }));
    await expect.poll(() => box.to(french.email).map(langOf)).toEqual(["fr-CA"]);
    clean();
  });

  test("respects each person's preferences, and lets only them read their notifications", async () => {
    const { boss, join } = await team("EN");
    const quiet = await join("EN", "TECHNICIAN");
    const settings = (await ok(quiet.client.get("/auth/me"))).userSettingsId;
    await ok(quiet.client.patch(`/user-settings/${settings}`, { emailUpdatesForWorkOrders: false }));
    box.clear();
    await ok(boss.client.post("/work-orders", { title: "Silent", assignedTo: [{ id: quiet.id }] }));
    expect(box.to(quiet.email)).toEqual([]);

    const list = await ok<Row[]>(quiet.client.get("/notifications"));
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ seen: false, notificationType: "WORK_ORDER" });
    expect((await boss.client.patch(`/notifications/${list[0]!.id}`, { seen: true })).status).toBeGreaterThanOrEqual(403);
    await ok(quiet.client.patch(`/notifications/${list[0]!.id}`, { seen: true }));
    await ok(boss.client.post("/work-orders", { title: "Silent 2", assignedTo: [{ id: quiet.id }] }));
    const elsewhere = { origin: "https://elsewhere.test" };
    expect((await quiet.client.request("GET", "/notifications/read-all", undefined, elsewhere)).status).not.toBe(200);
    expect((await quiet.client.request("POST", "/notifications/read-all", {}, elsewhere)).status).toBe(403);
    expect((await ok<Row[]>(quiet.client.get("/notifications"))).map((n) => n.seen)).toEqual([true, false]);
    await ok(quiet.client.post("/notifications/read-all"));
    expect((await ok<Row[]>(quiet.client.get("/notifications"))).map((n) => n.seen)).toEqual([true, true]);
  });

  test("tells a meter's people when a reading passes its trigger", async () => {
    const { boss, join } = await team("EN");
    const reader = await join("EN", "TECHNICIAN");
    const asset = await ok(boss.client.post("/assets", { name: "Generator" }));
    const meter = await ok(boss.client.post("/meters", { name: "Hours", unit: "h", updateFrequency: 1, asset: { id: asset.id }, users: [{ id: reader.id }] }));
    await ok(boss.client.post("/work-order-meter-triggers", { name: "Low", title: "Refill", triggerCondition: "LESS_THAN", value: 20, meter: { id: meter.id } }));
    await ok(boss.client.post("/readings", { value: 3, meter: { id: meter.id } }));
    const found = (await notices(reader)).filter((m) => m.includes("Hours"));
    expect(found).toHaveLength(1);
    expect(found.flatMap(untranslated)).toEqual([]);
  });

  test("reminds of a coming maintenance in the company's language", async () => {
    const { boss, preferences } = await team("FR");
    await data.systemDb.update(data.generalPreferences).set({ daysBeforePrevMaintNotification: 5 }).where(eq(data.generalPreferences.id, await preferences()));
    box.clear();
    const pm = await ok(boss.client.post("/preventive-maintenances", { title: "Filtre", name: "Filtre", frequency: 1, recurrenceType: "MONTHLY", recurrenceBasedOn: "SCHEDULED_DATE", startsOn: new Date(Date.now() + 2 * DAY) }));
    const { runSchedules } = await import("../../server/services/schedules.ts");
    await asSystem(() => runSchedules([pm.schedule.id]));
    expect(box.to(boss.email)).toHaveLength(1);
    expect(box.to(boss.email)[0]!.html).toContain(`/preventive-maintenances/${pm.id}`);
    expect(langOf(box.to(boss.email)[0]!)).toBe("fr-CA");
    clean();
  });

  test("takes at most a year's notice, and reads a longer one stored before as a year", async () => {
    const { boss, preferences } = await team("EN");
    const id = await preferences();
    const set = async (days: number) => (await boss.client.patch(`/general-preferences/${id}`, { daysBeforePrevMaintNotification: days })).status;
    expect(await set(365)).toBe(200);
    expect(await set(366)).toBe(400);
    expect(await set(-1)).toBe(400);
    // So far ahead that no date holds it.
    await data.systemDb.update(data.generalPreferences).set({ daysBeforePrevMaintNotification: 2_000_000_000 }).where(eq(data.generalPreferences.id, id));
    box.clear();
    // Saving a schedule sends what is due at once.
    await ok(boss.client.post("/preventive-maintenances", { title: "Pump", name: "Pump", frequency: 1, recurrenceType: "MONTHLY", recurrenceBasedOn: "SCHEDULED_DATE", startsOn: new Date(Date.now() + 40 * DAY) }));
    expect(box.to(boss.email)).toHaveLength(1);
    clean();
  });

  test("queues signed webhooks for the subscribed events, delivers them and retries failures", async () => {
    const { boss } = await team("EN");
    expect((await boss.client.post("/webhook-endpoints", { url: "http://127.0.0.1:9/x", event: "NEW_WORK_ORDER" })).status).toBe(400);
    const url = "http://93.184.216.34/hook";
    const created = await ok(boss.client.post("/webhook-endpoints", { url, event: "NEW_WORK_ORDER", serialize: true }));
    await ok(boss.client.post("/webhook-endpoints", { url, event: "WORK_ORDER_STATUS_CHANGE", workOrderStatuses: ["COMPLETE"] }));
    const [endpoint] = await data.systemDb.select().from(data.webhookEndpoint).where(eq(data.webhookEndpoint.id, created.id));

    const { boss: queue } = await import("../../server/jobs/queue.ts");
    const { default: job } = await import("../../server/jobs/webhook-delivery.job.ts");
    const { open } = await import("../../server/lib/secret-seal.ts");
    const queued = async () => (await queue.fetch<any>("webhook-delivery", { batchSize: 50 })).map((j) => j.data);
    await queued();
    const order = await ok(boss.client.post("/work-orders", { title: "Hooked" }));
    await ok(boss.client.patch(`/work-orders/${order.id}/change-status`, { status: "ON_HOLD" }));
    const first = await queued();
    expect(first.map((d) => d.event)).toEqual(["NEW_WORK_ORDER"]);
    await ok(boss.client.patch(`/work-orders/${order.id}/change-status`, { status: "COMPLETE", feedback: "ok" }));
    expect((await queued()).map((d) => d.event)).toEqual(["WORK_ORDER_STATUS_CHANGE"]);

    // The validator refuses local addresses, so the public one is rerouted to a receiver here.
    const got: { headers: Headers; body: string }[] = [];
    let answer = 500;
    const receiver = Bun.serve({ port: 0, fetch: async (r) => (got.push({ headers: r.headers, body: await r.text() }), new Response(null, { status: answer })) });
    reroute.port = receiver.port!;
    try {
      await expect(asSystem(() => job.handler(first[0]))).rejects.toThrow("500");
      answer = 200;
      await asSystem(() => job.handler(first[0]));
    } finally {
      reroute.port = 0;
      await receiver.stop(true);
    }
    const sent = got[1]!;
    const signed = (text: string) => createHmac("sha256", open(endpoint!.secret)).update(text).digest("hex");
    expect(sent.headers.get("x-webhook-signature")).toBe(signed(sent.body));
    const covered = ["timestamp", "id", "event"].map((name) => sent.headers.get(`x-webhook-${name}`));
    expect(covered).not.toContain(null);
    expect(sent.headers.get("x-webhook-signature-v2")).toBe(signed([...covered, sent.body].join(".")));
    expect(sent.headers.get("x-webhook-event")).toBe("NEW_WORK_ORDER");
    expect(sent.headers.get("x-webhook-id")).toBe(first[0].deliveryId);
    expect(JSON.parse(sent.body)).toMatchObject({ workOrderId: order.id, newWorkOrder: { title: "Hooked" } });
  });
  test("delivers one company's webhooks while another's receivers do not answer", async () => {
    const [slow, prompt] = [await team("EN"), await team("EN")];
    const { boss: queue, consume } = await import("../../server/jobs/queue.ts");
    const { default: job } = await import("../../server/jobs/webhook-delivery.job.ts");
    while ((await queue.fetch("webhook-delivery", { batchSize: 50 })).length) continue;
    const hook = (path: string) => ({ url: `http://93.184.216.34/${path}`, event: "NEW_LOCATION" });
    for (let i = 0; i < 12; i++) await ok(slow.boss.client.post("/webhook-endpoints", hook("slow")));
    await ok(prompt.boss.client.post("/webhook-endpoints", hook("prompt")));

    const got: string[] = [];
    const released = Promise.withResolvers<void>();
    const arrived = Promise.withResolvers<void>();
    const receiver = Bun.serve({
      port: 0,
      fetch: async (r) => {
        const path = new URL(r.url).pathname;
        got.push(path);
        if (path === "/prompt") arrived.resolve();
        else await released.promise;
        return new Response();
      },
    });
    reroute.port = receiver.port!;
    try {
      await ok(slow.boss.client.post("/locations", { name: "Slow" }));
      await ok(prompt.boss.client.post("/locations", { name: "Prompt" }));
      await consume(job as Parameters<typeof consume>[0]);
      await Promise.race([arrived.promise, Bun.sleep(12_000)]);
      expect(got).toContain("/prompt");
      expect(got.filter((path) => path === "/slow").length).toBeLessThanOrEqual(2);
    } finally {
      released.resolve();
      await queue.offWork(job.name);
      reroute.port = 0;
      await receiver.stop(true);
    }
  });

  test("limits a company to 100 webhooks", async () => {
    const { boss } = await team("EN");
    const hook = { url: "http://93.184.216.34/hook", event: "NEW_LOCATION" };
    const first = await ok(boss.client.post("/webhook-endpoints", hook));
    const [row] = await data.systemDb.select().from(data.webhookEndpoint).where(eq(data.webhookEndpoint.id, first.id));
    const { id: _, ...values } = row!;
    await data.systemDb.insert(data.webhookEndpoint).values(Array.from({ length: 98 }, () => values));
    const replies = await Promise.all([1, 2, 3].map(() => boss.client.post("/webhook-endpoints", hook)));
    expect(replies.map((r) => r.status).sort()).toEqual([200, 400, 400]);
  });

  test("queues the purchase order and overdue work order webhooks", async () => {
    const { boss } = await team("EN");
    const url = "http://93.184.216.34/hook";
    for (const event of ["NEW_PURCHASE_ORDER", "PURCHASE_ORDER_CHANGE", "PURCHASE_ORDER_STATUS_CHANGE", "WORK_ORDER_OVERDUE"])
      await ok(boss.client.post("/webhook-endpoints", { url, event, serialize: event === "NEW_PURCHASE_ORDER" }));
    const { boss: queue } = await import("../../server/jobs/queue.ts");
    const queued = async () =>
      (await queue.fetch<any>("webhook-delivery", { batchSize: 50 }))
        .map((j) => ({ event: j.data.event as string, body: JSON.parse(j.data.body) as Row }))
        .sort((a, b) => a.event.localeCompare(b.event));
    const events = async () => (await queued()).map((d) => d.event);
    await queued();

    const part = await ok(boss.client.post("/parts", { name: "Belt", cost: 2, quantity: 0, minQuantity: 0 }));
    const order = await ok(boss.client.post("/purchase-orders", { name: "Spares" }));
    const [created] = await queued();
    expect(created).toMatchObject({ event: "NEW_PURCHASE_ORDER", body: { purchaseOrderId: order.id, newPurchaseOrder: { name: "Spares" } } });

    await ok(boss.client.patch(`/purchase-orders/${order.id}`, { name: "Spare belts" }));
    const [changed] = await queued();
    expect(changed).toMatchObject({ event: "PURCHASE_ORDER_CHANGE", body: { changedPurchaseOrder: { name: "Spare belts" } } });

    const lines = [{ quantity: 3, part: { id: part.id } }];
    await ok(boss.client.patch(`/part-quantities/purchase-order/${order.id}`, lines));
    expect(await events()).toEqual(["PURCHASE_ORDER_CHANGE"]);
    await ok(boss.client.patch(`/part-quantities/purchase-order/${order.id}`, lines));
    expect(await events()).toEqual([]);

    await ok(boss.client.patch(`/purchase-orders/${order.id}/respond?approved=false`, {}));
    const rejected = await queued();
    expect(rejected.map((d) => d.event)).toEqual(["PURCHASE_ORDER_CHANGE", "PURCHASE_ORDER_STATUS_CHANGE"]);
    expect(rejected[1]!.body).toMatchObject({ newStatus: "REJECTED", changedPurchaseOrder: { status: "REJECTED" } });
    await ok(boss.client.patch(`/purchase-orders/${order.id}/respond?approved=false`, {}));
    expect(await events()).toEqual([]);

    const { emitOverdue } = await import("../../server/jobs/work-order-overdue.job.ts");
    const work = await ok(boss.client.post("/work-orders", { title: "Late", dueDate: new Date(Date.now() + 60_000) }));
    await ok(boss.client.post("/work-orders", { title: "Long overdue", dueDate: new Date(Date.now() - 2 * DAY) }));
    const later = new Date(Date.now() + 120_000);
    const down = vi.spyOn(queue, "send").mockRejectedValueOnce(new Error("queue down"));
    await asSystem(() => emitOverdue(later));
    down.mockRestore();
    expect(await events()).toEqual([]);
    await asSystem(() => emitOverdue(later));
    expect(await queued()).toMatchObject([{ event: "WORK_ORDER_OVERDUE", body: { workOrderId: work.id, workOrderTitle: "Late" } }]);
    await asSystem(() => emitOverdue(later));
    expect(await events()).toEqual([]);
  });

  test("purchase order webhooks follow single lines and workflow rules", async () => {
    const { boss } = await team("EN");
    for (const event of ["NEW_PURCHASE_ORDER", "PURCHASE_ORDER_CHANGE", "PURCHASE_ORDER_STATUS_CHANGE"])
      await ok(boss.client.post("/webhook-endpoints", { url: "http://93.184.216.34/hook", event, serialize: event === "NEW_PURCHASE_ORDER" }));
    const { boss: queue } = await import("../../server/jobs/queue.ts");
    const queued = async () =>
      (await queue.fetch<any>("webhook-delivery", { batchSize: 50 }))
        .map((j) => ({ event: j.data.event as string, body: JSON.parse(j.data.body) as Row }))
        .sort((a, b) => a.event.localeCompare(b.event));
    const events = async () => (await queued()).map((d) => d.event);
    await queued();

    const part = await ok(boss.client.post("/parts", { name: "Seal", cost: 2, quantity: 0, minQuantity: 0 }));
    const order = await ok(boss.client.post("/purchase-orders", { name: "Seals" }));
    await queued();
    const line = await ok(boss.client.post("/part-quantities", { quantity: 1, part: { id: part.id }, purchaseOrder: { id: order.id } }));
    expect(await events()).toEqual(["PURCHASE_ORDER_CHANGE"]);
    await ok(boss.client.patch(`/part-quantities/${line.id}`, { quantity: 4 }));
    expect(await events()).toEqual(["PURCHASE_ORDER_CHANGE"]);
    await ok(boss.client.patch(`/part-quantities/${line.id}`, { quantity: 4 }));
    expect(await events()).toEqual([]);
    await ok(boss.client.del(`/part-quantities/${line.id}`));
    expect(await events()).toEqual(["PURCHASE_ORDER_CHANGE"]);

    const vendor = await ok(boss.client.post("/vendors", { name: "Acme", companyName: "Acme", rate: 1, customFields: [] }));
    const rule = (action: Row) => ok(boss.client.post("/workflows", { title: "rule", mainCondition: "PURCHASE_ORDER_CREATED", action, secondaryConditions: [] }));
    const assign = await rule({ purchaseOrderAction: "ASSIGN_VENDOR", vendor: { id: vendor.id } });
    await ok(boss.client.post("/purchase-orders", { name: "Assigned" }));
    const assigned = await queued();
    expect(assigned.map((d) => d.event)).toEqual(["NEW_PURCHASE_ORDER", "PURCHASE_ORDER_CHANGE"]);
    expect(assigned[1]!.body.changedPurchaseOrder.vendor.id).toBe(vendor.id);
    // Queued before the rule ran.
    expect(assigned[0]!.body.newPurchaseOrder.vendor).toBeNull();
    await ok(boss.client.post("/purchase-orders", { name: "Has it", vendor: { id: vendor.id } }));
    expect(await events()).toEqual(["NEW_PURCHASE_ORDER"]);

    await ok(boss.client.del(`/workflows/${assign.id}`));
    await rule({ purchaseOrderAction: "APPROVE" });
    await ok(boss.client.post("/purchase-orders", { name: "Approved", partQuantities: [{ quantity: 2, part: { id: part.id } }] }));
    const approved = await queued();
    expect(approved.map((d) => d.event)).toEqual(["NEW_PURCHASE_ORDER", "PURCHASE_ORDER_CHANGE", "PURCHASE_ORDER_STATUS_CHANGE"]);
    expect(approved[2]!.body).toMatchObject({ newStatus: "APPROVED", changedPurchaseOrder: { status: "APPROVED" } });
  });
});
