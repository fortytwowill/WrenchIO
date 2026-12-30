/** Stock movements under concurrency, the low-stock alert and purchase order approval. */
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { type MailSink, startMailSink } from "./smtp-sink.ts";
import { type Client, startServer, TEST_DATABASE_URL, type TestServer } from "./support.ts";

interface Id {
  id: number;
}
interface Part extends Id {
  quantity: number;
}
interface Line extends Id {
  quantity: number;
  part: Id;
}

describe.skipIf(!TEST_DATABASE_URL)("inventory", () => {
  let server: TestServer;
  let client: Client;
  let email: string;
  let mail: MailSink;
  beforeAll(async () => {
    mail = await startMailSink();
    server = await startServer({ SMTP_URL: mail.url, EMAIL_NOTIFICATIONS: "true" });
    ({ client, email } = await server.signUp("stock"));
  }, 60_000);
  afterAll(async () => {
    await server?.stop();
    mail?.stop();
  });

  const make = async (path: string, body: unknown): Promise<number> => {
    const made = await client.post<Id>(path, body);
    expect(made.status, JSON.stringify(made.body)).toBe(200);
    return made.body.id;
  };
  const makePart = (name: string, quantity: number, more: Record<string, unknown> = {}) =>
    make("/parts", { name, quantity, cost: 2, ...more });
  const stock = async (id: number) => (await client.get<Part>(`/parts/${id}`)).body.quantity;
  const lines = async (workOrder: number) => (await client.get<Line[]>(`/part-quantities/work-order/${workOrder}`)).body;
  const consumed = async () => {
    const now = Date.now();
    const range = { start: new Date(now - 86_400_000), end: new Date(now + 86_400_000) };
    return (await client.post<{ consumedCount: number }>("/analytics/parts/consumptions/overview", range)).body.consumedCount;
  };

  test("concurrent consumption never takes more than there is", async () => {
    const part = await makePart("Bearing", 5);
    const orders = await Promise.all(Array.from({ length: 12 }, (_, i) => make("/work-orders", { title: `Race ${i}` })));
    const replies = await Promise.all(orders.map((id) => client.patch(`/part-quantities/work-order/${id}`, [part])));
    expect(replies.filter((r) => r.status === 200)).toHaveLength(5);
    expect(replies.filter((r) => r.status === 406)).toHaveLength(7);
    expect(await stock(part)).toBe(0);
    const held = (await Promise.all(orders.map(lines))).flat();
    expect(held).toHaveLength(5);
  });

  test("concurrent restocks all count", async () => {
    const part = await makePart("Grease", 1);
    const replies = await Promise.all(Array.from({ length: 10 }, () => client.post(`/parts/${part}/restock`, { quantity: 3 })));
    expect(replies.map((r) => r.status)).toEqual(Array(10).fill(200));
    expect(await stock(part)).toBe(31);
    expect((await client.post(`/parts/${part}/restock`, { quantity: -1 })).status).toBe(400);
    expect(await stock(part)).toBe(31);
  });

  describe("editing a part whose stock moved meanwhile", () => {
    /** A part with 10 in stock, of which 4 were used after someone opened it. */
    async function moved(name: string) {
      const id = await makePart(name, 10);
      const order = await make("/work-orders", { title: `Uses ${name}` });
      await client.patch(`/part-quantities/work-order/${order}`, [id]);
      const [line] = await lines(order);
      expect((await client.patch(`/part-quantities/${line!.id}`, { quantity: 4 })).status).toBe(200);
      expect(await stock(id)).toBe(6);
      const edit = (body: Record<string, unknown>) =>
        client.patch<Part & { description: string; message: string }>(`/parts/${id}`, { name, cost: 2, ...body });
      return { id, edit };
    }

    test("leaves the stock alone when the edit does not name it", async () => {
      const { id, edit } = await moved("Untouched");
      for (const body of [{ description: "new text" }, { description: "newer", quantity: null }]) {
        const saved = await edit(body);
        expect(saved.status).toBe(200);
        expect(saved.body).toMatchObject({ description: body.description, quantity: 6 });
      }
      expect(await stock(id)).toBe(6);
    });

    test("refuses a count made from an older one, and saves nothing of the edit", async () => {
      const { id, edit } = await moved("Outdated");
      const refused = await edit({ description: "lost", quantity: 9, expectedQuantity: 10 });
      expect(refused.status).toBe(409);
      expect(refused.body.message).toContain("stock");
      expect((await client.get<{ description: string | null }>(`/parts/${id}`)).body).toMatchObject({ quantity: 6, description: null });
    });

    test("takes a count made from the current one, or one given without condition", async () => {
      const { id, edit } = await moved("Counted");
      expect((await edit({ quantity: 5, expectedQuantity: 6 })).status).toBe(200);
      expect(await stock(id)).toBe(5);
      expect((await edit({ quantity: 0 })).status).toBe(200);
      expect(await stock(id)).toBe(0);
      expect((await edit({ quantity: -1 })).status).toBe(406);
    });
  });

  test("concurrent edits of one line move the stock once", async () => {
    const part = await makePart("Seal", 10);
    const order = await make("/work-orders", { title: "Edit race" });
    await client.patch(`/part-quantities/work-order/${order}`, [part]);
    const [line] = await lines(order);
    const replies = await Promise.all(Array.from({ length: 6 }, () => client.patch(`/part-quantities/${line!.id}`, { quantity: 4 })));
    expect(replies.map((r) => r.status)).toEqual(Array(6).fill(200));
    expect(await stock(part)).toBe(6);
  });

  test("removing a line returns its stock and forgets all of its consumption", async () => {
    const part = await makePart("Filter", 20);
    const order = await make("/work-orders", { title: "Put it back" });
    const before = await consumed();
    await client.patch(`/part-quantities/work-order/${order}`, [part]);
    const [line] = await lines(order);
    // Two more movements on top of the first one.
    await client.patch(`/part-quantities/${line!.id}`, { quantity: 5 });
    await client.patch(`/part-quantities/${line!.id}`, { quantity: 7 });
    expect(await consumed()).toBe(before + 7);
    // Lowering spans more than the latest movement.
    await client.patch(`/part-quantities/${line!.id}`, { quantity: 2 });
    expect(await stock(part)).toBe(18);
    expect(await consumed()).toBe(before + 2);
    await client.patch(`/part-quantities/${line!.id}`, { quantity: 6 });
    expect((await client.del(`/part-quantities/${line!.id}`)).status).toBe(200);
    expect(await stock(part)).toBe(20);
    expect(await consumed()).toBe(before);
  });

  test("warns once stock falls under the minimum, not before", async () => {
    const part = await makePart("Belt", 5, { minQuantity: 3 });
    // Managers and assignees are mailed; the person consuming gets the in-app notice (see the security hardening tests).
    const alerts = () => mail.received.filter((m) => m.to.includes(email) && m.raw.includes("Belt"));
    const order = await make("/work-orders", { title: "Low" });
    await client.patch(`/part-quantities/work-order/${order}`, [part]);
    const [line] = await lines(order);
    // Stock 3, the minimum itself.
    await client.patch(`/part-quantities/${line!.id}`, { quantity: 2 });
    expect(alerts()).toHaveLength(0);
    // Stock 2.
    await client.patch(`/part-quantities/${line!.id}`, { quantity: 3 });
    expect(alerts()).toHaveLength(1);
  });

  test("keeps custom values of a purchase order, and an approval names the values it saw", async () => {
    const field = (await client.post<Id>("/custom-fields", { label: "Account", fieldType: "SHORT_TEXT", entityType: "PURCHASE_REQUEST" })).body.id;
    const assetField = (await client.post<Id>("/custom-fields", { label: "Tag", fieldType: "SHORT_TEXT", entityType: "ASSET" })).body.id;
    const order = await make("/purchase-orders", { name: "Coded", customFields: [{ id: field, value: "4100" }] });
    const read = async () => (await client.get<{ revision: string; customFieldValues: { customField: { id: number }; value: string | null }[] }>(`/purchase-orders/${order}`)).body;
    const values = async () => (await read()).customFieldValues.map((v) => [v.customField.id, v.value]);
    expect(await values()).toEqual([[field, "4100"]]);

    const seen = (await read()).revision;
    expect((await client.patch(`/purchase-orders/${order}`, { customFields: [{ id: field, value: "4200" }] })).status).toBe(200);
    expect(await values()).toEqual([[field, "4200"]]);
    expect((await client.patch(`/purchase-orders/${order}/respond?approved=true&revision=${seen}`)).status).toBe(409);
    expect((await read()).revision).not.toBe(seen);

    expect((await client.patch(`/purchase-orders/${order}`, { customFields: [{ id: field, value: "" }] })).status).toBe(200);
    expect((await values()).map(([id, value]) => [id, value || ""])).toEqual([[field, ""]]);

    const stranger = await server.signUp("strange-orders");
    expect((await stranger.client.post("/purchase-orders", { name: "Theirs", customFields: [{ id: field, value: "x" }] })).status).toBe(404);
    expect((await client.post("/purchase-orders", { name: "Wrong", customFields: [{ id: assetField, value: "x" }] })).status).toBe(404);
  });

  test("approves a purchase order once, however many ask", async () => {
    const a = await makePart("Valve", 1);
    const b = await makePart("Hose", 0);
    const order = await make("/purchase-orders", { name: "Spring order", status: "APPROVED" });
    expect((await client.get<{ status: string }>(`/purchase-orders/${order}`)).body.status).toBe("PENDING");
    await client.patch(`/part-quantities/purchase-order/${order}`, [
      { quantity: 4, part: { id: a } },
      { quantity: 7, part: { id: b } },
    ]);
    expect(await stock(a)).toBe(1);
    const replies = await Promise.all(
      Array.from({ length: 8 }, () => client.patch(`/purchase-orders/${order}/respond?approved=true`)),
    );
    expect(replies.filter((r) => r.status === 200)).toHaveLength(1);
    expect(replies.filter((r) => r.status === 406)).toHaveLength(7);
    expect([await stock(a), await stock(b)]).toEqual([5, 7]);
    expect((await client.patch(`/purchase-orders/${order}/respond?approved=false`)).status).toBe(406);
    expect((await client.get<{ status: string }>(`/purchase-orders/${order}`)).body.status).toBe("APPROVED");
  });

  test("a rejected order adds no stock", async () => {
    const part = await makePart("Fuse", 2);
    const order = await make("/purchase-orders", { name: "No thanks" });
    await client.patch(`/part-quantities/purchase-order/${order}`, [{ quantity: 9, part: { id: part } }]);
    expect((await client.patch(`/purchase-orders/${order}/respond?approved=false`)).status).toBe(200);
    expect(await stock(part)).toBe(2);
  });
});
