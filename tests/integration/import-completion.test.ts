/** Completing work orders through an import follows the rules of completing them by hand. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Client, PASSWORD, startServer, TEST_DATABASE_URL, type TestServer } from "./support.ts";

type Order = { id: number; status: string; completedOn: string | null; completedBy: { id: number } | null };
type Reply = { created: number; updated: number; issues?: { row: number; field: string; message: string }[] };

describe.skipIf(!TEST_DATABASE_URL)("completing work orders through an import", () => {
  let server: TestServer;
  let admin: Client;
  let owner: { id: number; email: string };
  let tech: Client;
  let techId: number;

  beforeAll(async () => {
    server = await startServer();
    const signed = await server.signUp("import-done");
    admin = signed.client;
    owner = { id: signed.user.id, email: signed.email };
    const role = { id: (await admin.get<{ id: number; code: string }[]>("/roles")).body.find((r) => r.code === "TECHNICIAN")!.id };
    const email = `tech-${randomUUID().slice(0, 8)}@example.test`;
    const { links } = (await admin.post<{ links: { url: string }[] }>("/users/invite", { role, emails: [email] })).body;
    tech = server.client();
    const invitationToken = new URL(links[0]!.url).searchParams.get("token");
    techId = (await tech.post<{ user: { id: number } }>("/auth/signup", { email, password: PASSWORD, firstName: "Ada", lastName: "Byron", role, invitationToken })).body.user.id;
  }, 120_000);
  afterAll(async () => {
    await server?.stop();
  });

  const create = async (client: Client, extra = {}) => (await client.post<Order>("/work-orders", { title: "Pump", ...extra })).body.id;
  const read = async (id: number) => (await admin.get<Order>(`/work-orders/${id}`)).body;
  const load = (client: Client, row: object) => client.post<Reply>("/import/work-orders", [{ title: "Pump", feedback: "Done", ...row }]);
  const created = async (title: string) => {
    const found = await admin.post<{ content: (Order & { title: string })[] }>("/work-orders/search", { filterFields: [], pageSize: 100, pageNum: 0 });
    return found.body.content.find((w) => w.title === title);
  };

  it("asks for the signature, the feedback and what the company requires", async () => {
    const signed = await create(tech, { requiredSignature: true });
    const refused = await load(tech, { id: signed, status: "COMPLETE" });
    expect(refused.status).toBe(400);
    expect(refused.body.issues).toMatchObject([{ row: 2, field: "status", message: expect.stringMatching(/signature/i) as string }]);
    expect((await read(signed)).status).toBe("OPEN");

    // Dynamic: server modules read the environment that startServer() sets.
    const { systemDb: db, companySettings, fieldConfiguration, ownUser, company } = await import("../../server/db/index.ts");
    const { FieldType } = await import("../../server/lib/enums.ts");
    const { and, eq } = await import("drizzle-orm");
    const [settings] = await db.select({ id: companySettings.workOrderConfigurationId }).from(companySettings)
      .innerJoin(company, eq(company.companySettingsId, companySettings.id)).innerJoin(ownUser, eq(ownUser.companyId, company.id)).where(eq(ownUser.id, owner.id));
    const cost = and(eq(fieldConfiguration.workOrderConfigurationId, settings!.id!), eq(fieldConfiguration.fieldName, "completeCost"));
    const setCost = (type: (typeof FieldType)[number]) => db.update(fieldConfiguration).set({ fieldType: FieldType.indexOf(type) }).where(cost).returning();
    expect(await setCost("REQUIRED")).toHaveLength(1);
    const plain = await create(tech);
    const silent = await load(tech, { id: plain, status: "COMPLETE", feedback: "" });
    expect(silent.body.issues).toMatchObject([{ field: "status", message: expect.stringMatching(/feedback/i) as string }]);
    expect((await load(tech, { id: plain, status: "COMPLETE" })).status).toBe(400);
    expect((await admin.post("/additional-costs", { workOrder: { id: plain }, cost: 5, description: "Seal" })).status).toBe(200);
    expect((await load(tech, { id: plain, status: "COMPLETE" })).status).toBe(200);
    await setCost("OPTIONAL");
  });

  it("records the importer and stops the timers, as completing by hand does", async () => {
    const id = await create(tech);
    expect((await tech.post(`/labors/work-order/${id}?start=true`)).status).toBe(200);
    expect((await load(tech, { id, status: "COMPLETE" })).status).toBe(200);
    const done = await read(id);
    expect(done).toMatchObject({ status: "COMPLETE", completedBy: { id: techId } });
    expect(Date.now() - new Date(done.completedOn!).getTime()).toBeLessThan(60_000);
    const labors = (await admin.get<{ status: string }[]>(`/labors/work-order/${id}`)).body;
    expect(labors.map((l) => l.status)).toEqual(["STOPPED"]);
  });

  it("lets only someone who edits everyone's work orders say who completed one, or when", async () => {
    const id = await create(tech);
    for (const extra of [{ completedByEmail: owner.email }, { completedOn: "2020-01-02" }]) {
      expect((await load(tech, { id, status: "COMPLETE", ...extra })).status, JSON.stringify(extra)).toBe(400);
      expect((await load(tech, { status: "COMPLETE", ...extra })).status, JSON.stringify(extra)).toBe(400);
    }
    expect((await read(id)).status).toBe("OPEN");

    // Finished work brought over from another program: nothing it lacks can be asked for.
    const past = { feedback: "", title: "Old job", status: "COMPLETE", requiredSignature: "Yes", completedByEmail: owner.email, completedOn: "2020-01-02" };
    expect((await load(admin, past)).status).toBe(200);
    expect(await created("Old job")).toMatchObject({ status: "COMPLETE", completedBy: { id: owner.id } });

    // An export of one's own finished work goes back in unchanged.
    expect((await load(admin, { id, status: "COMPLETE", completedByEmail: owner.email, completedOn: "2020-01-02" })).status).toBe(200);
    expect((await load(tech, { id, title: "Renamed", status: "COMPLETE", completedByEmail: owner.email, completedOn: "2020-01-02" })).status).toBe(200);
  });

  it("holds a new work order that arrives finished to the same rules, imported or posted", async () => {
    const post = (client: Client, row: object) => client.post<Order & { message?: string }>("/work-orders", { title: "Pump", status: "COMPLETE", feedback: "Done", ...row });
    for (const send of [load, post]) {
      expect((await send(tech, { status: "COMPLETE", feedback: "" })).status).toBe(400);
      expect((await send(tech, { status: "COMPLETE", requiredSignature: send === load ? "Yes" : true })).status).toBe(400);
      expect((await send(tech, { status: "COMPLETE" })).status).toBe(200);
      // Someone who edits everyone's work orders may record finished work that lacks them.
      expect((await send(admin, { status: "COMPLETE", feedback: "" })).status).toBe(200);
    }
    const done = await post(tech, {});
    expect(done.body).toMatchObject({ status: "COMPLETE", completedBy: { id: techId } });
    expect(Date.now() - new Date(done.body.completedOn!).getTime()).toBeLessThan(60_000);
    expect((await post(tech, { status: "OPEN", feedback: "" })).body).toMatchObject({ status: "OPEN", completedBy: null, completedOn: null });
  });
});
