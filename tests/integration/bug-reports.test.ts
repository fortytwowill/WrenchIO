/** Bug reports end to end: what is accepted, what is stored, who reads it and what is mailed. */
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { type MailSink, startMailSink } from "./smtp-sink.ts";
import { type Client, startServer, TEST_DATABASE_URL, type TestServer } from "./support.ts";

const SUPER_PASSWORD = "Super-integration-1!";
/** Hidden in the screenshots' metadata; it must not survive. */
const SECRET = "GPS-HOME-48.8566";

interface Listed {
  id: string;
  title: string;
  companyId: number | null;
  userId: number | null;
  metadata: { pageUrl: string; serverVersion: string };
  attachments: { key: string; type: string; size: number; url: string }[];
}

const PIXEL = Uint8Array.fromBase64(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpU9gAAAABJRU5ErkJggg==",
);
const bytes = (...parts: (Uint8Array | string)[]) =>
  new Uint8Array(Buffer.concat(parts.map((p) => Buffer.from(p))));

/** A PNG with a text chunk holding the secret, placed after the header chunk. */
function pngWithMetadata(): Uint8Array {
  const body = bytes("tEXt", "Comment\0", SECRET);
  const chunk = Buffer.alloc(body.length + 8);
  chunk.writeUInt32BE(body.length - 4, 0);
  chunk.set(body, 4);
  chunk.writeUInt32BE(Bun.hash.crc32(body), body.length + 4);
  return bytes(PIXEL.subarray(0, 33), chunk, PIXEL.subarray(33));
}

/** A JPEG with an EXIF block whose image description holds the secret. */
async function jpegWithExif(): Promise<Uint8Array> {
  const jpeg = await new Bun.Image(PIXEL).jpeg().bytes();
  const tiff = Buffer.alloc(26);
  tiff.write("MM");
  tiff.writeUInt16BE(42, 2);
  tiff.writeUInt32BE(8, 4);
  tiff.writeUInt16BE(1, 8); // one entry
  tiff.writeUInt16BE(0x010e, 10); // ImageDescription
  tiff.writeUInt16BE(2, 12); // ASCII
  tiff.writeUInt32BE(SECRET.length + 1, 14);
  tiff.writeUInt32BE(26, 18);
  const exif = bytes("Exif\0\0", tiff, SECRET, "\0");
  const marker = Buffer.from([0xff, 0xe1, 0, 0]);
  marker.writeUInt16BE(exif.length + 2, 2);
  return bytes(jpeg.subarray(0, 2), marker, exif, jpeg.subarray(2));
}

const has = (data: Uint8Array, text: string) => Buffer.from(data).includes(text);

describe.skipIf(!TEST_DATABASE_URL)("bug reports", () => {
  let server: TestServer;
  let mail: MailSink;
  let admin: Client;
  let visitors = 0;
  beforeAll(async () => {
    mail = await startMailSink();
    server = await startServer({
      BUG_REPORT_MAX_ATTACHMENTS: "2",
      BUG_REPORT_MAX_ATTACHMENT_MB: "1",
      BUG_REPORT_EMAIL: "operator@example.test",
      SMTP_URL: mail.url,
      SUPER_ADMIN_PASSWORD: SUPER_PASSWORD,
      APP_VERSION: "9.8.7",
      TRUST_PROXY: "1",
    });
    admin = server.client();
    const signedIn = await admin.post("/auth/sign-in/email", { email: "superadmin@test.com", password: SUPER_PASSWORD });
    expect(signedIn.status, JSON.stringify(signedIn.body)).toBe(200);
  }, 60_000);
  afterAll(async () => {
    await server?.stop();
    mail?.stop();
  });

  /** A client at its own address, so that one test does not spend another's rate limit. */
  const visitor = () => server.client({ "x-forwarded-for": `10.0.0.${++visitors}` });
  const report = (fields: Record<string, string> = {}, files: [string, Uint8Array, string?][] = []) => {
    const form = new FormData();
    for (const [key, value] of Object.entries({ title: "Broken", description: "It broke", ...fields })) form.set(key, value);
    for (const [name, data, type] of files) form.append("screenshots", new File([data as BlobPart], name, { type: type ?? "image/png" }));
    return form;
  };
  const listed = async () => (await admin.get<Listed[]>("/bug-reports")).body;
  const download = async (url: string) => {
    const { pathname, search } = new URL(url);
    const reply = await fetch(`${server.url}${pathname}${search}`);
    expect(reply.status).toBe(200);
    return new Uint8Array(await reply.arrayBuffer());
  };

  test("publishes the limits set in the environment", async () => {
    expect((await server.client().get("/bug-reports/limits")).body).toEqual({
      maxAttachments: 2,
      maxAttachmentBytes: 1024 * 1024,
      appVersion: "9.8.7",
    });
  });

  test("refuses incomplete reports and bad attachments, storing and mailing nothing", async () => {
    const client = visitor();
    const before = (await listed()).length;
    const refused: [FormData, number][] = [
      [report({ title: "  " }), 400],
      [report({ description: "" }), 400],
      [report({ title: "x".repeat(201) }), 400],
      [report({ pageUrl: "https://elsewhere.test/x" }), 400],
      [report({}, [["a.png", new TextEncoder().encode("<svg onload=alert(1)>")]]), 400],
      [report({}, [["a.png", PIXEL], ["b.png", new TextEncoder().encode("not an image")]]), 400],
      [report({}, [["a.png", PIXEL], ["b.png", PIXEL], ["c.png", PIXEL]]), 400],
      [report({}, [["big.png", new Uint8Array(1024 * 1024 + 1)]]), 413],
    ];
    for (const [form, status] of refused) {
      const reply = await client.post("/bug-reports", form);
      expect(reply.status, JSON.stringify(reply.body)).toBe(status);
    }
    expect(await listed()).toHaveLength(before);
    expect(mail.received).toHaveLength(0);
  });

  test("decodes one screenshot at a time, across reports too, and goes on after a bad one", async () => {
    let [running, most] = [0, 0];
    const real = Bun.Image.prototype.bytes;
    const spy = vi.spyOn(Bun.Image.prototype, "bytes").mockImplementation(async function (this: Bun.Image) {
      most = Math.max(most, ++running);
      await Bun.sleep(20);
      return real.call(this).finally(() => running--);
    });
    try {
      const two = () => report({ title: "Together" }, [["a.png", PIXEL], ["b.png", PIXEL]]);
      const bad = report({}, [["a.png", new TextEncoder().encode("not an image")]]);
      const replies = await Promise.all([two(), bad, two(), two()].map((form) => visitor().post("/bug-reports", form)));
      expect(replies.map((r) => r.status)).toEqual([201, 400, 201, 201]);
      expect(spy).toHaveBeenCalledTimes(6);
      expect(most).toBe(1);
    } finally {
      spy.mockRestore();
      mail.received.length = 0;
    }
  });

  test("takes an anonymous report, strips metadata and query strings, and mails it with the screenshots", async () => {
    const png = pngWithMetadata();
    const jpeg = await jpegWithExif();
    expect(has(png, SECRET) && has(jpeg, SECRET)).toBe(true);
    const sent = await visitor().post<{ id: string }>(
      "/bug-reports",
      report({ title: "Anonymous", pageUrl: "/invite?token=TOPSECRET#frag" }, [
        ["shot.png", png],
        ["photo.jpg", jpeg, "image/jpeg"],
      ]),
    );
    expect(sent.status, JSON.stringify(sent.body)).toBe(201);
    const stored = (await listed()).find((r) => r.id === sent.body.id)!;
    expect(stored).toMatchObject({ title: "Anonymous", companyId: null, userId: null });
    expect(stored.metadata).toMatchObject({ pageUrl: "/invite", serverVersion: "9.8.7" });
    expect(JSON.stringify(stored)).not.toContain("TOPSECRET");

    expect(stored.attachments.map((a) => a.type)).toEqual(["image/png", "image/jpeg"]);
    const files = await Promise.all(stored.attachments.map((a) => download(a.url)));
    for (const [index, file] of files.entries()) {
      expect(has(file, SECRET)).toBe(false);
      expect(file).toHaveLength(stored.attachments[index]!.size);
      expect((await new Bun.Image(file).metadata()).width).toBe(1);
    }

    expect(mail.received).toHaveLength(1);
    const { to, raw } = mail.received[0]!;
    expect(to).toEqual(["operator@example.test"]);
    expect(raw).not.toContain("TOPSECRET");
    for (const [index, name] of ["screenshot-1.png", "screenshot-2.jpg"].entries()) {
      // The part after this file's headers is its base64 body, up to the next boundary.
      const part = raw.slice(raw.indexOf(`filename=${name}`));
      const encoded = part.slice(part.indexOf("\r\n\r\n") + 4, part.indexOf("\r\n--"));
      expect(new Uint8Array(Buffer.from(encoded, "base64"))).toEqual(files[index]);
    }
  });

  test("records who sent it when signed in, and shows the list to the super admin only", async () => {
    const { client, user } = await server.signUp("reporter");
    const sent = await client.post<{ id: string }>("/bug-reports", report({ title: "Signed in" }));
    expect(sent.status).toBe(201);
    expect((await listed()).find((r) => r.id === sent.body.id)).toMatchObject({ companyId: user.companyId, userId: user.id });
    expect((await client.get("/bug-reports")).status).toBe(403);
    expect((await server.client().get("/bug-reports")).status).toBe(401);
  });

  test("limits how often one address may report", async () => {
    const client = visitor();
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) statuses.push((await client.post("/bug-reports", report())).status);
    expect(statuses).toEqual([...Array(10).fill(201), 429]);
    expect((await visitor().post("/bug-reports", report())).status).toBe(201);
  });
});
