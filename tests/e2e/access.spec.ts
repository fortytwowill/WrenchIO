/** Forms and dialogs whose content depends on what a person's role may see. One company, its own people. */
import { type APIRequestContext, type Browser, expect, type Page, test } from "@playwright/test";

const ORIGIN = "http://localhost:3299";
const PASSWORD = "Browser-access-pass-1!";
const ADMIN = "access-admin@example.test";
const REQUESTER = "access-requester@example.test";
const TECHNICIAN = "access-technician@example.test";

/** Kept from sign-up: signing in again would use up the attempts the other tests need from this address. */
const sessions = new Map<string, Awaited<ReturnType<APIRequestContext["storageState"]>>>();

async function post<T>(request: APIRequestContext, path: string, data: unknown): Promise<T> {
  const reply = await request.post(`/api${path}`, { headers: { origin: ORIGIN }, data });
  expect(reply.status(), `${path}: ${await reply.text()}`).toBe(200);
  return (await reply.json()) as T;
}

/** A page of its own for this person, and every request the server refused it. */
async function open(browser: Browser, email: string): Promise<{ page: Page; refused: string[] }> {
  const page = await (await browser.newContext({ baseURL: ORIGIN, locale: "en-CA", storageState: sessions.get(email) })).newPage();
  await page.addInitScript(() => localStorage.setItem("wrenchio-signed-in", "1"));
  const refused: string[] = [];
  page.on("response", (r) => {
    if (r.url().includes("/mini") && r.status() >= 400) refused.push(`${r.status()} ${r.url()}`);
  });
  return { page, refused };
}

async function choose(page: Page, label: string, option: string) {
  await page.getByRole("dialog").getByRole("combobox", { name: label }).or(page.getByRole("dialog").getByLabel(label, { exact: true })).first().click();
  await page.getByRole("option", { name: option }).click();
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ playwright }) => {
  const admin = await playwright.request.newContext({ baseURL: ORIGIN });
  const person = { password: PASSWORD, phone: "5550100", language: "EN" };
  await post(admin, "/auth/signup", { ...person, email: ADMIN, firstName: "Ada", lastName: "Access", companyName: "Access Inc", employeesCount: 3 });
  const roles = (await (await admin.get("/api/roles")).json()) as { id: number; code: string }[];
  for (const [email, code] of [[REQUESTER, "REQUESTER"], [TECHNICIAN, "TECHNICIAN"]] as const) {
    const role = { id: roles.find((r) => r.code === code)!.id };
    const { links } = await post<{ links: { url: string }[] }>(admin, "/users/invite", { role, emails: [email] });
    const invitationToken = new URL(links[0]!.url).searchParams.get("token");
    const joining = await playwright.request.newContext({ baseURL: ORIGIN });
    await post(joining, "/auth/signup", { ...person, email, firstName: code, lastName: "Member", role, invitationToken });
    sessions.set(email, await joining.storageState());
    await joining.dispose();
  }
  await post(admin, "/assets", { name: "Boiler 7" });
  await post(admin, "/locations", { name: "Basement" });
  await post(admin, "/parts", { name: "Gasket", cost: 2, quantity: 10 });
  await post(admin, "/custom-fields", { label: "Account code", fieldType: "SHORT_TEXT", entityType: "PURCHASE_REQUEST" });
  sessions.set(ADMIN, await admin.storageState());
  await admin.dispose();
});

test("a requester files a request for an asset and a location", async ({ browser }) => {
  const { page, refused } = await open(browser, REQUESTER);
  await page.goto("/requests");
  await page.getByRole("button", { name: /new request/i }).first().click();
  await page.getByRole("dialog").getByLabel("Title").fill("Boiler is cold");
  await choose(page, "Asset", "Boiler 7");
  await choose(page, "Location", "Basement");
  await page.getByRole("dialog").getByRole("button", { name: /save|create/i }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByText("Boiler is cold").first().click();
  await expect(page.getByText("Boiler 7").first()).toBeVisible();
  expect(refused).toEqual([]);
});

test("a technician creates a work order for an asset and adds a part", async ({ browser }) => {
  const { page, refused } = await open(browser, TECHNICIAN);
  await page.goto("/work-orders?new=1");
  await page.getByRole("dialog").getByLabel("Title").fill("Replace the gasket");
  await choose(page, "Asset", "Boiler 7");
  await page.getByRole("dialog").getByRole("button", { name: /save|create/i }).last().click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByText("Replace the gasket").first().click();
  await page.waitForURL(/work-orders\/\d+/);
  await page.getByPlaceholder(/add a part/i).click();
  await page.getByRole("option", { name: "Gasket" }).click();
  await expect(page.getByLabel(/quantity/i)).toHaveValue("1");
  expect(refused).toEqual([]);
});

test("an administrator sees a webhook's secret once", async ({ browser }) => {
  const { page } = await open(browser, ADMIN);
  await page.goto("/settings");
  await page.getByRole("tab", { name: "Webhooks" }).click();
  await page.getByRole("button", { name: "New webhook" }).click();
  await page.getByLabel("Address (URL)").fill("http://93.184.216.34/hook");
  await page.getByRole("dialog").getByRole("button", { name: /save|create/i }).click();
  const secret = page.getByLabel("Your signing secret").getByRole("textbox").or(page.getByRole("textbox", { name: "Your signing secret" })).first();
  await expect(secret).toHaveValue(/^whsec_[0-9a-f]{64}$/);
  const shown = await secret.inputValue();
  await page.keyboard.press("Escape");
  await expect(page.getByText(`Signing secret: ••••${shown.slice(-4)}`)).toBeVisible();
  await page.reload();
  await expect(page.locator("body")).not.toContainText(shown);
});

test("an administrator orders parts, approves the order and can no longer change its lines", async ({ browser }) => {
  const { page } = await open(browser, ADMIN);
  await page.goto("/purchase-orders/new");
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Gaskets");
  await page.getByLabel("Part", { exact: true }).first().click();
  await page.getByRole("option", { name: "Gasket" }).click();
  await page.locator('main form button[type="submit"]').click();
  await page.waitForURL(/purchase-orders\/\d+$/);
  await expect(page.getByRole("link", { name: "Gasket", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(0);
  await page.getByRole("link", { name: "Edit" }).click();
  await expect(page.getByRole("textbox", { name: "Name", exact: true })).toHaveValue("Gaskets");
  await expect(page.getByLabel("Part", { exact: true })).toHaveCount(0);
});

test("an administrator fills a purchase order's custom field and sees it on the order", async ({ browser }) => {
  const { page } = await open(browser, ADMIN);
  await page.goto("/purchase-orders/new");
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Coded order");
  await page.getByRole("textbox", { name: "Account code", exact: true }).fill("4100");
  await page.getByLabel("Part", { exact: true }).first().click();
  await page.getByRole("option", { name: "Gasket" }).click();
  await page.locator('main form button[type="submit"]').click();
  await page.waitForURL(/purchase-orders\/\d+$/);
  await expect(page.getByText("4100")).toBeVisible();
});

test("an administrator downloads a purchase order as a PDF named after it", async ({ browser }) => {
  const { page } = await open(browser, ADMIN);
  const order = await post<{ id: number }>(page.request, "/purchase-orders", { name: "To print" });
  await page.goto(`/purchase-orders/${order.id}`);
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download PDF" }).click()]);
  expect(download.suggestedFilename()).toBe(`purchase-order-${order.id}.pdf`);
});

test("an administrator links a purchase order to a work order and sees it from the work order", async ({ browser }) => {
  const { page } = await open(browser, ADMIN);
  const order = await post<{ id: number }>(page.request, "/purchase-orders", { name: "For the swap" });
  const job = await post<{ id: number }>(page.request, "/work-orders", { title: "Swap job" });
  await page.goto(`/purchase-orders/${order.id}`);
  await page.getByRole("button", { name: "Link", exact: true }).click();
  await choose(page, "Linked work orders", "Swap job");
  await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("link", { name: "Swap job", exact: true })).toBeVisible();
  await page.goto(`/work-orders/${job.id}`);
  await expect(page.getByRole("link", { name: "For the swap", exact: true })).toBeVisible();
});
