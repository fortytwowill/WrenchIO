export const EVENTS = [
  "NEW_WORK_ORDER",
  "WORK_ORDER_CHANGE",
  "WORK_ORDER_STATUS_CHANGE",
  "WORK_ORDER_OVERDUE",
  "WORK_ORDER_DELETE",
  "NEW_COMMENT_ON_WORK_ORDER",
  "NEW_CATEGORY_ON_WORK_ORDER",
  "NEW_REQUEST",
  "WORK_REQUEST_STATUS_CHANGE",
  "NEW_ASSET",
  "ASSET_STATUS_CHANGE",
  "NEW_LOCATION",
  "NEW_PART",
  "PART_CHANGE",
  "PART_QUANTITY_CHANGED",
  "PART_DELETE",
  "NEW_PURCHASE_ORDER",
  "PURCHASE_ORDER_CHANGE",
  "PURCHASE_ORDER_STATUS_CHANGE",
  "NEW_VENDOR",
  "METER_TRIGGER_STATUS_CHANGE",
] as const;
export type WebhookEvent = (typeof EVENTS)[number];

export const ASSET_STATUSES = [
  "OPERATIONAL",
  "DOWN",
  "MODERNIZATION",
  "STANDBY",
  "INSPECTION_SCHEDULED",
  "COMMISSIONING",
  "EMERGENCY_SHUTDOWN",
] as const;
export const WORK_ORDER_STATUSES = ["OPEN", "IN_PROGRESS", "ON_HOLD", "COMPLETE"] as const;
export const WO_FIELDS = [
  "TITLE",
  "DESCRIPTION",
  "PRIORITY",
  "CATEGORY",
  "DUE_DATE",
  "ESTIMATED_DURATION",
  "ASSET",
  "LOCATION",
  "ASSIGNEES",
  "TEAM",
  "CUSTOMERS",
  "PARTS",
] as const;
export const PART_FIELDS = [
  "NAME",
  "DESCRIPTION",
  "CATEGORY",
  "COST",
  "QUANTITY",
  "MIN_QUANTITY",
  "UNIT",
  "BARCODE",
  "AREA",
  "ADDITIONAL_INFOS",
  "NON_STOCK",
  "ASSIGNED_TO",
  "TEAMS",
  "ASSETS",
  "CUSTOMERS",
  "VENDORS",
  "MULTI_PARTS",
] as const;

export type Webhook = {
  id: number;
  url: string;
  event: WebhookEvent;
  /** Masked, except in the reply that creates the webhook. */
  secret: string;
  assetStatuses: string[];
  workOrderStatuses: string[];
  workOrderCategories: { id: number; name: string }[];
  woFields: string[];
  partFields: string[];
  approved: boolean | null;
  serialize: boolean;
  lastTriggeredAt: string | null;
};
