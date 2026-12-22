/** The automation rules the server accepts, and which value each condition and action takes. */
export const TRIGGERS = [
  "WORK_ORDER_CREATED",
  "WORK_ORDER_CLOSED",
  "WORK_ORDER_ARCHIVED",
  "REQUEST_CREATED",
  "REQUEST_APPROVED",
  "REQUEST_REJECTED",
  "PURCHASE_ORDER_CREATED",
  "PURCHASE_ORDER_UPDATED",
  "TASK_UPDATED",
  "PART_UPDATED",
] as const;
export type Trigger = (typeof TRIGGERS)[number];
export type Family = "workOrder" | "request" | "purchaseOrder" | "task" | "part";

export const family = (trigger: Trigger): Family =>
  trigger.startsWith("WORK_ORDER")
    ? "workOrder"
    : trigger.startsWith("REQUEST")
      ? "request"
      : trigger.startsWith("PURCHASE_ORDER")
        ? "purchaseOrder"
        : trigger === "TASK_UPDATED"
          ? "task"
          : "part";

const COMMON = ["PRIORITY_IS", "ASSET_IS", "LOCATION_IS", "USER_IS", "TEAM_IS", "CATEGORY_IS", "CREATED_AT_BETWEEN", "DUE_DATE_BETWEEN", "DUE_DATE_AFTER"];
const ASSIGN = ["ASSIGN_PRIORITY", "ASSIGN_ASSET", "ASSIGN_LOCATION", "ASSIGN_USER", "ASSIGN_TEAM", "ASSIGN_CATEGORY", "ADD_CHECKLIST"];

export const CONDITIONS: Record<Family, string[]> = {
  workOrder: [...COMMON, "STATUS_IS", "TITLE_CONTAINS"],
  request: [...COMMON, "TITLE_CONTAINS"],
  purchaseOrder: ["VENDOR_IS", "CATEGORY_IS", "STATUS_IS", "DUE_DATE_BETWEEN", "DUE_DATE_AFTER"],
  task: ["NAME_IS", "NAME_CONTAINS", "VALUE_IS", "VALUE_CONTAINS", "NUMBER_VALUE_SUPERIOR", "NUMBER_VALUE_INFERIOR"],
  part: ["PART_IS", "QUANTITY_INFERIOR"],
};

export const ACTIONS: Record<Family, string[]> = {
  workOrder: [...ASSIGN, "SEND_REMINDER_EMAIL"],
  request: [...ASSIGN, "APPROVE", "SEND_REMINDER_EMAIL"],
  purchaseOrder: ["ASSIGN_VENDOR", "ASSIGN_CATEGORY", "APPROVE", "REJECT", "SEND_REMINDER_EMAIL"],
  task: ["CREATE_REQUEST", "CREATE_WORK_ORDER", "SET_ASSET_STATUS"],
  part: ["CREATE_PURCHASE_ORDER"],
};

export type Value = string | number | null;
/** A condition or action being edited. `second` is the end of a range. */
export type Draft = { key: number; type: string; value: Value; second: Value };

export type Kind =
  | { kind: "none" }
  | { kind: "text" | "number" | "date" | "dateRange" | "hourRange"; field: string }
  | { kind: "entity"; field: string; entity: "asset" | "location" | "user" | "team" | "vendor" | "part" | "workOrderCategory" | "purchaseOrderCategory" | "checklist" }
  | { kind: "enum"; field: string; values: readonly string[]; labels: string };

const PRIORITIES = ["NONE", "LOW", "MEDIUM", "HIGH"];

export function kindOf(type: string, group: Family): Kind {
  const category = group === "purchaseOrder" ? "purchaseOrderCategory" : "workOrderCategory";
  switch (type) {
    case "PRIORITY_IS":
    case "ASSIGN_PRIORITY":
      return { kind: "enum", field: "priority", values: PRIORITIES, labels: "priorities" };
    case "ASSET_IS":
    case "ASSIGN_ASSET":
      return { kind: "entity", field: "asset", entity: "asset" };
    case "LOCATION_IS":
    case "ASSIGN_LOCATION":
      return { kind: "entity", field: "location", entity: "location" };
    case "USER_IS":
    case "ASSIGN_USER":
      return { kind: "entity", field: "user", entity: "user" };
    case "TEAM_IS":
    case "ASSIGN_TEAM":
      return { kind: "entity", field: "team", entity: "team" };
    case "VENDOR_IS":
    case "ASSIGN_VENDOR":
      return { kind: "entity", field: "vendor", entity: "vendor" };
    case "PART_IS":
      return { kind: "entity", field: "part", entity: "part" };
    case "CATEGORY_IS":
    case "ASSIGN_CATEGORY":
      return { kind: "entity", field: category, entity: category };
    case "ADD_CHECKLIST":
      return { kind: "entity", field: "checklist", entity: "checklist" };
    case "STATUS_IS":
      return group === "purchaseOrder"
        ? { kind: "enum", field: "purchaseOrderStatus", values: ["PENDING", "APPROVED", "REJECTED"], labels: "approval" }
        : { kind: "enum", field: "workOrderStatus", values: ["OPEN", "IN_PROGRESS", "ON_HOLD", "COMPLETE"], labels: "statuses" };
    case "SET_ASSET_STATUS":
      return { kind: "enum", field: "assetStatus", values: ["OPERATIONAL", "DOWN"], labels: "assetStatuses" };
    case "NAME_IS":
    case "NAME_CONTAINS":
      return { kind: "text", field: "label" };
    case "VALUE_IS":
    case "VALUE_CONTAINS":
    case "TITLE_CONTAINS":
      return { kind: "text", field: "value" };
    case "NUMBER_VALUE_SUPERIOR":
    case "NUMBER_VALUE_INFERIOR":
    case "QUANTITY_INFERIOR":
    case "CREATE_PURCHASE_ORDER":
      return { kind: "number", field: "numberValue" };
    case "DUE_DATE_AFTER":
      return { kind: "date", field: "endDate" };
    case "DUE_DATE_BETWEEN":
      return { kind: "dateRange", field: "startDate" };
    case "CREATED_AT_BETWEEN":
      return { kind: "hourRange", field: "createdTimeStart" };
    default:
      return { kind: "none" };
  }
}

/** The request body for one condition or action. */
export function toBody(draft: Draft, group: Family, suffix: "Condition" | "Action"): Record<string, unknown> {
  const kind = kindOf(draft.type, group);
  const body: Record<string, unknown> = { [`${group}${suffix}`]: draft.type };
  if (kind.kind === "entity") body[kind.field] = { id: draft.value };
  else if (kind.kind === "dateRange") {
    body.startDate = new Date(`${draft.value}T00:00:00`).toISOString();
    body.endDate = new Date(`${draft.second}T23:59:59`).toISOString();
  } else if (kind.kind === "date") body[kind.field] = new Date(`${draft.value}T00:00:00`).toISOString();
  else if (kind.kind === "hourRange") {
    body.createdTimeStart = draft.value;
    body.createdTimeEnd = draft.second;
  } else if (kind.kind !== "none") body[kind.field] = draft.value;
  return body;
}

/** A local calendar day, as a date input takes it. */
const day = (iso: unknown) => (typeof iso === "string" || typeof iso === "number" ? new Date(iso).toLocaleDateString("sv") : null);

/** Reads a saved condition or action back into the editor. */
export function fromSaved(saved: Record<string, unknown>, group: Family, suffix: "Condition" | "Action", key: number): Draft {
  const type = String(saved[`${group}${suffix}`] ?? (suffix === "Condition" ? CONDITIONS : ACTIONS)[group][0]);
  const kind = kindOf(type, group);
  const read = (field: string) => (saved[field] ?? null) as Value;
  if (kind.kind === "none") return { key, type, value: null, second: null };
  if (kind.kind === "entity") return { key, type, value: (saved[kind.field] as { id: number } | null)?.id ?? null, second: null };
  if (kind.kind === "date") return { key, type, value: day(saved[kind.field]), second: null };
  if (kind.kind === "dateRange") return { key, type, value: day(saved.startDate), second: day(saved.endDate) };
  if (kind.kind === "hourRange") return { key, type, value: read("createdTimeStart"), second: read("createdTimeEnd") };
  return { key, type, value: read(kind.field), second: null };
}

export function complete(draft: Draft, group: Family): boolean {
  const { kind } = kindOf(draft.type, group);
  const filled = (v: Value) => v !== null && v !== "";
  if (kind === "none") return true;
  return filled(draft.value) && (!(kind === "dateRange" || kind === "hourRange") || filled(draft.second));
}
