/** Parts, meters, assets and work orders that hold maintenance history are kept; unused ones can be deleted. */
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type MailSink, startMailSink } from "./smtp-sink.ts";
import { type Client, startServer, TEST_DATABASE_URL, type TestServer } from "./support.ts";
import { asSystem } from "../../server/db/scope.ts";

type Row = Record<string, any>;
type Tx = import("../../server/db/index.ts").Tx;
const ref = (id: number) => ({ id });

describe.skipIf(!TEST_DATABASE_URL)("deleting records with history", () => {
  let server: TestServer;
  let client: Client;
  let companyId: number;
  let mail: MailSink;
  let data: typeof import("../../server/db/index.ts");

  beforeAll(async () => {
    mail = await startMailSink();
    server = await startServer({ SMTP_URL: mail.url, EMAIL_NOTIFICATIONS: "true" });
    data = await import("../../server/db/index.ts");
  }, 60_000);
  beforeEach(async () => {
    const signed = await server.signUp("history");
    client = signed.client;
    companyId = signed.user.companyId;
  });
  afterAll(async () => {
    await server?.stop();
    mail?.stop();
  });

  const send = async <T = Row>(method: string, path: string, body?: unknown): Promise<T> => {
    const reply = await client.request<T>(method, path, body);
    expect(reply.status, `${method} ${path} ${JSON.stringify(reply.body)}`).toBe(200);
    return reply.body;
  };
  const make = async (path: string, body: unknown) => (await send<{ id: number }>("POST", path, body)).id;
  const makePart = (more: Row = {}) => make("/parts", { name: "Belt", quantity: 10, cost: 2, ...more });
  const makeAsset = (parent?: number) => make("/assets", { name: "Pump", parentAsset: parent ? ref(parent) : null });
  const makeMeter = (asset: number) => make("/meters", { name: "Hours", updateFrequency: 1, asset: ref(asset) });
  const makeOrder = () => make("/work-orders", { title: "Fix pump" });

  /** The delete is refused in words, and the record is still there. */
  const refused = async (path: string, words: RegExp) => {
    const reply = await client.del<{ message: string }>(path);
    expect(reply.status, JSON.stringify(reply.body)).toBe(409);
    expect(reply.body.message).toMatch(words);
    await send("GET", path);
  };
  const deleted = async (path: string) => {
    await send("DELETE", path);
    expect((await client.get(path)).status).toBe(404);
  };

  describe("parts", () => {
    test("one with a stock movement is kept", async () => {
      const part = await makePart();
      await send("POST", `/parts/${part}/restock`, { quantity: 3 });
      await refused(`/parts/${part}`, /stock movements/);
      expect(await data.systemDb.$count(data.partTransaction, eq(data.partTransaction.partId, part))).toBe(1);
    });

    test("one on a work order is kept, also when its stock is not counted", async () => {
      const part = await makePart({ nonStock: true });
      const order = await makeOrder();
      await send("PATCH", `/part-quantities/work-order/${order}`, [part]);
      expect(await data.systemDb.$count(data.partTransaction, eq(data.partTransaction.partId, part))).toBe(0);
      await refused(`/parts/${part}`, /work order/);
    });

    test("one on a purchase order is kept", async () => {
      const part = await makePart();
      await make("/purchase-orders", { name: "PO", partQuantities: [{ quantity: 2, part: ref(part) }] });
      await refused(`/parts/${part}`, /purchase order/);
    });

    test("an unused one is deleted, whatever it is linked to", async () => {
      const part = await makePart();
      await make("/multi-parts", { name: "Set", parts: [ref(part)] });
      await make("/assets", { name: "Pump", parts: [ref(part)] });
      await deleted(`/parts/${part}`);
    });

    test("deleting a category leaves its parts, without it", async () => {
      const category = await make("/part-categories", { name: "Belts" });
      const [used, unused] = [await makePart({ category: ref(category) }), await makePart({ category: ref(category) })];
      await send("POST", `/parts/${used}/restock`, { quantity: 3 });
      await deleted(`/part-categories/${category}`);
      for (const id of [used, unused]) expect(await send("GET", `/parts/${id}`)).toMatchObject({ id, category: null });
    });

    test("other categories are deleted as before", async () => {
      const category = await make("/purchase-order-categories", { name: "Yearly" });
      const order = await make("/purchase-orders", { name: "PO", category: ref(category) });
      await deleted(`/purchase-order-categories/${category}`);
      await send("GET", `/purchase-orders/${order}`);
    });
  });

  describe("meters", () => {
    test("one with a reading is kept", async () => {
      const meter = await makeMeter(await makeAsset());
      await make("/readings", { value: 5, meter: ref(meter) });
      await refused(`/meters/${meter}`, /readings/);
      expect(await send<Row[]>("GET", `/readings/meter/${meter}`)).toHaveLength(1);
    });

    test("one without readings is deleted", async () => {
      await deleted(`/meters/${await makeMeter(await makeAsset())}`);
    });
  });

  describe("assets", () => {
    test("one with downtime is kept, and can be archived", async () => {
      const asset = await makeAsset();
      await send("PATCH", `/assets/${asset}`, { name: "Pump", status: "DOWN" });
      await refused(`/assets/${asset}`, /Archive it instead/);
      expect(await send<Row[]>("GET", `/asset-downtimes/asset/${asset}`)).toHaveLength(1);
      expect(await send("PATCH", `/assets/${asset}`, { name: "Pump", status: "DOWN", archived: true })).toMatchObject({ archived: true });
    });

    test("one with history anywhere below it is kept, with everything below it", async () => {
      for (const record of [
        async (asset: number) => make("/readings", { value: 5, meter: ref(await makeMeter(asset)) }),
        async (asset: number) => make("/asset-downtimes", { asset: ref(asset), startsOn: new Date(Date.now() + 1000), duration: 60 }),
      ]) {
        const line = await makeAsset();
        const machine = await makeAsset(line);
        const motor = await makeAsset(machine);
        await record(motor);
        for (const id of [line, machine, motor]) await refused(`/assets/${id}`, /under it/);
      }
    });

    test("a tree without history is deleted, meters included", async () => {
      const line = await makeAsset();
      const machine = await makeAsset(line);
      const meter = await makeMeter(machine);
      await deleted(`/assets/${line}`);
      for (const path of [`/assets/${machine}`, `/meters/${meter}`]) expect((await client.get(path)).status).toBe(404);
    });

    test("deleting a location keeps its assets, meters and their history", async () => {
      const site = await make("/locations", { name: "Site" });
      const hall = await make("/locations", { name: "Hall", parentLocation: ref(site) });
      const asset = await make("/assets", { name: "Pump", location: ref(hall) });
      const meter = await make("/meters", { name: "Hours", updateFrequency: 1, asset: ref(asset), location: ref(hall) });
      await make("/readings", { value: 5, meter: ref(meter) });
      await deleted(`/locations/${site}`);
      expect((await client.get(`/locations/${hall}`)).status).toBe(404);
      expect(await send("GET", `/assets/${asset}`)).toMatchObject({ location: null });
      expect(await send<Row[]>("GET", `/readings/meter/${meter}`)).toHaveLength(1);
    });
  });

  describe("work orders", () => {
    test.each([
      ["time", (id: number) => send("POST", `/labors/work-order/${id}?start=true`)],
      ["a cost", (id: number) => make("/additional-costs", { workOrder: ref(id), cost: 5 })],
      ["a part", async (id: number) => send("PATCH", `/part-quantities/work-order/${id}`, [await makePart()])],
      ["a part whose stock is not counted", async (id: number) => send("PATCH", `/part-quantities/work-order/${id}`, [await makePart({ nonStock: true })])],
    ])("one with %s is kept, nobody is told it was deleted, and it can be archived", async (_what, record) => {
      const order = await makeOrder();
      await record(order);
      const before = mail.received.length;
      await refused(`/work-orders/${order}`, /Archive it instead/);
      expect(mail.received).toHaveLength(before);
      expect(await send("PATCH", `/work-orders/${order}`, { title: "Fix pump", archived: true })).toMatchObject({ archived: true });
    });

    test("one without them is deleted, and the mail goes out", async () => {
      const order = await makeOrder();
      await send("PATCH", `/tasks/work-order/${order}`, [{ label: "Look", taskType: "SUBTASK" }]);
      const before = mail.received.length;
      await deleted(`/work-orders/${order}`);
      expect(mail.received.length).toBe(before + 1);
    });

    test("one whose part was put back is deleted", async () => {
      const order = await makeOrder();
      await send("PATCH", `/part-quantities/work-order/${order}`, [await makePart()]);
      await send("PATCH", `/part-quantities/work-order/${order}`, []);
      await deleted(`/work-orders/${order}`);
    });
  });

  test("the refusal is worded in each language", async () => {
    const asset = await makeAsset();
    const meter = await makeMeter(asset);
    await make("/readings", { value: 5, meter: ref(meter) });
    const part = await makePart();
    const order = await makeOrder();
    await send("PATCH", `/part-quantities/work-order/${order}`, [part]);
    for (const path of [`/parts/${part}`, `/meters/${meter}`, `/assets/${asset}`, `/work-orders/${order}`]) {
      const words = [];
      for (const locale of ["en-CA", "fr-CA", "es-419"]) {
        const reply = await client.request<{ message: string }>("DELETE", path, undefined, { "x-locale": locale });
        expect(reply.status, path).toBe(409);
        words.push(reply.body.message);
      }
      expect(new Set(words).size, words.join(" | ")).toBe(3);
      expect(words.join(" ")).not.toMatch(/\b(inventory|assets|workOrders)\.\w/);
    }
  });

  test("another company learns nothing about the history", async () => {
    const asset = await makeAsset();
    const meter = await makeMeter(asset);
    await make("/readings", { value: 5, meter: ref(meter) });
    const category = await make("/part-categories", { name: "Belts" });
    const part = await makePart({ category: ref(category) });
    const order = await makeOrder();
    await send("PATCH", `/part-quantities/work-order/${order}`, [part]);
    const stranger = (await server.signUp("stranger")).client;
    for (const path of [`/parts/${part}`, `/part-categories/${category}`, `/meters/${meter}`, `/assets/${asset}`, `/work-orders/${order}`]) {
      expect((await stranger.del(path)).status, path).toBe(404);
      await send("GET", path);
    }
  });

  /** Deletes while another transaction has added history but not committed it yet. */
  describe("history being written at the same moment counts", () => {
    async function race(path: string, write: (tx: Tx) => Promise<unknown>) {
      let reply: Promise<{ status: number }> | undefined;
      await data.systemDb.transaction(async (tx) => {
        await write(tx);
        reply = client.del(path);
        // The delete must be waiting for this transaction, not answered yet.
        const early = await Promise.race([reply.then((r) => r.status), Bun.sleep(400).then(() => "waiting")]);
        expect(early).toBe("waiting");
      });
      expect((await reply!).status).toBe(409);
      await send("GET", path);
    }
    const stamp = () => ({ createdAt: new Date(), updatedAt: new Date() });

    test("for a part", async () => {
      const partId = await makePart();
      await race(`/parts/${partId}`, (tx) => tx.insert(data.partTransaction).values({ companyId, partId, quantity: 1, ...stamp() }));
    });

    test("for a meter and the asset above it", async () => {
      const line = await makeAsset();
      const read = (meterId: number) => (tx: Tx) => tx.insert(data.reading).values({ meterId, value: 1, ...stamp() });
      const machine = await makeAsset(line);
      await race(`/assets/${line}`, read(await makeMeter(machine)));
      const meter = await makeMeter(await makeAsset());
      await race(`/meters/${meter}`, read(meter));
    });

    test("for the downtime of an asset below", async () => {
      const line = await makeAsset();
      const assetId = await makeAsset(line);
      await race(`/assets/${line}`, (tx) => tx.insert(data.assetDowntime).values({ assetId, companyId, startsOn: new Date(), duration: 5, ...stamp() }));
    });

    test("for a work order", async () => {
      const workOrderId = await makeOrder();
      await race(`/work-orders/${workOrderId}`, (tx) =>
        tx.insert(data.additionalCost).values({ workOrderId, cost: 5, includeToTotalCost: true, isDemo: false, ...stamp() }),
      );
    });
  });

  test("a task keeps its answer when the asset and meter it names are deleted", async () => {
    const order = await makeOrder();
    const asset = await makeAsset();
    const [meter, pump] = [await makeMeter(await makeAsset()), await makeAsset()];
    await make("/request-portals", { title: "Other", fields: [{ type: "ASSET", asset: ref(asset) }] });
    const [task] = await send<Row[]>("PATCH", `/tasks/work-order/${order}`, [{ label: "Read it", taskType: "METER", asset: ref(pump), meter: ref(meter) }]);
    await send("PATCH", `/tasks/${task!.id}`, { value: "42", notes: "loud" });
    await deleted(`/meters/${meter}`);
    await deleted(`/assets/${pump}`);
    expect(await send<Row[]>("GET", `/tasks/work-order/${order}`)).toMatchObject([
      { id: task!.id, value: "42", notes: "loud", taskBase: { label: "Read it", asset: null, meter: null } },
    ]);
  });

  test("a company with history is still deleted whole", async () => {
    const asset = await makeAsset();
    await make("/readings", { value: 5, meter: ref(await makeMeter(asset)) });
    const order = await makeOrder();
    await send("PATCH", `/part-quantities/work-order/${order}`, [await makePart()]);
    await make("/request-portals", { title: "Report it", fields: [{ type: "ASSET", asset: ref(asset) }, { type: "FILES" }] });
    const { deleteCompany } = await import("../../server/services/company.ts");
    await asSystem(() => deleteCompany(companyId));
    for (const table of [data.asset, data.part, data.workOrder, data.partTransaction, data.requestPortal, data.requestPortalField] as const) {
      expect(await data.systemDb.$count(table, eq(table.companyId, companyId))).toBe(0);
    }
  });
});
