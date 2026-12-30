/** The purchase order PDF: what it shows, in the reader's language, and who may download it. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pdfText } from "./mailbox.ts";
import { type Client, PASSWORD, startServer, TEST_DATABASE_URL, type TestServer } from "./support.ts";

describe.skipIf(!TEST_DATABASE_URL)("purchase order PDF", () => {
  let server: TestServer;
  let admin: Client;
  let order: number;
  let field: number;
  const pdf = async (client: Client, id: number, headers: Record<string, string> = {}) =>
    client.request<Buffer>("GET", `/purchase-orders/${id}/pdf`, undefined, headers);

  beforeAll(async () => {
    server = await startServer();
    admin = (await server.signUp("pocpdf")).client;
    const vendor = (await admin.post<{ id: number }>("/vendors", { name: "Parts", companyName: "Parts Company Ltd", rate: 1, customFields: [] })).body.id;
    const part = (await admin.post<{ id: number }>("/parts", { name: "Gasket Ring", cost: 2.5, quantity: 10 })).body.id;
    field = (await admin.post<{ id: number }>("/custom-fields", { label: "Account code", fieldType: "SHORT_TEXT", entityType: "PURCHASE_REQUEST" })).body.id;
    order = (
      await admin.post<{ id: number }>("/purchase-orders", {
        name: "Spring parts",
        vendor: { id: vendor },
        shippingDueDate: "2031-03-25T00:00:00Z",
        customFields: [{ id: field, value: "4100" }],
      })
    ).body.id;
    await admin.patch(`/part-quantities/purchase-order/${order}`, [{ quantity: 4, part: { id: part } }]);
  }, 120_000);

  afterAll(async () => {
    await server?.stop();
  });

  it("prints the order's lines, estimated total, custom field and due day", async () => {
    const reply = await pdf(admin, order);
    expect(reply.status).toBe(200);
    expect(reply.headers.get("content-type")).toContain("application/pdf");
    expect(reply.headers.get("content-disposition")).toContain(`purchase-order-${order}.pdf`);
    const text = pdfText(reply.body as Buffer);
    expect(text).toContain("Spring parts");
    expect(text).toContain("Parts Company Ltd");
    expect(text).toContain("Gasket Ring");
    expect(text).toContain("10.00");
    expect(text).toContain("Account code");
    expect(text).toContain("4100");
    expect(text).toMatch(/25\/03\/31|03\/25\/31/);
  });

  it("uses the reader's language", async () => {
    const text = pdfText((await pdf(admin, order, { "x-locale": "fr-CA" })).body as Buffer);
    expect(text).toContain("Bon de commande");
    expect(text).toContain("Total estimé");
  });

  it("refuses an order the person may not view, and an order of another company", async () => {
    const role = (await admin.post<{ id: number }>("/roles", { name: `pdf ${randomUUID().slice(0, 8)}`, viewPermissions: ["PURCHASE_ORDERS"] })).body.id;
    const email = `pdf-${randomUUID().slice(0, 8)}@example.test`;
    const invited = (await admin.post<{ links: { url: string }[] }>("/users/invite", { role: { id: role }, emails: [email] })).body;
    const member = server.client();
    await member.post("/auth/signup", {
      email,
      password: PASSWORD,
      firstName: "Pat",
      lastName: "Member",
      role: { id: role },
      invitationToken: new URL(invited.links[0]!.url).searchParams.get("token"),
    });
    expect((await pdf(member, order)).status).toBe(403);

    const stranger = (await server.signUp("pocpdfother")).client;
    expect((await pdf(stranger, order)).status).toBe(404);
  });
});
