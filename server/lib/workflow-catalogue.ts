/**
 * The automation rules the server runs, by the kind of record they watch. The API accepts these and the
 * web editor offers them. The enums hold more: stored rows from the old app may name rules that never run.
 */
import type {
  PurchaseOrderAction,
  PurchaseOrderCondition,
  RequestAction,
  RequestCondition,
  TaskAction,
  TaskCondition,
  WFMainCondition,
  WorkOrderAction,
  WorkOrderCondition,
} from "./enums.ts";

export const WORKFLOW_FAMILIES = ["workOrder", "request", "purchaseOrder", "task"] as const;
export type WorkflowFamily = (typeof WORKFLOW_FAMILIES)[number];

const COMMON_CONDITIONS = [
  "PRIORITY_IS",
  "ASSET_IS",
  "LOCATION_IS",
  "USER_IS",
  "TEAM_IS",
  "CATEGORY_IS",
  "CREATED_AT_BETWEEN",
  "DUE_DATE_BETWEEN",
  "DUE_DATE_AFTER",
] as const;
const ASSIGNMENTS = [
  "ASSIGN_PRIORITY",
  "ASSIGN_ASSET",
  "ASSIGN_LOCATION",
  "ASSIGN_USER",
  "ASSIGN_TEAM",
  "ASSIGN_CATEGORY",
] as const;

export const WORKFLOW_TRIGGERS = {
  workOrder: ["WORK_ORDER_CREATED", "WORK_ORDER_CLOSED", "WORK_ORDER_ARCHIVED"],
  request: ["REQUEST_CREATED", "REQUEST_APPROVED", "REQUEST_REJECTED"],
  purchaseOrder: ["PURCHASE_ORDER_CREATED", "PURCHASE_ORDER_UPDATED"],
  task: ["TASK_UPDATED"],
} as const satisfies Record<WorkflowFamily, readonly WFMainCondition[]>;

export const WORKFLOW_CONDITIONS = {
  workOrder: [...COMMON_CONDITIONS, "STATUS_IS"],
  request: COMMON_CONDITIONS,
  purchaseOrder: ["VENDOR_IS", "CATEGORY_IS", "STATUS_IS", "DUE_DATE_BETWEEN", "DUE_DATE_AFTER"],
  task: ["NAME_IS", "NAME_CONTAINS", "VALUE_IS", "VALUE_CONTAINS", "NUMBER_VALUE_SUPERIOR", "NUMBER_VALUE_INFERIOR"],
} as const satisfies {
  workOrder: readonly WorkOrderCondition[];
  request: readonly RequestCondition[];
  purchaseOrder: readonly PurchaseOrderCondition[];
  task: readonly TaskCondition[];
};

export const WORKFLOW_ACTIONS = {
  workOrder: ASSIGNMENTS,
  request: [...ASSIGNMENTS, "APPROVE"],
  purchaseOrder: ["ASSIGN_VENDOR", "APPROVE", "REJECT"],
  task: ["SET_ASSET_STATUS"],
} as const satisfies {
  workOrder: readonly WorkOrderAction[];
  request: readonly RequestAction[];
  purchaseOrder: readonly PurchaseOrderAction[];
  task: readonly TaskAction[];
};
