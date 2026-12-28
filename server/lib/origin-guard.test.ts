import type { Request, Response } from "express";
import { expect, test, vi } from "vitest";
import { createOriginGuard } from "./origin-guard.ts";

// The real config needs a whole environment, which a unit test does not have.
vi.mock("../config.ts", () => ({ config: {} }));

const guard = createOriginGuard(["https://app.example.test/"]);
function passes(origin: string): boolean {
  const req = { method: "POST", protocol: "http", get: (name: string) => (name === "origin" ? origin : "api.example.test") };
  let passed = false;
  try {
    guard(req as unknown as Request, {} as Response, () => (passed = true));
  } catch {
    return false;
  }
  return passed;
}

test("ignores slashes at the end, and only there", () => {
  for (const origin of ["https://app.example.test", "https://app.example.test//", "http://api.example.test/"]) expect(passes(origin), origin).toBe(true);
  for (const origin of ["https://app.example.test/x", "https://other.example.test", "/"]) expect(passes(origin), origin).toBe(false);
});

test("a long run of slashes costs no more than any other header", () => {
  const origin = `${"/".repeat(200_000)}x`;
  const started = performance.now();
  expect(passes(origin)).toBe(false);
  expect(performance.now() - started).toBeLessThan(100);
});
