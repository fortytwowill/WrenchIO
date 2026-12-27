import { afterAll, beforeAll, expect, test } from "vitest";
import { fromDateInput, toDateInput } from "./dates";

// Pin a zone east of UTC so a day shifted by the offset would show up; UTC hides it.
const savedZone = process.env.TZ;
beforeAll(() => {
  process.env.TZ = "Asia/Tokyo";
});
afterAll(() => {
  process.env.TZ = savedZone;
});

test("a picked day or time comes back unchanged in the viewer's zone", () => {
  expect(toDateInput(fromDateInput("2026-03-08"))).toBe("2026-03-08");
  expect(toDateInput("2026-03-08")).toBe("2026-03-08");
  expect(toDateInput(fromDateInput("2026-11-01T23:45"), true)).toBe("2026-11-01T23:45");
  expect(fromDateInput("")).toBe("");
  expect(toDateInput(null)).toBe("");
});

test("a picked day is stored at local noon, so it stays the same day in the stored instant", () => {
  // Tokyo is UTC+9: noon local is 03:00 UTC on the same calendar day.
  expect(fromDateInput("2026-03-08")).toBe("2026-03-08T03:00:00.000Z");
});
