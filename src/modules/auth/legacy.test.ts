import { expect, test } from "vitest";
import { legacyTarget } from "./legacy";

test.each([
  ["/app/work-orders/5", "?commentId=3", "/work-orders/5?commentId=3"],
  ["/app/work-orders", "", "/work-orders"],
  ["/app/requests/9", "", "/requests/9"],
  ["/app/preventive-maintenances/2", "", "/preventive-maintenances/2"],
  ["/app/purchase-orders/4", "", "/purchase-orders/4"],
  ["/app/inventory/parts/7", "", "/parts/7"],
  ["/app/people-teams/people/3", "", "/people"],
  ["/app/subscription/plans", "", "/"],
  ["/app", "", "/"],
  ["/account/register", "?email=a@b.co&role=12", "/sign-up?email=a@b.co&role=12"],
  ["/account/login", "?email=a@b.co", "/sign-in?email=a@b.co"],
  ["/account/recover-password", "", "/recover-password"],
  ["/account/deleted", "", "/sign-in"],
  ["/account/reset-password", "?token=abc", "/reset-password?token=abc"],
  ["/App/work-orders/5", "", "/"],
])("server link %s%s opens %s", (pathname, search, target) => {
  expect(legacyTarget(pathname, search)).toBe(target);
});
