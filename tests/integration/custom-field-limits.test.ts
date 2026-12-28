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

  test("lists values without repeating the options of their field", async () => {
    const { body } = await field(["a", "b"]);
    await vendor([{ id: body.id, value: "a" }]);
    const reply = await admin.post<{ content: Row[] }>("/vendors/search", { filterFields: [], pageNum: 0, pageSize: 10 });
    expect(reply.status, JSON.stringify(reply.body)).toBe(200);
    const [value] = reply.body.content.flatMap((v) => v.customFieldValues);
    expect(value).toMatchObject({ value: "a", customField: { id: body.id, label: "Pick" } });
    expect(value.customField).not.toHaveProperty("options");
    // Forms take the choices from the definition.
    expect((await admin.get<Row>(`/custom-fields/${body.id}`)).body.options).toEqual(["a", "b"]);
  });

  test("stores one value per field, the last one sent", async () => {
    const { body } = await field(["a", "b"]);
    const id = await vendor([{ id: body.id, value: "a" }, { id: body.id, value: "b" }]);
    const { customFieldValuesByOwner } = await import("../../server/services/custom-fields.ts");
    const shown = await asSystem(() => customFieldValuesByOwner("vendorId", [id]));
    expect(shown.get(id)!.map((v) => v.value)).toEqual(["b"]);
  });

  test("limits the fields of one entity type, also when they are created at once", async () => {
    const { client } = await server.signUp("field-count");
    const make = (entityType: string) => client.post<Row>("/custom-fields", { label: "F", fieldType: "SHORT_TEXT", entityType });
    const statuses = (await Promise.all(Array.from({ length: 60 }, () => make("ASSET")))).map((r) => r.status);
    expect(statuses.filter((s) => s === 200)).toHaveLength(50);
    expect(statuses.filter((s) => s === 400)).toHaveLength(10);
    expect((await make("METER")).status).toBe(200);
  });
});
