import type { Request, Response } from "express";
import { pipeline, Readable } from "node:stream";
import type { ReadableStream } from "node:stream/web";
import { config } from "../config.ts";

/**
 * Serves signed object-storage links from the app's own address, so storage needs no public port.
 * The signature (checked by storage) is the access control; only GET and HEAD pass.
 */
export async function storageProxy(req: Request, res: Response): Promise<void> {
  if (config.S3_PUBLIC_ENDPOINT || (req.method !== "GET" && req.method !== "HEAD") || !req.url.startsWith("/"))
    return void res.sendStatus(404);
  // Appended, never resolved: a path like "//host/x" would otherwise send the request to that host.
  const target = new URL(new URL(config.S3_ENDPOINT).origin + req.url);
  // Only links the app made: the store answers some requests without a signature, such as its health checks.
  if (!target.pathname.startsWith(`/${config.S3_BUCKET}/`) || !target.searchParams.has("X-Amz-Signature")) return void res.sendStatus(404);
  const range = req.get("range");
  const gone = new AbortController();
  res.once("close", () => gone.abort());
  const upstream = await fetch(target, {
    method: req.method,
    headers: range ? { range } : undefined,
    redirect: "manual",
    signal: gone.signal,
  }).catch((error: unknown) => {
    // A client that left is no failure of ours.
    if (!gone.signal.aborted) throw error;
  });
  if (!upstream) return;
  res.status(upstream.status);
  for (const name of ["content-type", "content-disposition", "content-length", "content-range", "accept-ranges", "etag", "last-modified"]) {
    const value = upstream.headers.get(name);
    if (value) res.set(name, value);
  }
  // Uploaded files must never run as part of the app.
  res.set({ "content-security-policy": "sandbox", "cache-control": "private, max-age=3600" });
  if (!upstream.body || req.method === "HEAD") return void res.end();
  // Unlike pipe(), handles a body that fails midway: it closes the response, where an unhandled 'error' ends the process.
  pipeline(Readable.fromWeb(upstream.body as unknown as ReadableStream), res, () => {});
}
