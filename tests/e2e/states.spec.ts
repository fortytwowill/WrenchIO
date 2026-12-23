import { expect, type Page, type TestInfo, test } from "@playwright/test";

const ORIGIN = "http://localhost:3299";
const PASSWORD = "States-pass-12!";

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

/** A new company's administrator, signed in: sign-up sets the cookie, the flag is what the app reads. */
async function enter(page: Page, path = "/work-orders"): Promise<string> {
  const email = `states-${crypto.randomUUID().slice(0, 8)}@example.test`;
  const made = await page.request.post("/api/auth/signup", {
    headers: { origin: ORIGIN },
    data: {
      email,
      password: PASSWORD,
      firstName: "Sam",
      lastName: "States",
      phone: "5550100",
      companyName: "States Inc",
      employeesCount: 3,
      language: "EN",
    },
  });
  expect(made.status()).toBe(200);
  await page.goto("/sign-in");
  await page.evaluate(() => localStorage.setItem("wrenchio-signed-in", "1"));
  await page.goto(path);
  return email;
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

test("a change made offline survives an expired session", async ({ page, context }, testInfo) => {
  const email = await enter(page);
  const made = await page.request.post("/api/work-orders", {
    headers: { origin: ORIGIN },
    data: { title: "Check the belt", priority: "LOW", dueDate: new Date().toISOString() },
  });
  expect(made.ok()).toBe(true);
  const { id } = (await made.json()) as { id: number };
  await page.goto(`/work-orders/${id}`);
  const comment = page.getByLabel("Write a comment");
  await expect(comment).toBeVisible();
  await context.setOffline(true);
  await comment.fill("Belt is worn");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("Saved on this device")).toBeVisible();
  await context.clearCookies();
  await context.setOffline(false);
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByText("1 change(s) saved on this device")).toBeVisible();
  await looksRight(page, testInfo, "sign-in-kept");
  await page.getByLabel("Email").fill(email);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(new RegExp(`/work-orders/${id}$`));
  await expect(page.getByText("Belt is worn")).toHaveCount(1);
});

test("the mark shows before the app starts", async ({ page }) => {
  await page.route("**/static/index-*.js", (r) => r.abort());
  await page.goto("/sign-in");
  await expect(page.locator("#root .boot img")).toBeVisible();
});

for (const [scheme, background] of [
  ["light", "rgb(255, 255, 255)"],
  ["dark", "rgb(36, 36, 36)"],
] as const) {
  test(`the mark stays up while the session is checked (${scheme})`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.route("**/api/auth/me", async (route) => {
      await new Promise((done) => setTimeout(done, 3000));
      await route.continue();
    });
    await enter(page);
    const splash = page.locator('.boot[role="status"]');
    await expect(splash).toBeVisible();
    await expect(splash).toHaveCSS("background-color", background);
    await page.screenshot({ path: testInfo.outputPath(`splash-${scheme}.png`) });
    await expect(page.getByRole("navigation").first()).toBeVisible();
  });
}
