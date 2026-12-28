/** Starts the production server on a fresh database, for the browser tests. Run by Playwright. */
import { randomBytes } from "node:crypto";
import postgres from "postgres";

const base = process.env.TEST_DATABASE_URL;
if (!base) throw new Error("TEST_DATABASE_URL is required for the browser tests");
const admin = postgres(base, { max: 1, onnotice: () => {} });
await admin.unsafe("DROP DATABASE IF EXISTS wrenchio_e2e WITH (FORCE)");
await admin.unsafe("CREATE DATABASE wrenchio_e2e");
await admin.end();
const url = new URL(base);
url.pathname = "/wrenchio_e2e";
const loginUrl = new URL(url);
loginUrl.username = "wrenchio_e2e_app";
loginUrl.password = randomBytes(16).toString("hex");

Object.assign(process.env, {
  NODE_ENV: "production",
  PORT: "3299",
  APP_URL: "http://localhost:3299",
  DATABASE_URL: loginUrl.href,
  MIGRATION_DATABASE_URL: url.href,
  BETTER_AUTH_SECRET: "browser-test-secret-not-used-anywhere-else",
  S3_ENDPOINT: process.env.TEST_S3_ENDPOINT ?? "http://localhost:9010",
  S3_BUCKET: process.env.TEST_S3_BUCKET ?? "wrenchio",
  S3_ACCESS_KEY_ID: process.env.TEST_S3_ACCESS_KEY_ID ?? "wrenchio",
  S3_SECRET_ACCESS_KEY: process.env.TEST_S3_SECRET_ACCESS_KEY ?? "wrenchio-dev-only",
  RATE_LIMIT_ENABLED: "false",
  // Sign-ins stay limited per address: a test file names its own in X-Forwarded-For.
  TRUST_PROXY: "1",
  SUPER_ADMIN_PASSWORD: "Browser-super-admin-1!",
});

// Dynamic imports: the server reads the environment set above when it loads.
const { runMigrations } = await import("../server/db/migrate.ts");
await runMigrations(url.href, { loginUrl: loginUrl.href, provision: true });
await import("../server/index.ts");
