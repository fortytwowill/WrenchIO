import { expect, test } from "vitest";
import { fromDateInput, toDateInput } from "./CustomFields";

test("a picked day or time comes back unchanged in the viewer's zone", () => {
  expect(toDateInput(fromDateInput("2026-03-08"))).toBe("2026-03-08");
  expect(toDateInput("2026-03-08")).toBe("2026-03-08");
  expect(toDateInput(fromDateInput("2026-11-01T23:45"), true)).toBe("2026-11-01T23:45");
  expect(fromDateInput("")).toBe("");
  expect(toDateInput(null)).toBe("");
});
