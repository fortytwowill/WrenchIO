/** The copy of an e-mailed report that its sender gets shows them no labour cost they may not see. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Mailbox, pdfText, startMailbox } from "./mailbox.ts";
import { type Client, PASSWORD, startServer, TEST_DATABASE_URL, type TestServer } from "./support.ts";

describe.skipIf(!TEST_DATABASE_URL)("the sender's copy of a report", () => {
  let server: TestServer;
  let box: Mailbox;
  beforeAll(async () => {
    box = await startMailbox();
    server = await startServer({ SMTP_URL: box.url, EMAIL_NOTIFICATIONS: "true" });
  }, 120_000);
  afterAll(async () => {
    await server?.stop();
    box?.stop();
  });

  it("leaves out rates hidden from the sender, and is the customer's own report otherwise", async () => {
    const { client: admin, email: adminEmail, user } = await server.signUp("report");
    const role = { id: (await admin.get<{ id: number; code: string }[]>("/roles")).body.find((r) => r.code === "TECHNICIAN")!.id };
    const email = `tech-${randomUUID().slice(0, 8)}@example.test`;
    const { links } = (await admin.post<{ links: { url: string }[] }>("/users/invite", { role, emails: [email] })).body;
    const tech = server.client();
    const invitationToken = new URL(links[0]!.url).searchParams.get("token");
    const techId = (await tech.post<{ user: { id: number } }>("/auth/signup", { email, password: PASSWORD, firstName: "Ada", lastName: "Byron", role, invitationToken })).body.user.id;
    const customer = (await admin.post<{ id: number }>("/customers", { name: "Acme", email: `acme-${randomUUID().slice(0, 8)}@example.test` })).body as { id: number; email: string };
    const order = (await admin.post<{ id: number }>("/work-orders", { title: "Boiler", assignedTo: [{ id: techId }], customers: [{ id: customer.id }] })).body.id;
    const labor = (assignee: number, hourlyRate: number) =>
      admin.post("/labors", { workOrder: { id: order }, startedAt: "2030-01-01T00:00:00Z", duration: 3600, hourlyRate, assignedTo: { id: assignee } });
    expect((await labor(user.id, 7311)).status).toBe(200);
    expect((await labor(techId, 4242)).status).toBe(200);

    const send = async (from: Client, to = customer.id) => {
      box.clear();
      expect((await from.post(`/work-orders/${order}/report/send`, { customers: [{ id: to }] })).status).toBe(200);
    };
    const textFor = (address: string) => box.to(address).map((m) => pdfText(m.attachments[0]!.bytes));

    await send(tech);
    const [theirs, ...more] = textFor(customer.email);
    expect(more).toEqual([]);
    expect(theirs).toContain("7311");
    expect(theirs).toContain("4242");
    const [mine, ...others] = textFor(email);
    expect(others).toEqual([]);
    expect(mine).toContain("Boiler");
    expect(mine).toContain("4242");
    expect(mine).not.toContain("7311");

    await send(admin);
    expect(box.mails).toHaveLength(2);
    expect(textFor(adminEmail)[0]).toContain("7311");

    // A customer with the sender's own address is still the sender.
    const self = (await admin.post<{ id: number }>("/customers", { name: "Self", email: email.toUpperCase() })).body.id;
    expect((await admin.patch(`/work-orders/${order}`, { title: "Boiler", assignedTo: [{ id: techId }], customers: [{ id: customer.id }, { id: self }] })).status).toBe(200);
    await send(tech, self);
    expect(box.mails).toHaveLength(1);
    expect(textFor(email)[0]).not.toContain("7311");

    // Nor does one that lists it next to another address get the sender the customer's version.
    const both = (await admin.post<{ id: number }>("/customers", { name: "Both", email: `${customer.email}; ${email}` })).body.id;
    expect((await admin.patch(`/work-orders/${order}`, { title: "Boiler", assignedTo: [{ id: techId }], customers: [{ id: both }] })).status).toBe(200);
    await send(tech, both);
    expect(textFor(customer.email)[0]).toContain("7311");
    expect(textFor(email)).toHaveLength(1);
    expect(textFor(email)[0]).not.toContain("7311");
  });

  it("goes to one address, and to customers of one company, only so often", async () => {
    const { client: admin } = await server.signUp("reports");
    const customer = async () => {
      const email = `customer-${randomUUID().slice(0, 8)}@example.test`;
      return { id: (await admin.post<{ id: number }>("/customers", { name: "Acme", email })).body.id, email };
    };
    const [first, second] = [await customer(), await customer()];
    const order = (await admin.post<{ id: number }>("/work-orders", { title: "Pump" })).body.id;
    const send = async (customers: { id: number }[], message?: string) =>
      (await admin.post(`/work-orders/${order}/report/send`, { customers: customers.map(({ id }) => ({ id })), message })).status;
    box.clear();
    for (let i = 0; i < 10; i++) expect(await send([first])).toBe(200);
    expect(await send([second, first])).toBe(429);
    expect(box.to(first.email)).toHaveLength(10);
    expect(box.to(second.email)).toEqual([]);
    expect(await send([second])).toBe(200);
    // Written differently or among others, it is still the same address.
    const list = (await admin.post<{ id: number }>("/customers", { name: "Acme", email: `another@example.test; ${first.email}` })).body;
    expect(await send([list])).toBe(429);
    expect(await send([second], "x".repeat(5001))).toBe(400);
    expect(await send(Array.from({ length: 51 }, () => second))).toBe(400);
  }, 60_000);
});
