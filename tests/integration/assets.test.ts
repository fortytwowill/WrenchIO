/** Asset and location hierarchy, downtime that follows the status, and meter readings. */
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { type Client, startServer, TEST_DATABASE_URL, type TestServer } from "./support.ts";

interface Id {
  id: number;
}
interface Asset extends Id {
  status: string;
  parentAsset: Id | null;
  hasChildren: boolean;
}
interface Downtime extends Id {
  startsOn: string;
  duration: number;
}

const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();

describe.skipIf(!TEST_DATABASE_URL)("assets and locations", () => {
  let server: TestServer;
  let client: Client;
  beforeAll(async () => {
    server = await startServer();
    ({ client } = await server.signUp("plant"));
  }, 60_000);
  afterAll(async () => await server?.stop());

  const make = async (path: string, body: unknown): Promise<number> => {
    const made = await client.post<Id>(path, body);
    expect(made.status, `${path} ${JSON.stringify(made.body)}`).toBe(200);
    return made.body.id;
  };
  const show = async (id: number) => (await client.get<Asset>(`/assets/${id}`)).body;
  const patch = (id: number, body: Record<string, unknown>) => client.patch(`/assets/${id}`, body);
  const downtimes = async (id: number) => (await client.get<Downtime[]>(`/asset-downtimes/asset/${id}`)).body;
  const family = async (label: string) => {
    const parent = await make("/assets", { name: `${label} line` });
    const child = await make("/assets", { name: `${label} machine`, parentAsset: { id: parent } });
    const grandchild = await make("/assets", { name: `${label} motor`, parentAsset: { id: child } });
    return { parent, child, grandchild };
  };

  test("nests assets and refuses to close a loop", async () => {
    const { parent, child, grandchild } = await family("Tree");
    expect((await show(parent)).hasChildren).toBe(true);
    const children = (await client.get<Asset[]>(`/assets/children/${parent}`)).body;
    expect(children.map((a) => a.id)).toEqual([child]);
    for (const [id, under] of [[parent, grandchild], [parent, parent]] as const) {
      const reply = await patch(id, { name: "Tree line", parentAsset: { id: under } });
      expect(reply.status).toBeGreaterThanOrEqual(400);
    }
    expect((await show(parent)).parentAsset).toBeNull();
  });

  test("nests locations and refuses to close a loop", async () => {
    const site = await make("/locations", { name: "Site" });
    const hall = await make("/locations", { name: "Hall", parentLocation: { id: site } });
    const bay = await make("/locations", { name: "Bay", parentLocation: { id: hall } });
    const children = async (id: number) => (await client.get<Id[]>(`/locations/children/${id}`)).body.map((l) => l.id);
    expect(await children(0)).toEqual([site]);
    expect(await children(site)).toEqual([hall]);
    for (const under of [bay, site]) {
      expect((await client.patch(`/locations/${site}`, { name: "Site", parentLocation: { id: under } })).status).toBeGreaterThanOrEqual(400);
    }
    expect(await children(0)).toEqual([site]);
  });

  test("a part going down takes its parents down, and recovery closes every downtime below", async () => {
    const { parent, child, grandchild } = await family("Down");
    expect((await patch(child, { name: "Down machine", parentAsset: { id: parent }, status: "DOWN" })).status).toBe(200);
    expect([(await show(parent)).status, (await show(child)).status, (await show(grandchild)).status]).toEqual([
      "DOWN",
      "DOWN",
      "OPERATIONAL",
    ]);
    for (const id of [parent, child]) expect((await downtimes(id)).map((d) => d.duration)).toEqual([0]);
    expect(await downtimes(grandchild)).toHaveLength(0);

    // A real wait: the server measures the duration from its own clock, in whole seconds.
    await Bun.sleep(1100);
    expect((await patch(parent, { name: "Down line", status: "OPERATIONAL" })).status).toBe(200);
    for (const id of [parent, child]) {
      expect((await show(id)).status).toBe("OPERATIONAL");
      const [downtime, ...more] = await downtimes(id);
      expect(more).toHaveLength(0);
      expect(downtime!.duration).toBeGreaterThanOrEqual(1);
    }
  });

  test("records manual downtime only inside the service life and without overlap", async () => {
    const asset = await make("/assets", { name: "Press", inServiceDate: ago(10) });
    const add = (startsOn: string, duration: number) => client.post("/asset-downtimes", { asset: { id: asset }, startsOn, duration });
    expect((await add(ago(11), 60)).status).toBe(406);
    const start = ago(5);
    expect((await add(start, 3600)).status).toBe(200);
    expect((await add(new Date(Date.parse(start) + 1_800_000).toISOString(), 3600)).status).toBe(406);
    expect((await add(new Date(Date.parse(start) + 3_600_000).toISOString(), 60)).status).toBe(200);
    expect(await downtimes(asset)).toHaveLength(2);
  });

  test("lists a vendor by its company name on the asset", async () => {
    const vendor = await make("/vendors", { name: "Ann Acme", companyName: "Acme Corp" });
    const asset = await make("/assets", { name: "Vendored", vendors: [{ id: vendor }] });
    const shown = (await client.get<{ vendors: { companyName: string }[] }>(`/assets/${asset}`)).body;
    expect(shown.vendors.map((v) => v.companyName)).toEqual(["Acme Corp"]);
  });

  test("a PATCH keeps what it leaves out and clears what it sets to null", async () => {
    const id = await make("/assets", { name: "Kept", description: "Blue" });
    const read = async () => (await client.get<{ name: string; description: string | null }>(`/assets/${id}`)).body;
    expect((await patch(id, { name: "Renamed" })).status).toBe(200);
    expect(await read()).toMatchObject({ name: "Renamed", description: "Blue" });
    expect((await patch(id, { description: null })).status).toBe(200);
    expect(await read()).toMatchObject({ name: "Renamed", description: null });
  });

  test("takes one reading per period, fires triggers and averages them", async () => {
    const asset = await make("/assets", { name: "Compressor" });
    expect((await client.post("/meters", { name: "Bad", updateFrequency: 0, asset: { id: asset } })).status).toBe(406);
    const meter = await make("/meters", { name: "Hours", unit: "h", updateFrequency: 1, asset: { id: asset } });
    await make("/work-order-meter-triggers", {
      name: "Service",
      title: "Service the compressor",
      meter: { id: meter },
      asset: { id: asset },
      triggerCondition: "MORE_THAN",
      value: 100,

    });
    const orders = async () => (await client.get<{ title: string }[]>(`/work-orders/asset/${asset}`)).body.map((w) => w.title);

    const first = await client.post<Id>("/readings", { value: 100, meter: { id: meter } });
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    expect(await orders()).toEqual([]);
    expect((await client.post("/readings", { value: 200, meter: { id: meter } })).status).toBe(406);

    expect((await client.patch(`/readings/${first.body.id}`, { value: 101 })).status).toBe(200);
    expect(await orders()).toEqual(["Service the compressor"]);
    const readings = (await client.get<{ value: number }[]>(`/readings/meter/${meter}`)).body;
    expect(readings.map((r) => r.value)).toEqual([101]);
    const histogram = await client.post<{ value: number; count: number }[]>(`/readings/meter/${meter}/histogram`, {
      start: ago(3),
      end: ago(-1),
    });
    expect(histogram.body).toMatchObject([{ value: 101, count: 1 }]);
    expect((await client.post(`/readings/meter/${meter}/histogram`, { start: ago(0), end: ago(3) })).status).toBe(400);
  });
});
