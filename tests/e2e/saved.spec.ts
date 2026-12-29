/** "Saved" shows on the button itself, not as a toast, then clears after two seconds. */
import { expect, test } from "@playwright/test";

const ORIGIN = "http://localhost:3299";
const EMAIL = "saved-ui@example.test";
const PASSWORD = "Browser-saved-pass-1!";

test.use({ extraHTTPHeaders: { "x-forwarded-for": "192.0.2.91" } });

test("saving a form shows Saved on the button for two seconds", async ({ page, request }) => {
  const made = await request.post("/api/auth/signup", {
    headers: { origin: ORIGIN },
    data: { email: EMAIL, password: PASSWORD, firstName: "Save", lastName: "Button", phone: "5550100", companyName: "Saved Inc", employeesCount: 3, language: "EN" },
  });
  expect(made.status()).toBe(200);

  await page.goto("/sign-in");
  await page.getByLabel(/e-?mail|courriel|correo/i).fill(EMAIL);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL(/work-orders/);

  await page.goto("/settings/account");
  const jobTitle = page.getByLabel(/job title|titre du poste|cargo/i);
  await expect(jobTitle).toBeVisible();
  await jobTitle.fill("Mechanic");

  const save = page.getByRole("button", { name: "Save", exact: true }).first();
  const saved = page.getByRole("button", { name: "Saved", exact: true }).first();
  const savedStatus = page.getByRole("status").filter({ hasText: "Saved" });

  await save.click();

  await expect(saved).toBeVisible();
  await expect(savedStatus).toBeVisible();

  // Wait past the 2s flash window, then confirm it reverted.
  await page.waitForTimeout(2100);
  await expect(save).toBeVisible();
  await expect(savedStatus).toHaveCount(0);
});
