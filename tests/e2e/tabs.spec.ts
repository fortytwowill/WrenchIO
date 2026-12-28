/** Two tabs share one session: what happens to it in one reaches the other. */
import { expect, type Page, test } from "@playwright/test";

const ORIGIN = "http://localhost:3299";
const PASSWORD = "Browser-tabs-pass-1!";
// New for each run of this file: a retry starts it again on the same database.
const run = Date.now().toString(36);
const FIRST = `tabs-first-${run}@example.test`;
const SECOND = `tabs-second-${run}@example.test`;

test.beforeAll(async ({ playwright }) => {
  for (const [email, asset] of [[FIRST, "First company press"], [SECOND, "Second company lathe"]] as const) {
    const request = await playwright.request.newContext({ baseURL: ORIGIN, extraHTTPHeaders: { origin: ORIGIN } });
    const person = { email, password: PASSWORD, phone: "5550100", language: "EN", firstName: "Tab", lastName: "Owner", companyName: `${email} Inc`, employeesCount: 3 };
    expect((await request.post("/api/auth/signup", { data: person })).status()).toBe(200);
    expect((await request.post("/api/assets", { data: { name: asset } })).status()).toBe(200);
    await request.dispose();
  }
});

async function signIn(page: Page, email: string) {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page).not.toHaveURL(/sign-in/);
}
/** What the device keeps for opening without signal. */
const stored = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        const open = indexedDB.open("keyval-store");
        open.onsuccess = () => {
          const all = open.result.transaction("keyval").objectStore("keyval").getAll();
          all.onsuccess = () => resolve(JSON.stringify(all.result));
        };
      }),
  );
async function signOut(page: Page) {
  await page.getByRole("button", { name: /menu/i }).last().click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page.getByLabel("Email")).toBeVisible();
}

test("signing out in one tab signs the other out and wipes what it holds", async ({ context }) => {
  const [one, two] = [await context.newPage(), await context.newPage()];
  await signIn(one, FIRST);
  await two.goto("/assets");
  await expect(two.getByText("First company press")).toBeVisible();
  await expect.poll(() => stored(two)).toContain("First company press");

  await signOut(one);
  await expect(two.getByLabel("Email")).toBeVisible();
  await expect(two.getByText("First company press")).toHaveCount(0);
  // Longer than the cache waits before it is written.
  await two.waitForTimeout(2_000);
  expect(await stored(two)).not.toContain("First company press");
});

test("signing in as someone else in one tab moves the other tab to them", async ({ context }) => {
  const [one, two] = [await context.newPage(), await context.newPage()];
  await signIn(one, FIRST);
  await two.goto("/assets");
  await expect(two.getByText("First company press")).toBeVisible();
  await signOut(one);
  await signIn(one, SECOND);
  // Nothing is done in the other tab: it leaves the first person's page by itself.
  await expect(two.getByText("First company press")).toHaveCount(0);
  await two.getByRole("link", { name: "Assets", exact: true }).first().click();
  await expect(two.getByText("Second company lathe")).toBeVisible();
});

test("a page that missed a change of account drops what it kept for the other person", async ({ context }) => {
  const page = await context.newPage();
  await signIn(page, SECOND);
  await page.goto("/assets");
  await expect(page.getByText("Second company lathe")).toBeVisible();
  await expect.poll(() => stored(page)).toContain("Second company lathe");
  await context.request.post("/api/auth/sign-in/email", { headers: { origin: ORIGIN }, data: { email: FIRST, password: PASSWORD } });
  await page.reload();
  await expect(page.getByText("Second company lathe")).toHaveCount(0);
  await page.waitForTimeout(2_000);
  expect(await stored(page)).not.toContain("Second company lathe");
});
