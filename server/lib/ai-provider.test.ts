import { describe, expect, it, vi } from "vitest";
import { endpointProblem } from "./ai-provider.ts";

// The real config needs a whole environment, which a unit test does not have.
vi.mock("../config.ts", () => ({ config: { AI_ALLOW_PRIVATE_ENDPOINTS: false } }));

describe("AI endpoint check (private addresses not allowed)", () => {
  it("accepts public https addresses, with a query kept", () => {
    expect(endpointProblem("https://api.openai.com/v1")).toBeNull();
    expect(endpointProblem("https://example.com/v1?api-version=1")).toBeNull();
  });

  it("refuses plain http, local names, private and loopback addresses", () => {
    for (const value of ["http://api.openai.com/v1", "https://localhost/v1", "https://api.localhost/v1", "https://127.0.0.1/v1", "https://[::1]/v1", "https://10.0.0.5/v1"]) {
      expect(endpointProblem(value)).toBe("ai.endpointNotPublic");
    }
  });

  it("refuses values that are not an http address, or carry credentials", () => {
    for (const value of ["ftp://example.com", "not a url", "https://user:pw@example.com"]) {
      expect(endpointProblem(value)).toBe("ai.endpointInvalid");
    }
  });
});
