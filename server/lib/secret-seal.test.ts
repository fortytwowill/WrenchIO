import { describe, expect, it, vi } from "vitest";
import { open, seal } from "./secret-seal.ts";

// The real config needs a whole environment, which a unit test does not have.
vi.mock("../config.ts", () => ({ config: { BETTER_AUTH_SECRET: "test-only-secret".repeat(3) } }));

describe("sealed secrets", () => {
  const secret = `whsec_${"ab".repeat(32)}`;

  it("returns what was sealed and stores none of it", () => {
    const stored = seal(secret);
    expect(stored).not.toContain("abab");
    expect(stored.length).toBeLessThanOrEqual(255);
    expect(open(stored)).toBe(secret);
  });

  it("refuses a changed value", () => {
    const stored = seal(secret);
    const changed = stored.slice(0, -2) + (stored.at(-2) === "A" ? "B" : "A") + stored.at(-1);
    expect(() => open(changed)).toThrow();
  });

  it("passes a value saved before sealing through", () => {
    expect(open(secret)).toBe(secret);
  });
});
