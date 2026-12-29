/** Saved work order views: each person keeps their own, in their own company, within limits. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Client, PASSWORD, startServer, TEST_DATABASE_URL, type TestServer } from "./support.ts";

/* eslint-disable @typescript-eslint/no-explicit-any */
const uid = () => randomUUID().slice(0, 8);
const configuration = { version: 1, params: { view: "board", status: "OPEN" } };

async function member(server: TestServer, admin: Client, role: number, tag: string): Promise<Client> {
  const email = `${tag}-${uid()}@example.test`;
  const invited = (await admin.post<{ links: { url: string }[] }>("/users/invite", { role: { id: role }, emails: [email] })).body;
  const client = server.client();
  await client.post("/auth/signup", {
    email,
    password: PASSWORD,
    firstName: tag,
    lastName: "Member",
    role: { id: role },
    invitationToken: new URL(invited.links[0]!.url).searchParams.get("token"),
  });
  return client;
}

describe.skipIf(!TEST_DATABASE_URL)("saved work order views", () => {
  let server: TestServer;
  let admin: Client;
  let colleague: Client;
  let stranger: Client;
  let noAccess: Client;

  beforeAll(async () => {
    server = await startServer();
    admin = (await server.signUp("zzsaved")).client;
    stranger = (await server.signUp("zzsavedother")).client;
    const technician = (await admin.get<{ id: number; code: string }[]>("/roles")).body.find((r) => r.code === "TECHNICIAN")!.id;
    colleague = await member(server, admin, technician, "zzsavedcolleague");
    const blind = (await admin.post<{ id: number }>("/roles", { name: `no lists ${uid()}`, viewPermissions: ["ASSETS"] })).body.id;
    noAccess = await member(server, admin, blind, "zzsavedblind");
  }, 120_000);

  afterAll(async () => {
    await server?.stop();
  });

  const create = (client: Client, name: string, value: unknown = configuration) => client.post<any>("/work-orders/saved-views", { name, configuration: value });

  it("creates, lists in name order, renames and deletes a view", async () => {
    const zed = (await create(admin, "Zed")).body;
    const amy = (await create(admin, "Amy")).body;
    expect(zed).toMatchObject({ name: "Zed", configuration });
    const listed = (await admin.get<any[]>("/work-orders/saved-views")).body;
    expect(listed.map((v) => v.name)).toEqual(["Amy", "Zed"]);
    expect(listed[0]).toEqual({ id: amy.id, name: "Amy", configuration });

    expect((await admin.patch<any>(`/work-orders/saved-views/${amy.id}`, { name: "Board" })).body.name).toBe("Board");
    expect((await admin.request("DELETE", `/work-orders/saved-views/${zed.id}`)).status).toBe(200);
    expect((await admin.get<any[]>("/work-orders/saved-views")).body.map((v) => v.name)).toEqual(["Board"]);
  });

  it("keeps a view to its owner, in the company and outside it", async () => {
    const mine = (await create(admin, "Mine")).body.id;
    expect((await colleague.get<any[]>("/work-orders/saved-views")).body.map((v) => v.id)).not.toContain(mine);
    expect((await colleague.patch(`/work-orders/saved-views/${mine}`, { name: "Theirs" })).status).toBe(404);
    expect((await colleague.request("DELETE", `/work-orders/saved-views/${mine}`)).status).toBe(404);
    expect((await stranger.get<any[]>("/work-orders/saved-views")).body).toEqual([]);
    expect((await stranger.request("DELETE", `/work-orders/saved-views/${mine}`)).status).toBe(404);
    expect((await admin.get<any[]>("/work-orders/saved-views")).body.map((v) => v.id)).toContain(mine);
  });

  it("refuses people without the work order view permission", async () => {
    expect((await noAccess.get("/work-orders/saved-views")).status).toBe(403);
    expect((await create(noAccess, "Nope")).status).toBe(403);
  });

  it("refuses a name, a configuration or a version out of bounds", async () => {
    expect((await create(admin, "x".repeat(81))).status).toBe(400);
    expect((await create(admin, "  ")).status).toBe(400);
    expect((await create(admin, "Wrong version", { version: 2, params: {} })).status).toBe(400);
    expect((await create(admin, "Too many", { version: 1, params: Object.fromEntries(Array.from({ length: 41 }, (_, i) => [`k${i}`, "v"])) })).status).toBe(400);
    expect((await create(admin, "Too big", { version: 1, params: { big: "v".repeat(17_000) } })).status).toBe(400);
    // 9 000 characters of two bytes each: under 16 KiB by characters, over it by bytes.
    expect((await create(admin, "Too big in bytes", { version: 1, params: { big: "é".repeat(9_000) } })).status).toBe(400);
  });

  it("holds at most 50 views per person", async () => {
    const someone = await member(server, admin, (await admin.get<{ id: number; code: string }[]>("/roles")).body.find((r) => r.code === "TECHNICIAN")!.id, "zzsavedfull");
    for (let i = 0; i < 50; i++) expect((await create(someone, `View ${i}`)).status).toBe(200);
    expect((await create(someone, "One too many")).status).toBe(400);
  });

  it("answers the list route as a list, not as a work order id", async () => {
    expect(Array.isArray((await admin.get("/work-orders/saved-views")).body)).toBe(true);
  });
});
