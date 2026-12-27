import { Router } from "express";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { requireClient } from "../auth/require-actor.ts";
import { db, preventiveMaintenance, task, taskBase, taskOption } from "../db/index.ts";
import { updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { enumName, TaskType } from "../lib/enums.ts";
import { conflict, forbidden, HttpError, notFound } from "../lib/errors.ts";
import { body, intParam, ok, patchBody } from "../lib/http.ts";
import { findOwned } from "../lib/tenant.ts";
import { runWorkflows } from "../services/workflows.ts";
import { canViewPm } from "../services/preventive-maintenances.ts";
import { cleanText } from "../services/sanitize.ts";
import { assertTaskBaseRefs, replaceTasks, type TaskBaseInput, taskBaseInput, type TaskOwner, type TaskRow, taskShows, tasksOf } from "../services/tasks.ts";
import { accessibleTask, canEditPm } from "../services/task-access.ts";
import { canEditWorkOrder, canViewWorkOrder, findWorkOrder } from "../services/work-order-access.ts";

export const router = Router();

const taskBases = z.array(taskBaseInput);

async function saveTasks(owner: TaskOwner, incoming: TaskBaseInput[], companyId: number): Promise<TaskRow[]> {
  await assertTaskBaseRefs(incoming);
  return db.transaction((tx) => replaceTasks(tx, owner, incoming, companyId));
}

router.get("/tasks/work-order/:id", async (req, res) => {
  const wo = await findWorkOrder(intParam(req));
  if (!(await canViewWorkOrder(wo))) throw forbidden();
  res.json(await taskShows(await tasksOf({ workOrderId: wo.id })));
});

router.get("/tasks/preventive-maintenance/:id", async (req, res) => {
  const pm = await findOwned(preventiveMaintenance, intParam(req));
  if (!(await canViewPm(pm))) throw forbidden();
  res.json(await taskShows(await tasksOf({ preventiveMaintenanceId: pm.id })));
});

router.patch("/tasks/work-order/:id", requireClient, async (req, res) => {
  const wo = await findWorkOrder(intParam(req));
  if (!(await canEditWorkOrder(wo))) throw notFound();
  res.json(await taskShows(await saveTasks({ workOrderId: wo.id }, body(req, taskBases), wo.companyId)));
});

router.patch("/tasks/preventive-maintenance/:id", requireClient, async (req, res) => {
  const pm = await findOwned(preventiveMaintenance, intParam(req));
  if (!(await canEditPm(pm))) throw notFound();
  res.json(await taskShows(await saveTasks({ preventiveMaintenanceId: pm.id }, body(req, taskBases), pm.companyId)));
});

router.get("/tasks/:id", async (req, res) => {
  const [shown] = await taskShows([await accessibleTask(intParam(req), "view")]);
  res.json(shown);
});

const patchSchema = z.object({
  value: z.string().nullable(),
  notes: z.string().nullable(),
  version: z.number().int().min(0).nullable(),
});

const DECIMAL = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

/** Which values a task of each type accepts. */
async function validValue(row: TaskRow, value: string | null): Promise<boolean> {
  const [base] = await db.select().from(taskBase).where(eq(taskBase.id, row.taskBaseId));
  switch (enumName(TaskType, base!.taskType)) {
    case "TEXT":
      return true;
    case "NUMBER":
    case "METER":
      return value === "" || (value !== null && DECIMAL.test(value) && Number.isFinite(Number(value)));
    case "SUBTASK":
      return ["OPEN", "IN_PROGRESS", "ON_HOLD", "COMPLETE"].includes(value ?? "");
    case "INSPECTION":
      return ["PASS", "FLAG", "FAIL"].includes(value ?? "");
    case "MULTIPLE": {
      const options = await db.select().from(taskOption).where(eq(taskOption.taskBaseId, row.taskBaseId));
      return options.some((o) => o.label === value);
    }
    default:
      return false;
  }
}

router.patch("/tasks/:id", requireClient, async (req, res) => {
  const { value, notes, version } = patchBody(req, patchSchema);
  const row = await accessibleTask(intParam(req), "edit");
  const [base] = await db.select({ userId: taskBase.userId }).from(taskBase).where(eq(taskBase.id, row.taskBaseId));
  // A task assigned to someone can only be answered by them.
  if (row.companyId !== actor().companyId || (value !== undefined && base!.userId && base!.userId !== actor().id))
    throw forbidden();
  if (version != null && version !== row.version) throw conflict("workOrders.taskChanged");
  if ((notes?.length ?? 0) > 255) throw new HttpError(400, "workOrders.notesTooLong");
  if (value !== undefined && ((value?.length ?? 0) > 255 || !(await validValue(row, value))))
    throw new HttpError(400, "workOrders.invalidTaskValue");
  const [updated] = await db
    .update(task)
    .set({
      value,
      notes: cleanText(notes),
      version: row.version + 1,
      ...updatedByActor(),
    })
    .where(eq(task.id, row.id))
    .returning();
  await runWorkflows("TASK_UPDATED", row.companyId, row.id);
  const [shown] = await taskShows([updated!]);
  res.json(shown);
});

router.delete("/tasks/:id", requireClient, async (req, res) => {
  const row = await accessibleTask(intParam(req), "edit");
  await db.delete(task).where(eq(task.id, row.id));
  res.json(ok("Deleted successfully"));
});
