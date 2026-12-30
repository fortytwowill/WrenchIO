/** Links between purchase orders and work orders: who may change them, when, and where they show. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Client, PASSWORD, startServer, TEST_DATABASE_URL, type TestServer } from "./support.ts";

/* eslint-disable @typescript-eslint/no-explicit-any */
const ref = (id: number) => ({ id });
const uid = () => randomUUID().slice(0, 8);

async function made<T = any>(client: Client, method: string, path: string, body?: unknown): Promise<T> {
  const reply = await client.request<T>(method, path, body);
  if (reply.status !== 200) throw new Error(`${method} ${path}: ${reply.status} ${JSON.stringify(reply.body)}`);
  return reply.body;
}

const send = (client: Client, method: string, path: string, body?: unknown) => client.request<any>(method, path, body);

const roleByCode = async (admin: Client, code: string) => (await made<any[]>(admin, "GET", "/roles")).find((r) => r.code === code).id as number;

/** Invites and signs up a member with a role; returns the member's own client and id. */
async function member(server: TestServer, admin: Client, roleId: number, tag: string) {
  const email = `${tag}-${uid()}@example.test`;
  const invited = await made<any>(admin, "POST", "/users/invite", { role: ref(roleId), emails: [email] });
  const token = new URL(invited.links[0].url).searchParams.get("token");
  const client = server.client();
  const signed = await made<any>(client, "POST", "/auth/signup", {
    email,
    password: PASSWORD,
    firstName: tag,
    lastName: "Member",
    role: ref(roleId),
    invitationToken: token,
  });
  return { client, id: signed.user.id as number };
}

describe.skipIf(!TEST_DATABASE_URL)("purchase order and work order links", () => {
  let server: TestServer;
  let admin: Client;
  let stranger: Client;
  const o: Record<string, any> = {};

  beforeAll(async () => {
    server = await startServer();
    admin = (await server.signUp("zzpolinks")).client;
    stranger = (await server.signUp("zzpolinksother")).client;
    o.order = (await made(admin, "POST", "/purchase-orders", { name: "Link order" })).id;
    o.job = (await made(admin, "POST", "/work-orders", { title: "Link job" })).id;
    o.viewOnly = await member(server, admin, await roleByCode(admin, "VIEW_ONLY"), "zzlinkview");
  }, 120_000);

  afterAll(async () => {
    await server?.stop();
  });

  const linkPath = (order: number, job: number) => `/purchase-orders/${order}/work-orders/${job}`;
  const ordersOf = async (job: number) => (await made<any[]>(admin, "GET", `/work-orders/${job}/purchase-orders`)).map((r) => r.id);
  const jobsOf = async (order: number) => (await made<any[]>(admin, "GET", `/purchase-orders/${order}/work-orders`)).map((r) => r.id);

  it("links a purchase order and a work order from both sides, once, and unlinks them", async () => {
    await made(admin, "PUT", linkPath(o.order, o.job));
    await made(admin, "PUT", linkPath(o.order, o.job));
    expect(await jobsOf(o.order)).toEqual([o.job]);
    expect(await ordersOf(o.job)).toEqual([o.order]);
    expect(await made<any[]>(admin, "GET", `/purchase-orders/${o.order}/work-orders`)).toEqual([{ id: o.job, title: "Link job", canUnlink: true }]);
    expect(await made<any[]>(admin, "GET", `/work-orders/${o.job}/purchase-orders`)).toEqual([{ id: o.order, name: "Link order", canUnlink: true }]);

    await made(admin, "DELETE", linkPath(o.order, o.job));
    expect(await jobsOf(o.order)).toEqual([]);
    expect(await ordersOf(o.job)).toEqual([]);
  });

  it("refuses link changes once the order is approved or rejected", async () => {
    const approved = (await made(admin, "POST", "/purchase-orders", { name: "Approved" })).id;
    await made(admin, "PATCH", `/purchase-orders/${approved}/respond?approved=true`);
    expect((await send(admin, "PUT", linkPath(approved, o.job))).status).toBe(409);
    const rejected = (await made(admin, "POST", "/purchase-orders", { name: "Rejected" })).id;
    await made(admin, "PATCH", `/purchase-orders/${rejected}/respond?approved=false`);
    expect((await send(admin, "PUT", linkPath(rejected, o.job))).status).toBe(409);
    expect(await jobsOf(approved)).toEqual([]);
  });

  it("refuses a person who may not edit the purchase order", async () => {
    expect((await send(o.viewOnly.client, "PUT", linkPath(o.order, o.job))).status).toBe(403);
    expect((await send(o.viewOnly.client, "GET", `/purchase-orders/${o.order}/work-orders`)).status).toBe(200);
  });

  it("refuses records of another company", async () => {
    const foreignJob = (await made(stranger, "POST", "/work-orders", { title: "Theirs" })).id;
    expect((await send(admin, "PUT", linkPath(o.order, foreignJob))).status).toBe(404);
    const foreignOrder = (await made(stranger, "POST", "/purchase-orders", { name: "Theirs" })).id;
    expect((await send(admin, "PUT", linkPath(foreignOrder, o.job))).status).toBe(404);
    expect(await jobsOf(o.order)).toEqual([]);
  });

  it("lists only the records the person may view", async () => {
    const role = (await made<any>(admin, "POST", "/roles", { name: `links ${uid()}`, viewPermissions: ["WORK_ORDERS", "PURCHASE_ORDERS"] })).id;
    const mine = await member(server, admin, role, "zzlinkmine");
    const job = (await made(admin, "POST", "/work-orders", { title: "Assigned job", assignedTo: [ref(mine.id)] })).id;
    await made(admin, "PUT", linkPath(o.order, job));
    // The order is the admin's, so this person may not view it: it is not listed, nor is its list.
    expect(await made<any[]>(mine.client, "GET", `/work-orders/${job}/purchase-orders`)).toEqual([]);
    expect((await send(mine.client, "GET", `/purchase-orders/${o.order}/work-orders`)).status).toBe(403);
  });

  it("removes the links when the purchase order is deleted", async () => {
    const order = (await made(admin, "POST", "/purchase-orders", { name: "Going" })).id;
    await made(admin, "PUT", linkPath(order, o.job));
    await made(admin, "DELETE", `/purchase-orders/${order}`);
    expect(await ordersOf(o.job)).toEqual([]);
  });

  it("holds at most 100 links on a record", async () => {
    const order = (await made(admin, "POST", "/purchase-orders", { name: "Many" })).id;
    for (let i = 0; i < 100; i++) {
      const job = (await made(admin, "POST", "/work-orders", { title: `Many ${i}` })).id;
      await made(admin, "PUT", linkPath(order, job));
    }
    const extra = (await made(admin, "POST", "/work-orders", { title: "One too many" })).id;
    expect((await send(admin, "PUT", linkPath(order, extra))).status).toBe(400);
    expect(await jobsOf(order)).toHaveLength(100);
  });
});
