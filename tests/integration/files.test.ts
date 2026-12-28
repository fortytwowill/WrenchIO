/** Upload, the signed download link through /storage, and the size limit. */
import { createServer, type AddressInfo } from "node:net";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { asSystem } from "../../server/db/scope.ts";
import { type Client, PASSWORD, startServer, TEST_DATABASE_URL, type TestServer } from "./support.ts";

interface Stored {
  id: number;
  name: string;
  url: string;
}

const form = (...files: [string, string | Uint8Array, string?][]) => {
  const data = new FormData();
  for (const [name, content, type] of files) data.append("files", new File([content as BlobPart], name, { type: type ?? "text/plain" }));
  return data;
};

describe.skipIf(!TEST_DATABASE_URL)("files", () => {
  let server: TestServer;
  let client: Client;
  beforeAll(async () => {
    server = await startServer({ UPLOAD_MAX_FILE_MB: "1" });
    ({ client } = await server.signUp("files"));
  }, 60_000);
  afterAll(async () => await server?.stop());

  /** The link names the public address of the app; here the app listens elsewhere. */
  const here = (url: string) => {
    const { pathname, search } = new URL(url);
    return `${server.url}${pathname}${search}`;
  };
  const count = async () =>
    (await client.post<{ totalElements: number }>("/files/search", { filterFields: [], pageNum: 0, pageSize: 10 })).body.totalElements;

  test("gives back exactly what was uploaded, through a signed link", async () => {
    const content = crypto.getRandomValues(new Uint8Array(20_000));
    const made = await client.post<Stored[]>("/files/upload?hidden=false&type=OTHER", form(["pièce jointe.bin", content, "application/octet-stream"]));
    expect(made.status, JSON.stringify(made.body)).toBe(200);
    expect(made.body[0]!.name).toBe("pièce jointe.bin");
    const link = new URL(made.body[0]!.url);
    expect(link.pathname.startsWith("/storage/")).toBe(true);

    const download = await fetch(here(link.href));
    expect(download.status).toBe(200);
    expect(new Uint8Array(await download.arrayBuffer())).toEqual(content);
    expect(download.headers.get("content-security-policy")).toBe("sandbox");

    // Without the signature, or with another one, storage refuses.
    expect((await fetch(`${server.url}${link.pathname}`)).status).toBe(404);
    link.searchParams.set("X-Amz-Signature", "0".repeat(64));
    expect((await fetch(here(link.href))).status).toBe(403);
    expect((await fetch(here(made.body[0]!.url), { method: "DELETE" })).status).not.toBe(200);
  });

  test("passes the forced download of an active file through /storage", async () => {
    const made = await client.post<Stored[]>("/files/upload?hidden=false&type=OTHER", form(["page.html", "<script>1</script>", "text/html"], ["note.txt", "hi"]));
    const [page, note] = await Promise.all(made.body.map((f) => fetch(here(f.url))));
    expect(page!.headers.get("content-disposition")).toBe("attachment");
    expect(page!.headers.get("content-type")).toBe("application/octet-stream");
    expect(note!.status).toBe(200);
    expect(note!.headers.get("content-disposition")).toBeNull();
  });

  test("never lets /storage reach another host", async () => {
    let reached = 0;
    const other = createServer((socket) => {
      reached++;
      socket.end("HTTP/1.1 200 OK\r\ncontent-length: 6\r\n\r\nsecret");
    });
    const listening = Promise.withResolvers<void>();
    other.listen(0, "127.0.0.1", () => listening.resolve());
    await listening.promise;
    const host = `127.0.0.1:${(other.address() as AddressInfo).port}`;
    try {
      for (const path of [`//${host}/x`, `/%2F${host}/x`]) {
        const reply = await fetch(`${server.url}/storage${path}`);
        expect(await reply.text()).not.toBe("secret");
      }
      expect(reached).toBe(0);
    } finally {
      other.close();
    }
  });

  test("refuses a file over the limit and stores nothing", async () => {
    const before = await count();
    const big = await client.post("/files/upload?hidden=false&type=OTHER", form(["small.txt", "ok"], ["big.bin", new Uint8Array(1024 * 1024 + 1)]));
    expect(big.status).toBe(413);
    expect(await count()).toBe(before);
    expect((await client.post("/files/upload?hidden=false&type=OTHER", form(["exact.bin", new Uint8Array(1024 * 1024)]))).status).toBe(200);
  });

  test("reads nothing of an upload it refuses", async () => {
    const { id } = (await client.get<{ id: number; code: string }[]>("/roles")).body.find((r) => r.code === "VIEW_ONLY")!;
    const role = { id };
    const invited = await client.post<{ links: { url: string }[] }>("/users/invite", { role, emails: ["viewer@example.test"] });
    const invitationToken = new URL(invited.body.links[0]!.url).searchParams.get("token");
    const viewer = server.client();
    const joined = await viewer.post("/auth/signup", { email: "viewer@example.test", password: PASSWORD, firstName: "View", lastName: "Only", role, invitationToken });
    expect(joined.status, JSON.stringify(joined.body)).toBe(200);
    // Too large as well: had the body been read, that would be the answer.
    const large = () => form(["big.bin", new Uint8Array(1024 * 1024 + 1)]);
    expect((await viewer.post("/files/upload?hidden=false&type=OTHER", large())).status).toBe(403);
    expect((await viewer.post("/files/upload?hidden=false&type=OTHER&bypass=true", large())).status).toBe(403);
    expect((await viewer.post("/files/upload?hidden=false&type=OTHER&bypass=true&taskId=999999", large())).status).toBe(400);
    // Asking for the bypass in the body is asking too late.
    const late = form(["a.txt", "a"]);
    late.set("bypass", "true");
    expect((await viewer.post("/files/upload?hidden=false&type=OTHER", late)).status).toBe(403);

    // The attempt counts before the body is read, so refused bodies use up the allowance.
    const { tryConsume } = await import("../../server/lib/rate-limit.ts");
    const me = (await client.get<{ id: number }>("/auth/me")).body.id;
    while (await asSystem(() => tryConsume("upload", String(me)))) continue;
    expect((await client.post("/files/upload?hidden=false&type=OTHER", large())).status).toBe(429);
    const { systemDb, rateLimitBucket } = await import("../../server/db/index.ts");
    await systemDb.delete(rateLimitBucket);
  });

  test("refuses empty uploads and strangers", async () => {
    expect((await client.post("/files/upload?hidden=false&type=OTHER", form(["empty.txt", ""]))).status).toBe(400);
    expect((await client.post("/files/upload?hidden=false&type=OTHER", new FormData())).status).toBe(400);
    expect((await server.client().post("/files/upload?hidden=false&type=OTHER", form(["a.txt", "a"]))).status).toBe(401);
  });

  test("removes the stored object with the last record that names it", async () => {
    // Imported late: server modules read the environment startServer() sets.
    const { db, file } = await import("../../server/db/index.ts");
    const made = await client.post<Stored[]>("/files/upload?hidden=false&type=OTHER", form(["gone.txt", "gone"]));
    const { id, url } = made.body[0]!;
    const [row] = await asSystem(() => db.select().from(file).where(eq(file.id, id)));
    const { id: _, ...values } = row!;
    const [copy] = await asSystem(() => db.insert(file).values(values).returning());

    expect((await client.del(`/files/${id}`)).status).toBe(200);
    expect((await fetch(here(url))).status).toBe(200);
    expect((await client.del(`/files/${copy!.id}`)).status).toBe(200);
    expect((await fetch(here(url))).status).toBe(404);
  });

  test("keeps one company's file from another", async () => {
    const made = await client.post<Stored[]>("/files/upload?hidden=false&type=OTHER", form(["mine.txt", "mine"]));
    const stranger = await server.signUp("other-files");
    expect([403, 404]).toContain((await stranger.client.get(`/files/${made.body[0]!.id}`)).status);
  });

  test("exports and reports are removed once their links have ended, and uploads are not", async () => {
    const jobs = await Array.fromAsync(new Bun.Glob("*.job.ts").scan(new URL("../../server/jobs/", import.meta.url).pathname));
    const upload = (await client.post<Stored[]>("/files/upload?hidden=false&type=OTHER", form(["kept.txt", "kept"]))).body[0]!.url;
    const order = (await client.post<{ id: number }>("/work-orders", { title: "Reported" })).body.id;
    const made = [
      (await client.get<{ message: string }>("/export/assets")).body.message,
      (await client.get<{ message: string }>(`/work-orders/report/${order}`)).body.message,
    ];
    const statuses = () => Promise.all([upload, ...made].map(async (url) => (await fetch(here(url))).status));
    const runJobs = async () => {
      for (const file of jobs.filter((name) => name.includes("cleanup"))) {
        const job = ((await import(/* @vite-ignore */ `../../server/jobs/${file}`)) as { default: { handler: () => Promise<void> } }).default;
        await asSystem(() => job.handler());
      }
    };
    expect(await statuses()).toEqual([200, 200, 200]);
    await runJobs();
    expect(await statuses()).toEqual([200, 200, 200]);
    const later = Date.now() + 5 * 3600_000;
    const clock = vi.spyOn(Date, "now").mockReturnValue(later);
    try {
      await runJobs();
    } finally {
      clock.mockRestore();
    }
    expect(await statuses()).toEqual([200, 404, 404]);
  });
});
