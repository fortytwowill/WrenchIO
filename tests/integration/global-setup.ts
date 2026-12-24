/**
 * Creates the login the integration tests run the server with, once: test files run in parallel
 * and concurrent ALTER ROLE on one role fails. The password is new for every run, because the
 * test cluster may be the development cluster and this login may switch to wrenchio_system.
 */
import { randomBytes } from "node:crypto";
import postgres from "postgres";
import type { TestProject } from "vitest/node";
import { GROUP_ROLES, ensureGroupRoles, provisionLogin } from "../../server/db/roles.ts";

declare module "vitest" {
  export interface ProvidedContext {
    appDbPassword: string;
  }
}

export default async function setup(project: TestProject): Promise<void> {
  const base = process.env.TEST_DATABASE_URL;
  if (!base) return;
  const password = randomBytes(16).toString("hex");
  const loginUrl = new URL(base);
  loginUrl.username = "wrenchio_test_app";
  loginUrl.password = password;
  const owner = postgres(base, { max: 1, onnotice: () => {} });
  try {
    await ensureGroupRoles(owner);
    await provisionLogin(owner, loginUrl.href, GROUP_ROLES);
  } finally {
    await owner.end();
  }
  project.provide("appDbPassword", password);
}
