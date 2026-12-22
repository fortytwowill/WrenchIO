/** `PATCH /work-orders/{id}/change-status` and everything a status change sets off. */
import { and, desc, eq, inArray, ne } from "drizzle-orm";
import {
  additionalCost,
  comment,
  commentFiles,
  db,
  fieldConfiguration,
  labor,
  ownUser,
  partQuantity,
  request,
  task,
  userSettings,
  workOrder,
  workOrderFiles,
  type Tx,
} from "../db/index.ts";
import { config } from "../config.ts";
import { updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { sendMail } from "../lib/emails.ts";
import { FieldType, ordinal, StatusStatus } from "../lib/enums.ts";
import { conflict, forbidden, HttpError, notFound } from "../lib/errors.ts";
import { notify } from "../lib/notifications.ts";
import { emitWebhook } from "../lib/webhooks.ts";
import { runWorkflows } from "../lib/workflows.ts";
import { stopDownTime } from "./assets.ts";
import { RUNNING, runningLabors, stopLabor } from "./labors.ts";
import { cleanText } from "./sanitize.ts";
import { canEditWorkOrder, lockWorkOrder, type WorkOrderRow } from "./work-order-access.ts";
import { recordWorkOrderRevision } from "./work-order-audit.ts";
import { workOrderShow } from "./work-order-dto.ts";
import type { StatusChange } from "./work-order-input.ts";
import { rolesViewingSettings } from "./work-orders.ts";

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
  if (!(await canEditWorkOrder(wo))) throw forbidden();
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
  if (wo.requiredSignature && !signature) throw new HttpError(400, "workOrders.signatureRequired");
  if (actor().preferences.askFeedBackOnwoclosed && !cleanText(dto.feedback)?.trim())
    throw new HttpError(400, "workOrders.feedbackRequired");
  const missing = await missingClosureData(wo, tx);
  if (missing) throw new HttpError(400, missing);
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
    const [after] = await tx
      .update(workOrder)
      .set({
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
        ...updatedByActor(),
      })
      .where(eq(workOrder.id, id))
      .returning();
    if (next !== "IN_PROGRESS") {
      for (const running of await runningLabors(id, tx)) if (running.status === RUNNING) await stopLabor(running, tx);
    }
    await recordWorkOrderRevision(before, after!, tx);
    let assetIsFree = false;
    if (done && after!.assetId) {
      const [open] = await tx
        .select({ id: workOrder.id })
        .from(workOrder)
        .where(and(eq(workOrder.assetId, after!.assetId), ne(workOrder.id, id), ne(workOrder.status, COMPLETE)))
        .orderBy(desc(workOrder.id))
        .limit(1);
      assetIsFree = !open;
    }
    return { before, after: after!, assetIsFree };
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
      userIds: await completionAdmins(after.companyId),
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

/** People who see settings and want work order e-mails. */
async function completionAdmins(companyId: number): Promise<number[]> {
  const users = await db
    .select({ id: ownUser.id, roleId: ownUser.roleId })
    .from(ownUser)
    .innerJoin(userSettings, eq(userSettings.id, ownUser.userSettingsId))
    .where(
      and(eq(ownUser.companyId, companyId), eq(ownUser.enabled, true), eq(userSettings.emailUpdatesForWorkOrders, true)),
    );
  const viewers = await rolesViewingSettings(users.map((u) => u.roleId));
  return users.filter((u) => viewers.has(u.roleId)).map((u) => u.id);
}

async function tellRequester(wo: WorkOrderRow, requestId: number, status: StatusStatus): Promise<void> {
  const [parent] = await db
    .select({ createdBy: request.createdBy, contact: request.contact })
    .from(request)
    .where(eq(request.id, requestId));
  let email: string | null = null;
  if (parent?.createdBy) {
    const [requester] = await db
      .select({ email: ownUser.email })
      .from(ownUser)
      .where(inArray(ownUser.id, [parent.createdBy]));
    email = requester?.email ?? null;
    await notify({
      userIds: [parent.createdBy],
      includeActor: true,
      type: "WORK_ORDER",
      resourceId: wo.id,
      messageKey: "requestUpdate",
      params: { title: wo.title, status },
    });
  } else if (parent?.contact && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(parent.contact)) {
    email = parent.contact;
  }
  if (!email) return;
  await sendMail({
    to: [email],
    subjectKey: "email.requestUpdateSubject",
    template: "requester-update",
    params: { workOrderLink: `${config.APP_URL}/app/work-orders/${wo.id}`, workOrderTitle: wo.title, status },
    locale: actor().locale,
  });
}
