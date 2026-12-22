/** Who may view or work on a task: the rule of the work order or preventive maintenance it hangs on. */
import { preventiveMaintenance, task } from "../db/index.ts";
import { actor } from "../lib/context.ts";
import { forbidden } from "../lib/errors.ts";
import { can } from "../lib/permissions.ts";
import { findOwned } from "../lib/tenant.ts";
import { workers } from "./planning-base.ts";
import { assignedByPm, canViewPm, type PmRow } from "./preventive-maintenances.ts";
import type { TaskRow } from "./tasks.ts";
import { canEditWorkOrder, canViewWorkOrder, findWorkOrder } from "./work-order-access.ts";

export async function canEditPm(row: PmRow): Promise<boolean> {
  const me = actor().id;
  if (can("editOther", "PREVENTIVE_MAINTENANCES") || row.createdBy === me) return true;
  const assigned = (await assignedByPm([row.id])).get(row.id) ?? [];
  return (await workers(row, assigned)).includes(me);
}

/** A task follows the access rules of the record it hangs on. */
export async function canAccess(row: TaskRow, mode: "view" | "edit"): Promise<boolean> {
  if (row.workOrderId) {
    const wo = await findWorkOrder(row.workOrderId);
    return mode === "view" ? canViewWorkOrder(wo) : canEditWorkOrder(wo);
  }
  const pm = await findOwned(preventiveMaintenance, row.preventiveMaintenanceId!);
  return mode === "view" ? canViewPm(pm) : canEditPm(pm);
}

export async function accessibleTask(id: number, mode: "view" | "edit"): Promise<TaskRow> {
  const row = await findOwned(task, id);
  if (!(await canAccess(row, mode))) throw forbidden();
  return row;
}
