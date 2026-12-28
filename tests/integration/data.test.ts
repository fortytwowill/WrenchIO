/** Custom field values, CSV export and import, and analytics over hand-counted data. */
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { type Client, startServer, TEST_DATABASE_URL, type TestServer } from "./support.ts";

interface Id {
  id: number;
}
interface Values {
  customFieldValues: { customField: Id; value: string }[];
}
interface Issue {
  row: number;
  field: string;
}
interface Imported {
  created: number;
  updated: number;
  issues: Issue[];
}

const DAY = 86_400_000;
const range = () => ({ start: new Date(Date.now() - DAY).toISOString(), end: new Date(Date.now() + DAY).toISOString() });

describe.skipIf(!TEST_DATABASE_URL)("custom fields, CSV and analytics", () => {
  let server: TestServer;
  beforeAll(async () => {
    server = await startServer();
  }, 60_000);
  afterAll(async () => await server?.stop());

  const company = async (label: string) => {
    const signed = await server.signUp(label);
    const { client } = signed;
    const make = async (path: string, body: unknown): Promise<number> => {
      const made = await client.post<Id>(path, body);
      expect(made.status, `${path} ${JSON.stringify(made.body)}`).toBe(200);
      return made.body.id;
    };
    const get = async <T>(path: string) => {
      const reply = await client.get<T>(path);
      expect(reply.status, path).toBe(200);
      return reply.body;
    };
    const post = async <T>(path: string, body: unknown) => {
      const reply = await client.post<T>(path, body);
      expect(reply.status, `${path} ${JSON.stringify(reply.body)}`).toBe(200);
      return reply.body;
    };
    return { ...signed, make, get, post };
  };

  test("keeps custom field values on every record that has them", async () => {
    const { client, make, get } = await company("fields");
    const field = (entityType: string) => make("/custom-fields", { label: `Note ${entityType}`, fieldType: "SHORT_TEXT", entityType });
    const fields = {
      WORK_ORDER: await field("WORK_ORDER"),
      ASSET: await field("ASSET"),
      LOCATION: await field("LOCATION"),
      CUSTOMER: await field("CUSTOMER"),
      VENDOR: await field("VENDOR"),
      PART: await field("PART"),
      METER: await field("METER"),
    };
    const asset = await make("/assets", { name: "Carrier" });
    const meter = await make("/meters", { name: "Carrier hours", updateFrequency: 1, asset: { id: asset } });
    const records: [path: string, field: number, body: Record<string, unknown>][] = [
      ["/work-orders", fields.WORK_ORDER, { title: "Order" }],
      ["/requests", fields.WORK_ORDER, { title: "Request" }],
      [
        "/preventive-maintenances",
        fields.WORK_ORDER,
        { name: "Plan", title: "Plan", frequency: 1, recurrenceType: "DAILY", recurrenceBasedOn: "SCHEDULED_DATE" },
      ],
      [
        "/work-order-meter-triggers",
        fields.WORK_ORDER,
        { name: "Trigger", title: "Trigger", meter: { id: meter }, triggerCondition: "MORE_THAN", value: 1 },
      ],
      ["/assets", fields.ASSET, { name: "Asset" }],
      ["/locations", fields.LOCATION, { name: "Location" }],
      ["/customers", fields.CUSTOMER, { name: "Customer" }],
      ["/vendors", fields.VENDOR, { name: "Vendor", companyName: "Vendor Ltd" }],
      ["/parts", fields.PART, { name: "Part" }],
      ["/meters", fields.METER, { name: "Meter", updateFrequency: 1, asset: { id: asset } }],
    ];
    const values = async (path: string) => (await get<Values>(path)).customFieldValues.map((v) => [v.customField.id, v.value]);
    for (const [path, id, body] of records) {
      const record = await make(path, { ...body, customFields: [{ id, value: "first" }] });
      expect(await values(`${path}/${record}`), path).toEqual([[id, "first"]]);
      // An asset update must state its status.
      const update = { ...body, ...(path === "/assets" ? { status: "OPERATIONAL" } : {}), customFields: [{ id, value: "second" }] };
      const changed = await client.patch(`${path}/${record}`, update);
      expect(changed.status, `${path} ${JSON.stringify(changed.body)}`).toBe(200);
      expect(await values(`${path}/${record}`), path).toEqual([[id, "second"]]);
    }
    // A field of another kind of record, or of another company, is refused.
    const wrong = await client.post("/assets", { name: "Wrong", customFields: [{ id: fields.PART, value: "x" }] });
    expect(wrong.status).toBe(404);
    const stranger = await company("strange-fields");
    expect((await stranger.client.post("/assets", { name: "Theirs", customFields: [{ id: fields.ASSET, value: "x" }] })).status).toBe(404);
  });

  /** Fetches an export through the signed link it returns. */
  const exported = async (client: Client, entity: string) => {
    const reply = await client.get<{ message: string }>(`/export/${entity}`);
    expect(reply.status, JSON.stringify(reply.body)).toBe(200);
    const { pathname, search } = new URL(reply.body.message);
    const file = await fetch(`${server.url}${pathname}${search}`);
    expect(file.status).toBe(200);
    return file.text();
  };
  const upload = (client: Client, entity: string, csv: string, mapping?: Record<string, string>) => {
    const form = new FormData();
    form.set("file", new File([csv], `${entity}.csv`, { type: "text/csv" }));
    if (mapping) form.set("mapping", JSON.stringify(mapping));
    return client.post<Imported>(`/import/${entity}`, form);
  };

  test("imports its own export back without changing anything", async () => {
    const { client, make, get, email } = await company("trip");
    const location = await make("/locations", { name: "Depot", address: "1 Road, Town", longitude: 2.35, latitude: 48.85 });
    await make("/locations", { name: "Shelf", parentLocation: { id: location }, workers: [] });
    const me = (await get<Id>("/auth/me")).id;
    const parent = await make("/assets", { name: "Line; one", location: { id: location } });
    const asset = await make("/assets", {
      name: "=1+1",
      description: 'Says "hello",\nthen leaves',
      status: "STANDBY",
      parentAsset: { id: parent },
      primaryUser: { id: me },
      assignedTo: [{ id: me }],
      model: "M-9",
      manufacturer: "Acme",
      power: "3 kW",
      acquisitionCost: 1250.5,
      serialNumber: "0042",
      warrantyExpirationDate: "2030-05-06T07:08:09.000Z",
    });
    const part = await make("/parts", { name: "Washer", cost: 0.25, quantity: 40, minQuantity: 5, barcode: "W-1", unit: "pc" });
    await make("/meters", { name: "Odometer", unit: "km", updateFrequency: 7, asset: { id: asset }, location: { id: location } });

    const paths = [`/assets/${asset}`, `/assets/${parent}`, `/locations/${location}`, `/parts/${part}`];
    /** Everything but what an update is expected to renew. */
    const snapshot = async () =>
      (await Promise.all(paths.map((path) => get<Record<string, unknown>>(path)))).map((record) =>
        JSON.parse(JSON.stringify(record, (key, value) => (["updatedAt", "updatedBy", "version"].includes(key) ? undefined : value))),
      );
    const before = await snapshot();

    for (const [entity, count] of [["locations", 2], ["assets", 2], ["parts", 1], ["meters", 1]] as const) {
      const csv = await exported(client, entity);
      expect(csv.startsWith("\uFEFF") || csv.startsWith("ID,"), entity).toBe(true);
      if (entity === "assets") {
        expect(csv).toContain("'=1+1");
        expect(csv).toContain(email);
      }
      const reply = await upload(client, entity, csv);
      expect(reply.status, `${entity} ${JSON.stringify(reply.body)}`).toBe(200);
      expect(reply.body, entity).toEqual({ created: 0, updated: count });
    }
    expect(await snapshot()).toEqual(before);
  });

  test("refuses an import whose form holds more than a file and its mapping", async () => {
    const { client } = await company("oversized");
    const send = async (change: (form: FormData) => void) => {
      const form = new FormData();
      form.set("file", new File(["Name\nDepot\n"], "locations.csv", { type: "text/csv" }));
      form.set("mapping", JSON.stringify({ Name: "name" }));
      change(form);
      return client.post("/import/locations", form);
    };
    expect((await send(() => {})).status).toBe(200);
    expect((await send((form) => Array.from({ length: 10 }, (_, i) => form.set(`extra${i}`, "x")))).status).toBe(400);
    expect((await send((form) => form.set("mapping", "x".repeat(300_000)))).status).toBe(400);
    expect((await send((form) => form.set("extra", "x".repeat(8 * 1024 * 1024)))).status).toBe(413);
    expect((await send((form) => form.set("file", new File([new Uint8Array(5 * 1024 * 1024 + 1)], "big.csv")))).status).toBe(413);
  });

  test("changes only the columns a partial import carries, and keeps a completion date", async () => {
    const { client, make, get } = await company("partial");
    const me = (await get<Id>("/auth/me")).id;
    const part = await make("/parts", { name: "Gear", cost: 9, quantity: 4, description: "keep", assignedTo: [{ id: me }] });
    const asset = await make("/assets", { name: "Mill", model: "M1", assignedTo: [{ id: me }], status: "STANDBY" });
    const order = await make("/work-orders", { title: "Old job", description: "history", priority: "HIGH", assignedTo: [{ id: me }] });
    const completedOn = "2024-03-04 05:06:07.0";
    const created = await upload(client, "work-orders", `ID,Title,Status,Completed On\n${order},Old job,Complete,${completedOn}\n`);
    expect(created.body).toEqual({ created: 0, updated: 1 });
    expect((await upload(client, "parts", `ID,Name,Quantity\n${part},Gear,7\n`)).body).toEqual({ created: 0, updated: 1 });
    expect((await upload(client, "assets", `ID,Name\n${asset},Mill 2\n`)).body).toEqual({ created: 0, updated: 1 });

    expect(await get(`/parts/${part}`)).toMatchObject({ quantity: 7, cost: 9, description: "keep", assignedTo: [{ id: me }] });
    expect(await get(`/assets/${asset}`)).toMatchObject({ name: "Mill 2", model: "M1", status: "STANDBY", assignedTo: [{ id: me }] });
    const saved = await get<{ completedOn: string }>(`/work-orders/${order}`);
    expect(saved).toMatchObject({ status: "COMPLETE", description: "history", priority: "HIGH", assignedTo: [{ id: me }] });
    expect(new Date(saved.completedOn).toISOString()).toBe("2024-03-04T05:06:07.000Z");
  });

  test("reads a ; separated file with a mapping of its own columns, and writes ; when asked to", async () => {
    const { client, get, post } = await company("semicolon");
    const csv = 'Désignation;Montant;Stock;Ignorée\r\nVis, inox;1,5;12;x\r\n"Clou; long";2;3;y\r\n';
    const reply = await upload(client, "parts", csv, { Désignation: "name", Montant: "cost", Stock: "quantity" });
    expect(reply.status, JSON.stringify(reply.body)).toBe(200);
    expect(reply.body).toEqual({ created: 2, updated: 0 });
    const parts = await get<{ name: string; cost: number; quantity: number }[]>("/parts/mini");
    expect(parts.map((p) => [p.name, p.cost])).toEqual([
      ["Vis, inox", 1.5],
      ["Clou; long", 2],
    ]);

    const [preferences] = await get<Record<string, unknown>[]>("/general-preferences");
    const saved = await client.patch(`/general-preferences/${preferences!.id}`, { ...preferences, csvSeparator: ";" });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    const file = await exported(client, "parts");
    expect(file.split("\r\n")[0]).toContain("ID;Name;Cost;");
    expect(file).toContain('"Clou; long";2.0;');
    const found = await post<{ totalElements: number }>("/parts/search", { filterFields: [], pageNum: 0, pageSize: 10 });
    expect(found.totalElements).toBe(2);
    expect((await upload(client, "parts", file)).body).toEqual({ created: 0, updated: 2 });
  });

  test("takes a meter's update frequency only within what the meter form takes", async () => {
    const { client, make, get, post } = await company("frequency");
    const asset = await make("/assets", { name: "Boiler" });
    const meter = await make("/meters", { name: "Hours", updateFrequency: 1, asset: { id: asset } });
    await make("/readings", { meter: { id: meter }, value: 1 });
    for (const days of [1e12, 1_000_001, -1]) {
      const reply = await upload(client, "meters", `ID,Name,Asset Name,Update Frequency\n${meter},Hours,Boiler,${days}\n`);
      expect([reply.status, reply.body.issues?.map((i) => i.field)], String(days)).toEqual([400, ["updateFrequency"]]);
    }
    expect((await upload(client, "meters", `ID,Name,Asset Name,Update Frequency\n${meter},Hours,Boiler,1000000\n`)).status).toBe(200);
    expect(await get(`/meters/${meter}`)).toMatchObject({ updateFrequency: 1_000_000 });
    await post("/meters/search", { filterFields: [], pageNum: 0, pageSize: 10 });
  });

  test("names every bad row and imports none of the file", async () => {
    const { client, make, get } = await company("errors");
    const rows = async (entity: string, csv: string) => {
      const reply = await upload(client, entity, csv);
      expect(reply.status, JSON.stringify(reply.body)).toBe(400);
      return reply.body.issues.map((i) => [i.row, i.field]);
    };
    expect(await rows("parts", "Name,Cost,Quantity\nGood,1,1\n,2,2\nBad,abc,many\n")).toEqual([
      [3, "name"],
      [4, "cost"],
      [4, "quantity"],
    ]);
    expect(await rows("parts", "Name,Barcode\nA,same\nB,same\n")).toEqual([
      [2, "barcode"],
      [3, "barcode"],
    ]);
    // Found only once rows are being written: the first one must be rolled back.
    await make("/assets", { name: "Real" });
    expect(await rows("meters", "Name,Asset Name,Update Frequency\nKept?,Real,1\nLost,Nowhere,1\n")).toEqual([[3, "assetName"]]);
    const field = await make("/custom-fields", { label: "Weight", fieldType: "NUMBER", entityType: "PART", required: true });
    expect(await rows("parts", "Name,Weight\nLight,1.5\nHeavy,lots\nUnknown,\n")).toEqual([
      [3, `customField_${field}`],
      [4, `customField_${field}`],
    ]);
    expect(await get("/parts/mini")).toEqual([]);
    expect(await get("/meters/mini")).toEqual([]);
  });

  test("adds up by category, those without any included", async () => {
    const { client, make, post } = await company("categories");
    const [pump, , valve] = [await make("/work-order-categories", { name: "Pump" }), await make("/work-order-categories", { name: "Unused" }), await make("/work-order-categories", { name: "Valve" })];
    const [spare] = [await make("/part-categories", { name: "Spare" }), await make("/part-categories", { name: "Idle" })];
    const part = await make("/parts", { name: "Seal", cost: 5, quantity: 10, category: { id: spare } });
    for (const id of [pump, pump, valve, undefined]) {
      const order = await make("/work-orders", { title: "By category", category: id && { id } });
      await client.patch(`/part-quantities/work-order/${order}`, [part]);
      expect((await client.patch(`/work-orders/${order}/change-status`, { status: "COMPLETE", feedback: "Done" })).status).toBe(200);
      await make("/requests", { title: "By category", category: id && { id } });
    }
    const named = async (path: string, value: "count" | "cost") =>
      Object.fromEntries((await post<Record<string, string | number>[]>(path, range())).filter((c) => ["Pump", "Unused", "Valve", "Spare", "Idle"].includes(c.name as string)).map((c) => [c.name, c[value]]));
    expect(await named("/analytics/work-orders/complete/counts/category", "count")).toEqual({ Pump: 2, Unused: 0, Valve: 1 });
    expect(await named("/analytics/requests/counts/category", "count")).toEqual({ Pump: 2, Unused: 0, Valve: 1 });
    expect(await named("/analytics/parts/consumptions/work-order-category", "cost")).toEqual({ Pump: 10, Unused: 0, Valve: 5 });
    expect(await named("/analytics/parts/consumptions/parts-category", "cost")).toEqual({ Spare: 20, Idle: 0 });
  });

  test("adds up work orders, costs, parts and downtime as counted by hand", async () => {
    const { client, make, get, post } = await company("numbers");
    const inService = new Date(Date.now() - 100 * DAY).toISOString();
    const assetA = await make("/assets", { name: "A", inServiceDate: inService });
    await make("/assets", { name: "B", inServiceDate: inService });
    const part = await make("/parts", { name: "Pad", cost: 5, quantity: 10 });

    const done = await make("/work-orders", { title: "1", priority: "HIGH", estimatedDuration: 3, asset: { id: assetA } });
    await make("/work-orders", { title: "2", priority: "LOW", estimatedDuration: 2 });
    await make("/work-orders", { title: "3", priority: "HIGH", estimatedDuration: 4 });
    const late = await make("/work-orders", { title: "4", dueDate: new Date(Date.now() - 2 * DAY).toISOString() });

    // 2 h at 20 and 30 min at 30: 40 + 15 = 55 of labour over 9000 s.
    const startedAt = new Date().toISOString();
    await make("/labors", { workOrder: { id: done }, hourlyRate: 20, duration: 7200, startedAt });
    await make("/labors", { workOrder: { id: late }, hourlyRate: 30, duration: 1800, startedAt });
    await make("/additional-costs", { workOrder: { id: done }, description: "Crane", cost: 15, includeToTotalCost: true });
    // Three pads at 5.
    await client.patch(`/part-quantities/work-order/${done}`, [part]);
    const [line] = await get<Id[]>(`/part-quantities/work-order/${done}`);
    expect((await client.patch(`/part-quantities/${line!.id}`, { quantity: 3 })).status).toBe(200);
    for (const id of [done, late]) {
      await client.patch(`/work-orders/${id}/change-status`, { status: "COMPLETE", feedback: "Done" }).then((r) => expect(r.status, JSON.stringify(r.body)).toBe(200));
    }

    const overview = await post<Record<string, number>>("/analytics/work-orders/complete/overview", range());
    expect(overview).toMatchObject({ total: 4, complete: 2, compliant: 1 });
    expect(await post("/analytics/work-orders/incomplete/priority", range())).toEqual({
      none: { count: 0, estimatedHours: 0 },
      low: { count: 1, estimatedHours: 2 },
      medium: { count: 0, estimatedHours: 0 },
      high: { count: 1, estimatedHours: 4 },
    });
    expect(await post("/analytics/work-orders/hours", range())).toEqual({ estimated: 9, actual: 2 });
    expect(await post("/analytics/work-orders/complete/costs-time", range())).toEqual({
      total: 85,
      average: 42.5,
      additionalCost: 15,
      laborCost: 55,
      partCost: 15,
      laborTime: 9000,
    });
    expect(await post("/analytics/parts/consumptions/overview", range())).toEqual({ totalConsumptionCost: 15, consumedCount: 3 });
    // Nothing happened last year.
    const lastYear = { start: "2000-01-01T00:00:00Z", end: "2000-12-31T00:00:00Z" };
    expect(await post("/analytics/work-orders/complete/overview", lastYear)).toMatchObject({ total: 0, complete: 0 });

    // Ten-day window, two assets in service throughout: 20 asset-days, 2 of them down.
    const midnight = Math.floor(Date.now() / DAY) * DAY;
    const window = { start: new Date(midnight - 9 * DAY).toISOString(), end: new Date(midnight + DAY).toISOString() };
    for (const startsOn of [midnight - 8 * DAY, midnight - 4 * DAY]) {
      await make("/asset-downtimes", { asset: { id: assetA }, startsOn: new Date(startsOn).toISOString(), duration: 86_400 });
    }
    expect(await post("/analytics/assets/overview", window)).toEqual({ downtime: 172_800, availability: 90, downtimeEvents: 2 });
    expect(await post("/analytics/assets/downtimes", window)).toMatchObject([{ id: assetA, count: 2, percent: 20 }]);
  });
});
