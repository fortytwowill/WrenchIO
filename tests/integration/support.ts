/**
 * Boots the real server against a throwaway database, one per test file. Needs
 * TEST_DATABASE_URL (any database on a server where this user may CREATE DATABASE) and, for file
 * tests, object storage at TEST_S3_ENDPOINT.
 *
 * Call `startServer()` first and import server modules only after it (they read the environment).
 */
import type { Server } from "node:http";
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { inject } from "vitest";

export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
export const ORIGIN = "http://localhost:5190";
export const PASSWORD = "Integration-pass-1!";

export interface Reply<T = Record<string, unknown>> {
  status: number;
  body: T;
  headers: Headers;
}

export interface Client {
  request: <T = Record<string, unknown>>(method: string, path: string, body?: unknown, headers?: Record<string, string>) => Promise<Reply<T>>;
  get: <T = Record<string, unknown>>(path: string) => Promise<Reply<T>>;
  post: <T = Record<string, unknown>>(path: string, body?: unknown) => Promise<Reply<T>>;
  patch: <T = Record<string, unknown>>(path: string, body?: unknown) => Promise<Reply<T>>;
  del: <T = Record<string, unknown>>(path: string) => Promise<Reply<T>>;
}

export interface TestServer {
  url: string;
  /** A new client with its own cookie jar. Paths are under /api. */
  client: (headers?: Record<string, string>) => Client;
  /** Signs a new company up and returns its administrator, signed in. */
  signUp: (label: string) => Promise<{ client: Client; email: string; user: { id: number; companyId: number; companySettingsId: number } }>;
  /** How many statements in this database are waiting for a lock. Only the owner can see that. */
  lockWaits: () => Promise<number>;
  stop: () => Promise<void>;
}

/**
 * Runs a public sign-up as before single sign-on was turned on: beside it, the server opens no company
 * for a password.
 */
export async function beforeSso<T>(signUp: () => Promise<T>): Promise<T> {
  // Dynamic: the configuration reads the environment startServer() sets.
  const { config } = await import("../../server/config.ts");
  const before = config.OAUTH2_CLIENT_ID;
  config.OAUTH2_CLIENT_ID = undefined;
  try {
    return await signUp();
  } finally {
    config.OAUTH2_CLIENT_ID = before;
  }
}

/** Starts the app. `env` overrides settings for this file. */
export async function startServer(env: Record<string, string> = {}): Promise<TestServer> {
  const admin = postgres(TEST_DATABASE_URL!, { max: 1, onnotice: () => {} });
  const name = `test_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
  await admin.unsafe(`CREATE DATABASE ${name}`);
  const url = new URL(TEST_DATABASE_URL!);
  url.pathname = `/${name}`;

  // The server runs as it does in production: a login that row-level security applies to.
  const loginUrl = new URL(url);
  loginUrl.username = "wrenchio_test_app";
  loginUrl.password = inject("appDbPassword");

  Object.assign(process.env, {
    DATABASE_URL: loginUrl.href,
    MIGRATION_DATABASE_URL: url.href,
    BETTER_AUTH_SECRET: "integration-test-secret-not-used-anywhere-else",
    APP_URL: ORIGIN,
    S3_ENDPOINT: process.env.TEST_S3_ENDPOINT ?? "http://localhost:9010",
    S3_BUCKET: process.env.TEST_S3_BUCKET ?? "wrenchio",
    S3_ACCESS_KEY_ID: process.env.TEST_S3_ACCESS_KEY_ID ?? "wrenchio",
    S3_SECRET_ACCESS_KEY: process.env.TEST_S3_SECRET_ACCESS_KEY ?? "wrenchio-dev-only",
    RATE_LIMIT_ENABLED: "false",
    SMTP_URL: "",
    ...env,
  });

  // Dynamic imports: these modules read the environment set above when they load.
  const { runMigrations } = await import("../../server/db/migrate.ts");
  await runMigrations(url.href, { loginUrl: loginUrl.href, provision: false });
  const [{ initialize }, { createApp }, { sql }, { boss }] = await Promise.all([
    import("../../server/startup.ts"),
    import("../../server/app.ts"),
    import("../../server/db/index.ts"),
    import("../../server/jobs/queue.ts"),
  ]);
  await initialize();
  await boss.start();
  const dir = new URL("../../server/jobs/", import.meta.url).pathname;
  for (const file of new Bun.Glob("*.job.ts").scanSync(dir)) {
    const job = ((await import(/* @vite-ignore */ `../../server/jobs/${file}`)) as { default: { name: string } }).default;
    await boss.createQueue(job.name);
  }
  const app = await createApp();
  const listening = Promise.withResolvers<void>();
  // On the address requests go to: on all of them, another test's server could take the same port there.
  const server: Server = app.listen(0, "127.0.0.1", () => listening.resolve());
  await listening.promise;
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("no port");
  const base = `http://127.0.0.1:${address.port}`;

  const client = (defaults: Record<string, string> = {}): Client => {
    const cookies = new Map<string, string>();
    const request = async <T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Reply<T>> => {
      const isForm = body instanceof FormData;
      const response = await fetch(`${base}/api${path}`, {
        method,
        redirect: "manual",
        headers: {
          origin: ORIGIN,
          cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join("; "),
          ...(body === undefined || isForm ? {} : { "content-type": "application/json" }),
          ...defaults,
          ...headers,
        },
        body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
      });
      for (const cookie of response.headers.getSetCookie()) {
        const [pair] = cookie.split(";");
        const at = pair!.indexOf("=");
        cookies.set(pair!.slice(0, at), pair!.slice(at + 1));
      }
      // A PDF is bytes: decoding it as text would corrupt its compressed streams.
      if ((response.headers.get("content-type") ?? "").startsWith("application/pdf")) {
        return { status: response.status, body: Buffer.from(await response.arrayBuffer()) as T, headers: response.headers };
      }
      const text = await response.text();
      let parsed: unknown = text;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        // Not JSON: keep the text.
      }
      return { status: response.status, body: parsed as T, headers: response.headers };
    };
    return {
      request,
      get: (path) => request("GET", path),
      post: (path, body) => request("POST", path, body ?? {}),
      patch: (path, body) => request("PATCH", path, body ?? {}),
      del: (path) => request("DELETE", path),
    };
  };

  return {
    url: base,
    client,
    lockWaits: async () => (await admin`select 1 from pg_stat_activity where datname = ${name} and wait_event_type = 'Lock'`).length,
    signUp: async (label) => {
      const email = `${label}-${randomUUID().slice(0, 8)}@example.test`;
      const signedIn = client();
      const made = await beforeSso(() =>
        signedIn.post<{ user: { id: number; companyId: number; companySettingsId: number } }>("/auth/signup", {
          email,
          password: PASSWORD,
          firstName: label,
          lastName: "Admin",
          phone: "5550100",
          companyName: `${label} Inc`,
          employeesCount: 3,
          language: "EN",
        }),
      );
      if (made.status !== 200 || !made.body.user) throw new Error(`sign-up failed: ${made.status} ${JSON.stringify(made.body)}`);
      return { client: signedIn, email, user: made.body.user };
    },
    stop: async () => {
      const closed = Promise.withResolvers<void>();
      server.close(() => closed.resolve());
      await closed.promise;
      await boss.stop({ graceful: false });
      await sql.end();
      await admin.unsafe(`DROP DATABASE ${name} WITH (FORCE)`);
      await admin.end();
    },
  };
}
