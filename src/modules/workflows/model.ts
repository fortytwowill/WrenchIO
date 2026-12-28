// The editor's view of automation rules. What the server runs is listed in server/lib/workflow-catalogue.ts.
import { ApprovalStatus, AssetStatus, Priority, StatusStatus, type WFMainCondition } from "../../../server/lib/enums";
import {
  WORKFLOW_ACTIONS,
  WORKFLOW_CONDITIONS,
  WORKFLOW_TRIGGERS,
  type WorkflowFamily,
} from "../../../server/lib/workflow-catalogue";
import { dayEnd, dayStart, toDateInput } from "../../lib/dates";

export const TRIGGERS: readonly WFMainCondition[] = Object.values(WORKFLOW_TRIGGERS).flat();

/** "part" rules come only from the old app: they load and can be changed, but never run. */
export type Family = WorkflowFamily | "part";

export const family = (trigger: WFMainCondition): Family =>
  (Object.keys(WORKFLOW_TRIGGERS) as WorkflowFamily[]).find((f) =>
    (WORKFLOW_TRIGGERS[f] as readonly WFMainCondition[]).includes(trigger),
  ) ?? "part";

export const CONDITIONS: Record<Family, readonly string[]> = { ...WORKFLOW_CONDITIONS, part: [] };
export const ACTIONS: Record<Family, readonly string[]> = { ...WORKFLOW_ACTIONS, part: [] };

export type Value = string | number | null;
/** A condition or action being edited. `second` is the end of a range. */
export type Draft = { key: number; type: string; value: Value; second: Value };

export type Kind =
  | { kind: "none" }
  | { kind: "text" | "number" | "date" | "dateRange" | "hourRange"; field: string }
  | { kind: "entity"; field: string; entity: "asset" | "location" | "user" | "team" | "vendor" | "workOrderCategory" | "purchaseOrderCategory" }
  | { kind: "enum"; field: string; values: readonly string[]; labels: string };

export function kindOf(type: string, group: Family): Kind {
  const category = group === "purchaseOrder" ? "purchaseOrderCategory" : "workOrderCategory";
  switch (type) {
    case "PRIORITY_IS":
    case "ASSIGN_PRIORITY":
      return { kind: "enum", field: "priority", values: Priority, labels: "common:priorities" };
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
    case "CATEGORY_IS":
    case "ASSIGN_CATEGORY":
      return { kind: "entity", field: category, entity: category };
    case "STATUS_IS":
      return group === "purchaseOrder"
        ? { kind: "enum", field: "purchaseOrderStatus", values: ApprovalStatus, labels: "approval" }
        : { kind: "enum", field: "workOrderStatus", values: StatusStatus, labels: "common:statuses" };
    case "APPROVE":
      // The asset's status once the request is approved.
      return group === "request"
        ? { kind: "enum", field: "assetStatus", values: AssetStatus, labels: "common:assetStatuses" }
        : { kind: "none" };
    case "SET_ASSET_STATUS":
      return { kind: "enum", field: "assetStatus", values: AssetStatus, labels: "common:assetStatuses" };
    case "NAME_IS":
    case "NAME_CONTAINS":
      return { kind: "text", field: "label" };
    case "VALUE_IS":
    case "VALUE_CONTAINS":
      return { kind: "text", field: "value" };
    case "NUMBER_VALUE_SUPERIOR":
    case "NUMBER_VALUE_INFERIOR":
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
    body.startDate = dayStart(String(draft.value));
    body.endDate = dayEnd(String(draft.second));
  } else if (kind.kind === "date") body[kind.field] = dayStart(String(draft.value));
  else if (kind.kind === "hourRange") {
    body.createdTimeStart = draft.value;
    body.createdTimeEnd = draft.second;
  } else if (kind.kind !== "none") body[kind.field] = draft.value;
  return body;
}

/** The viewer's calendar day of a stored instant. */
const day = (iso: unknown) => (typeof iso === "string" ? toDateInput(iso) : null);

/** Reads a saved condition or action back into the editor. */
export function fromSaved(saved: Record<string, unknown>, group: Family, suffix: "Condition" | "Action", key: number): Draft {
  const type = String(saved[`${group}${suffix}`] ?? (suffix === "Condition" ? CONDITIONS : ACTIONS)[group][0] ?? "");
  const kind = kindOf(type, group);
  const read = (field: string) => (saved[field] ?? null) as Value;
  if (kind.kind === "none") return { key, type, value: null, second: null };
  if (kind.kind === "entity") return { key, type, value: (saved[kind.field] as { id: number } | null)?.id ?? null, second: null };
  if (kind.kind === "date") return { key, type, value: day(saved[kind.field]), second: null };
  if (kind.kind === "dateRange") return { key, type, value: day(saved.startDate), second: day(saved.endDate) };
  if (kind.kind === "hourRange") return { key, type, value: read("createdTimeStart"), second: read("createdTimeEnd") };
  // A rule saved before this could be chosen sets the asset down.
  if (type === "APPROVE") return { key, type, value: read(kind.field) ?? "DOWN", second: null };
  return { key, type, value: read(kind.field), second: null };
}

export function complete(draft: Draft, group: Family): boolean {
  const { kind } = kindOf(draft.type, group);
  const filled = (v: Value) => v !== null && v !== "";
  if (kind === "none") return true;
  return filled(draft.value) && (!(kind === "dateRange" || kind === "hourRange") || filled(draft.second));
}
