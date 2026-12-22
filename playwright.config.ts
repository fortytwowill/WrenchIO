import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  reporter: process.env.CI ? "github" : "list",
  use: { baseURL: "http://localhost:3299", trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "bun run build && bun scripts/e2e-server.ts",
    url: "http://localhost:3299/health-check",
    timeout: 120_000,
    reuseExistingServer: false,
  },
});
