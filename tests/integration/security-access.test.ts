/**
 * Who may read, attach and change what inside one company, for roles between "everything" and "nothing".
 * Each refusal is paired with the use that must keep working, and with another company where ids cross.
 */
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Client, PASSWORD, startServer, TEST_DATABASE_URL, type TestServer } from "./support.ts";
import { asSystem } from "../../server/db/scope.ts";

/* eslint-disable @typescript-eslint/no-explicit-any */
const ref = (id: number) => ({ id });
const uid = () => randomUUID().slice(0, 8);
const idsOf = (rows: { id: number }[]) => rows.map((r) => r.id);

async function made<T = any>(client: Client, method: string, path: string, body?: unknown): Promise<T> {
  const reply = await client.request<T>(method, path, body);
  if (reply.status !== 200) throw new Error(`${method} ${path}: ${reply.status} ${JSON.stringify(reply.body)}`);
  return reply.body;
}

const status = async (client: Client, method: string, path: string, body?: unknown) => (await client.request(method, path, body)).status;

async function upload(client: Client): Promise<number> {
  const form = new FormData();
  form.append("files", new File(["hello"], "note.txt", { type: "text/plain" }));
  return (await made<any[]>(client, "POST", "/files/upload?type=OTHER&hidden=false", form))[0].id;
}

describe.skipIf(!TEST_DATABASE_URL)("access inside a company", () => {
  let server: TestServer;
  let admin: Client;
  let adminId: number;
  let companyId: number;
  /** Another company, for ids that must not cross. */
  let other: Client;
  let tech: { client: Client; id: number };
  let requester: { client: Client; id: number };
  let data: typeof import("../../server/db/index.ts");

  /** Invites and signs up a member of the first company. */
  async function join(roleId: number, tag: string, by = admin) {
    const email = `${tag}-${uid()}@example.test`;
    const invited = await made(by, "POST", "/users/invite", { role: ref(roleId), emails: [email] });
    const client = server.client();
    const signed = await made(client, "POST", "/auth/signup", {
      email,
      password: PASSWORD,
      firstName: tag,
      lastName: "Member",
      role: ref(roleId),
      invitationToken: new URL(invited.links[0].url).searchParams.get("token"),
    });
    return { client, id: signed.user.id as number };
  }

  /** A member with a custom role holding exactly these permissions. */
  const custom = async (tag: string, permissions: Record<string, string[]>) =>
    join((await made(admin, "POST", "/roles", { name: `${tag} ${uid()}`, ...permissions })).id, tag);

  beforeAll(async () => {
    server = await startServer();
    const signed = await server.signUp("access");
    admin = signed.client;
    adminId = signed.user.id;
    companyId = signed.user.companyId;
    other = (await server.signUp("elsewhere")).client;
    data = await import("../../server/db/index.ts");
    const roles = await made<any[]>(admin, "GET", "/roles");
    const byCode = (code: string) => roles.find((r) => r.code === code).id as number;
    tech = await join(byCode("TECHNICIAN"), "tech");
    requester = await join(byCode("REQUESTER"), "requester");
  }, 120_000);

  afterAll(async () => {
    await server?.stop();
  });

  describe("attached files", () => {
    let crew: { client: Client; id: number };
    let theirs: number;
    let foreign: number;
    let asset: number;
    let meter: number;
    let location: number;

    const all = ["WORK_ORDERS", "ASSETS", "LOCATIONS", "METERS", "PARTS_AND_MULTIPARTS", "PREVENTIVE_MAINTENANCES"];
    const pm = { frequency: 1, recurrenceType: "DAILY", recurrenceBasedOn: "SCHEDULED_DATE", startsOn: "2040-01-01" };
    const trigger = { title: "trigger", triggerCondition: "MORE_THAN", value: 1_000_000 };
    const kinds = {
      "work-orders": { create: () => ({ title: "wo" }), files: true },
      assets: { create: () => ({ name: "asset", status: "OPERATIONAL" }), files: true },
      locations: { create: () => ({ name: "location" }), files: true },
      parts: { create: () => ({ name: "part", cost: 1, quantity: 1 }), files: true },
      meters: { create: () => ({ name: "meter", updateFrequency: 1, asset: ref(asset) }), files: false },
      "preventive-maintenances": { create: () => ({ name: "pm", title: "pm", ...pm }), files: true },
      "work-order-meter-triggers": { create: () => ({ name: "trigger", ...trigger, meter: ref(meter) }), files: true },
      "floor-plans": { create: () => ({ name: "plan", location: ref(location) }), files: false },
    } as const;
    const names = Object.keys(kinds) as (keyof typeof kinds)[];

    beforeAll(async () => {
      // Works on everything, but may see only files of their own.
      crew = await custom("crew", {
        viewPermissions: [...all, "SETTINGS"],
        viewOtherPermissions: all,
        createPermissions: [...all, "FILES"],
        editOtherPermissions: all,
      });
      theirs = await upload(admin);
      foreign = await upload(other);
      asset = (await made(admin, "POST", "/assets", { name: "files asset" })).id;
      location = (await made(admin, "POST", "/locations", { name: "files location" })).id;
      meter = (await made(admin, "POST", "/meters", { name: "files meter", updateFrequency: 1, asset: ref(asset) })).id;
    });

    it("are refused when another company's, even without the reference check before", async () => {
      const { assertAttachable } = await import("../../server/lib/tenant.ts");
      const { loadActor, runAs } = await import("../../server/lib/context.ts");
      const who = (await asSystem(() => loadActor(crew.id)))!;
      await expect(runAs(who, async () => assertAttachable([foreign]))).rejects.toMatchObject({ status: 403 });
    });

    it.each(names)("on new %s are one's own, unless one may see other people's", async (kind) => {
      const { create, files } = kinds[kind];
      expect(await status(crew.client, "GET", `/files/${theirs}`)).toBe(403);
      expect(await status(crew.client, "POST", `/${kind}`, { ...create(), image: ref(theirs) })).toBe(403);
      if (files) expect(await status(crew.client, "POST", `/${kind}`, { ...create(), files: [ref(theirs)] })).toBe(403);
      expect(await status(admin, "POST", `/${kind}`, { ...create(), image: ref(foreign) })).toBe(400);

      const own = await upload(crew.client);
      const mine = await made(crew.client, "POST", `/${kind}`, { ...create(), image: ref(own), ...(files && { files: [ref(own)] }) });
      expect(mine.image.id).toBe(own);
      expect((await made(admin, "POST", `/${kind}`, { ...create(), image: ref(own) })).image.id).toBe(own);
    });

    it.each(names)("already on %s stay when someone else edits them, and no other can be added", async (kind) => {
      const { create, files } = kinds[kind];
      const kept = { ...create(), image: ref(theirs), ...(files && { files: [ref(theirs)] }) };
      const { id } = await made(admin, "POST", `/${kind}`, kept);
      const second = await upload(admin);
      const own = await upload(crew.client);

      expect(await status(crew.client, "PATCH", `/${kind}/${id}`, { ...kept, image: ref(second) })).toBe(403);
      if (files) expect(await status(crew.client, "PATCH", `/${kind}/${id}`, { ...kept, files: [ref(theirs), ref(second)] })).toBe(403);
      const saved = await made(crew.client, "PATCH", `/${kind}/${id}`, { ...kept, ...(files && { files: [ref(theirs), ref(own)] }) });
      expect(saved.image.id).toBe(theirs);
      if (files) expect(idsOf(saved.files).sort()).toEqual([theirs, own].sort());
    });

    it("follow the same rule for a technician's work order and for the company logo", async () => {
      expect(await status(tech.client, "POST", "/work-orders", { title: "x", files: [ref(theirs)] })).toBe(403);
      expect(await status(tech.client, "POST", "/work-orders", { title: "x", files: [ref(await upload(tech.client))] })).toBe(200);

      expect(await status(crew.client, "PATCH", `/companies/${companyId}`, { name: "Access Inc", logo: ref(theirs) })).toBe(403);
      expect(await status(admin, "PATCH", `/companies/${companyId}`, { name: "Access Inc", logo: ref(foreign) })).toBe(400);
      await made(admin, "PATCH", `/companies/${companyId}`, { name: "Access Inc", logo: ref(theirs) });
      expect((await made(crew.client, "PATCH", `/companies/${companyId}`, { name: "Access Inc", logo: ref(theirs) })).logo.id).toBe(theirs);
      const own = await upload(crew.client);
      expect((await made(crew.client, "PATCH", `/companies/${companyId}`, { name: "Access Inc", logo: ref(own) })).logo.id).toBe(own);
    });

    it("keeps the customers of a meter trigger when someone who may not pick them edits it", async () => {
      const customer = (await made(admin, "POST", "/customers", { name: "kept", rate: 1, email: "kept@example.test", customFields: [] })).id;
      const body = { ...kinds["work-order-meter-triggers"].create(), customers: [ref(customer)] };
      const { id } = await made(admin, "POST", "/work-order-meter-triggers", body);
      expect(idsOf((await made(crew.client, "PATCH", `/work-order-meter-triggers/${id}`, body)).customers)).toEqual([customer]);
    });
  });

  describe("renaming a file", () => {
    it("gives no download link to someone who may not open it", async () => {
      const id = await upload(admin);
      const renamer = await custom("renamer", { viewPermissions: ["FILES"], editOtherPermissions: ["FILES"], createPermissions: ["FILES"] });
      expect(await status(renamer.client, "GET", `/files/${id}`)).toBe(403);
      expect(await made(renamer.client, "PATCH", `/files/${id}`, { name: "new.txt" })).toMatchObject({ name: "new.txt", url: null });
      for (const [client, file] of [[admin, id], [renamer.client, await upload(renamer.client)]] as const)
        expect((await made(client, "PATCH", `/files/${file}`, { name: "own.txt" })).url).toContain("/storage/");
    });
  });

  describe("API keys", () => {
    it("are listed, read and deleted only by the person they act for, and never show what is stored", async () => {
      const colleague = await custom("settings", { viewPermissions: ["SETTINGS"] });
      const key = await made(admin, "POST", "/api-keys", { label: "mine" });
      const own = await made(colleague.client, "POST", "/api-keys", { label: "theirs" });

      const listed = async (client: Client) => (await made(client, "POST", "/api-keys/search?size=100", {})).content as any[];
      expect(idsOf(await listed(colleague.client))).toEqual([own.id]);
      expect(idsOf(await listed(admin))).toContain(key.id);
      expect(idsOf(await listed(admin))).not.toContain(own.id);
      // A colleague is refused; another company is not told the key exists.
      for (const client of [colleague.client, other]) {
        expect(await status(client, "GET", `/api-keys/${key.id}`)).toBe(client === other ? 404 : 403);
        expect(await status(client, "POST", `/api-keys/${key.id}/rotate`)).toBe(client === other ? 404 : 403);
        expect(await status(client, "DELETE", `/api-keys/${key.id}`)).toBe(client === other ? 404 : 403);
      }
      expect(await status(server.client({ "x-api-key": key.code }), "GET", "/auth/me")).toBe(200);

      const [row] = await data.systemDb.select().from(data.apiKey).where(eq(data.apiKey.id, key.id));
      for (const reply of [await made(admin, "GET", `/api-keys/${key.id}`), ...(await listed(admin))]) {
        expect(reply).not.toHaveProperty("code");
        expect(JSON.stringify(reply)).not.toContain(row!.code);
      }
      await made(admin, "DELETE", `/api-keys/${key.id}`);
      expect(await status(server.client({ "x-api-key": key.code }), "GET", "/auth/me")).toBe(401);
    });
  });

  describe("webhook secrets", () => {
    it("are shown in full when made or replaced, and masked after that", async () => {
      const body = { url: "http://93.184.216.34/hook", event: "NEW_WORK_ORDER" };
      const { isSealed, open } = await import("../../server/lib/secret-seal.ts");
      const stored = async (id: number) => {
        const [row] = await data.systemDb.select().from(data.webhookEndpoint).where(eq(data.webhookEndpoint.id, id));
        expect(isSealed(row!.secret)).toBe(true);
        return open(row!.secret);
      };
      const listed = async (id: number) => (await made<any[]>(admin, "GET", "/webhook-endpoints")).find((h) => h.id === id).secret as string;

      const hook = await made(admin, "POST", "/webhook-endpoints", body);
      expect(hook.secret).toMatch(/^whsec_[0-9a-f]{64}$/);
      expect(hook.secret).toBe(await stored(hook.id));
      expect(await listed(hook.id)).toBe(`••••${hook.secret.slice(-4)}`);
      expect((await made(admin, "PATCH", `/webhook-endpoints/${hook.id}`, body)).secret).toBe(`••••${hook.secret.slice(-4)}`);
      expect(await stored(hook.id)).toBe(hook.secret);

      expect(await status(other, "PATCH", `/webhook-endpoints/${hook.id}/rotate-secret`)).toBe(404);
      const { message: next } = await made(admin, "PATCH", `/webhook-endpoints/${hook.id}/rotate-secret`);
      expect(next).not.toBe(hook.secret);
      expect(next).toBe(await stored(hook.id));
      expect(await listed(hook.id)).toBe(`••••${next.slice(-4)}`);
    });
  });

  describe("custom roles", () => {
    it("are changed and deleted only by someone who holds everything the role grants", async () => {
      const manager = await custom("rolemanager", { viewPermissions: ["SETTINGS", "ASSETS"] });
      const strong = (await made(admin, "POST", "/roles", { name: "strong", viewPermissions: ["ASSETS"], editOtherPermissions: ["ASSETS"] })).id;
      const weak = (await made(admin, "POST", "/roles", { name: "weak", viewPermissions: ["ASSETS"] })).id;

      expect(await status(manager.client, "PATCH", `/roles/${strong}`, { name: "emptied" })).toBe(403);
      expect(await status(manager.client, "DELETE", `/roles/${strong}`)).toBe(403);
      expect(await made(admin, "GET", `/roles/${strong}`)).toMatchObject({ name: "strong", editOtherPermissions: ["ASSETS"] });

      expect((await made(manager.client, "PATCH", `/roles/${weak}`, { name: "renamed", viewPermissions: ["ASSETS"] })).name).toBe("renamed");
      expect(await status(manager.client, "DELETE", `/roles/${weak}`)).toBe(200);
      expect(await status(other, "DELETE", `/roles/${strong}`)).toBe(404);
      expect(await status(admin, "DELETE", `/roles/${strong}`)).toBe(200);
    });
  });

  describe("exports", () => {
    it("need the right to view the records, not only those of others", async () => {
      const entities = ["work-orders", "assets", "locations", "parts", "meters", "preventive-maintenances", "part-transactions", "costs-times"];
      const all = ["WORK_ORDERS", "ASSETS", "LOCATIONS", "PARTS_AND_MULTIPARTS", "METERS", "PREVENTIVE_MAINTENANCES", "PEOPLE_AND_TEAMS"];
      const half = await custom("half", { viewPermissions: ["PEOPLE_AND_TEAMS"], viewOtherPermissions: all });
      const full = await custom("full", { viewPermissions: all, viewOtherPermissions: all });
      for (const entity of entities) {
        expect(await status(half.client, "GET", `/export/${entity}`), entity).toBe(403);
        expect(await status(full.client, "GET", `/export/${entity}`), entity).toBe(200);
      }
    });
  });

  describe("working hours of others", () => {
    it("are set only for people whose role one holds everything of", async () => {
      const planner = await custom("planner", { viewPermissions: ["PEOPLE_AND_TEAMS"], editOtherPermissions: ["PEOPLE_AND_TEAMS"] });
      const peer = await custom("peer", { viewPermissions: ["PEOPLE_AND_TEAMS"] });
      const set = (personId: number) => status(planner.client, "PATCH", `/shift-configurations/user/${personId}`, { enabled: true });
      expect(await set(adminId)).toBe(403);
      expect(await set(peer.id)).toBe(200);
      expect(await set(planner.id)).toBe(200);
    });
  });

  describe("records of someone whose role lost the view right", () => {
    it("can no longer be read or changed through having made them or being on them", async () => {
      const all = ["WORK_ORDERS", "ASSETS", "LOCATIONS", "METERS", "PARTS_AND_MULTIPARTS", "PREVENTIVE_MAINTENANCES", "REQUESTS"];
      const roleId = (await made(admin, "POST", "/roles", { name: `worker ${uid()}`, viewPermissions: all, createPermissions: all })).id;
      const worker = await join(roleId, "demoted");
      const make = async (client: Client, more: object) => {
        const asset = (await made(client, "POST", "/assets", { name: "a", ...more })).id;
        const plan = { name: "p", title: "p", frequency: 1, recurrenceType: "DAILY", recurrenceBasedOn: "SCHEDULED_DATE", startsOn: "2040-01-01" };
        const pm = (await made(client, "POST", "/preventive-maintenances", { ...plan, ...more })).id;
        return {
          [`/work-orders/${(await made(client, "POST", "/work-orders", { title: "w", ...more })).id}`]: { title: "w2" },
          [`/requests/${(await made(client, "POST", "/requests", { title: "r", ...more })).id}`]: { title: "r2" },
          [`/parts/${(await made(client, "POST", "/parts", { name: "p", cost: 1, quantity: 1, ...more })).id}`]: { name: "p2" },
          [`/assets/${asset}`]: { name: "a2" },
          [`/locations/${(await made(client, "POST", "/locations", { name: "l", workers: [ref(worker.id)] })).id}`]: { name: "l2" },
          [`/meters/${(await made(client, "POST", "/meters", { name: "m", updateFrequency: 1, asset: ref(asset), users: [ref(worker.id)] })).id}`]: { name: "m2" },
          [`/tasks/preventive-maintenance/${pm}`]: [],
        };
      };
      const records = Object.entries({ ...(await make(admin, { assignedTo: [ref(worker.id)] })), ...(await make(worker.client, {})) });
      const own = (await made(worker.client, "POST", "/work-orders", { title: "mine" })).id;
      const change = async (client: Client) => {
        const seen: Record<string, number> = {};
        for (const [path, input] of records) seen[path] = await status(client, "PATCH", path, input);
        return seen;
      };
      expect(Object.values(await change(worker.client)).every((s) => s === 200)).toBe(true);
      await made(admin, "PATCH", `/roles/${roleId}`, { name: `emptied ${uid()}`, viewPermissions: [], createPermissions: all });
      const after = await change(worker.client);
      expect(Object.entries(after).filter(([, s]) => s !== 403 && s !== 404)).toEqual([]);
      const part = records.find(([path]) => path.startsWith("/parts/"))![0];
      expect(await status(worker.client, "POST", `${part}/restock`, { quantity: 1 })).toBe(403);
      expect(await status(worker.client, "DELETE", `/work-orders/${own}`)).toBe(403);
      expect(await status(admin, "DELETE", `/work-orders/${own}`)).toBe(200);
    });
  });

  describe("meter readings", () => {
    it("sent at once are taken only as often as the meter allows, and set off its triggers once", async () => {
      const asset = (await made(admin, "POST", "/assets", { name: "read" })).id;
      const meter = (await made(admin, "POST", "/meters", { name: "read", updateFrequency: 1, asset: ref(asset) })).id;
      await made(admin, "POST", "/work-order-meter-triggers", { name: "t", title: `raised ${meter}`, triggerCondition: "MORE_THAN", value: 1, meter: ref(meter) });
      const sent = await Promise.all(Array.from({ length: 6 }, () => status(admin, "POST", "/readings", { meter: ref(meter), value: 5 })));
      expect(sent.sort()).toEqual([200, 406, 406, 406, 406, 406]);
      expect(await made(admin, "GET", `/readings/meter/${meter}`)).toHaveLength(1);
      const { content } = await made(admin, "POST", "/work-orders/search", { pageSize: 100, filterFields: [{ field: "title", operation: "eq", value: `raised ${meter}` }] });
      expect(content).toHaveLength(1);
    });
  });

  describe("a work order raised by a meter reading", () => {
    it("gives whoever sent the reading no rights over it", async () => {
      const reader = await custom("reader", { viewPermissions: ["METERS", "WORK_ORDERS"] });
      const asset = (await made(admin, "POST", "/assets", { name: "gauge" })).id;
      const meter = (await made(admin, "POST", "/meters", { name: "gauge", updateFrequency: 1, asset: ref(asset), users: [ref(reader.id)] })).id;
      const title = `gauge ${meter}`;
      await made(admin, "POST", "/work-order-meter-triggers", { name: "t", title, triggerCondition: "MORE_THAN", value: 1, meter: ref(meter) });
      await made(reader.client, "POST", "/readings", { meter: ref(meter), value: 5 });
      const { content } = await made(admin, "POST", "/work-orders/search", { filterFields: [{ field: "title", operation: "eq", value: title }] });
      expect(content).toMatchObject([{ createdBy: null }]);
      const path = `/work-orders/${content[0].id}`;
      expect(await status(reader.client, "PATCH", path, { title: "changed" })).toBe(403);
      expect(await status(reader.client, "DELETE", path)).toBe(403);
      expect(await status(admin, "PATCH", path, { title: "changed" })).toBe(200);
    });
  });

  describe("workflow rules that decide", () => {
    const rule = (mainCondition: string, action: object) => ({ title: "rule", mainCondition, secondaryConditions: [], action });
    const approveRequests = rule("REQUEST_CREATED", { requestAction: "APPROVE" });
    const rejectOrders = rule("PURCHASE_ORDER_UPDATED", { purchaseOrderAction: "REJECT" });

    it("take the rights deciding by hand takes, to make and to change", async () => {
      const settings = await custom("rules", { viewPermissions: ["SETTINGS"] });
      const requests = await custom("rulesrequests", { viewPermissions: ["SETTINGS"], editOtherPermissions: ["REQUESTS", "ASSETS"], createPermissions: ["WORK_ORDERS"] });
      const noAssets = await custom("rulesnoassets", { viewPermissions: ["SETTINGS"], editOtherPermissions: ["REQUESTS"], createPermissions: ["WORK_ORDERS"] });
      const orders = await custom("rulesorders", { viewPermissions: ["SETTINGS"], editOtherPermissions: ["PURCHASE_ORDERS"] });
      const make = async (client: Client, body: object) => {
        const reply = await client.post<any>("/workflows", body);
        if (reply.status === 200) await made(admin, "DELETE", `/workflows/${reply.body.id}`);
        return reply.status;
      };
      expect(await make(settings.client, approveRequests)).toBe(403);
      expect(await make(settings.client, rejectOrders)).toBe(403);
      expect(await make(orders.client, approveRequests)).toBe(403);
      expect(await make(requests.client, rejectOrders)).toBe(403);
      expect(await make(noAssets.client, rule("REQUEST_CREATED", { requestAction: "APPROVE", assetStatus: "DOWN" }))).toBe(403);
      // Without a status the rule sets the asset down.
      expect(await make(noAssets.client, approveRequests)).toBe(403);
      expect(await make(requests.client, approveRequests)).toBe(200);
      expect(await make(orders.client, rejectOrders)).toBe(200);

      const harmless = (await made(settings.client, "POST", "/workflows", rule("REQUEST_CREATED", { requestAction: "ASSIGN_PRIORITY", priority: "HIGH" }))).id;
      const narrow = { ...approveRequests, secondaryConditions: [{ requestCondition: "PRIORITY_IS", priority: "LOW" }] };
      const deciding = (await made(admin, "POST", "/workflows", narrow)).id;
      expect(await status(settings.client, "PATCH", `/workflows/${harmless}`, { action: approveRequests.action })).toBe(403);
      expect(await status(settings.client, "PATCH", `/workflows/${deciding}`, { secondaryConditions: [] })).toBe(403);
      expect(await status(settings.client, "PATCH", `/workflows/${harmless}`, { title: "renamed" })).toBe(200);
      expect(await status(admin, "PATCH", `/workflows/${deciding}`, { title: "renamed" })).toBe(200);
      for (const id of [harmless, deciding]) await made(settings.client, "DELETE", `/workflows/${id}`);
    });
  });

  describe("imports", () => {
    it("create a missing category only for someone who may create categories", async () => {
      const rows = (category: string) => [{ name: `imported ${uid()}`, category }];
      const names = async () => (await made<any[]>(admin, "GET", "/part-categories")).map((c) => c.name);
      const known = `known ${uid()}`;
      await made(admin, "POST", "/part-categories", { name: known });
      const importer = await custom("importer", { viewPermissions: ["PARTS_AND_MULTIPARTS"], createPermissions: ["PARTS_AND_MULTIPARTS"] });
      const refused = await importer.client.post<any>("/import/parts", rows("smuggled"));
      expect(refused.status).toBe(400);
      expect(JSON.stringify(refused.body)).toContain("you cannot create categories");
      expect(await names()).not.toContain("smuggled");
      expect(await status(importer.client, "POST", "/import/parts", rows(known))).toBe(200);
      expect(await status(admin, "POST", "/import/parts", rows("added"))).toBe(200);
      expect(await names()).toContain("added");
    });
  });

  describe("the limited administrator role", () => {
    it("is handed out only by someone who may decide on requests themselves", async () => {
      const roles = await made<any[]>(admin, "GET", "/roles");
      const limited = roles.find((r) => r.code === "LIMITED_ADMIN");
      const lists = {
        viewPermissions: limited.viewPermissions,
        viewOtherPermissions: limited.viewOtherPermissions,
        editOtherPermissions: limited.editOtherPermissions,
        createPermissions: [...limited.createPermissions, "PEOPLE_AND_TEAMS"],
      };
      const recruiter = await custom("recruiter", lists);
      const manager = await custom("manager", { ...lists, viewPermissions: [...limited.viewPermissions, "SETTINGS"] });
      const invite = (client: Client, role: number) => status(client, "POST", "/users/invite", { role: ref(role), emails: [`${uid()}@example.test`] });
      expect(await invite(recruiter.client, limited.id)).toBe(403);
      expect(await invite(manager.client, limited.id)).toBe(200);
      expect(await invite(recruiter.client, roles.find((r) => r.code === "TECHNICIAN").id)).toBe(200);
    });
  });

  describe("the customers of a work order", () => {
    it("are not told to someone who may not edit it", async () => {
      const [linked, unlinked] = [await made(admin, "POST", "/customers", { name: `linked ${uid()}` }), await made(admin, "POST", "/customers", { name: `unlinked ${uid()}` })];
      const order = await made(admin, "POST", "/work-orders", { title: "customers", customers: [ref(linked.id)] });
      const stranger = await custom("stranger", { viewPermissions: ["WORK_ORDERS"] });
      const patch = async (id: number) => {
        const { status: code, body } = await stranger.client.patch<any>(`/work-orders/${order.id}`, { title: "customers", customers: [ref(id)] });
        return { code, message: body.message };
      };
      const known = await patch(linked.id);
      expect(known.code).toBe(403);
      expect(await patch(unlinked.id)).toEqual(known);
    });
  });

  describe("a change that names who made it", () => {
    it("is taken only under that person's session, and leaves another one signed in", async () => {
      const make = (author: number) => tech.client.request<any>("POST", "/work-orders", { title: `by ${author}` }, { "x-acting-user": `${author}` });
      expect((await make(adminId)).status).toBe(409);
      expect((await make(tech.id)).status).toBe(200);
    });
  });

  describe("deciding on requests", () => {
    const file = async () => (await made(requester.client, "POST", "/requests", { title: "please" })).id as number;

    it("needs edit rights on requests, and approval also the right to create work orders", async () => {
      const settings = await custom("settingsonly", { viewPermissions: ["SETTINGS", "REQUESTS"], viewOtherPermissions: ["REQUESTS"] });
      const editor = await custom("editor", { viewPermissions: ["SETTINGS", "REQUESTS"], viewOtherPermissions: ["REQUESTS"], editOtherPermissions: ["REQUESTS"] });
      const decider = await custom("decider", {
        viewPermissions: ["SETTINGS", "REQUESTS"],
        viewOtherPermissions: ["REQUESTS"],
        editOtherPermissions: ["REQUESTS"],
        createPermissions: ["WORK_ORDERS"],
      });
      const id = await file();
      for (const { client } of [settings, requester, tech]) {
        expect(await status(client, "PATCH", `/requests/${id}/approve`, {})).toBe(403);
        expect(await status(client, "PATCH", `/requests/${id}/cancel?reason=no`)).toBe(403);
      }
      expect(await status(editor.client, "PATCH", `/requests/${id}/approve`, {})).toBe(403);
      expect(await made(admin, "GET", `/requests/${id}`)).toMatchObject({ workOrder: null, cancelled: false });

      expect((await made(editor.client, "PATCH", `/requests/${await file()}/cancel?reason=no`)).cancelled).toBe(true);
      expect(await status(decider.client, "PATCH", `/requests/${id}/approve`, {})).toBe(200);
      expect(await status(other, "PATCH", `/requests/${await file()}/approve`, {})).toBe(404);
    });

    it("approves only what the approver saw", async () => {
      const id = await file();
      const seen = (await made(admin, "GET", `/requests/${id}`)).updatedAt;
      await made(requester.client, "PATCH", `/requests/${id}`, { description: "something else" });
      expect(await status(admin, "PATCH", `/requests/${id}/approve`, { updatedAt: seen })).toBe(409);
      const now = await made(admin, "GET", `/requests/${id}`);
      expect(now.workOrder).toBeNull();
      expect(await status(admin, "PATCH", `/requests/${id}/approve`, { updatedAt: now.updatedAt })).toBe(200);
      // An API client that does not send it approves as before.
      expect(await status(admin, "PATCH", `/requests/${await file()}/approve`, {})).toBe(200);
    });

    it("stays open to a limited administrator", async () => {
      const roles = await made<any[]>(admin, "GET", "/roles");
      const limited = await join(roles.find((r) => r.code === "LIMITED_ADMIN").id, "limited");
      expect(await status(limited.client, "PATCH", `/requests/${await file()}/approve`, {})).toBe(200);
      expect(await status(limited.client, "PATCH", `/requests/${await file()}/cancel?reason=no`)).toBe(200);
    });
  });

  describe("lists on another record's page", () => {
    it("show an asset's meters only to those who may view them", async () => {
      const asset = (await made(admin, "POST", "/assets", { name: "metered" })).id;
      const hidden = (await made(admin, "POST", "/meters", { name: "hidden", updateFrequency: 1, asset: ref(asset) })).id;
      const assigned = (await made(admin, "POST", "/meters", { name: "assigned", updateFrequency: 1, asset: ref(asset), users: [ref(tech.id)] })).id;
      const blind = await custom("nometers", { viewPermissions: ["ASSETS"], viewOtherPermissions: ["ASSETS"] });

      expect(await status(tech.client, "GET", `/meters/${hidden}`)).toBe(403);
      expect(idsOf(await made(tech.client, "GET", `/meters/asset/${asset}`))).toEqual([assigned]);
      expect(idsOf(await made(admin, "GET", `/meters/asset/${asset}`))).toEqual([hidden, assigned]);
      expect(await status(blind.client, "GET", `/meters/asset/${asset}`)).toBe(403);
      expect(await status(other, "GET", `/meters/asset/${asset}`)).toBe(404);
    });

    it("show the assets of a location or a part only to those who may view them", async () => {
      const both = ["LOCATIONS", "PARTS_AND_MULTIPARTS"];
      const blind = await custom("noassets", { viewPermissions: both, viewOtherPermissions: both });
      const some = await custom("ownassets", { viewPermissions: [...both, "ASSETS"], viewOtherPermissions: both });
      const location = (await made(admin, "POST", "/locations", { name: "with assets" })).id;
      const part = (await made(admin, "POST", "/parts", { name: "with assets", cost: 1, quantity: 1 })).id;
      const team = (await made(admin, "POST", "/teams", { name: "asset team", users: [ref(some.id)] })).id;
      const asset = async (more: object = {}) =>
        (await made(admin, "POST", "/assets", { name: "listed", location: ref(location), parts: [ref(part)], ...more })).id as number;
      const hidden = await asset();
      const visible = [await asset({ assignedTo: [ref(some.id)] }), await asset({ primaryUser: ref(some.id) }), await asset({ teams: [ref(team)] })];
      for (const path of [`/assets/location/${location}`, `/assets/part/${part}`]) {
        expect(await status(blind.client, "GET", path), path).toBe(403);
        expect(idsOf(await made(some.client, "GET", path)), path).toEqual(visible);
        expect(idsOf(await made(admin, "GET", path)), path).toEqual([hidden, ...visible]);
        expect(idsOf(await made(tech.client, "GET", path)), path).toEqual([hidden, ...visible]);
        expect(await status(other, "GET", path), path).toBe(404);
      }

      // Someone who sees only their own records finds in search what they may open.
      const own = await custom("searching", { viewPermissions: ["ASSETS"] });
      const assigned = await asset({ assignedTo: [ref(own.id)] });
      const found = await made(own.client, "POST", "/assets/search", { pageSize: 100 });
      expect(idsOf(found.content)).toEqual([assigned]);
    });

    it("show only the sub-locations the person may view", async () => {
      const some = await custom("ownlocations", { viewPermissions: ["LOCATIONS"] });
      const team = (await made(admin, "POST", "/teams", { name: "location team", users: [ref(some.id)] })).id;
      const place = async (more: object = {}) => (await made(admin, "POST", "/locations", { name: "place", ...more })).id as number;
      const root = await place();
      const shownRoot = await place({ workers: [ref(some.id)] });
      const hidden = await place({ parentLocation: ref(root) });
      const visible = [await place({ parentLocation: ref(root), workers: [ref(some.id)] }), await place({ parentLocation: ref(root), teams: [ref(team)] })];

      expect(await status(some.client, "GET", `/locations/${hidden}`)).toBe(403);
      for (const at of ["", "/paginated"]) {
        const list = async (client: Client, id: number) => {
          const reply = await made(client, "GET", `/locations/children/${id}${at}${at && "?size=100"}`);
          return idsOf(at ? reply.content : reply);
        };
        expect((await list(some.client, root)).sort()).toEqual([...visible].sort());
        expect((await list(admin, root)).sort()).toEqual([hidden, ...visible].sort());
        const roots = await list(some.client, 0);
        expect(roots).toContain(shownRoot);
        expect(roots).not.toContain(root);
        expect(await status(other, "GET", `/locations/children/${root}${at}`)).toBe(404);
      }
    });
  });

  describe("hourly rates", () => {
    it("are used for costs, and shown only to those who may view the person", async () => {
      const person = (rate: number) => ({ firstName: "Rated", lastName: "Member", rate });
      await made(admin, "PATCH", `/users/${adminId}`, person(7100));
      await made(admin, "PATCH", `/users/${tech.id}`, person(3200));
      const order = (await made(tech.client, "POST", "/work-orders", { title: "timed" })).id;
      const entry = (assignedTo: number, more: object = {}) => ({
        workOrder: ref(order), assignedTo: ref(assignedTo), startedAt: "2024-01-01T00:00:00Z", duration: 3600, ...more,
      });

      const theirs = await made(tech.client, "POST", "/labors", entry(adminId));
      expect(theirs).toMatchObject({ duration: 3600, hourlyRate: null, cost: null });
      expect(await made(tech.client, "POST", "/labors", entry(tech.id))).toMatchObject({ hourlyRate: 3200, cost: 3200 });
      expect(await made(tech.client, "GET", `/labors/${theirs.id}`)).toMatchObject({ hourlyRate: null, cost: null });
      expect((await made<any[]>(tech.client, "GET", `/labors/work-order/${order}`)).map((l) => l.hourlyRate)).toEqual([null, 3200]);
      expect((await made<any[]>(admin, "GET", `/labors/work-order/${order}`)).map((l) => l.hourlyRate)).toEqual([7100, 3200]);

      // A rate someone cannot see is not lost when they save the rest of the entry.
      const agreed = await made(admin, "POST", "/labors", entry(adminId, { hourlyRate: 9900 }));
      expect(await made(tech.client, "PATCH", `/labors/${agreed.id}`, entry(adminId, { duration: 7200 }))).toMatchObject({ duration: 7200, hourlyRate: null });
      expect(await made(admin, "GET", `/labors/${agreed.id}`)).toMatchObject({ hourlyRate: 9900, cost: 19_800 });
      expect(await status(other, "GET", `/labors/${agreed.id}`)).toBe(404);

      const { reportDefinition } = await import("../../server/services/work-order-report.ts");
      const { viewableWorkOrder } = await import("../../server/services/work-order-access.ts");
      const { loadActor, runAs } = await import("../../server/lib/context.ts");
      const report = async (userId: number) =>
        JSON.stringify(await runAs((await asSystem(() => loadActor(userId)))!, async () => reportDefinition(await viewableWorkOrder(order), { cost: true } as any)));
      expect(await report(adminId)).toContain("19800 ");
      expect(await report(tech.id)).not.toContain("19800 ");
      expect(await report(tech.id)).toContain("3200 ");
    });

    it("are chosen only by someone who may edit people; anyone else logs time at the assignee's", async () => {
      const rated = (rate: number) => ({ firstName: "Rated", lastName: "Member", rate });
      await made(admin, "PATCH", `/users/${tech.id}`, rated(3200));
      await made(admin, "PATCH", `/users/${adminId}`, rated(7100));
      const order = (await made(tech.client, "POST", "/work-orders", { title: "padded" })).id;
      const entry = (assignedTo: number, hourlyRate: number) => ({ workOrder: ref(order), assignedTo: ref(assignedTo), startedAt: "2024-01-01T00:00:00Z", duration: 3600, hourlyRate });
      const stored = async (id: number) => (await made(admin, "GET", `/labors/${id}`)).hourlyRate;

      const { id } = await made(tech.client, "POST", "/labors", entry(tech.id, 99_999));
      expect(await stored(id)).toBe(3200);
      await made(tech.client, "PATCH", `/labors/${id}`, entry(tech.id, 99_999));
      expect(await stored(id)).toBe(3200);
      await made(tech.client, "PATCH", `/labors/${id}`, entry(adminId, 99_999));
      expect(await stored(id)).toBe(7100);
      // An agreed rate survives their edit of the rest.
      await made(admin, "PATCH", `/labors/${id}`, entry(adminId, 9900));
      await made(tech.client, "PATCH", `/labors/${id}`, entry(adminId, 1));
      expect(await stored(id)).toBe(9900);
    });

    it("leave the company in the time and cost export only with someone who may view everyone", async () => {
      expect(await status(tech.client, "GET", "/export/work-orders")).toBe(200);
      expect(await status(tech.client, "GET", "/export/costs-times")).toBe(403);
      expect(await status(admin, "GET", "/export/costs-times")).toBe(200);
    });
  });

  describe("figures outside the analytics pages", () => {
    it("count only work orders and rates the person may see", async () => {
      const range = { start: "2020-01-01T00:00:00.000Z", end: "2100-01-01T00:00:00.000Z" };
      const viewer = await custom("figures", { viewPermissions: ["ASSETS", "WORK_ORDERS"], viewOtherPermissions: ["ASSETS"] });
      const analyst = await custom("analyst", { viewPermissions: ["ASSETS", "ANALYTICS"], viewOtherPermissions: ["ASSETS"] });
      const asset = (await made(admin, "POST", "/assets", { name: "measured" })).id;
      const order = async (cost: number, more: object = {}) => {
        const { id } = await made(admin, "POST", "/work-orders", { title: "measured", asset: ref(asset), ...more });
        await made(admin, "POST", "/additional-costs", { description: "part", cost, workOrder: ref(id), includeToTotalCost: true });
        return id as number;
      };
      await order(1000);
      const shown = await order(5, { primaryUser: ref(viewer.id) });
      await data.systemDb.insert(data.labor).values(
        [adminId, viewer.id].map((assignedToId, i) => ({
          workOrderId: shown, companyId, assignedToId, hourlyRate: i ? 10 : 700, duration: 3600, includeToTotalTime: true, logged: true, isDemo: false,
        })),
      );
      const total = async (client: Client) => (await made(client, "POST", `/analytics/assets/${asset}/overview`, range)).totalCost;
      expect(await total(viewer.client)).toBe(15);
      expect(await total(analyst.client)).toBe(1715);

      const open = async (client: Client) => (await made(client, "GET", "/analytics/work-orders/mobile/overview")).open;
      expect(await open(viewer.client)).toBe(1);
      expect(await open(analyst.client)).toBeGreaterThan(1);
      const outsider = await custom("nothing", { viewPermissions: ["ASSETS"] });
      expect(await open(outsider.client)).toBe(0);
      const done = await made(admin, "POST", "/work-orders", { title: "done" });
      await data.systemDb.update(data.workOrder).set({ status: 3, completedOn: new Date() }).where(eq(data.workOrder.id, done.id));
      const complete = async (client: Client) => (await made(client, "GET", "/analytics/work-orders/mobile/complete-compliant")).complete;
      expect(await complete(viewer.client)).toBe(0);
      expect(await complete(analyst.client)).toBeGreaterThan(0);
    });
  });

  describe("downtime", () => {
    it("does not tell when an asset the person may not see went into service", async () => {
      const id = (await made(admin, "POST", "/assets", { name: "hidden", inServiceDate: "2020-05-01T00:00:00.000Z" })).id;
      const report = (client: Client, startsOn: string) => status(client, "POST", "/asset-downtimes", { asset: ref(id), startsOn, duration: 60 });
      for (const day of ["2019-01-01T00:00:00.000Z", "2021-01-01T00:00:00.000Z"]) expect(await report(requester.client, day), day).toBe(403);
      expect(await report(admin, "2019-01-01T00:00:00.000Z")).toBe(406);
      expect(await report(admin, "2021-01-01T00:00:00.000Z")).toBe(200);
    });
  });

  describe("purchase orders", () => {
    let buyer: { client: Client; id: number };
    let part: number;
    const stock = async (id = part) => (await made(admin, "GET", `/parts/${id}`)).quantity as number;
    const line = (quantity: number, id = part) => ({ quantity, part: ref(id) });
    const newPart = async () => (await made(admin, "POST", "/parts", { name: "ordered", cost: 1, quantity: 0 })).id as number;

    beforeAll(async () => {
      buyer = await custom("buyer", {
        viewPermissions: ["PURCHASE_ORDERS", "PARTS_AND_MULTIPARTS"],
        viewOtherPermissions: ["PARTS_AND_MULTIPARTS"],
        createPermissions: ["PURCHASE_ORDERS"],
      });
      part = await newPart();
    });

    it("keep their approved lines and terms", async () => {
      const id = (await made(buyer.client, "POST", "/purchase-orders", { name: "approved", partQuantities: [line(2)] })).id;
      const before = await made(buyer.client, "GET", `/purchase-orders/${id}`);
      expect(before.partQuantities.map((l: any) => l.quantity)).toEqual([2]);
      await made(admin, "PATCH", `/purchase-orders/${id}/respond?approved=true`);
      const approved = await made(admin, "GET", `/purchase-orders/${id}`);
      const lineId = approved.partQuantities[0].id;

      for (const client of [buyer.client, admin]) {
        expect(await status(client, "PATCH", `/part-quantities/purchase-order/${id}`, [line(500)])).toBe(406);
        expect(await status(client, "POST", "/part-quantities", { ...line(500), purchaseOrder: ref(id) })).toBe(406);
        expect(await status(client, "PATCH", `/part-quantities/${lineId}`, { quantity: 500 })).toBe(406);
        expect(await status(client, "DELETE", `/part-quantities/${lineId}`)).toBe(406);
      }
      expect(await status(buyer.client, "PATCH", `/purchase-orders/${id}`, { name: "changed" })).toBe(406);
      expect(await made(admin, "GET", `/purchase-orders/${id}`)).toEqual(approved);
      expect(await stock()).toBe(2);

      // Whoever may approve an order may still correct its details.
      expect(await made(admin, "PATCH", `/purchase-orders/${id}`, { name: "corrected" })).toMatchObject({ name: "corrected", status: "APPROVED" });
      expect(await status(other, "PATCH", `/purchase-orders/${id}`, { name: "x" })).toBe(404);
    });

    it("are deleted by their creator only until they are approved", async () => {
      const order = async () => (await made(buyer.client, "POST", "/purchase-orders", { name: "deleted", partQuantities: [line(1, await newPart())] })).id;
      const [pending, approved] = [await order(), await order()];
      await made(admin, "PATCH", `/purchase-orders/${approved}/respond?approved=true`);
      expect(await status(buyer.client, "DELETE", `/purchase-orders/${pending}`)).toBe(200);
      expect(await status(buyer.client, "DELETE", `/purchase-orders/${approved}`)).toBe(406);
      expect((await made(admin, "GET", `/purchase-orders/${approved}`)).status).toBe("APPROVED");
      expect(await status(admin, "DELETE", `/purchase-orders/${approved}`)).toBe(200);
    });

    it("stay open to their creator until they are approved", async () => {
      const id = (await made(buyer.client, "POST", "/purchase-orders", { name: "open" })).id;
      for (const decide of [false, true]) {
        if (decide) await made(admin, "PATCH", `/purchase-orders/${id}/respond?approved=false`);
        await made(buyer.client, "PATCH", `/purchase-orders/${id}`, { name: "still open" });
        await made(buyer.client, "PATCH", `/part-quantities/purchase-order/${id}`, [line(3)]);
        const added = await made(buyer.client, "POST", "/part-quantities", { ...line(1, await newPart()), purchaseOrder: ref(id) });
        await made(buyer.client, "PATCH", `/part-quantities/${added.id}`, { quantity: 4 });
        await made(buyer.client, "DELETE", `/part-quantities/${added.id}`);
      }
    });

    it("or a work order hold every part line, so nobody reads a part through a loose one", async () => {
      expect(await status(requester.client, "GET", `/parts/${part}`)).toBe(403);
      expect(await status(requester.client, "POST", "/part-quantities", line(1))).toBe(400);
      expect(await status(admin, "POST", "/part-quantities", line(1))).toBe(400);
      // One stored before that was refused.
      const [loose] = await data.systemDb.insert(data.partQuantity).values({ companyId, partId: part, quantity: 1, isDemo: false }).returning();
      const path = `/part-quantities/${loose!.id}`;
      expect(await status(requester.client, "GET", path)).toBe(403);
      expect(await status(requester.client, "PATCH", path, { quantity: 2 })).toBe(403);
      expect(await status(requester.client, "DELETE", path)).toBe(403);
    });

    it("each show their own lines in a list, and none when they have none", async () => {
      const second = await newPart();
      for (const partQuantities of [[line(1), line(2, second)], [], [line(3, second)]]) await made(buyer.client, "POST", "/purchase-orders", { name: "listed", partQuantities });
      const { content } = await made(admin, "POST", "/purchase-orders/search", { filterFields: [{ field: "name", operation: "eq", value: "listed" }], sortField: "id", direction: "ASC" });
      expect(content.map((o: any) => o.partQuantities.map((l: any) => [l.part.id, l.quantity]))).toEqual([[[part, 1], [second, 2]], [], [[second, 3]]]);
      for (const o of content) expect(o.revision).toBe((await made(admin, "GET", `/purchase-orders/${o.id}`)).revision);
    });

    it("share no line with a work order", async () => {
      const id = (await made(buyer.client, "POST", "/purchase-orders", { name: "apart" })).id;
      const work = (await made(admin, "POST", "/work-orders", { title: "apart" })).id;
      expect(await status(admin, "POST", "/part-quantities", { ...line(1), purchaseOrder: ref(id), workOrder: ref(work) })).toBe(400);
      for (const holder of [{ purchaseOrder: ref(id) }, { workOrder: ref(work) }])
        expect(await status(admin, "POST", "/part-quantities", { ...line(0), ...holder })).toBe(200);
    });

    it("take only parts of the company, all or nothing", async () => {
      const foreign = (await made(other, "POST", "/parts", { name: "foreign", cost: 1, quantity: 1 })).id;
      expect(await status(buyer.client, "POST", "/purchase-orders", { name: "mixed up", partQuantities: [line(1), line(1, foreign)] })).toBe(400);
      const found = await made(admin, "POST", "/purchase-orders/search", { filterFields: [{ field: "name", operation: "eq", value: "mixed up" }] });
      expect(found.content).toEqual([]);
    });

    it("hold one line for each part, and at most 1,000", async () => {
      const held = async (id: number) => (await made(admin, "GET", `/part-quantities/purchase-order/${id}`)).map((l: any) => l.quantity);
      const path = (id: number) => `/part-quantities/purchase-order/${id}`;
      const many = Array.from({ length: 1001 }, () => line(1));
      expect(await status(buyer.client, "POST", "/purchase-orders", { name: "many", partQuantities: many })).toBe(400);

      const id = (await made(buyer.client, "POST", "/purchase-orders", { name: "repeated", partQuantities: many.slice(1) })).id;
      expect(await held(id)).toEqual([1000]);
      expect(await status(buyer.client, "PATCH", path(id), many)).toBe(400);
      await made(buyer.client, "PATCH", path(id), [line(2), line(3)]);
      expect(await held(id)).toEqual([5]);
      // A second line of the part, added on its own, is replaced with the rest.
      await made(buyer.client, "POST", "/part-quantities", { ...line(4), purchaseOrder: ref(id) });
      expect(await held(id)).toEqual([5, 4]);
      await made(buyer.client, "PATCH", path(id), [line(9)]);
      expect(await held(id)).toEqual([9]);
    });

    it("add to stock exactly the lines they were approved with, even when both happen at once", async () => {
      for (let i = 0; i < 8; i++) {
        const fresh = await newPart();
        const id = (await made(buyer.client, "POST", "/purchase-orders", { name: `race ${i}`, partQuantities: [line(1, fresh)] })).id;
        const lineId = (await made(admin, "GET", `/purchase-orders/${id}`)).partQuantities[0].id;
        const replies = await Promise.all([
          status(buyer.client, "PATCH", `/part-quantities/purchase-order/${id}`, [line(50, fresh)]),
          status(admin, "PATCH", `/purchase-orders/${id}/respond?approved=true`),
          status(buyer.client, "PATCH", `/part-quantities/${lineId}`, { quantity: 70 }),
        ]);
        expect(replies[1]).toBe(200);
        for (const reply of replies) expect([200, 406]).toContain(reply);
        const order = await made(admin, "GET", `/purchase-orders/${id}`);
        expect(await stock(fresh)).toBe(order.partQuantities[0].quantity);
      }
    });

    it("are decided only as the approver saw them", async () => {
      const fresh = await newPart();
      const id = (await made(buyer.client, "POST", "/purchase-orders", { name: "seen", partQuantities: [line(1, fresh)] })).id;
      const seen = async () => (await made(admin, "GET", `/purchase-orders/${id}`)).revision as string;
      const answer = (revision: string, approved = true) => status(admin, "PATCH", `/purchase-orders/${id}/respond?approved=${approved}&revision=${revision}`);

      let before = await seen();
      const lineId = (await made(admin, "GET", `/purchase-orders/${id}`)).partQuantities[0].id;
      for (const [path, body] of [
        [`/purchase-orders/${id}`, { shippingAddress: "Elsewhere 1" }],
        [`/part-quantities/purchase-order/${id}`, [line(500, fresh)]],
        [`/part-quantities/${lineId}`, { quantity: 700 }],
      ] as const) {
        await made(buyer.client, "PATCH", path, body);
        expect(await answer(before), path).toBe(409);
        expect(await answer(before, false), path).toBe(409);
        before = await seen();
      }
      expect(await stock(fresh)).toBe(0);
      expect(await answer(before)).toBe(200);
      expect(await stock(fresh)).toBe(700);
    });

    it("follow the same approval when a workflow decides", async () => {
      const own = (await server.signUp("rules")).client;
      const flow = (mainCondition: string, action: object, secondaryConditions: object[] = []) =>
        made(own, "POST", "/workflows", { title: "rule", mainCondition, action, secondaryConditions });
      const vendor = async (name: string) => (await made(own, "POST", "/vendors", { name, companyName: name, rate: 1, customFields: [] })).id as number;
      const [good, bad] = [await vendor("good"), await vendor("bad")];
      const item = (await made(own, "POST", "/parts", { name: "ruled", cost: 1, quantity: 0 })).id as number;
      const count = async () => (await made(own, "GET", `/parts/${item}`)).quantity as number;
      const order = (id: number) => made(own, "GET", `/purchase-orders/${id}`);
      await flow("PURCHASE_ORDER_CREATED", { purchaseOrderAction: "APPROVE" }, [{ purchaseOrderCondition: "VENDOR_IS", vendor: ref(good) }]);
      await flow("PURCHASE_ORDER_UPDATED", { purchaseOrderAction: "REJECT" }, [{ purchaseOrderCondition: "VENDOR_IS", vendor: ref(bad) }]);

      // Approved by the rule: the stock goes up, once.
      const auto = await made(own, "POST", "/purchase-orders", { name: "auto", vendor: ref(good), partQuantities: [line(5, item)] });
      expect(auto.status).toBe("APPROVED");
      expect(await count()).toBe(5);
      expect(await status(own, "PATCH", `/purchase-orders/${auto.id}/respond?approved=true`)).toBe(406);

      // A rule cannot take an approval back, so it cannot be given twice.
      await made(own, "PATCH", `/purchase-orders/${auto.id}`, { name: "auto", vendor: ref(bad) });
      expect((await order(auto.id)).status).toBe("APPROVED");
      expect(await status(own, "PATCH", `/purchase-orders/${auto.id}/respond?approved=true`)).toBe(406);
      expect(await count()).toBe(5);

      // Without lines there is nothing to approve yet: the order waits for a person.
      const empty = await made(own, "POST", "/purchase-orders", { name: "empty", vendor: ref(good) });
      expect(empty.status).toBe("PENDING");
      await made(own, "PATCH", `/part-quantities/purchase-order/${empty.id}`, [line(2, item)]);
      await made(own, "PATCH", `/purchase-orders/${empty.id}/respond?approved=true`);
      expect(await count()).toBe(7);

      // Rejecting a pending order still works, and adds nothing.
      const pending = await made(own, "POST", "/purchase-orders", { name: "pending", partQuantities: [line(9, item)] });
      expect((await made(own, "PATCH", `/purchase-orders/${pending.id}`, { name: "pending", vendor: ref(bad) })).status).toBe("REJECTED");
      expect(await count()).toBe(7);
    });
  });

  describe("a workflow rule that approves", () => {
    /** A company with one rule: it approves what names `good`, not what names `bad`. */
    async function ruled(kind: "order" | "request") {
      const own = (await server.signUp("ruled")).client;
      const isOrder = kind === "order";
      const make = async (path: string, body: object) => (await made(own, "POST", path, body)).id as number;
      const target = (name: string) =>
        isOrder ? make("/vendors", { name, companyName: name, rate: 1, customFields: [] }) : make("/assets", { name });
      const [good, bad] = [await target("good"), await target("bad")];
      const part = isOrder ? await make("/parts", { name: "item", cost: 1, quantity: 0 }) : 0;
      const field = isOrder ? "vendor" : "asset";
      const rule = await make("/workflows", {
        title: "auto",
        mainCondition: isOrder ? "PURCHASE_ORDER_CREATED" : "REQUEST_CREATED",
        action: isOrder ? { purchaseOrderAction: "APPROVE" } : { requestAction: "APPROVE", assetStatus: "OPERATIONAL" },
        secondaryConditions: [{ [isOrder ? "purchaseOrderCondition" : "requestCondition"]: isOrder ? "VENDOR_IS" : "ASSET_IS", [field]: ref(good) }],
      });
      const path = isOrder ? "/purchase-orders" : "/requests";
      const create = async (to: number) =>
        (await made(own, "POST", path, { ...(isOrder ? { name: "r", partQuantities: [{ quantity: 1, part: ref(part) }] } : { title: "r" }), [field]: ref(to) })).id as number;
      const approved = async (id: number) => {
        const record = await made(own, "GET", `${path}/${id}`);
        return isOrder ? record.status === "APPROVED" : record.workOrder !== null;
      };
      return { own, good, bad, part, rule, create, approved, table: isOrder ? data.purchaseOrder : data.request, set: isOrder ? { vendorId: bad } : { assetId: bad } };
    }
    const waiting = async (count: number) => {
      while ((await server.lockWaits()) < count) continue;
    };

    it.each(["order", "request"] as const)("tests the %s again once it is locked", async (kind) => {
      const { good, bad, create, approved, table, set } = await ruled(kind);
      expect(await approved(await create(good))).toBe(true);
      expect(await approved(await create(bad))).toBe(false);

      const { sql, desc } = await import("drizzle-orm");
      const [rulesHeld, rowHeld] = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
      let created: Promise<number> | undefined;
      let changing: Promise<unknown> | undefined;
      // The rules wait while the new record is locked; then they match it, and wait again to decide.
      await data.systemDb.transaction(async (tx) => {
        await tx.execute(sql`lock table workflow in access exclusive mode`);
        created = create(good);
        await waiting(1);
        changing = data.systemDb.transaction(async (other) => {
          const [row] = await other.select({ id: table.id }).from(table).orderBy(desc(table.id)).limit(1).for("update");
          rowHeld.resolve();
          await rulesHeld.promise;
          await waiting(1);
          await other.update(table).set(set as object).where(eq(table.id, row!.id));
        });
        await rowHeld.promise;
      });
      rulesHeld.resolve();
      await changing;
      expect(await approved(await created!)).toBe(false);
    });

    it("never runs without its conditions because it is being deleted", async () => {
      const { bad, rule, create, approved } = await ruled("order");
      const { sql } = await import("drizzle-orm");
      let created: Promise<number> | undefined;
      await data.systemDb.transaction(async (tx) => {
        await tx.execute(sql`lock table workflow_secondary_conditions in access exclusive mode`);
        created = create(bad);
        await waiting(1);
        await tx.delete(data.workflowSecondaryConditions).where(eq(data.workflowSecondaryConditions.workflowId, rule));
        await tx.delete(data.workflow).where(eq(data.workflow.id, rule));
      });
      expect(await approved(await created!)).toBe(false);
    });

    it("leaves an order a person rejected to people", async () => {
      const { own, good, bad, create, approved } = await ruled("order");
      await made(own, "POST", "/workflows", {
        title: "again",
        mainCondition: "PURCHASE_ORDER_UPDATED",
        action: { purchaseOrderAction: "APPROVE" },
        secondaryConditions: [{ purchaseOrderCondition: "VENDOR_IS", vendor: ref(good) }],
      });
      const [rejected, open] = [await create(bad), await create(bad)];
      await made(own, "PATCH", `/purchase-orders/${rejected}/respond?approved=false`);
      for (const id of [rejected, open]) await made(own, "PATCH", `/purchase-orders/${id}`, { vendor: ref(good) });
      expect([await approved(rejected), await approved(open)]).toEqual([false, true]);
      await made(own, "PATCH", `/purchase-orders/${rejected}/respond?approved=true`);
    });
  });

  describe("deleting a record others name", () => {
    it("takes the locations and assets below it along only with the right to delete those", async () => {
      const { client } = await custom("keeper", { viewPermissions: ["LOCATIONS", "ASSETS"], createPermissions: ["LOCATIONS", "ASSETS"] });
      for (const [path, parent] of [["/locations", "parentLocation"], ["/assets", "parentAsset"]] as const) {
        const make = async (by: Client, under?: number) =>
          (await made(by, "POST", path, { name: "node", address: "1 Main", ...(under && { [parent]: ref(under) }) })).id as number;
        const top = await make(client);
        const middle = await make(client, top);
        const theirs = await make(admin, middle);
        expect(await status(client, "DELETE", `${path}/${top}`), path).toBe(403);
        expect(await status(admin, "GET", `${path}/${theirs}`), path).toBe(200);
        expect(await status(admin, "DELETE", `${path}/${theirs}`), path).toBe(200);
        // All of it is their own now.
        expect(await status(client, "DELETE", `${path}/${top}`), path).toBe(200);
        expect(await status(admin, "GET", `${path}/${middle}`), path).toBe(404);
      }
    });

    it("keeps the request whose recording it was", async () => {
      const recording = await upload(admin);
      const id = (await made(admin, "POST", "/requests", { title: "with audio", audioDescription: ref(recording) })).id;
      expect(await status(admin, "DELETE", `/files/${recording}`)).toBe(200);
      expect(await made(admin, "GET", `/requests/${id}`)).toMatchObject({ title: "with audio", audioDescription: null });
    });

    it("leaves an approval rule that named it matching nothing, not everything", async () => {
      const own = (await server.signUp("lost-condition")).client;
      const vendor = async (name: string) => (await made(own, "POST", "/vendors", { name, companyName: name, rate: 1, customFields: [] })).id as number;
      const [trusted, stranger] = [await vendor("trusted"), await vendor("stranger")];
      const rule = await made(own, "POST", "/workflows", {
        title: "trusted vendor",
        mainCondition: "PURCHASE_ORDER_CREATED",
        action: { purchaseOrderAction: "APPROVE" },
        secondaryConditions: [{ purchaseOrderCondition: "VENDOR_IS", vendor: ref(trusted) }],
      });
      const item = (await made(own, "POST", "/parts", { name: "item", cost: 1, quantity: 0 })).id as number;
      const order = async (from: number) => {
        const { id } = await made(own, "POST", "/purchase-orders", { name: "auto", vendor: ref(from), partQuantities: [{ quantity: 1, part: ref(item) }] });
        return (await made(own, "GET", `/purchase-orders/${id}`)).status;
      };
      expect(await order(trusted)).toBe("APPROVED");
      expect(await order(stranger)).toBe("PENDING");
      expect(await status(own, "DELETE", `/vendors/${trusted}`)).toBe(200);
      expect(await order(stranger)).toBe("PENDING");
      expect((await made(own, "GET", `/workflows/${rule.id}`)).secondaryConditions).toHaveLength(1);
    });
  });

  describe("a linked child company", () => {
    it("keeps its work orders from being deleted with the super account's own rights", async () => {
      const technician = (await made<any[]>(other, "GET", "/roles")).find((r) => r.code === "TECHNICIAN").id as number;
      const linked = await join(technician, "linked-orders", other);
      await data.systemDb.insert(data.superAccountRelation).values({ superUserId: adminId, childUserId: linked.id });
      const theirs = (await made(other, "POST", "/work-orders", { title: "child order" })).id as number;
      expect(await status(admin, "GET", `/work-orders/${theirs}`)).toBe(200);
      expect(await status(admin, "DELETE", `/work-orders/${theirs}`)).toBe(404);
      expect(await status(other, "DELETE", `/work-orders/${theirs}`)).toBe(200);
      await made(other, "PATCH", `/users/soft-delete/${linked.id}`);
    });

    it("closes to the super account once it disables or removes the linked person", async () => {
      const technician = (await made<any[]>(other, "GET", "/roles")).find((r) => r.code === "TECHNICIAN").id as number;
      const theirs = (await made(other, "POST", "/assets", { name: "child asset" })).id as number;
      for (const [method, path] of [["PATCH", "disable"], ["PATCH", "soft-delete"]] as const) {
        const linked = await join(technician, "linked", other);
        await data.systemDb.insert(data.superAccountRelation).values({ superUserId: adminId, childUserId: linked.id });
        expect(await status(admin, "GET", `/assets/${theirs}`)).toBe(200);
        await made(other, method, path === "disable" ? `/users/${linked.id}/disable` : `/users/soft-delete/${linked.id}`);
        expect(await status(admin, "GET", `/assets/${theirs}`), path).toBe(404);
      }
      expect(await status(admin, "GET", `/users/${adminId}`)).toBe(200);
    });
  });

  describe("new work orders", () => {
    it("name a preventive maintenance only if the person may view it", async () => {
      const plan = { name: "plan", title: "plan", frequency: 1, recurrenceType: "DAILY", recurrenceBasedOn: "COMPLETED_DATE", startsOn: "2040-01-01" };
      const hidden = (await made(admin, "POST", "/preventive-maintenances", plan)).id;
      const assigned = (await made(admin, "POST", "/preventive-maintenances", { ...plan, assignedTo: [ref(tech.id)] })).id;
      const foreign = (await made(other, "POST", "/preventive-maintenances", plan)).id;
      const create = (client: Client, id: number) => status(client, "POST", "/work-orders", { title: "from plan", parentPreventiveMaintenance: ref(id) });
      expect(await create(tech.client, hidden)).toBe(403);
      expect(await create(tech.client, foreign)).toBe(400);
      expect((await made(admin, "GET", `/preventive-maintenances/${hidden}`)).nextWorkOrderDate).not.toBeNull();
      expect(await create(tech.client, assigned)).toBe(200);
      expect(await create(admin, hidden)).toBe(200);
    });

    it("set an asset's status only for someone who may edit the asset, and keep its downtime in step", async () => {
      const asset = async (more: object = {}) => (await made(admin, "POST", "/assets", { name: "status", ...more })).id as number;
      const state = async (id: number) => ({
        status: (await made(admin, "GET", `/assets/${id}`)).status,
        running: (await made<any[]>(admin, "GET", `/asset-downtimes/asset/${id}`)).filter((d) => d.duration === 0).length,
      });
      const report = (client: Client, id: number, assetStatus?: string) =>
        status(client, "POST", "/work-orders", { title: "status", asset: ref(id), assetStatus });
      const hidden = await asset();
      const assigned = await asset({ assignedTo: [ref(tech.id)] });
      const foreign = (await made(other, "POST", "/assets", { name: "foreign" })).id;

      expect(await report(tech.client, hidden, "DOWN")).toBe(403);
      expect(await report(tech.client, foreign, "DOWN")).toBe(400);
      expect(await state(hidden)).toEqual({ status: "OPERATIONAL", running: 0 });
      expect(await report(tech.client, hidden)).toBe(200);

      expect(await report(tech.client, assigned, "DOWN")).toBe(200);
      expect(await state(assigned)).toEqual({ status: "DOWN", running: 1 });
      expect(await report(tech.client, assigned, "EMERGENCY_SHUTDOWN")).toBe(200);
      expect(await state(assigned)).toEqual({ status: "EMERGENCY_SHUTDOWN", running: 1 });
      // A downtime of under a second would still read as running.
      await new Promise((resolve) => setTimeout(resolve, 1100));
      expect(await report(admin, assigned, "INSPECTION_SCHEDULED")).toBe(200);
      expect(await state(assigned)).toEqual({ status: "INSPECTION_SCHEDULED", running: 0 });
    });

    it("made by approving a request follow the same rule for the asset", async () => {
      const decider = await custom("approver", {
        viewPermissions: ["SETTINGS", "REQUESTS"],
        viewOtherPermissions: ["REQUESTS"],
        editOtherPermissions: ["REQUESTS"],
        createPermissions: ["WORK_ORDERS"],
      });
      const asset = (await made(admin, "POST", "/assets", { name: "requested" })).id;
      const request = async () => (await made(requester.client, "POST", "/requests", { title: "broken", asset: ref(asset) })).id as number;
      const first = await request();
      expect(await status(decider.client, "PATCH", `/requests/${first}/approve`, { assetStatus: "DOWN" })).toBe(403);
      expect((await made(admin, "GET", `/requests/${first}`)).workOrder).toBeNull();
      expect(await status(decider.client, "PATCH", `/requests/${first}/approve`, {})).toBe(200);
      expect((await made(admin, "GET", `/assets/${asset}`)).status).toBe("OPERATIONAL");
      await made(admin, "PATCH", `/requests/${await request()}/approve`, { assetStatus: "DOWN" });
      expect((await made(admin, "GET", `/assets/${asset}`)).status).toBe("DOWN");
      expect(await made(admin, "GET", `/asset-downtimes/asset/${asset}`)).toHaveLength(1);
    });
  });

  describe("pick lists", () => {
    it("of parts, sets and meters need the matching view permission", async () => {
      await made(admin, "POST", "/parts", { name: "picked", cost: 1, quantity: 1 });
      for (const list of ["parts", "multi-parts", "meters"]) {
        expect(await status(requester.client, "GET", `/${list}/mini`), list).toBe(403);
        expect(await status(tech.client, "GET", `/${list}/mini`), list).toBe(200);
        expect(await status(admin, "GET", `/${list}/mini`), list).toBe(200);
      }
      expect((await made<any[]>(tech.client, "GET", "/parts/mini")).map((p) => p.name)).toContain("picked");
      expect((await made<any[]>(other, "GET", "/parts/mini")).map((p) => p.name)).not.toContain("picked");
    });

    it("and assets give only the name of a part the person may not open", async () => {
      const own = await custom("ownparts", { viewPermissions: ["PARTS_AND_MULTIPARTS", "ASSETS"], viewOtherPermissions: ["ASSETS"], editOtherPermissions: ["ASSETS"] });
      const blind = await custom("noparts", { viewPermissions: ["ASSETS"], viewOtherPermissions: ["ASSETS"] });
      const secret = (await made(admin, "POST", "/parts", { name: "secret", description: "supplier", cost: 77, quantity: 1 })).id;
      const theirs = (await made(admin, "POST", "/parts", { name: "theirs", cost: 5, quantity: 1, assignedTo: [ref(own.id)] })).id;
      const asset = (await made(admin, "POST", "/assets", { name: "with parts", parts: [ref(secret), ref(theirs)] })).id;

      const picked = await made<any[]>(own.client, "GET", "/parts/mini");
      expect(picked.find((p) => p.id === secret)).toEqual({ id: secret, name: "secret" });
      expect(picked.find((p) => p.id === theirs)).toMatchObject({ cost: 5 });
      expect((await made<any[]>(tech.client, "GET", "/parts/mini")).find((p) => p.id === secret)).toMatchObject({ cost: 77 });

      const set = (await made(admin, "POST", "/multi-parts", { name: "kit", parts: [ref(secret), ref(theirs)] })).id;
      const inSet = (await made<any[]>(own.client, "GET", "/multi-parts/mini")).find((s) => s.id === set).parts;
      expect(inSet).toEqual([{ id: secret, name: "secret" }, expect.objectContaining({ id: theirs, cost: 5 })]);

      const parts = async (client: Client) => {
        const { content } = await made(client, "POST", "/assets/search", { pageSize: 100 });
        const opened = (await made(client, "GET", `/assets/${asset}`)).parts;
        expect(content.find((a: any) => a.id === asset).parts).toEqual(opened);
        return opened.map((p: any) => [p.id, p.cost]);
      };
      expect(await parts(blind.client)).toEqual([[secret, undefined], [theirs, undefined]]);
      expect(await parts(own.client)).toEqual([[secret, undefined], [theirs, 5]]);
      expect(await parts(admin)).toEqual([[secret, 77], [theirs, 5]]);
      // Saving the asset keeps the part they cannot open, and does not show it either.
      const saved = await made(own.client, "PATCH", `/assets/${asset}`, { parts: [ref(secret), ref(theirs)] });
      expect(saved.parts.map((p: any) => [p.id, p.cost])).toEqual([[secret, undefined], [theirs, 5]]);
    });

    it("of people and teams give phone numbers only to those who may view everyone", async () => {
      await made(admin, "PATCH", `/users/${tech.id}`, { phone: "5550199" });
      const team = (await made(admin, "POST", "/teams", { name: "phones", users: [ref(tech.id)] })).id;
      const gone = await custom("gone", {});
      await made(admin, "PATCH", `/users/${gone.id}`, { phone: "5550188" });
      await made(admin, "PATCH", `/users/${gone.id}/disable`);
      const phones = async (client: Client) => {
        const people = await made<any[]>(client, "GET", "/users/mini?withRequesters=true");
        const disabled = await made<any[]>(client, "GET", "/users/mini/disabled");
        const teams = await made<any[]>(client, "GET", "/teams/mini");
        const found = [people.find((u) => u.id === tech.id), disabled.find((u) => u.id === gone.id), teams.find((t) => t.id === team).users[0]];
        expect(found.map((u) => u.lastName)).toEqual(["Member", "Member", "Member"]);
        return found.map((u) => u.phone);
      };
      expect(await phones(requester.client)).toEqual([null, null, null]);
      expect(await phones(admin)).toEqual(["5550199", "5550188", "5550199"]);
    });

    it("of assets and locations are also open to people who file requests or create work orders", async () => {
      const asset = (await made(admin, "POST", "/assets", { name: "pickable", barCode: "PICK-1", nfcId: "PICK-2" })).id;
      const location = (await made(admin, "POST", "/locations", { name: "pickable" })).id;
      const outsider = await custom("vendorsonly", { viewPermissions: ["VENDORS_AND_CUSTOMERS"] });
      const viewer = await custom("viewer", { viewPermissions: ["ASSETS", "LOCATIONS"] });
      const planner = await custom("planner", { createPermissions: ["WORK_ORDERS"], viewPermissions: ["WORK_ORDERS"] });
      const codes = ["/assets/barcode?data=PICK-1", "/assets/nfc?nfcId=PICK-2"];

      for (const path of ["/assets/mini", "/locations/mini", ...codes]) expect(await status(outsider.client, "GET", path), path).toBe(403);
      for (const { client } of [viewer, planner, requester, tech]) {
        expect(idsOf(await made(client, "GET", "/assets/mini"))).toContain(asset);
        expect(idsOf(await made(client, "GET", "/locations/mini"))).toContain(location);
        for (const path of codes) expect((await made(client, "GET", path)).id, path).toBe(asset);
      }
      expect(idsOf(await made(other, "GET", "/assets/mini"))).not.toContain(asset);

      // The forms these lists fill still save.
      const chosen = { asset: ref(asset), location: ref(location) };
      expect((await made(requester.client, "POST", "/requests", { title: "with asset", ...chosen })).asset.id).toBe(asset);
      expect((await made(tech.client, "POST", "/work-orders", { title: "with asset", ...chosen })).location.id).toBe(location);
    });
  });
});
