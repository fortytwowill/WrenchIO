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
      // Polled: the side menu slides away for a moment after the window narrows.
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), {
          message: `${name} ${scheme} ${width}px`,
        })
        .toBeLessThanOrEqual(1);
      await page.screenshot({ path: info.outputPath(`${name}-${scheme}-${width}.png`), animations: "disabled" });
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

test("an unknown address shows the not-found page", async ({ page }, testInfo) => {
  const heading = page.getByRole("heading", { name: "Page not found" });
  await page.goto("/no-such-page");
  await expect(heading).toBeVisible();
  await looksRight(page, testInfo, "not-found");
  await page.getByRole("link", { name: "Home" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await enter(page, "/no-such-page");
  await expect(heading).toBeVisible();
  await page.getByRole("link", { name: "Home" }).click();
  await expect(page).toHaveURL(/\/work-orders$/);
});

test("an expired session says so, a sign-out does not", async ({ page, context }, testInfo) => {
  const email = await enter(page);
  await expect(page.getByRole("navigation").first()).toBeVisible();
  await context.clearCookies();
  // A page not loaded yet, so a request is certain.
  await page.getByRole("link", { name: "Meters", exact: true }).first().click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByText("Your session expired. Sign in again.")).toBeVisible();
  await looksRight(page, testInfo, "sign-in-expired");
  await page.getByLabel("Email").fill(email);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await page.getByRole("button", { name: /menu/i }).last().click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByText(/session expired/i)).toHaveCount(0);
});

test("a sign-out the server did not get is repeated, and opens nothing meanwhile", async ({ page, context }, testInfo) => {
  await enter(page);
  await expect(page.getByRole("navigation").first()).toBeVisible();
  await context.setOffline(true);
  await page.getByRole("button", { name: /menu/i }).last().click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  const notice = page.getByText("the server could not be told");
  await expect(notice).toBeVisible();
  await looksRight(page, testInfo, "sign-out-pending");

  // The connection is back but the server refuses: coming from the provider's address opens nothing.
  const signOut = "**/api/auth/sign-out";
  await page.route(signOut, (r) => r.fulfill({ status: 503, body: "" }));
  await context.setOffline(false);
  await page.goto("/sign-in?sso=done");
  await expect(notice).toBeVisible();
  await expect(page.getByLabel("Email")).toBeVisible();
  expect((await page.request.get("/api/auth/me")).status()).toBe(200);

  await page.unroute(signOut);
  await page.reload();
  await expect(notice).toHaveCount(0);
  await expect(page.getByLabel("Email")).toBeVisible();
  await expect(page.getByText(/session expired/i)).toHaveCount(0);
  // The page shows before the repeated sign-out is answered.
  await expect.poll(async () => (await page.request.get("/api/auth/me")).status()).toBe(401);
});

test("signing in again while a sign-out is pending keeps the new session", async ({ page }) => {
  const email = await enter(page);
  await expect(page.getByRole("navigation").first()).toBeVisible();
  await page.route("**/api/auth/sign-out", (r) => r.fulfill({ status: 503, body: "" }));
  await page.getByRole("button", { name: /menu/i }).last().click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page.getByText("the server could not be told")).toBeVisible();
  await page.getByLabel("Email").fill(email);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page.getByRole("navigation").first()).toBeVisible();
  await page.unroute("**/api/auth/sign-out");
  await page.reload();
  await expect(page.getByRole("navigation").first()).toBeVisible();
});

test("a server that cannot be reached is named in plain words", async ({ page }, testInfo) => {
  await enter(page);
  await expect(page.getByRole("navigation").first()).toBeVisible();
  await page.route("**/api/**", (r) => r.abort());
  await page.getByRole("link", { name: "Meters", exact: true }).first().click();
  await expect(page.getByText("Can't reach the server").first()).toBeVisible();
  await expect(page.locator("body")).not.toContainText(/Failed to fetch|NetworkError|Load failed/);
  await looksRight(page, testInfo, "unreachable");
});

test("a meter with readings says why it is not deleted", async ({ page }) => {
  await enter(page);
  const make = async (path: string, data: unknown): Promise<number> => {
    const made = await page.request.post(`/api${path}`, { headers: { origin: ORIGIN }, data });
    expect(made.status(), await made.text()).toBe(200);
    return ((await made.json()) as { id: number }).id;
  };
  const asset = await make("/assets", { name: "Press" });
  const meter = await make("/meters", { name: "Run hours", updateFrequency: 7, asset: { id: asset } });
  await make("/readings", { value: 12, meter: { id: meter } });

  await page.goto(`/meters/${meter}`);
  await page.locator("main").getByRole("button", { name: "Delete", exact: true }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText("This meter has readings, so it cannot be deleted.")).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/meters/${meter}$`));
});

test("an asset with history is refused deletion, then archived and brought back", async ({ page }) => {
  await enter(page);
  const post = async (path: string, data: unknown): Promise<{ id: number }> => {
    const made = await page.request.post(`/api${path}`, { headers: { origin: ORIGIN }, data });
    expect(made.status(), await made.text()).toBe(200);
    return (await made.json()) as { id: number };
  };
  await post("/assets", { name: "Press" });
  const asset = await post("/assets", { name: "Old lathe", model: "L-20", serialNumber: "SN-4411" });
  const meter = await post("/meters", { name: "Spindle hours", updateFrequency: 7, asset: { id: asset.id } });
  await post("/readings", { value: 12, meter: { id: meter.id } });

  await page.goto(`/assets/${asset.id}`);
  const main = page.locator("main");
  await main.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText(/cannot be deleted\. Archive it instead\./)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await main.getByRole("button", { name: "Archive", exact: true }).click();
  await expect(main.getByRole("button", { name: "Unarchive" })).toBeVisible();
  await expect(main.getByText("Archived", { exact: true })).toBeVisible();
  // Everything else on the asset is kept.
  await expect(main.getByText("SN-4411")).toBeVisible();

  // Moving inside the app, as people do: a full load right after a change can start from the saved copy.
  const assets = page.getByRole("navigation").getByRole("link", { name: "Assets", exact: true }).first();
  await assets.click();
  await expect(main.getByText("Press", { exact: true })).toBeVisible();
  await expect(main.getByText("Old lathe")).toHaveCount(0);
  await page.getByLabel("Show archived").click();
  await main.getByText("Old lathe").first().click();

  await main.getByRole("button", { name: "Unarchive" }).click();
  await expect(main.getByRole("button", { name: "Archive", exact: true })).toBeVisible();
  await assets.click();
  await expect(main.getByText("Old lathe").first()).toBeVisible();
});

test("a page the role may not open shows the no-access page, and Home leaves it", async ({ page }, testInfo) => {
  await page.route("**/api/auth/me", async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    json.role.viewPermissions = ["REQUESTS"];
    await route.fulfill({ response, json });
  });
  await enter(page, "/work-orders");
  await expect(page.getByRole("heading", { name: "No access" })).toBeVisible();
  await looksRight(page, testInfo, "no-access");
  await page.getByRole("link", { name: "Home" }).click();
  await expect(page).toHaveURL(/\/requests$/);
});

test("the address of a request portal leads to no other part of the API", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => asked.push(new URL(r.url()).pathname));
  await page.goto("/request-portal/x%2F..%2F..%2F..%2Fauth%2Fproviders");
  await expect.poll(() => asked.filter((path) => /request-portals|providers/.test(path))).toEqual([
    "/request-portal/x%2F..%2F..%2F..%2Fauth%2Fproviders",
    "/api/request-portals/public/x%2F..%2F..%2F..%2Fauth%2Fproviders",
  ]);
});

test("a request portal that does not exist differs from one that did not load", async ({ page }, testInfo) => {
  await page.goto("/request-portal/00000000-0000-0000-0000-000000000000");
  await expect(page.getByRole("heading", { name: "This request form is not available." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);
  await looksRight(page, testInfo, "portal-missing");
  await page.route("**/api/request-portals/public/**", (r) => r.abort());
  await page.reload();
  await expect(page.getByRole("heading", { name: "Something went wrong" })).toBeVisible();
  await expect(page.getByText("Can't reach the server")).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
});

test("the maintenance page stands alone, in three languages", async ({ page, request }, testInfo) => {
  const reply = await request.get("/maintenance.html");
  expect(reply.status()).toBe(200);
  const body = await reply.text();
  for (const words of ["Down for maintenance.", "Maintenance en cours.", "En mantenimiento.", "<svg"]) expect(body).toContain(words);
  expect(body).not.toMatch(/<script|<link|<img|url\(|https?:\/\/(?!www\.w3\.org)/);
  await page.goto("/maintenance.html");
  await looksRight(page, testInfo, "maintenance");
});

test("a link from an account e-mail asks before it does anything", async ({ page }, testInfo) => {
  const sent: string[] = [];
  let status = 400;
  await page.route(/\/api\/auth\/(activate-account|delete-account-confirm)$/, (route) => {
    sent.push(`${route.request().method()} ${route.request().postData()}`);
    return route.fulfill({ status, json: status === 200 ? { success: true, email: "ada@example.test" } : { message: "This link is invalid or has expired." } });
  });
  await page.goto("/confirm-account?action=activate&token=abc");
  await expect(page.getByRole("heading", { name: "Confirm your account" })).toBeVisible();
  await looksRight(page, testInfo, "confirm-activate");
  expect(sent).toEqual([]);
  await page.getByRole("button", { name: "Confirm account" }).click();
  await expect(page.getByRole("alert")).toContainText("invalid or has expired");
  status = 200;
  await page.getByRole("button", { name: "Confirm account" }).click();
  await expect(page).toHaveURL(/\/sign-in\?email=/);
  await expect(page.getByLabel("Email")).toHaveValue("ada@example.test");
  expect(sent).toEqual(Array(2).fill('POST {"token":"abc"}'));

  await page.goto("/confirm-account?action=delete&token=def");
  await expect(page.getByRole("heading", { name: "Delete your account?" })).toBeVisible();
  await looksRight(page, testInfo, "confirm-delete");
  expect(sent).toHaveLength(2);
  await page.getByRole("button", { name: "Delete account" }).click();
  await expect(page.getByRole("heading", { name: "Account deleted" })).toBeVisible();

  await page.goto("/confirm-account?action=other&token=def");
  await expect(page.getByRole("alert")).toContainText("invalid or has expired");
});
