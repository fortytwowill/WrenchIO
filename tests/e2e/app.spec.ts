/** The app as a person sees it, on a fresh installation. Tests run in order and share one company. */
import { expect, type Page, test } from "@playwright/test";

const EMAIL = "browser@example.test";
const PASSWORD = "Browser-pass-12!";
const PAGES = [
  "/work-orders", "/preventive-maintenances", "/requests", "/requests/portals", "/assets", "/locations",
  "/meters", "/parts", "/part-sets", "/purchase-orders", "/purchase-orders/new", "/vendors", "/customers",
  "/people", "/categories", "/analytics", "/files", "/imports", "/scan", "/notifications", "/settings",
  "/settings/account",
];

/** One record of each kind, so detail pages render with data. Filled by the first test. */
const DETAILS: string[] = [];

async function seed(page: Page) {
  const post = async <T>(path: string, data: unknown): Promise<T> => {
    const made = await page.request.post(`/api${path}`, { headers: { origin: "http://localhost:3299" }, data });
    expect(made.status(), `${path}: ${await made.text()}`).toBe(200);
    return (await made.json()) as T;
  };
  type Made = { id: number };
  const location = await post<Made>("/locations", { name: "Plant A", address: "1 rue A", latitude: 45.5, longitude: -73.5 });
  const asset = await post<Made>("/assets", { name: "Compressor 2", location: { id: location.id }, acquisitionCost: 1200 });
  const meter = await post<Made>("/meters", { name: "Run hours", unit: "h", updateFrequency: 7, asset: { id: asset.id } });
  await post("/readings", { value: 12.5, meter: { id: meter.id } });
  const vendor = await post<Made>("/vendors", { name: "Acme", companyName: "Acme Supply" });
  const customer = await post<Made>("/customers", { name: "Northwind", email: "buyer@northwind.test" });
  const part = await post<Made>("/parts", { name: "Drive belt", cost: 25, quantity: 10, minQuantity: 2, barcode: "BELT-1" });
  const order = await post<Made>("/work-orders", { title: "Inspect guards", priority: "HIGH", dueDate: new Date().toISOString(), asset: { id: asset.id } });
  const request = await post<Made>("/requests", { title: "Door is stuck", priority: "LOW" });
  const maintenance = await post<Made>("/preventive-maintenances", {
    name: "Monthly check",
    title: "Monthly check",
    startsOn: new Date().toISOString(),
    frequency: 1,
    recurrenceType: "MONTHLY",
    recurrenceBasedOn: "SCHEDULED_DATE",
  });
  DETAILS.push(
    `/locations/${location.id}`, `/assets/${asset.id}`, `/meters/${meter.id}`, `/vendors/${vendor.id}`,
    `/customers/${customer.id}`, `/parts/${part.id}`, `/work-orders/${order.id}`, `/requests/${request.id}`,
    `/preventive-maintenances/${maintenance.id}`,
  );
}

/** Everything that should never happen while a page is open. */
function watch(page: Page): string[] {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(`${page.url()}: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(`${page.url()}: ${message.text()}`);
  });
  page.on("response", (response) => {
    if (response.url().includes("/api/") && response.status() >= 500) problems.push(`${response.status()} ${response.url()}`);
  });
  return problems;
}

/** An untranslated key shows as `namespace:key` or `area.key`; a lost value as `{{name}}`. */
const UNTRANSLATED = /\{\{\w+\}\}|\b[a-z][A-Za-z-]+:[a-z][A-Za-z_]+(\.[A-Za-z_]+)*\b/;

async function signIn(page: Page) {
  await page.goto("/sign-in");
  await page.getByLabel(/e-?mail|courriel|correo/i).fill(EMAIL);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL(/work-orders/);
}

test.describe.configure({ mode: "serial" });

test("a new company signs up", async ({ page, request }) => {
  const made = await request.post("/api/auth/signup", {
    headers: { origin: "http://localhost:3299" },
    data: { email: EMAIL, password: PASSWORD, firstName: "Bea", lastName: "Browser", phone: "5550100", companyName: "Browser Inc", employeesCount: 3, language: "EN" },
  });
  expect(made.status()).toBe(200);
  await signIn(page);
  await expect(page.getByRole("navigation").first()).toBeVisible();
  await seed(page);
});

for (const locale of ["en-CA", "fr-CA", "es-419"]) {
  test(`every page renders in ${locale}, wide and narrow`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.addInitScript((value) => localStorage.setItem("wrenchio-language", value), locale);
    const problems = watch(page);
    await signIn(page);
    for (const width of [1280, 320]) {
      await page.setViewportSize({ width, height: 800 });
      for (const path of [...PAGES, ...DETAILS]) {
        await page.goto(path);
        await expect(page.locator("main")).toBeVisible();
        await page.waitForLoadState("networkidle");
        const text = await page.locator("body").innerText();
        const leak = UNTRANSLATED.exec(text);
        if (leak) problems.push(`${locale} ${path}: untranslated "${leak[0]}"`);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        if (overflow > 1) problems.push(`${locale} ${path} at ${width}px: ${overflow}px wider than the screen`);
        await expect(page.getByRole("button", { name: /report a bug|signaler un bogue|reportar un error/i })).toBeVisible();
      }
    }
    expect(await page.evaluate(() => document.documentElement.lang)).toBe(locale);
    expect(problems).toEqual([]);
  });
}

test("theme and language are remembered", async ({ page }) => {
  await signIn(page);
  const scheme = () => page.evaluate(() => document.documentElement.getAttribute("data-mantine-color-scheme"));
  await page.getByTestId("theme-toggle").getByTitle("Dark").click();
  await expect.poll(scheme).toBe("dark");
  await page.getByTestId("language-select").selectOption("fr-CA");
  await page.reload();
  await expect.poll(scheme).toBe("dark");
  await expect(page.locator("html")).toHaveAttribute("lang", "fr-CA");
});

test("a work order goes from creation to done", async ({ page }) => {
  const problems = watch(page);
  await signIn(page);
  await page.getByRole("button", { name: /new work order|create|add/i }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/title/i).fill("Replace the drive belt");
  await dialog.getByRole("button", { name: /create|save/i }).last().click();
  await expect(page.getByText("Replace the drive belt").first()).toBeVisible();
  expect(problems).toEqual([]);
});

test("a saved view puts the list back the way it was saved", async ({ page }) => {
  const problems = watch(page);
  await signIn(page);
  await page.goto("/work-orders?view=board&q=belt");
  await page.getByRole("button", { name: "Saved views" }).click();
  await page.getByRole("dialog").getByRole("textbox", { name: "Name" }).fill("Belts on the board");
  await page.getByRole("button", { name: "Save current view" }).click();
  await expect(page.getByRole("dialog").getByRole("button", { name: "Belts on the board" })).toBeVisible();

  await page.goto("/work-orders");
  await expect(page).not.toHaveURL(/view=board/);
  await page.getByRole("button", { name: "Saved views" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Belts on the board" }).click();
  await expect(page).toHaveURL(/view=board/);
  await expect(page).toHaveURL(/q=belt/);
  expect(problems).toEqual([]);
});

test("a bug report with a screenshot is sent, signed in and signed out", async ({ page }) => {
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpkAAAADklEQVQI12P4//8/AwAI/AL+XJ/LrgAAAABJRU5ErkJggg==", "base64");
  const send = async (title: string) => {
    await page.getByRole("button", { name: "Report a bug" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Title").fill(title);
    await dialog.getByLabel("What happened?").fill("The button did nothing.");
    await dialog.locator('input[type="file"]').setInputFiles({ name: "shot.png", mimeType: "image/png", buffer: png });
    await expect(dialog.getByRole("img", { name: "Preview of shot.png" })).toBeVisible();
    await dialog.getByRole("button", { name: "Remove shot.png" }).click();
    await expect(dialog.getByRole("img", { name: "Preview of shot.png" })).toHaveCount(0);
    await dialog.locator('input[type="file"]').setInputFiles({ name: "shot.png", mimeType: "image/png", buffer: png });
    await dialog.getByRole("button", { name: "Send report" }).click();
    await expect(page.getByText(/Your report was sent/).first()).toBeVisible();
  };
  await page.goto("/sign-in");
  await send("Signed-out report");
  await signIn(page);
  await send("Signed-in report");
});
