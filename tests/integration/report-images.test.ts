/** Images that would exhaust the server when a PDF decodes them are left out of the work order report. */
import { crc32, deflateSync } from "node:zlib";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { asSystem } from "../../server/db/scope.ts";
import type { ReportConfig } from "../../server/services/work-order-report.ts";
import { type Client, startServer, TEST_DATABASE_URL, type TestServer } from "./support.ts";

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}
/** A PNG header, RGBA by default; `raw` is how many bytes its pixel data really inflates to. */
function header(width: number, height: number, depth = 8, color = 6): Buffer {
  const data = Buffer.alloc(13);
  data.writeUInt32BE(width);
  data.writeUInt32BE(height, 4);
  data.set([depth, color], 8);
  return chunk("IHDR", data);
}
const png = (headers: Buffer[], raw: number) =>
  Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    ...headers,
    chunk("IDAT", deflateSync(Buffer.alloc(raw))),
    chunk("IEND", Buffer.alloc(0)),
  ]);

/** A palette PNG of 1 bit per pixel with a transparent colour. */
const palette = (width: number, height: number) =>
  png(
    [header(width, height, 1, 3), chunk("PLTE", Buffer.from("000000ffffff", "hex")), chunk("tRNS", Buffer.from([0]))],
    height * (Math.ceil(width / 8) + 1),
  );

const good = png([header(10, 10)], 410);
const jpeg = Buffer.from("ffd8ffe000104a46494600010100000100010000ffc0000b080001000101011100ffd9", "hex");
const bad: [string, Buffer][] = [
  ["huge dimensions", png([header(20_000, 20_000)], 410)],
  ["more pixel data than its dimensions", png([header(10, 10)], 5_000_000)],
  ["a second header", png([header(10, 10), header(20_000, 20_000)], 410)],
  ["more pixels than its packed size shows", palette(28_000, 28_000)],
  ["no end", good.subarray(0, -12)],
];

describe.skipIf(!TEST_DATABASE_URL)("report images", () => {
  const stored = new Map<string, Uint8Array<ArrayBuffer>>();
  const storage = Bun.serve({
    port: 0,
    fetch: (req) => new Response(stored.get(new URL(req.url).pathname.split("/").pop()!) ?? null),
  });
  let server: TestServer;
  let admin: Client;
  let me: { id: number; companyId: number };

  beforeAll(async () => {
    server = await startServer({ S3_ENDPOINT: `http://localhost:${storage.port}` });
    ({ client: admin, user: me } = await server.signUp("report-images"));
  }, 90_000);
  afterAll(async () => {
    await server?.stop();
    await storage.stop(true);
  });

  /** The images in the report of a new work order with these files and signature. */
  async function reported(files: Buffer[], signature: string | null = null): Promise<string[]> {
    const { body } = await admin.post<{ id: number }>("/work-orders", { title: "Pictures" });
    const data = await import("../../server/db/index.ts");
    const { loadActor, runAs } = await import("../../server/lib/context.ts");
    const { reportDefinition } = await import("../../server/services/work-order-report.ts");
    const { viewableWorkOrder } = await import("../../server/services/work-order-access.ts");
    await asSystem(async () => {
      await data.db.update(data.workOrder).set({ signature }).where(eq(data.workOrder.id, body.id));
      if (!files.length) return;
      const [task] = await data.db.insert(data.taskBase).values({ companyId: me.companyId, label: "Look", taskType: 0 }).returning();
      const [row] = await data.db.insert(data.task).values({ companyId: me.companyId, workOrderId: body.id, taskBaseId: task!.id, version: 0 }).returning();
      for (const [i, bytes] of files.entries()) {
        const name = `${body.id}-${i}.png`;
        stored.set(name, new Uint8Array(bytes));
        await data.db.insert(data.file).values({ companyId: me.companyId, name, path: name, hidden: false, taskId: row!.id });
      }
    });
    const who = (await asSystem(() => loadActor(me.id)))!;
    const report = await runAs(who, async () => reportDefinition(await viewableWorkOrder(body.id), { tasks: true, signature: true } as ReportConfig));
    return [...JSON.stringify(report).matchAll(/"image":"([^"]+)"/g)].map((m) => m[1]!);
  }
  const url = (bytes: Buffer, type = "png") => `data:image/${type};base64,${bytes.toString("base64")}`;

  test("shows ordinary images and signatures", async () => {
    expect(await reported([good, jpeg], url(good))).toEqual([url(good), url(jpeg, "jpeg"), url(good)]);
  });

  test.each(bad)("leaves out an image with %s, and the report still has the others", async (_, bytes) => {
    expect(await reported([bytes, good])).toEqual([url(good)]);
  });

  test.each(bad)("leaves out a signature with %s", async (_, bytes) => {
    expect(await reported([], url(bytes))).toEqual([]);
  });

  test("limits the pixels of one report together", async () => {
    const large = palette(4_800, 5_000);
    expect(await reported([large, large, large, good])).toEqual([url(large), url(large), url(good)]);
  });

  test("limits the images of one report together", async () => {
    const large = Buffer.concat([jpeg, Buffer.alloc(19_000_000)]);
    expect((await reported(Array.from({ length: 7 }, () => large))).length).toBe(5);
    expect((await reported([Buffer.concat([jpeg, Buffer.alloc(21_000_000)])])).length).toBe(0);
  });
});
