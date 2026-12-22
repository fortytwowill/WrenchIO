/**
 * Work order visibility: search, the asset, location and part lists, direct open and links all
 * follow one rule, so a person sees the same work orders through every door.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { type Client, PASSWORD, startServer, TEST_DATABASE_URL, type TestServer } from "./support.ts";

type Row = Record<string, any>;
const ref = (id: number) => ({ id });
const LISTS = ["ASSETS", "LOCATIONS", "PARTS_AND_MULTIPARTS"] as const;

describe.skipIf(!TEST_DATABASE_URL)("work order visibility", () => {
  let server: TestServer;
  let admin: Client;
  let blind: Client;
  let ownOnly: Client;
  let requester: Client;
  let ownId: number;
  let asset: number;
  let location: number;
  let part: number;
  let secret: number;
  let mine: number;
  let mine2: number;
  let raised: number;
  let linkId: number;

  const ok = async <T = Row>(reply: Promise<{ status: number; body: unknown }>): Promise<T> => {
    const { status, body } = await reply;
    expect({ status, body: status === 200 ? "" : body }).toEqual({ status: 200, body: "" });
    return body as T;
  };

  /** A member of the admin's company with `roleId`, signed in. */
  async function member(roleId: number, tag: string): Promise<{ client: Client; id: number }> {
    const email = `${tag}-${randomUUID().slice(0, 8)}@example.test`;
    const invited = await ok<Row>(admin.post("/users/invite", { role: ref(roleId), emails: [email] }));
    const token = new URL(invited.links[0].url).searchParams.get("token");
    const client = server.client();
    const signed = await ok<Row>(
      client.post("/auth/signup", {
        email,
        password: PASSWORD,
        firstName: tag,
        lastName: "Member",
        role: ref(roleId),
        invitationToken: token,
      }),
    );
    return { client, id: signed.user.id as number };
  }

  const searchIds = async (client: Client, filterFields: Row[] = []) =>
    (await ok<Row>(client.post("/work-orders/search", { filterFields, pageNum: 0, pageSize: 50 }))).content.map(
      (w: Row) => w.id as number,
    );
  const listIds = async (client: Client, path: string) => (await ok<Row[]>(client.get(path))).map((w) => w.id as number);
  const sorted = (xs: number[]) => [...xs].sort((a, b) => a - b);

  beforeAll(async () => {
    if (!TEST_DATABASE_URL) return;
    server = await startServer();
    const signed = await server.signUp("wo-visibility");
    admin = signed.client;

    // Holds asset, location and part access, but no work order permission at all.
    const blindRole = await ok<Row>(admin.post("/roles", { name: "Blind", viewPermissions: [...LISTS], viewOtherPermissions: [...LISTS] }));
    // Sees work orders it created or is assigned to, not the company's.
    const ownRole = await ok<Row>(
      admin.post("/roles", { name: "Own only", viewPermissions: ["WORK_ORDERS", ...LISTS], viewOtherPermissions: [...LISTS] }),
    );
    const requesterRole = (await ok<Row[]>(admin.get("/roles"))).find((r) => r.code === "REQUESTER")!;

    blind = (await member(blindRole.id, "blind")).client;
    const own = await member(ownRole.id, "own");
    ownOnly = own.client;
    ownId = own.id;
    requester = (await member(requesterRole.id, "requester")).client;

    asset = (await ok<Row>(admin.post("/assets", { name: "Pump house" }))).id;
    location = (await ok<Row>(admin.post("/locations", { name: "Plant" }))).id;
    part = (
      await ok<Row>(admin.post("/parts", { name: "Seal", cost: 3, quantity: 10, minQuantity: 0, customFields: [] }))
    ).id;

    secret = (
      await ok<Row>(admin.post("/work-orders", { title: "Secret pump", asset: ref(asset), location: ref(location) }))
    ).id;
    await ok(admin.post("/part-quantities", { quantity: 1, part: ref(part), workOrder: ref(secret) }));
    mine = (
      await ok<Row>(
        admin.post("/work-orders", {
          title: "Mine pump",
          asset: ref(asset),
          location: ref(location),
          assignedTo: [ref(ownId)],
        }),
      )
    ).id;
    mine2 = (await ok<Row>(admin.post("/work-orders", { title: "Mine two", assignedTo: [ref(ownId)] }))).id;
    linkId = (await ok<Row>(admin.post("/relations", { parent: ref(mine), child: ref(secret) }))).id;

    // A request the requester raised, approved into a work order: the requester may open it.
    const request = await ok<Row>(requester.post("/requests", { title: "Lights out" }));
    raised = (await ok<Row>(admin.patch(`/requests/${request.id}/approve`, {}))).id;
  }, 90_000);
  afterAll(async () => await server?.stop());

  test("search returns only the work orders the person may open", async () => {
    expect(await searchIds(blind)).toEqual([]);
    expect(await searchIds(blind, [{ field: "title", operation: "cn", value: "pump" }])).toEqual([]);
    const miniPage = await ok<Row>(blind.post("/work-orders/search/mini", { filterFields: [], pageNum: 0, pageSize: 50 }));
    expect(miniPage.content).toEqual([]);

    expect(sorted(await searchIds(ownOnly))).toEqual(sorted([mine, mine2]));
    expect(sorted(await searchIds(admin))).toEqual(sorted([secret, mine, mine2, raised]));
  });

  test("a requester finds only the work order raised from their own request", async () => {
    expect(await searchIds(requester)).toEqual([raised]);
    expect((await requester.get(`/work-orders/${raised}`)).status).toBe(200);
    expect((await requester.get(`/work-orders/${secret}`)).status).toBe(403);
  });

  test("asset, location and part lists show only the work orders the person may open", async () => {
    expect(await listIds(blind, `/work-orders/asset/${asset}`)).toEqual([]);
    expect(await listIds(blind, `/work-orders/location/${location}`)).toEqual([]);
    expect(await listIds(blind, `/work-orders/part/${part}`)).toEqual([]);

    expect(sorted(await listIds(ownOnly, `/work-orders/asset/${asset}`))).toEqual(sorted([mine]));
    expect(sorted(await listIds(ownOnly, `/work-orders/location/${location}`))).toEqual(sorted([mine]));
    expect(await listIds(ownOnly, `/work-orders/part/${part}`)).toEqual([]);

    expect(sorted(await listIds(admin, `/work-orders/asset/${asset}`))).toEqual(sorted([secret, mine]));
    expect(await listIds(admin, `/work-orders/part/${part}`)).toEqual([secret]);
  });

  test("a work order the person cannot open directly is refused", async () => {
    expect((await ownOnly.get(`/work-orders/${secret}`)).status).toBe(403);
    expect((await ownOnly.get(`/work-orders/${mine}`)).status).toBe(200);
    expect((await blind.get(`/work-orders/${mine}`)).status).toBe(403);
  });

  test("links show and create only between work orders the person may open", async () => {
    const links = async (id: number) => ok<Row[]>(ownOnly.get(`/relations/work-order/${id}`));
    expect(await ok<Row[]>(admin.get(`/relations/work-order/${mine}`))).toHaveLength(1);

    // The link to the hidden work order is not listed, so its title, status and due date do not leak.
    const hidden = await links(mine);
    expect(hidden).toEqual([]);
    expect(JSON.stringify(hidden)).not.toContain("Secret pump");

    expect((await ownOnly.post("/relations", { parent: ref(mine), child: ref(secret) })).status).toBe(403);
    expect((await ownOnly.patch(`/relations/${linkId}`, { parent: ref(mine), child: ref(secret) })).status).toBe(403);

    // The legitimate use: linking two work orders the person can open.
    const made = await ok<Row>(ownOnly.post("/relations", { parent: ref(mine), child: ref(mine2) }));
    expect(made.child.title).toBe("Mine two");
    expect((await links(mine)).map((r) => r.child.id)).toEqual([mine2]);
  });
});
