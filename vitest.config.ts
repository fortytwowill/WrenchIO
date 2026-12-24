import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globalSetup: ["tests/integration/global-setup.ts"],
    include: ["src/**/*.test.{ts,tsx}", "server/**/*.test.ts", "tests/**/*.test.ts"],
    testTimeout: 30_000,
    hookTimeout: 90_000,
    exclude: ["tests/e2e/**", "node_modules/**"],
  },
});
