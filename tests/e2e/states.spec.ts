import { expect, type Page, type TestInfo, test } from "@playwright/test";

// page.route cannot see a request that the service worker answers.
test.use({ serviceWorkers: "block" });

/** The screen in light and dark, phone and desktop: never wider than the phone, and a picture of each to look at. */
async function looksRight(page: Page, info: TestInfo, name: string) {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const width of [320, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `${name} ${scheme} ${width}px`).toBeLessThanOrEqual(1);
      await page.screenshot({ path: info.outputPath(`${name}-${scheme}-${width}.png`) });
    }
  }
}

test("a file a newer release removed answers 404", async ({ request }) => {
  expect((await request.get("/static/removed-by-a-release.js")).status()).toBe(404);
});

test("an old tab reloads once, then shows the crash screen", async ({ page }, testInfo) => {
  await page.goto("/sign-in");
  await page.route("**/static/BugReportDialog-*.js", (r) => r.fulfill({ status: 404, body: "" }));
  const reloaded = page.waitForEvent("load");
  await page.getByRole("button", { name: "Report a bug" }).click();
  await reloaded;
  await page.getByRole("button", { name: "Report a bug" }).click();
  await expect(page.getByRole("button", { name: "Reload" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Home" })).toBeVisible();
  await expect(page.locator("body")).not.toContainText(/dynamically imported|Failed to fetch|Unexpected Application Error/i);
  await looksRight(page, testInfo, "crash");
});
