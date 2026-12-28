/**
 * Known limits closed: webhook connections pinned to the address that was checked, rate limits on the
 * anonymous read routes, the low-stock notice for the person who used the part, and a record that would
 * become its own ancestor refused as a client error.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer as createHttpServer, type Server } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type * as Webhooks from "../../server/lib/webhooks.ts";
import type { config as serverConfig } from "../../server/config.ts";
import { type Client, startServer, TEST_DATABASE_URL, type TestServer } from "./support.ts";

/* eslint-disable @typescript-eslint/no-explicit-any */
const ref = (id: number) => ({ id });

async function made<T = any>(client: Client, method: string, path: string, body?: unknown): Promise<T> {
  const reply = await client.request<T>(method, path, body);
  if (reply.status !== 200) throw new Error(`${method} ${path}: ${reply.status} ${JSON.stringify(reply.body)}`);
  return reply.body;
}

async function listen(srv: Server): Promise<number> {
  await new Promise<void>((resolve) => srv.listen(0, "127.0.0.1", () => resolve()));
  return (srv.address() as AddressInfo).port;
}

/** A self-signed certificate for `name`, made per run so no key lives in the repository. */
function selfSigned(dir: string, name: string): { key: Buffer; cert: Buffer } {
  const key = join(dir, "key.pem");
  const cert = join(dir, "cert.pem");
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", key, "-out", cert, "-days", "2", "-subj", `/CN=${name}`, "-addext", `subjectAltName=DNS:${name}`], { stdio: "ignore" });
  return { key: readFileSync(key), cert: readFileSync(cert) };
}

describe.skipIf(!TEST_DATABASE_URL)("security hardening", () => {
  let server: TestServer;
  let admin: Client;
  let webhooks: typeof Webhooks;
  let config: typeof serverConfig;
  let dir: string;

  beforeAll(async () => {
    server = await startServer();
    ({ client: admin } = await server.signUp("hardening"));
    // Dynamic imports on purpose: these server modules read the environment that startServer() sets.
    webhooks = await import("../../server/lib/webhooks.ts");
    ({ config } = await import("../../server/config.ts"));
    dir = mkdtempSync(join(tmpdir(), "wrenchio-hardening-"));
  }, 90_000);
  afterAll(async () => {
    await server?.stop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  describe("webhook connections", () => {
    test("a private or loopback address is refused before any connection", async () => {
      await expect(webhooks.resolveWebhookTarget("http://10.0.0.5/hook")).rejects.toMatchObject({ key: "notifications.webhookUrlBlocked" });
      await expect(webhooks.resolveWebhookTarget("http://127.0.0.1:9/x")).rejects.toMatchObject({ key: "notifications.webhookUrlBlocked" });
    });

    test.each([
      ["loopback written as IPv6", "::ffff:127.0.0.1"],
      ["a private network written as IPv6", "::ffff:a00:5"],
      ["an IPv4-compatible address", "::7f00:1"],
      ["a translated IPv4 address", "::ffff:0:7f00:1"],
      ["6to4", "2002:7f00:1::1"],
      ["Teredo", "2001:0:7f00:1::1"],
      ["NAT64", "64:ff9b::7f00:1"],
      ["NAT64 of the local network", "64:ff9b:1::7f00:1"],
      ["IPv6 loopback", "::1"],
      ["a link-local address with its zone", "fe80::1%en0"],
      ["a unique local address", "fd00::1"],
      ["a benchmark network", "198.18.0.1"],
      ["a documentation network", "192.0.2.1"],
      ["an IPv6 documentation network", "2001:db8::1"],
    ])("%s (%s) is not a public address", (_name, address) => {
      expect(webhooks.isPublicAddress(address)).toBe(false);
    });

    test.each(["93.184.216.34", "::ffff:93.184.216.34", "2606:2800:220:1:248:1893:25c8:1946", "2001:4860:4860::8888"])(
      "%s is a public address",
      (address) => {
        expect(webhooks.isPublicAddress(address)).toBe(true);
      },
    );

    test("a public address is approved and becomes the connect target", async () => {
      const target = await webhooks.resolveWebhookTarget("https://93.184.216.34/hook");
      expect(target).toMatchObject({ address: "93.184.216.34", family: 4 });
      expect(target.url.pathname).toBe("/hook");
    });

    test("the connection goes to the approved address even when the name would not resolve there", async () => {
      // pinned.test is in no DNS at all: reaching the server proves the connect used the approved address, not a second lookup.
      const hosts: string[] = [];
      const srv = createHttpServer((req, res) => {
        hosts.push(String(req.headers.host));
        res.end();
      });
      const port = await listen(srv);
      try {
        const status = await webhooks.postToTarget(
          { url: new URL(`http://pinned.test:${port}/hook`), address: "127.0.0.1", family: 4 },
          { "content-type": "application/json" },
          "{}",
          5_000,
        );
        expect(status).toBe(200);
        expect(hosts).toEqual([`pinned.test:${port}`]);
      } finally {
        srv.close();
      }
    });

    test("TLS sends the host name as SNI and still refuses a certificate it does not trust", async () => {
      const tls = selfSigned(dir, "pinned.test");
      let sni = "";
      const srv = createHttpsServer({ ...tls, SNICallback: (name, callback) => { sni = name; callback(null); } }, (_req, res) => res.end());
      const port = await listen(srv);
      try {
        await expect(
          webhooks.postToTarget({ url: new URL(`https://pinned.test:${port}/hook`), address: "127.0.0.1", family: 4 }, {}, "{}", 5_000),
        ).rejects.toMatchObject({ code: "DEPTH_ZERO_SELF_SIGNED_CERT" });
        expect(sni).toBe("pinned.test");
      } finally {
        srv.close();
      }
    });

    test("a redirect is reported as the answer, not followed", async () => {
      let requests = 0;
      const srv = createHttpServer((_req, res) => {
        requests++;
        res.writeHead(302, { location: "http://127.0.0.1:1/elsewhere" });
        res.end();
      });
      const port = await listen(srv);
      try {
        const status = await webhooks.postToTarget({ url: new URL(`http://pinned.test:${port}/hook`), address: "127.0.0.1", family: 4 }, {}, "{}", 5_000);
        expect(status).toBe(302);
        expect(requests).toBe(1);
      } finally {
        srv.close();
      }
    });

    test("a server that never answers is abandoned at the deadline", async () => {
      const srv = createHttpServer(() => {});
      const port = await listen(srv);
      try {
        await expect(
          webhooks.postToTarget({ url: new URL(`http://pinned.test:${port}/hook`), address: "127.0.0.1", family: 4 }, {}, "{}", 200),
        ).rejects.toThrow("Webhook timed out");
      } finally {
        srv.closeAllConnections();
        srv.close();
      }
    });
  });

  // The consumer is the signed-in admin: notify() drops the current actor unless asked, so this is the bug path.
  test("the low-stock notice reaches the person who used the part", async () => {
    const gasket = await made(admin, "POST", "/parts", { name: "Gasket", cost: 2, quantity: 5, minQuantity: 5 });
    const washer = await made(admin, "POST", "/parts", { name: "Washer", cost: 1, quantity: 20, minQuantity: 5 });
    const order = await made(admin, "POST", "/work-orders", { title: "Gasket swap" });

    await made(admin, "PATCH", `/part-quantities/work-order/${order.id}`, [gasket.id]);
    const low = (await made<any[]>(admin, "GET", "/notifications")).filter((n) => n.resourceId === gasket.id);
    expect(low).toHaveLength(1);
    expect(low[0]).toMatchObject({ notificationType: "PART" });
    expect(low[0].message).toContain("Gasket");

    // Still well above the minimum: no notice.
    await made(admin, "PATCH", `/part-quantities/work-order/${order.id}`, [gasket.id, washer.id]);
    expect((await made<any[]>(admin, "GET", "/notifications")).filter((n) => n.resourceId === washer.id)).toHaveLength(0);
  });

  describe.each([
    ["locations", "parentLocation"],
    ["assets", "parentAsset"],
  ] as const)("%s", (path, field) => {
    test("a record cannot become its own ancestor: refused with 406 and a translated message", async () => {
      const a = (await made(admin, "POST", `/${path}`, { name: `${path} A` })).id as number;
      const b = (await made(admin, "POST", `/${path}`, { name: `${path} B`, [field]: ref(a) })).id as number;
      const c = (await made(admin, "POST", `/${path}`, { name: `${path} C`, [field]: ref(b) })).id as number;

      // Assets also need a status on PATCH; locations have none.
      const status = path === "assets" ? { status: "OPERATIONAL" } : {};
      const refused = await admin.request("PATCH", `/${path}/${a}`, { name: `${path} A`, ...status, [field]: ref(c) });
      expect(refused.status).toBe(406);
      expect(refused.body.message).toBe("This parent would create a loop in the hierarchy.");
      expect((await made(admin, "GET", `/${path}/${a}`))[field]).toBeFalsy();

      // A move that does not close a loop still works.
      const moved = await admin.request("PATCH", `/${path}/${c}`, { name: `${path} C`, ...status, [field]: ref(a) });
      expect(moved.status).toBe(200);
    });
  });

  describe("bodies and keys of strangers", () => {
    const post = (path: string, body: string, headers: Record<string, string> = {}) =>
      fetch(`${server.url}/api${path}`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body });

    test("a body is read only once its sender may use the route", async () => {
      expect((await post("/work-orders", "{not json")).status).toBe(401);
      expect((await post("/auth/signup", "{not json")).status).toBe(400);
      expect((await post("/auth/signin-ldap", JSON.stringify({ username: "a\0b", password: "x" }))).status).toBe(400);
      const wide = JSON.stringify({ title: "x".repeat(300 * 1024) });
      expect((await post(`/requests/portal/${crypto.randomUUID()}`, wide)).status).toBe(413);
      expect((await post(`/requests/portal/${crypto.randomUUID()}`, "{}")).status).toBe(404);
    });

    test("one nested deeper than the stack is refused, not a fault", async () => {
      const deep = "[".repeat(120_000) + "]".repeat(120_000);
      expect((await post(`/requests/portal/${crypto.randomUUID()}`, deep)).status).toBe(404);
    });

    test("keys that do not work are looked up a limited number of times", async () => {
      const { client } = await server.signUp("keys");
      const { code } = (await client.post<{ code: string }>("/api-keys", { label: "k" })).body;
      const me = (key: string) => fetch(`${server.url}/api/auth/me`, { headers: { "x-api-key": key } }).then((r) => r.status);
      config.RATE_LIMIT_ENABLED = true;
      try {
        // Keys that work do not count.
        for (let i = 0; i < 5; i++) expect(await me(code)).toBe(200);
        const replies = await Promise.all(Array.from({ length: 320 }, () => me("wrong")));
        expect(replies.filter((s) => s === 401).length).toBeGreaterThanOrEqual(300);
        expect(await me("another")).toBe(429);
        // People signed in at that address are not affected.
        expect((await client.get("/auth/me")).status).toBe(200);
      } finally {
        config.RATE_LIMIT_ENABLED = false;
      }
    });
  });

  test("no reply of the API may be stored, however its address is written", async () => {
    const { client } = await server.signUp("cached");
    for (const path of ["/auth/me", "/../API/auth/me", "/../Api/auth/me"]) {
      const reply = await client.get(path);
      expect(reply.status, path).toBe(200);
      expect(reply.headers.get("cache-control"), path).toBe("no-store");
    }
  });

  describe("anonymous reads", () => {
    test("configuration, health, images and bug-report limits share a generous budget and then refuse", async () => {
      const paths = ["/health-check", "/storage/unsigned", "/api/instance-config", "/api/auth/providers", "/api/bug-reports/limits"];
      expect((await fetch(`${server.url}/health-check`)).status).toBe(200);
      expect((await fetch(`${server.url}/api/instance-config`)).status).toBe(200);

      config.RATE_LIMIT_ENABLED = true;
      try {
        let served = 0;
        let refused = false;
        for (let i = 0; i < 400 && !refused; i++) {
          const status = (await fetch(`${server.url}${paths[i % paths.length]}`)).status;
          if (status === 429) refused = true;
          else served++;
        }
        expect(refused).toBe(true);
        // A busy office behind one address still gets through the page loads of a morning.
        expect(served).toBeGreaterThanOrEqual(250);
        for (const path of paths) expect((await fetch(`${server.url}${path}`)).status, path).toBe(429);
      } finally {
        config.RATE_LIMIT_ENABLED = false;
      }
    });
  });
});
