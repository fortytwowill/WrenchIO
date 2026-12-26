/** Company automation rules (Java WorkflowService): when a trigger fires and all conditions hold, do one action. */
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import {
  asset,
  db,
  location,
  partQuantity,
  purchaseOrder,
  request,
  task,
  taskBase,
  type Tx,
  workflow,
  workflowAction,
  workflowCondition,
  workflowSecondaryConditions,
  workOrder,
} from "../db/index.ts";
import { toWall } from "../services/recurrence.ts";
import { approveRequest, asCompanyOwner } from "../services/requests.ts";
import { afterCommit } from "../services/parts.ts";
import { timeZonesOf } from "../services/preventive-maintenances.ts";
import { decidePurchaseOrder, emitPurchaseOrderWebhook, isApproved, lockPurchaseOrder } from "../services/purchase-orders.ts";
import { recordWorkOrderRevision } from "../services/work-order-audit.ts";
import { actorOrNull } from "./context.ts";
import {
  ApprovalStatus,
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
import { reportError, withoutQueryValues } from "./sentry.ts";

type ConditionRow = typeof workflowCondition.$inferSelect;
type ActionRow = typeof workflowAction.$inferSelect;
interface Rule {
  action: ActionRow;
  conditions: ConditionRow[];
}

async function rulesFor(trigger: WFMainCondition, companyId: number, tx: Tx | typeof db): Promise<Rule[]> {
  const found = await tx
    .select({ id: workflow.id, action: workflowAction })
    .from(workflow)
    .innerJoin(workflowAction, eq(workflowAction.id, workflow.actionId))
    .where(and(eq(workflow.companyId, companyId), eq(workflow.mainCondition, WFMainCondition.indexOf(trigger)), eq(workflow.enabled, true)))
    .orderBy(asc(workflow.id));
  if (!found.length) return [];
  const conditions = await tx
    .select({ workflowId: workflowSecondaryConditions.workflowId, condition: workflowCondition })
    .from(workflowSecondaryConditions)
    .innerJoin(workflowCondition, eq(workflowCondition.id, workflowSecondaryConditions.secondaryConditionsId))
    .where(inArray(workflowSecondaryConditions.workflowId, found.map((f) => f.id)));
  return found.map((f) => ({ action: f.action, conditions: conditions.filter((c) => c.workflowId === f.id).map((c) => c.condition) }));
}

/** The fields work orders and requests are matched on. */
interface Matched {
  teamId: number | null;
  priority: number | null;
  assetId: number | null;
  categoryId: number | null;
  locationId: number | null;
  primaryUserId: number | null;
  createdAt: Date;
  dueDate: Date | null;
  status?: number | null;
}

async function withinLocation(id: number, ancestorId: number): Promise<boolean> {
  const rows = await db.execute(sql`
    with recursive up as (
      select id, parent_location_id from ${location} where id = ${id}
      union
      select l.id, l.parent_location_id from ${location} l join up on l.id = up.parent_location_id
    ) select 1 from up where id = ${ancestorId}`);
  return rows.length > 0;
}

/** `kind` is the condition name of a work order or request rule; both enums share these. */
async function matches(kind: WorkOrderCondition | undefined, c: ConditionRow, row: Matched, timeZone: string): Promise<boolean> {
  switch (kind) {
    case "TEAM_IS":
      return row.teamId !== null && row.teamId === c.teamId;
    case "PRIORITY_IS":
      return row.priority !== null && row.priority === c.priority;
    case "ASSET_IS":
      return row.assetId !== null && row.assetId === c.assetId;
    case "CATEGORY_IS":
      return row.categoryId !== null && row.categoryId === c.workOrderCategoryId;
    case "LOCATION_IS":
      return row.locationId !== null && c.locationId !== null && (await withinLocation(row.locationId, c.locationId));
    case "USER_IS":
      return row.primaryUserId !== null && row.primaryUserId === c.userId;
    case "CREATED_AT_BETWEEN": {
      const { hour } = toWall(row.createdAt, timeZone);
      return c.createdTimeStart !== null && c.createdTimeEnd !== null && hour > c.createdTimeStart && hour < c.createdTimeEnd;
    }
    case "DUE_DATE_BETWEEN":
      return row.dueDate !== null && c.startDate !== null && c.endDate !== null && row.dueDate > c.startDate && row.dueDate < c.endDate;
    case "DUE_DATE_AFTER":
      return row.dueDate !== null && c.endDate !== null && row.dueDate > c.endDate;
    case "STATUS_IS":
      return (row.status ?? 0) === c.workOrderStatus;
    default:
      return false;
  }
}

async function allMet(rule: Rule, test: (c: ConditionRow) => boolean | Promise<boolean>): Promise<boolean> {
  for (const condition of rule.conditions) if (!(await test(condition))) return false;
  return true;
}

/** The column a work order or request "assign" action writes. */
function assignment(name: string | undefined, action: ActionRow) {
  switch (name) {
    case "ASSIGN_TEAM":
      return { teamId: action.teamId };
    case "ASSIGN_USER":
      return { primaryUserId: action.userId };
    case "ASSIGN_ASSET":
      return { assetId: action.assetId };
    case "ASSIGN_CATEGORY":
      return { categoryId: action.workOrderCategoryId };
    case "ASSIGN_LOCATION":
      return { locationId: action.locationId };
    case "ASSIGN_PRIORITY":
      return { priority: action.priority };
    default:
      return null;
  }
}

const zoneOf = async (companyId: number) => (await timeZonesOf([companyId])).get(companyId) ?? "UTC";

/**
 * Applies the request rules of a trigger. Returns whether a rule asked for approval; `onApprove`
 * performs it, and a caller that is already approving passes none.
 */
export async function applyRequestWorkflows(
  trigger: WFMainCondition,
  companyId: number,
  requestId: number,
  tx: Tx | typeof db = db,
  onApprove?: () => Promise<unknown>,
): Promise<boolean> {
  const rules = await rulesFor(trigger, companyId, tx);
  if (!rules.length) return false;
  const timeZone = await zoneOf(companyId);
  let approve = false;
  for (const rule of rules) {
    const [row] = await tx.select().from(request).where(and(eq(request.id, requestId), eq(request.companyId, companyId)));
    if (!row) break;
    if (!(await allMet(rule, (c) => matches(RequestCondition[c.requestCondition!] as WorkOrderCondition | undefined, c, row, timeZone)))) continue;
    const name = RequestAction[rule.action.requestAction ?? -1];
    const change = assignment(name, rule.action);
    if (change) await tx.update(request).set(change).where(eq(request.id, requestId));
    if (name === "APPROVE") {
      approve = true;
      await onApprove?.();
    }
  }
  return approve;
}

async function runWorkOrderRules(trigger: WFMainCondition, companyId: number, id: number): Promise<void> {
  const rules = await rulesFor(trigger, companyId, db);
  if (!rules.length) return;
  const timeZone = await zoneOf(companyId);
  for (const rule of rules) {
    const [row] = await db.select().from(workOrder).where(and(eq(workOrder.id, id), eq(workOrder.companyId, companyId)));
    if (!row) return;
    if (!(await allMet(rule, (c) => matches(WorkOrderCondition[c.workOrderCondition!], c, row, timeZone)))) continue;
    const change = assignment(WorkOrderAction[rule.action.workOrderAction ?? -1], rule.action);
    if (!change) continue;
    await db.transaction(async (tx) => {
      const [after] = await tx
        .update(workOrder)
        .set({ ...change, updatedBy: actorOrNull()?.id ?? row.updatedBy })
        .where(eq(workOrder.id, id))
        .returning();
      await recordWorkOrderRevision(row, after!, tx);
    });
  }
}

/**
 * A rule's decision counts like a person's: approval adds the stock once and is final. An order without
 * lines is not approved, since they could not be added afterwards; it waits for a person.
 */
async function decideByRule(id: number, approved: boolean): Promise<void> {
  const effects = await db.transaction(async (tx) => {
    const order = await lockPurchaseOrder(tx, id);
    if (isApproved(order)) return [];
    if (approved && !(await tx.$count(partQuantity, eq(partQuantity.purchaseOrderId, id)))) return [];
    return decidePurchaseOrder(tx, order, approved);
  });
  await afterCommit(effects);
}

async function runPurchaseOrderRules(trigger: WFMainCondition, companyId: number, id: number): Promise<void> {
  for (const rule of await rulesFor(trigger, companyId, db)) {
    const [row] = await db.select().from(purchaseOrder).where(and(eq(purchaseOrder.id, id), eq(purchaseOrder.companyId, companyId)));
    if (!row) return;
    const met = await allMet(rule, (c) => {
      switch (PurchaseOrderCondition[c.purchaseOrderCondition ?? -1]) {
        case "VENDOR_IS":
          return row.vendorId !== null && row.vendorId === c.vendorId;
        case "STATUS_IS":
          return (row.status ?? ApprovalStatus.indexOf("PENDING")) === c.purchaseOrderStatus;
        case "CATEGORY_IS":
          return row.categoryId !== null && row.categoryId === c.purchaseOrderCategoryId;
        case "DUE_DATE_AFTER":
          return row.shippingDueDate !== null && c.endDate !== null && row.shippingDueDate > c.endDate;
        case "DUE_DATE_BETWEEN":
          return row.shippingDueDate !== null && c.startDate !== null && c.endDate !== null && row.shippingDueDate > c.startDate && row.shippingDueDate < c.endDate;
        default:
          return false;
      }
    });
    if (!met) continue;
    const name = PurchaseOrderAction[rule.action.purchaseOrderAction ?? -1];
    if (name === "APPROVE" || name === "REJECT") await decideByRule(id, name === "APPROVE");
    if (name === "ASSIGN_VENDOR" && row.vendorId !== rule.action.vendorId) {
      await db.update(purchaseOrder).set({ vendorId: rule.action.vendorId }).where(eq(purchaseOrder.id, id));
      await emitPurchaseOrderWebhook("PURCHASE_ORDER_CHANGE", id);
    }
  }
}

async function runTaskRules(companyId: number, id: number): Promise<void> {
  for (const rule of await rulesFor("TASK_UPDATED", companyId, db)) {
    const [row] = await db
      .select({ value: task.value, label: taskBase.label, workOrderId: task.workOrderId })
      .from(task)
      .innerJoin(taskBase, eq(taskBase.id, task.taskBaseId))
      .where(and(eq(task.id, id), eq(task.companyId, companyId)));
    if (!row) return;
    const met = await allMet(rule, (c) => {
      const number = row.value === null || row.value.trim() === "" ? Number.NaN : Number(row.value);
      switch (TaskCondition[c.taskCondition ?? -1]) {
        case "NAME_IS":
          return row.label === c.label;
        case "NAME_CONTAINS":
          return c.label !== null && row.label.includes(c.label);
        case "VALUE_IS":
          return row.value !== null && row.value === c.value;
        case "VALUE_CONTAINS":
          return row.value !== null && c.value !== null && row.value.includes(c.value);
        case "NUMBER_VALUE_INFERIOR":
          return c.numberValue !== null && number < c.numberValue;
        case "NUMBER_VALUE_SUPERIOR":
          return c.numberValue !== null && number > c.numberValue;
        default:
          return false;
      }
    });
    // Creating requests or work orders from a task was never implemented in Java.
    if (!met || TaskAction[rule.action.taskAction ?? -1] !== "SET_ASSET_STATUS" || row.workOrderId === null) continue;
    const [order] = await db.select({ assetId: workOrder.assetId }).from(workOrder).where(eq(workOrder.id, row.workOrderId));
    if (order?.assetId) {
      await db.update(asset).set({ status: rule.action.assetStatus }).where(and(eq(asset.id, order.assetId), eq(asset.companyId, companyId)));
    }
  }
}

/**
 * Runs the company's enabled rules for this trigger against the record with this id. Callers have
 * already committed the record, so a failing rule is reported and never fails their request.
 */
export async function runWorkflows(trigger: WFMainCondition, companyId: number, recordId: number): Promise<void> {
  try {
    switch (trigger) {
      case "WORK_ORDER_CREATED":
      case "WORK_ORDER_CLOSED":
      case "WORK_ORDER_ARCHIVED":
        await runWorkOrderRules(trigger, companyId, recordId);
        break;
      case "REQUEST_CREATED":
      case "REQUEST_APPROVED":
      case "REQUEST_REJECTED":
        await applyRequestWorkflows(trigger, companyId, recordId, db, () =>
          asCompanyOwner(companyId, () => approveRequest(recordId, "DOWN", true)),
        );
        break;
      case "PURCHASE_ORDER_CREATED":
      case "PURCHASE_ORDER_UPDATED":
        await runPurchaseOrderRules(trigger, companyId, recordId);
        break;
      case "TASK_UPDATED":
        await runTaskRules(companyId, recordId);
        break;
      case "PART_UPDATED":
        // The only part action ("create purchase order") was never implemented in Java.
        break;
    }
  } catch (error) {
    console.error(`workflows ${trigger} ${recordId}`, withoutQueryValues(error));
    reportError(error);
  }
}
