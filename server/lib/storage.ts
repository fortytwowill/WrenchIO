import { randomUUID } from "node:crypto";
import { S3Client } from "bun";
import { config } from "../config.ts";

const options = {
  bucket: config.S3_BUCKET,
  region: config.S3_REGION,
  accessKeyId: config.S3_ACCESS_KEY_ID,
  secretAccessKey: config.S3_SECRET_ACCESS_KEY,
};

const internal = new S3Client({ ...options, endpoint: config.S3_ENDPOINT });
// Links are signed for the host the browser will call: the public endpoint when there is one,
// otherwise the internal one, reached through the app's /storage proxy.
const presigner = config.S3_PUBLIC_ENDPOINT
  ? new S3Client({ ...options, endpoint: config.S3_PUBLIC_ENDPOINT })
  : internal;

/** Files a browser may show by itself, with the type their links always answer. Everything else downloads. */
const INLINE = new Map([
  ["png", "image/png"],
  ["jpg", "image/jpeg"],
  ["jpeg", "image/jpeg"],
  ["gif", "image/gif"],
  ["webp", "image/webp"],
  ["avif", "image/avif"],
  ["heic", "image/heic"],
  ["pdf", "application/pdf"],
  ["txt", "text/plain"],
  ["mp3", "audio/mpeg"],
  ["m4a", "audio/mp4"],
  ["wav", "audio/wav"],
  ["mp4", "video/mp4"],
  ["webm", "video/webm"],
  ["mov", "video/quicktime"],
]);
// SVG can hold scripts, but not when a page shows it as an image: it keeps its type and its links download.
const STORABLE = new Set([...INLINE.values(), "image/svg+xml"]);

/** The type to store an upload under: by signature where there is one, else the claimed one if it cannot run. */
export function safeContentType(data: Buffer, claimed: string): string {
  const starts = (hex: string, at = 0) => data.subarray(at, at + hex.length / 2).toString("hex") === hex;
  if (starts("89504e470d0a1a0a")) return "image/png";
  if (starts("ffd8ff")) return "image/jpeg";
  if (starts("47494638")) return "image/gif";
  if (starts("52494646") && starts("57454250", 8)) return "image/webp";
  if (starts("25504446")) return "application/pdf";
  const type = claimed.split(";")[0]!.trim().toLowerCase();
  return STORABLE.has(type) ? type : "application/octet-stream";
}

/** Object key: random prefix plus a name reduced to safe characters. */
export function objectKey(fileName: string, folder: string): string {
  const safe = (s: string) => s.replace(/[^a-zA-Z0-9._-]/g, "_");
  const name = `${randomUUID()}_${safe(fileName.trim() || "unnamed").slice(-180)}`;
  const dir = safe(folder);
  return dir ? `${dir}/${name}` : name;
}

export async function putObject(key: string, data: Uint8Array | Blob | string, type?: string): Promise<void> {
  await internal.write(key, data, type ? { type } : undefined);
}

export const readObject = (key: string): Promise<ArrayBuffer> => internal.file(key).arrayBuffer();

export async function deleteObject(key: string): Promise<void> {
  await internal.delete(key);
}

/** Deletes every object whose key starts with `prefix` and that was stored before then. */
export async function deleteObjectsBefore(prefix: string, before: Date): Promise<void> {
  let continuationToken: string | undefined;
  do {
    const page = await internal.list({ prefix, continuationToken });
    const old = (page.contents ?? []).filter((o) => o.lastModified && new Date(o.lastModified) < before);
    await Promise.all(old.map((o) => deleteObject(o.key)));
    continuationToken = page.isTruncated ? page.nextContinuationToken : undefined;
  } while (continuationToken);
}

/** How long a link works. */
export const LINK_SECONDS = 3 * 60 * 60;

/**
 * Time-limited link. What storage answers with is part of the signature: a type that cannot run, or a
 * download, whatever type the object was stored under.
 */
export function signedUrl(key: string, seconds = LINK_SECONDS): string {
  const type = INLINE.get(/\.(\w+)$/.exec(key)?.[1]?.toLowerCase() ?? "");
  const url = presigner.presign(key, { expiresIn: seconds, method: "GET", ...(type ? { type } : { contentDisposition: "attachment" }) });
  if (config.S3_PUBLIC_ENDPOINT) return url;
  const { pathname, search } = new URL(url);
  return `${config.APP_URL}/storage${pathname}${search}`;
}
