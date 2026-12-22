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

/** Time-limited download link. */
export function signedUrl(key: string, seconds = 3 * 60 * 60): string {
  const url = presigner.presign(key, { expiresIn: seconds, method: "GET" });
  if (config.S3_PUBLIC_ENDPOINT) return url;
  const { pathname, search } = new URL(url);
  return `${config.APP_URL.replace(/\/+$/, "")}/storage${pathname}${search}`;
}
