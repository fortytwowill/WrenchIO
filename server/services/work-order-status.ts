/** `PATCH /work-orders/{id}/change-status` and everything a status change sets off. */
import { and, desc, eq, ne } from "drizzle-orm";
import {
  additionalCost,
  comment,
  commentFiles,
  db,
  fieldConfiguration,
  labor,
  partQuantity,
  request,
  task,
  workOrder,
  workOrderFiles,
  type Tx,
} from "../db/index.ts";
import { appLinks } from "../lib/app-links.ts";
import { actor } from "../lib/context.ts";
import { addressesIn, sendMail } from "../lib/emails.ts";
import { FieldType, ordinal, StatusStatus } from "../lib/enums.ts";
import { conflict, forbidden, HttpError, notFound } from "../lib/errors.ts";
import { notify } from "../lib/notifications.ts";
import { can } from "../lib/permissions.ts";
import { tryConsume } from "../lib/rate-limit.ts";
import { emitWebhook } from "../lib/webhooks.ts";
import { runWorkflows } from "./workflows.ts";
import { stopDownTime } from "./assets.ts";
import { RUNNING, runningLabors, stopLabor } from "./labors.ts";
import { cleanText } from "./sanitize.ts";
import { canEditWorkOrder, lockWorkOrder, type WorkOrderRow } from "./work-order-access.ts";
import { workOrderShow } from "./work-order-dto.ts";
import type { StatusChange } from "./work-order-input.ts";
import { updateWorkOrder } from "./work-order-audit.ts";
import { settingsManagers, mailRecipients } from "./audience.ts";

const COMPLETE = ordinal(StatusStatus, "COMPLETE")!;

/** Fields the company requires before a work order can be completed, in Java's order of checks. */
async function missingClosureData(wo: WorkOrderRow, tx: Tx): Promise<string | null> {
  const configurationId = actor().companySettings.workOrderConfigurationId;
  if (!configurationId) return null;
  const rows = await tx
    .select({ name: fieldConfiguration.fieldName })
    .from(fieldConfiguration)
    .where(
      and(
        eq(fieldConfiguration.workOrderConfigurationId, configurationId),
        eq(fieldConfiguration.fieldType, FieldType.indexOf("REQUIRED")),
      ),
    );
  const required = new Set(rows.map((r) => r.name));
  const one = <T>(found: T[]) => found.length > 0;
  if (required.has("completeFiles")) {
    const direct = await tx.select().from(workOrderFiles).where(eq(workOrderFiles.workOrderId, wo.id)).limit(1);
    const commented = await tx
      .select({ id: comment.id })
      .from(comment)
      .innerJoin(commentFiles, eq(commentFiles.commentId, comment.id))
      .where(eq(comment.workOrderId, wo.id))
      .limit(1);
    if (!one(direct) && !one(commented)) return "workOrders.filesRequired";
  }
  if (required.has("completeTasks")) {
    const tasks = await tx.select({ value: task.value }).from(task).where(eq(task.workOrderId, wo.id));
    if (tasks.some((t) => !t.value)) return "workOrders.tasksRequired";
  }
  if (required.has("completeTime")) {
    const times = await tx.select({ duration: labor.duration }).from(labor).where(eq(labor.workOrderId, wo.id));
    if (!times.some((t) => t.duration > 0)) return "workOrders.laborRequired";
  }
  if (
    required.has("completeParts") &&
    !one(await tx.select({ id: partQuantity.id }).from(partQuantity).where(eq(partQuantity.workOrderId, wo.id)).limit(1))
  )
    return "workOrders.partRequired";
  if (
    required.has("completeCost") &&
    !one(
      await tx.select({ id: additionalCost.id }).from(additionalCost).where(eq(additionalCost.workOrderId, wo.id)).limit(1),
    )
  )
    return "workOrders.costRequired";
  return null;
}

async function assertStatusChange(wo: WorkOrderRow, dto: StatusChange, tx: Tx): Promise<void> {
  if (!(await canEditWorkOrder(wo, tx))) throw forbidden();
  if (dto.baseRevision != null || dto.activeTimerRuns != null) {
    if (dto.baseRevision == null) throw conflict("workOrders.statusRevisionRequired");
    if (dto.baseRevision !== wo.timerStatusRevision) throw conflict("workOrders.statusRevisionConflict");
    const runs = dto.activeTimerRuns;
    if (!runs || runs.some((r) => !r || r.laborId == null || r.timerRunId == null))
      throw conflict("workOrders.statusTimerRunsRequired");
    if (dto.status !== "IN_PROGRESS") {
      const key = (id: number, run: string | null) => `${id}:${run}`;
      const running = new Set((await runningLabors(wo.id, tx)).map((l) => key(l.id, l.timerRunId)));
      const sent = new Set(runs.map((r) => key(r!.laborId!, r!.timerRunId!)));
      if (running.size !== sent.size || [...running].some((k) => !sent.has(k)))
        throw conflict("workOrders.statusTimerRunsChanged");
    }
  }
  const signature = dto.signature?.trim();
  if (signature && !signature.startsWith("data:image/")) throw new HttpError(400, "workOrders.invalidSignature");
  if (dto.status !== "COMPLETE") return;
  const problem = await closureProblem({ ...wo, signature: signature ?? null, feedback: dto.feedback ?? null }, tx);
  if (problem) throw new HttpError(400, problem);
}

/** Recording finished work that lacks what closing asks for is for those trusted with everyone's work orders. */
export const mayRecordHistory = (): boolean => can("editOther", "WORK_ORDERS");

/** Why the work order, with the signature and feedback it would have, cannot be completed: a message key. */
export async function closureProblem(wo: WorkOrderRow, tx: Tx): Promise<string | null> {
  if (wo.requiredSignature && !wo.signature?.trim()) return "workOrders.signatureRequired";
  if (actor().preferences.askFeedBackOnwoclosed && !cleanText(wo.feedback)?.trim()) return "workOrders.feedbackRequired";
  return missingClosureData(wo, tx);
}

/** Timers only run while a work order is in progress. */
export async function stopTimers(workOrderId: number, tx: Tx): Promise<void> {
  for (const running of await runningLabors(workOrderId, tx)) if (running.status === RUNNING) await stopLabor(running, tx);
}

export async function changeStatus(id: number, dto: StatusChange): Promise<void> {
  const me = actor();
  const outcome = await db.transaction(async (tx) => {
    const before = await lockWorkOrder(id, tx);
    if (before.companyId !== me.companyId) throw notFound();
    const next = dto.status;
    if (!next) throw new HttpError(406, "workOrders.invalidStatus");
    await assertStatusChange(before, dto, tx);
    const done = next === "COMPLETE";
    const after = await updateWorkOrder(tx, before, {
      status: ordinal(StatusStatus, next),
      signature: dto.signature ?? null,
      feedback: cleanText(dto.feedback ?? null),
      firstTimeToReact: before.firstTimeToReact ?? (next === "ON_HOLD" ? null : new Date()),
      // Leaving or re-affirming a status is a decision a delayed timer start must respect.
      timerStatusRevision: before.timerStatusRevision + 1,
      ...(next === "IN_PROGRESS"
        ? {}
        : done
          ? { completedById: me.id, completedOn: new Date() }
          : { completedById: null, completedOn: null }),
    });
    if (next !== "IN_PROGRESS") await stopTimers(id, tx);
    let assetIsFree = false;
    if (done && after.assetId) {
      const [open] = await tx
        .select({ id: workOrder.id })
        .from(workOrder)
        .where(and(eq(workOrder.assetId, after.assetId), ne(workOrder.id, id), ne(workOrder.status, COMPLETE)))
        .orderBy(desc(workOrder.id))
        .limit(1);
      assetIsFree = !open;
    }
    return { before, after, assetIsFree };
  });
  if (outcome.assetIsFree) await stopDownTime(outcome.after.assetId!);
  await afterStatusChange(outcome.before, outcome.after);
}

async function afterStatusChange(before: WorkOrderRow, after: WorkOrderRow): Promise<void> {
  const me = actor();
  const id = after.id;
  const previousStatus = StatusStatus[before.status!]!;
  const newStatus = StatusStatus[after.status!]!;
  const changed = previousStatus !== newStatus;
  const extra = { changedFields: changed ? ["STATUS"] : [], serialize: await workOrderShow(id) };
  const payload = { workOrderId: id, workOrderTitle: after.title, previousStatus, newStatus };
  await emitWebhook(after.companyId, "WORK_ORDER_CHANGE", payload, extra);
  if (changed) await emitWebhook(after.companyId, "WORK_ORDER_STATUS_CHANGE", payload, extra);

  if (newStatus === "COMPLETE" && previousStatus !== "COMPLETE") {
    await notify({
      userIds: await settingsManagers(after.companyId),
      type: "WORK_ORDER",
      resourceId: id,
      messageKey: "workOrderCompleted",
      params: { title: after.title, user: `${me.firstName} ${me.lastName}` },
    });
    await runWorkflows("WORK_ORDER_CLOSED", after.companyId, id);
  }
  if (changed && me.preferences.woUpdateForRequesters && after.parentRequestId)
    await tellRequester(after, after.parentRequestId, newStatus);
}

async function tellRequester(wo: WorkOrderRow, requestId: number, status: StatusStatus): Promise<void> {
  const [parent] = await db
    .select({ createdBy: request.createdBy, contact: request.contact })
    .from(request)
    .where(eq(request.id, requestId));
  let to: string[] = [];
  if (parent?.createdBy) {
    to = await mailRecipients([parent.createdBy], "requests");
    await notify({
      userIds: [parent.createdBy],
      includeActor: true,
      type: "WORK_ORDER",
      resourceId: wo.id,
      messageKey: "requestUpdate",
      params: { title: wo.title, status },
    });
  } else if (parent?.contact && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(parent.contact)) {
    // The bare address: "x<a@example.com>" and "a@example.com" are the same mailbox.
    const [address] = addressesIn(parent.contact);
    if (address && (await tryConsume("portalContact", `${wo.companyId}|${address.toLowerCase()}`))) to = [address];
  }
  await sendMail({
    to,
    subjectKey: "email.requestUpdateSubject",
    template: "requester-update",
    params: { workOrderLink: appLinks.workOrder(wo.id), workOrderTitle: wo.title, status },
    locale: actor().locale,
  });
}
