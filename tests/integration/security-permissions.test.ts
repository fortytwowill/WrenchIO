/**
 * Permission rules the role matrix could not show: floor plans, meter readings, comments and report
 * e-mails by view-only people, "view other" on the lists, file bypass on tasks, and stock on part lines.
 * Each refusal is paired with the legitimate use that must keep working.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Client, PASSWORD, startServer, TEST_DATABASE_URL, type TestServer } from "./support.ts";

/* eslint-disable @typescript-eslint/no-explicit-any */
const ref = (id: number) => ({ id });
const uid = () => randomUUID().slice(0, 8);
const png = () =>
  new File([Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64")], "pixel.png", { type: "image/png" });

async function made<T = any>(client: Client, method: string, path: string, body?: unknown): Promise<T> {
  const reply = await client.request<T>(method, path, body);
  if (reply.status !== 200) throw new Error(`${method} ${path}: ${reply.status} ${JSON.stringify(reply.body)}`);
  return reply.body;
}

async function upload(client: Client, extra = ""): Promise<number> {
  const form = new FormData();
  form.append("files", png());
  return (await made<any[]>(client, "POST", `/files/upload?type=IMAGE&hidden=false${extra}`, form))[0].id;
}

const roleByCode = async (admin: Client, code: string) => (await made<any[]>(admin, "GET", "/roles")).find((r) => r.code === code).id as number;

/** Invites and signs up a member with a role; returns the member's own client. */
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

/** Replies of a request, whatever the status. */
const send = (client: Client, method: string, path: string, body?: unknown) => client.request<any>(method, path, body);

const describeIfDb = describe.skipIf(!TEST_DATABASE_URL);

describeIfDb("permissions the role matrix does not cover", () => {
  let server: TestServer;
  let admin: Client;
  const o: Record<string, any> = {};

  beforeAll(async () => {
    server = await startServer();
    const signed = await server.signUp("zzperm");
    admin = signed.client;
    o.file = await upload(admin);
    o.location = (await made(admin, "POST", "/locations", { name: "perm location" })).id;
    o.asset = (await made(admin, "POST", "/assets", { name: "perm asset", location: ref(o.location), inServiceDate: "2020-01-01" })).id;
    o.customer = (await made(admin, "POST", "/customers", { name: "perm customer", rate: 1, email: `perm-cust-${uid()}@example.test`, customFields: [] })).id;

    o.viewOnly = await member(server, admin, await roleByCode(admin, "VIEW_ONLY"), "zzview");
    o.requester = await member(server, admin, await roleByCode(admin, "REQUESTER"), "zzreq");
    o.limited = await member(server, admin, await roleByCode(admin, "LIMITED_TECHNICIAN"), "zzlim");
    o.tech = await member(server, admin, await roleByCode(admin, "TECHNICIAN"), "zztech");
  }, 120_000);

  afterAll(async () => {
    await server?.stop();
  });

  describe("floor plans", () => {
    it("are added by roles with create on locations, to locations they may edit", async () => {
      const body = { name: "plan", location: ref(o.location), image: ref(o.file) };
      for (const who of [o.viewOnly, o.requester, o.limited]) {
        expect((await send(who.client, "POST", "/floor-plans", body)).status).toBe(403);
      }
      // A file one cannot see is refused as an attachment, so the technician uploads its own image.
      const image = ref(await upload(o.tech.client));
      expect((await send(o.tech.client, "POST", "/floor-plans", { ...body, image })).status).toBe(403);
      const own = (await made(o.tech.client, "POST", "/locations", { name: "tech location" })).id;
      expect((await send(o.tech.client, "POST", "/floor-plans", { ...body, image, location: ref(own) })).status).toBe(200);
    });
  });

  describe("meter readings", () => {
    beforeAll(async () => {
      o.meter = (await made(admin, "POST", "/meters", { name: "perm meter", asset: ref(o.asset), updateFrequency: 1 })).id;
      o.reading = (await made(admin, "POST", "/readings", { value: 1, meter: ref(o.meter) })).id;
      // A second meter the technician is assigned to, with no reading yet, so recording is not refused for frequency.
      o.assignedMeter = (
        await made(admin, "POST", "/meters", { name: "perm assigned meter", asset: ref(o.asset), updateFrequency: 1, users: [ref(o.tech.id)] })
      ).id;
    });

    it("refuses a view-only member to add, edit or delete readings", async () => {
      expect((await send(o.viewOnly.client, "POST", "/readings", { value: 2, meter: ref(o.meter) })).status).toBe(403);
      expect((await send(o.viewOnly.client, "PATCH", `/readings/${o.reading}`, { value: 5 })).status).toBe(403);
      expect((await send(o.viewOnly.client, "DELETE", `/readings/${o.reading}`)).status).toBe(403);
      const kept = await made<any[]>(admin, "GET", `/readings/meter/${o.meter}`);
      expect(kept.map((r) => r.value)).toEqual([1]);
    });

    it("lets a technician assigned to the meter record and correct its readings", async () => {
      const added = await send(o.tech.client, "POST", "/readings", { value: 7, meter: ref(o.assignedMeter) });
      expect(added.status).toBe(200);
      const edited = await send(o.tech.client, "PATCH", `/readings/${added.body.id}`, { value: 8 });
      expect(edited.status).toBe(200);
    });
  });

  describe("meter triggers", () => {
    it("open work orders, so someone assigned to the meter needs the right to create those", async () => {
      const meter = (await made(admin, "POST", "/meters", { name: "trigger meter", asset: ref(o.asset), updateFrequency: 1, users: [ref(o.tech.id), ref(o.limited.id)] })).id;
      const body = { name: "hot", title: "Cool it down", triggerCondition: "MORE_THAN", value: 10 };
      const kept = await made(o.tech.client, "POST", "/work-order-meter-triggers", { ...body, meter: ref(meter) });

      expect((await send(o.limited.client, "POST", "/work-order-meter-triggers", { ...body, meter: ref(meter) })).status).toBe(403);
      expect((await send(o.limited.client, "PATCH", `/work-order-meter-triggers/${kept.id}`, { ...body, title: "Mine" })).status).toBe(403);
      expect((await made<any[]>(admin, "GET", `/work-order-meter-triggers/meter/${meter}`)).map((t) => t.title)).toEqual(["Cool it down"]);
      expect((await send(o.tech.client, "PATCH", `/work-order-meter-triggers/${kept.id}`, { ...body, value: 20 })).status).toBe(200);
    });
  });

  describe("comments and report e-mails", () => {
    beforeAll(async () => {
      o.wo = (await made(admin, "POST", "/work-orders", { title: "perm wo", assignedTo: [ref(o.tech.id)] })).id;
      o.raised = (await made(o.requester.client, "POST", "/requests", { title: "perm request" })).id;
      o.raisedWo = (await made(admin, "PATCH", `/requests/${o.raised}/approve`, {})).id;
    });

    it("refuses a view-only member to comment on or to e-mail a report of a work order", async () => {
      expect((await send(o.viewOnly.client, "POST", "/comments", { workOrder: ref(o.wo), content: "hi" })).status).toBe(403);
      const sent = await send(o.viewOnly.client, "POST", `/work-orders/${o.wo}/report/send`, { customers: [ref(o.customer)] });
      expect(sent.status).toBe(403);
    });

    it("keeps comments for the assignee and for the requester of the work order their request became", async () => {
      expect((await send(o.tech.client, "POST", "/comments", { workOrder: ref(o.wo), content: "on it" })).status).toBe(200);
      expect((await send(o.requester.client, "POST", "/comments", { workOrder: ref(o.raisedWo), content: "thanks" })).status).toBe(200);
      expect((await send(o.requester.client, "POST", "/comments", { workOrder: ref(o.wo), content: "nope" })).status).toBe(403);
    });

    it("lets an assignee e-mail the report to the customers on the work order", async () => {
      const report = () => send(o.tech.client, "POST", `/work-orders/${o.wo}/report/send`, { customers: [ref(o.customer)] });
      // Not on the order, and not one the technician may pick.
      expect((await report()).status).toBe(403);
      await made(admin, "PATCH", `/work-orders/${o.wo}`, { title: "perm wo", assignedTo: [ref(o.tech.id)], customers: [ref(o.customer)] });
      const sent = await report();
      expect(sent.status).toBe(200);
    });
  });

  describe("list visibility without view other", () => {
    beforeAll(async () => {
      const scopedRole = await made(admin, "POST", "/roles", {
        name: `scoped ${uid()}`,
        viewPermissions: ["PREVENTIVE_MAINTENANCES", "ASSETS", "VENDORS_AND_CUSTOMERS", "PEOPLE_AND_TEAMS"],
      });
      o.scoped = await member(server, admin, scopedRole.id, "zzscoped");
      o.vendor = (await made(admin, "POST", "/vendors", { name: "perm vendor", companyName: "perm vendorco", rate: 1, customFields: [] })).id;
      o.team = (await made(admin, "POST", "/teams", { name: "perm team" })).id;
      o.pm = (await made(admin, "POST", "/preventive-maintenances", pmBody("perm pm"))).id;
      o.pmAssigned = (await made(admin, "POST", "/preventive-maintenances", { ...pmBody("perm pm for them"), assignedTo: [ref(o.scoped.id)] })).id;
      o.parentAsset = (await made(admin, "POST", "/assets", { name: "perm parent" })).id;
      o.childAsset = (await made(admin, "POST", "/assets", { name: "perm child", parentAsset: ref(o.parentAsset) })).id;
      o.childAssigned = (await made(admin, "POST", "/assets", { name: "perm child for them", parentAsset: ref(o.parentAsset), assignedTo: [ref(o.scoped.id)] })).id;
    });

    const ids = async (path: string, body: unknown = {}) => ((await made<any>(o.scoped.client, "POST", path, body)).content as { id: number }[]).map((r) => r.id);

    it("hides the company's preventive maintenances, vendors, teams and people the member did not create or work on", async () => {
      const pms = await ids("/preventive-maintenances/search");
      expect(pms).not.toContain(o.pm);
      expect(pms).toContain(o.pmAssigned);
      expect(await ids("/vendors/search")).not.toContain(o.vendor);
      expect(await ids("/teams/search")).not.toContain(o.team);
      expect(await ids("/users/search")).not.toContain(o.tech.id);
      expect(await ids("/users/search")).toContain(o.scoped.id);
    });

    it("lists only the sub-assets the member may view", async () => {
      const children = (await made<any[]>(o.scoped.client, "GET", `/assets/children/${o.parentAsset}`)).map((a) => a.id);
      expect(children).not.toContain(o.childAsset);
      expect(children).toContain(o.childAssigned);
    });

    it("keeps the picker lists for assignment", async () => {
      const people = (await made<any[]>(o.scoped.client, "GET", "/users/mini")).map((u) => u.id);
      expect(people).toContain(o.tech.id);
    });
  });

  describe("hasChildren follows what the member may see", () => {
    const f: Record<string, any> = {};
    const hasChildren = async (client: Client, path: string, parentId: number, childId: number) =>
      (await made<any[]>(client, "GET", `${path}/children/${parentId}`)).find((r) => r.id === childId)!.hasChildren;

    beforeAll(async () => {
      const role = await made<any>(admin, "POST", "/roles", { name: `flags ${uid()}`, viewPermissions: ["ASSETS", "LOCATIONS"] });
      f.member = await member(server, admin, role.id, "zzflags");
      const mine = [ref(f.member.id)];
      f.assetParent = (await made<any>(admin, "POST", "/assets", { name: "flag parent" })).id;
      f.asset = (await made<any>(admin, "POST", "/assets", { name: "flag asset", parentAsset: ref(f.assetParent), assignedTo: mine })).id;
      await made(admin, "POST", "/assets", { name: "flag hidden", parentAsset: ref(f.asset) });
      f.locParent = (await made<any>(admin, "POST", "/locations", { name: "flag site" })).id;
      f.loc = (await made<any>(admin, "POST", "/locations", { name: "flag hall", parentLocation: ref(f.locParent), workers: mine })).id;
      await made(admin, "POST", "/locations", { name: "flag room", parentLocation: ref(f.loc) });
    });

    it("does not flag an asset whose only sub-asset the member cannot see, and flags it once one is theirs", async () => {
      expect(await hasChildren(f.member.client, "/assets", f.assetParent, f.asset)).toBe(false);
      expect(await hasChildren(admin, "/assets", f.assetParent, f.asset)).toBe(true);
      await made(admin, "POST", "/assets", { name: "flag mine", parentAsset: ref(f.asset), assignedTo: [ref(f.member.id)] });
      expect(await hasChildren(f.member.client, "/assets", f.assetParent, f.asset)).toBe(true);
    });

    it("does the same for locations", async () => {
      expect(await hasChildren(f.member.client, "/locations", f.locParent, f.loc)).toBe(false);
      expect(await hasChildren(admin, "/locations", f.locParent, f.loc)).toBe(true);
      await made(admin, "POST", "/locations", { name: "flag my room", parentLocation: ref(f.loc), workers: [ref(f.member.id)] });
      expect(await hasChildren(f.member.client, "/locations", f.locParent, f.loc)).toBe(true);
    });
  });

  describe("file bypass on a task", () => {
    beforeAll(async () => {
      o.bypassWo = (await made(admin, "POST", "/work-orders", { title: "bypass wo", assignedTo: [ref(o.viewOnly.id)] })).id;
      o.bypassTask = (await made<any[]>(admin, "PATCH", `/tasks/work-order/${o.bypassWo}`, [{ label: "check", taskType: "TEXT" }]))[0].id;
      o.otherWo = (await made(admin, "POST", "/work-orders", { title: "other wo" })).id;
      o.otherTask = (await made<any[]>(admin, "PATCH", `/tasks/work-order/${o.otherWo}`, [{ label: "check", taskType: "TEXT" }]))[0].id;
    });

    it("lets a person without the file permission attach to a task they may work on, and no one else", async () => {
      const bypass = (taskId: number) => send(o.viewOnly.client, "POST", `/files/upload?type=IMAGE&hidden=false&bypass=true&taskId=${taskId}`, formWithPng());
      expect((await bypass(o.bypassTask)).status).toBe(200);
      expect((await bypass(o.otherTask)).status).toBe(403);
      expect((await send(o.viewOnly.client, "POST", "/files/upload?type=IMAGE&hidden=false&bypass=true", formWithPng())).status).toBe(403);
      expect((await send(o.viewOnly.client, "POST", `/files/upload?type=IMAGE&hidden=false&taskId=${o.bypassTask}`, formWithPng())).status).toBe(403);
    });
  });

  describe("stock on work-order part lines", () => {
    beforeAll(async () => {
      o.part = (await made(admin, "POST", "/parts", { name: "perm part", cost: 1, quantity: 10, minQuantity: 0, customFields: [] })).id;
      o.stockWo = (await made(admin, "POST", "/work-orders", { title: "stock wo" })).id;
    });

    const stock = async () => (await made<any>(admin, "GET", `/parts/${o.part}`)).quantity as number;

    it("takes stock when a line is added, and gives it back when the line is removed through the list update", async () => {
      await made(admin, "POST", "/part-quantities", { quantity: 3, part: ref(o.part), workOrder: ref(o.stockWo) });
      expect(await stock()).toBe(7);
      await made(admin, "PATCH", `/part-quantities/work-order/${o.stockWo}`, []);
      expect(await stock()).toBe(10);
    });

    it("still gives stock back when the line is deleted", async () => {
      const line = await made<any>(admin, "POST", "/part-quantities", { quantity: 2, part: ref(o.part), workOrder: ref(o.stockWo) });
      expect(await stock()).toBe(8);
      await made(admin, "DELETE", `/part-quantities/${line.id}`);
      expect(await stock()).toBe(10);
    });
  });
});

function formWithPng(): FormData {
  const form = new FormData();
  form.append("files", png());
  return form;
}

function pmBody(name: string) {
  return {
    name,
    title: name,
    frequency: 1,
    recurrenceType: "DAILY",
    recurrenceBasedOn: "SCHEDULED_DATE",
    startsOn: "2030-01-01",
  };
}
