/** Two tabs share one session: what happens to it in one reaches the other. */
import { expect, type Page, test } from "@playwright/test";

const ORIGIN = "http://localhost:3299";
const PASSWORD = "Browser-tabs-pass-1!";
// New for each run of this file: a retry starts it again on the same database.
const run = Date.now().toString(36);
const FIRST = `tabs-first-${run}@example.test`;
const SECOND = `tabs-second-${run}@example.test`;

// Its own client address: the other files use up the ten sign-ins a minute that one address has.
test.use({ extraHTTPHeaders: { "x-forwarded-for": `192.0.2.${(Date.now() % 254) + 1}` } });

/** The address of a public request form. */
let portal: string;

test.beforeAll(async ({ playwright }) => {
  for (const [email, asset] of [[FIRST, "First company press"], [SECOND, "Second company lathe"]] as const) {
    const request = await playwright.request.newContext({ baseURL: ORIGIN, extraHTTPHeaders: { origin: ORIGIN } });
    const person = { email, password: PASSWORD, phone: "5550100", language: "EN", firstName: "Tab", lastName: "Owner", companyName: `${email} Inc`, employeesCount: 3 };
    expect((await request.post("/api/auth/signup", { data: person })).status()).toBe(200);
    expect((await request.post("/api/assets", { data: { name: asset } })).status()).toBe(200);
    const made = await request.post("/api/request-portals", { data: { title: "Front desk", fields: [] } });
    expect(made.status()).toBe(200);
    portal = ((await made.json()) as { uuid: string }).uuid;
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

test("signing out takes a message with an invitation link away", async ({ page }) => {
  await signIn(page, FIRST);
  const roles = (await (await page.request.get("/api/roles")).json()) as { id: number; code: string }[];
  const invitation = { role: { id: roles.find((r) => r.code === "TECHNICIAN")!.id }, emails: [`guest-${run}@example.test`] };
  expect((await page.request.post("/api/users/invite", { headers: { origin: ORIGIN }, data: invitation })).status()).toBe(200);
  await page.goto("/people");
  await page.getByRole("button", { name: "Send again" }).click();
  const link = page.getByText(/sign-up\?.*token=/);
  await expect(link).toBeVisible();
  await signOut(page);
  await expect(link).toHaveCount(0);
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

test("a public request being written stays when someone signs in or changes account in another tab", async ({ context }) => {
  const [app, visitor, waiting] = [await context.newPage(), await context.newPage(), await context.newPage()];
  const title = visitor.getByRole("textbox", { name: "Title" });
  await visitor.goto(`/request-portal/${portal}`);
  await title.fill("The door sticks");
  await waiting.goto("/sign-in");
  await expect(waiting.getByLabel("Email")).toBeVisible();

  await signIn(app, FIRST);
  // A tab that waits at the sign-in page does go along.
  await expect(waiting).not.toHaveURL(/sign-in/);
  await expect(title).toHaveValue("The door sticks");

  // The same for a request opened while signed in.
  await visitor.reload();
  await title.fill("The window sticks");
  // What the app writes on a change of account.
  await app.evaluate(() => localStorage.setItem("wrenchio-session-change", `replaced ${Math.random()}`));
  await visitor.waitForTimeout(1_000);
  await expect(visitor).toHaveURL(new RegExp(portal));
  await expect(title).toHaveValue("The window sticks");
});
