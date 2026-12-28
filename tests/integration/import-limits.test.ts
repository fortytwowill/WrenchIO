/** What one import may ask of the server, which every company shares. */
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { type Client, startServer, TEST_DATABASE_URL, type TestServer } from "./support.ts";

interface Refusal {
  message: string;
  issues: { row: number; field: string; message: string }[];
}

describe.skipIf(!TEST_DATABASE_URL)("import limits", () => {
  let server: TestServer;
  let client: Client;

  beforeAll(async () => {
    server = await startServer();
    client = (await server.signUp("import-limits")).client;
  }, 60_000);
  afterAll(async () => {
    await server?.stop();
  });

  const upload = (csv: string) => {
    const form = new FormData();
    form.set("file", new File([csv], "locations.csv", { type: "text/csv" }));
    return client.post<Refusal>("/import/locations", form);
  };
  const vendor = async (companyName: string) => {
    const reply = await client.post<{ id: number }>("/vendors", { companyName, name: `Contact of ${companyName}` });
    expect(reply.status, JSON.stringify(reply.body)).toBe(200);
    return reply.body.id;
  };

  test("a file with too many columns is refused", async () => {
    const wide = (columns: number) => `Name,Address${",x".repeat(columns - 2)}\nDepot,1 Road\n`;
    expect((await upload(wide(500))).status).toBe(200);
    const reply = await upload(wide(501));
    expect(reply.status).toBe(400);
    expect(reply.body.message).toMatch(/too many columns \(maximum 500\)/);
  });

  test("a file with too many or no rows is refused", async () => {
    expect((await upload(`Name,Address\n${"D,R\n".repeat(10_001)}`)).body.message).toMatch(/too many rows/);
    for (const csv of ["", "Name,Address\n"]) expect((await upload(csv)).body.message).toMatch(/no rows/);
  });

  test("a list of names longer than a spreadsheet cell is refused", async () => {
    await vendor("a");
    for (const vendorsNames of ["a,".repeat(20_000), Array.from({ length: 20_000 }, () => "a")]) {
      const reply = await client.post<Refusal>("/import/locations", [{ name: "Depot", address: "1 Road", vendorsNames }]);
      expect(reply.status).toBe(400);
      expect(reply.body.issues).toMatchObject([{ row: 2, field: "vendorsNames", message: expect.stringContaining("32767") }]);
    }
  });

  test("each mention of a name links one more vendor of that name, and a name with a comma is taken whole", async () => {
    const twins = [await vendor("Twin"), await vendor("Twin"), await vendor("Twin")];
    const whole = await vendor("Bolts, Nuts");
    await vendor("Nuts");
    const row = { name: "Yard", address: "2 Road", vendorsNames: "twin,Bolts , Nuts,Twin,Nobody" };
    expect((await client.post("/import/locations", [row])).status).toBe(200);
    const { body } = await client.post<{ content: { name: string; vendors: { id: number }[] }[] }>("/locations/search", {
      filterFields: [],
      pageSize: 100,
      pageNum: 0,
    });
    const linked = body.content.find((l) => l.name === "Yard")!.vendors.map((v) => v.id);
    expect(linked.sort((a, b) => a - b)).toEqual([twins[0], twins[1], whole]);
  });

  test("the list of problems stops at a thousand", async () => {
    for (const label of ["One", "Two", "Three"]) {
      const made = await client.post("/custom-fields", { label, fieldType: "SHORT_TEXT", entityType: "LOCATION", required: true });
      expect(made.status, JSON.stringify(made.body)).toBe(200);
    }
    const missingFields = await client.post<Refusal>("/import/locations", Array.from({ length: 1000 }, () => ({ name: "Depot", address: "1 Road" })));
    expect(missingFields.status).toBe(400);
    expect(missingFields.body.issues).toHaveLength(1000);
    const missingCells = await client.post<Refusal>("/import/locations", Array.from({ length: 1000 }, () => ({})));
    expect(missingCells.status).toBe(400);
    expect(missingCells.body.issues).toHaveLength(1000);
  });

  test("the names in one cell are looked up together, as each was before", async () => {
    const { user } = await server.signUp("import-lists");
    // Dynamic: server modules read the environment that startServer() sets.
    const { db, team } = await import("../../server/db/index.ts");
    const { asSystem } = await import("../../server/db/scope.ts");
    const { loadActor, runAs } = await import("../../server/lib/context.ts");
    const { teamsByName } = await import("../../server/services/import-lookups.ts");
    const me = (await asSystem(() => loadActor(user.id)))!;
    await runAs(me, () =>
      db.transaction(async (tx) => {
        const names = ["Élan", "Night", "NIGHT", "Day"];
        const ids = (await tx.insert(team).values(names.map((name) => ({ name, companyId: user.companyId, isDemo: false }))).returning({ id: team.id })).map((r) => r.id);
        let queries = 0;
        const counting = new Proxy(tx, {
          get(target, key) {
            if (key === "select") queries++;
            return Reflect.get(target, key, target) as unknown;
          },
        });
        const cell = ["night", "Night", "élan", ...Array.from({ length: 5000 }, (_, i) => `nobody ${i}`)];
        // Of two teams with one name the oldest; unknown names are skipped.
        expect((await teamsByName(counting, cell)).sort()).toEqual([ids[0], ids[1]].sort());
        expect(await teamsByName(counting, [])).toEqual([]);
        expect(queries).toBe(1);
      }),
    );
  });
});
