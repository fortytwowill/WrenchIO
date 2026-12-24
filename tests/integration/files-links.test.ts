/** What a browser may do with a stored file, on links that go to storage directly (S3_PUBLIC_ENDPOINT). */
import { randomUUID } from "node:crypto";
import { S3Client } from "bun";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { type Client, startServer, TEST_DATABASE_URL, type TestServer } from "./support.ts";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const HTML = "<script>document.title = 1</script>";
const SVG = `<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>`;
const ENDPOINT = process.env.TEST_S3_ENDPOINT ?? "http://localhost:9010";

describe.skipIf(!TEST_DATABASE_URL)("links straight to storage", () => {
  let server: TestServer;
  let client: Client;
  beforeAll(async () => {
    server = await startServer({ S3_PUBLIC_ENDPOINT: ENDPOINT });
    ({ client } = await server.signUp("links"));
  }, 60_000);
  afterAll(async () => await server?.stop());

  const upload = async (name: string, content: string | Uint8Array, type: string) => {
    const form = new FormData();
    form.append("files", new File([content as BlobPart], name, { type }));
    const made = await client.post<{ id: number; url: string }[]>("/files/upload?hidden=false&type=OTHER", form);
    expect(made.status, JSON.stringify(made.body)).toBe(200);
    return made.body[0]!;
  };
  const opened = async (url: string) => {
    expect(url.startsWith(ENDPOINT)).toBe(true);
    const reply = await fetch(url);
    expect(reply.status).toBe(200);
    await reply.arrayBuffer();
    return { type: reply.headers.get("content-type")!, disposition: reply.headers.get("content-disposition") };
  };

  test.each([
    ["page.html", HTML, "text/html"],
    ["page.xhtml", HTML, "application/xhtml+xml"],
    ["data.xml", "<a/>", "text/xml"],
    ["script.js", "alert(1)", "text/javascript"],
    ["no-extension", HTML, "TEXT/HTML; charset=utf-8"],
  ])("%s is stored as plain bytes and downloads", async (name, content, type) => {
    const { url } = await upload(name, content, type);
    expect(await opened(url)).toEqual({ type: "application/octet-stream", disposition: "attachment" });
  });

  test("a drawing keeps its type, so pages can show it, but opened by itself it downloads", async () => {
    const { url } = await upload("logo.svg", SVG, "image/svg+xml");
    expect(await opened(url)).toEqual({ type: "image/svg+xml", disposition: "attachment" });
  });

  test("a page named like a picture is not served as a page", async () => {
    const { url } = await upload("photo.png", HTML, "text/html");
    expect((await opened(url)).type).toBe("image/png");
  });

  test("pictures, PDF files and text still open in the browser", async () => {
    expect(await opened((await upload("Photo.PNG", PNG, "image/png")).url)).toEqual({ type: "image/png", disposition: null });
    expect(await opened((await upload("manual.pdf", "%PDF-1.7\n", "application/pdf")).url)).toEqual({ type: "application/pdf", disposition: null });
    expect((await opened((await upload("notes.txt", "hello", "text/plain")).url)).type).toMatch(/^text\/plain/);
  });

  test("a file stored before with an active type downloads too", async () => {
    const { id } = await upload("old.html", HTML, "text/html");
    // Dynamic: server modules read the environment that startServer() sets.
    const { systemDb: db, file } = await import("../../server/db/index.ts");
    const { eq } = await import("drizzle-orm");
    const { S3_BUCKET: bucket, S3_ACCESS_KEY_ID: accessKeyId, S3_SECRET_ACCESS_KEY: secretAccessKey } = process.env;
    const path = `test/${randomUUID()}_old.html`;
    const storage = new S3Client({ bucket, accessKeyId, secretAccessKey, endpoint: ENDPOINT, region: "us-east-1" });
    await storage.write(path, HTML, { type: "text/html" });
    await db.update(file).set({ path }).where(eq(file.id, id));
    expect((await opened((await client.get<{ url: string }>(`/files/${id}`)).body.url)).disposition).toBe("attachment");
  });
});
