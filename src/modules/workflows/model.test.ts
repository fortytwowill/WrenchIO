import { expect, test } from "vitest";
import { complete, fromSaved, toBody, type Draft } from "./model";

const draft = (type: string, value: Draft["value"], second: Draft["second"] = null): Draft => ({ key: 0, type, value, second });

test.each([
  [draft("CATEGORY_IS", 4), "purchaseOrder", { purchaseOrderCondition: "CATEGORY_IS", purchaseOrderCategory: { id: 4 } }],
  [draft("STATUS_IS", "PENDING"), "purchaseOrder", { purchaseOrderCondition: "STATUS_IS", purchaseOrderStatus: "PENDING" }],
  [draft("CREATED_AT_BETWEEN", 0, 17), "workOrder", { workOrderCondition: "CREATED_AT_BETWEEN", createdTimeStart: 0, createdTimeEnd: 17 }],
] as const)("condition %o round-trips", (value, group, body) => {
  expect(toBody(value, group, "Condition")).toEqual(body);
  expect(fromSaved(body, group, "Condition", 0)).toEqual(value);
});

test("a due-date range keeps the chosen days", () => {
  const value = draft("DUE_DATE_BETWEEN", "2026-03-01", "2026-03-31");
  expect(fromSaved(toBody(value, "workOrder", "Condition"), "workOrder", "Condition", 0)).toEqual(value);
});

test("midnight is a value, a missing range end is not", () => {
  expect(complete(draft("CREATED_AT_BETWEEN", 0, 0), "workOrder")).toBe(true);
  expect(complete(draft("CREATED_AT_BETWEEN", 8), "workOrder")).toBe(false);
});
