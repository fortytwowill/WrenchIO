import { once } from "node:events";
import { createServer, get, type IncomingMessage, type RequestListener, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import { afterEach, expect, it, vi } from "vitest";
import { storageProxy } from "./storage-proxy.ts";

const config = vi.hoisted(() => ({ S3_ENDPOINT: "", S3_BUCKET: "bucket" }));
// The real config needs a whole environment, which a unit test does not have.
vi.mock("../config.ts", () => ({ config }));

const servers: Server[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    server.close();
  }
});

async function listen(handler: RequestListener): Promise<string> {
  const server = createServer(handler).listen(0, "127.0.0.1");
  servers.push(server);
  await once(server, "listening");
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

/** Starts a download through the proxy and returns once its first bytes arrived. */
async function download(store: RequestListener): Promise<IncomingMessage> {
  config.S3_ENDPOINT = await listen(store);
  const app = await listen(express().use("/storage", storageProxy));
  const [response] = (await once(get(`${app}/storage/bucket/key?X-Amz-Signature=s`), "response")) as [IncomingMessage];
  response.on("error", () => {});
  await once(response, "data");
  return response;
}

it("cuts the download off when storage fails mid-body", async () => {
  const stored = Promise.withResolvers<() => void>();
  const response = await download((_req, res) => {
    res.writeHead(200, { "content-length": "1000" }).write("partial");
    stored.resolve(() => res.destroy());
  });
  const closed = Promise.withResolvers<void>();
  response.on("close", () => closed.resolve());
  (await stored.promise)();
  await closed.promise;
  expect(response.complete).toBe(false);
}, 3000);

it("stops reading from storage when the client goes away", async () => {
  const upstreamClosed = Promise.withResolvers<void>();
  const response = await download((_req, res) => {
    res.on("close", () => upstreamClosed.resolve());
    res.writeHead(200, { "content-length": "1000" }).write("partial");
  });
  response.destroy();
  await upstreamClosed.promise;
}, 3000);

it("reports storage that cannot be reached, but not a client that left before it answered", async () => {
  const asked = Promise.withResolvers<void>();
  const closed = Promise.withResolvers<void>();
  config.S3_ENDPOINT = await listen((_req, res) => {
    res.on("close", () => closed.resolve());
    asked.resolve();
  });
  const settled = Promise.withResolvers<void>();
  const failures: unknown[] = [];
  const app = await listen(
    express().use("/storage", (req, res, next) => {
      storageProxy(req, res)
        .catch((error: unknown) => {
          failures.push(error);
          next();
        })
        .finally(() => settled.resolve());
    }),
  );
  const request = get(`${app}/storage/bucket/key?X-Amz-Signature=s`).on("error", () => {});
  await asked.promise;
  request.destroy();
  await Promise.all([closed.promise, settled.promise]);
  expect(failures).toEqual([]);

  config.S3_ENDPOINT = "http://127.0.0.1:1";
  await once(get(`${app}/storage/bucket/key?X-Amz-Signature=s`), "response");
  expect(failures).toHaveLength(1);
}, 3000);

it("passes on only signed links to the app's own bucket", async () => {
  const asked: string[] = [];
  config.S3_ENDPOINT = await listen((req, res) => {
    asked.push(req.url!);
    res.end("stored");
  });
  const app = await listen(express().use("/storage", storageProxy));
  // Sent as written: fetch() would resolve the dots before they reach the app.
  const status = async (path: string) => {
    const [response] = (await once(get({ port: new URL(app).port, host: "127.0.0.1", path: `/storage${path}` }), "response")) as [IncomingMessage];
    response.resume();
    return response.statusCode;
  };
  const signed = "?X-Amz-Signature=s";
  for (const path of ["/bucket/key", "/minio/health/live", `/minio/health/live${signed}`, `/other/key${signed}`, `/bucket/../minio/health/live${signed}`, `/bucket/%2e%2e/minio/health/live${signed}`])
    expect(await status(path), path).toBe(404);
  expect(asked).toEqual([]);
  expect(await status(`/bucket/key${signed}`)).toBe(200);
  expect(asked).toEqual([`/bucket/key${signed}`]);
});
