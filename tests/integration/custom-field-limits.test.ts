/** Custom field options and values cannot multiply into replies that exhaust the shared server. */
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { asSystem } from "../../server/db/scope.ts";
import { type Client, startServer, TEST_DATABASE_URL, type TestServer } from "./support.ts";

type Row = Record<string, any>;

describe.skipIf(!TEST_DATABASE_URL)("custom field limits", () => {
  let server: TestServer;
  let admin: Client;

  beforeAll(async () => {
    server = await startServer();
    ({ client: admin } = await server.signUp("field-limits"));
  }, 90_000);
  afterAll(async () => await server?.stop());

  const field = (options: string[]) =>
    admin.post<Row>("/custom-fields", { label: "Pick", fieldType: "SINGLE_CHOICE", entityType: "VENDOR", options });
  const vendor = async (customFields: Row[]) => {
    const reply = await admin.post<Row>("/vendors", { name: "Acme", companyName: "Acme", customFields });
    expect(reply.status, JSON.stringify(reply.body)).toBe(200);
    return reply.body.id as number;
  };
  const numbered = (count: number) => Array.from({ length: count }, (_, i) => `${i}`);

  test("limits the number and the total size of a field's options, on create and edit", async () => {
    const full = await field(numbered(500));
    expect(full.status).toBe(200);
    expect(full.body.options).toHaveLength(500);
    expect((await field(numbered(501))).status).toBe(400);
    expect((await field(Array.from({ length: 41 }, () => "x".repeat(250)))).status).toBe(400);
    expect((await admin.patch(`/custom-fields/${full.body.id}`, { options: numbered(501) })).status).toBe(400);
  });

  test("shares one option list between all values of a field", async () => {
    const { body } = await field(["a", "b"]);
    const ids = [await vendor([{ id: body.id, value: "a" }]), await vendor([{ id: body.id, value: "b" }])];
    const { customFieldValuesByOwner } = await import("../../server/services/custom-fields.ts");
    const shown = await asSystem(() => customFieldValuesByOwner("vendorId", ids));
    const [first, second] = ids.map((id) => shown.get(id)![0]!.customField.options);
    expect(first).toEqual(["a", "b"]);
    expect(second).toBe(first);
  });

  test("stores one value per field, the last one sent", async () => {
    const { body } = await field(["a", "b"]);
    const id = await vendor([{ id: body.id, value: "a" }, { id: body.id, value: "b" }]);
    const { customFieldValuesByOwner } = await import("../../server/services/custom-fields.ts");
    const shown = await asSystem(() => customFieldValuesByOwner("vendorId", [id]));
    expect(shown.get(id)!.map((v) => v.value)).toEqual(["b"]);
  });
});
