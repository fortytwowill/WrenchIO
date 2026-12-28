/** Creating, editing and deleting work orders (Java `WorkOrderService`). */
import { and, eq, inArray } from "drizzle-orm";
import {
  company,
  db,
  request,
  workOrder,
  workOrderCategory,
  workOrderFiles,
  file,
  preventiveMaintenance,
  type Tx,
} from "../db/index.ts";
import { appLinks } from "../lib/app-links.ts";
import { updatedByActor } from "../lib/audit.ts";
import { actor, actorOrNull } from "../lib/context.ts";
import { sendMail } from "../lib/emails.ts";
import { ordinal, Priority, StatusStatus } from "../lib/enums.ts";
import { badRequest, conflict, forbidden, notFound } from "../lib/errors.ts";
import { notify } from "../lib/notifications.ts";
import { assertCan } from "../lib/permissions.ts";
import { nextCustomId } from "../lib/sequence.ts";
import { findOwned, assertRefs, assertAttachable } from "../lib/tenant.ts";
import { emitWebhook } from "../lib/webhooks.ts";
import { runWorkflows } from "./workflows.ts";
import { changeStatusIn } from "./asset-status.ts";
import { assertCanEditAsset } from "./assets.ts";
import { setCustomFieldValues, type CustomFieldValueInput } from "./custom-fields.ts";
import { assertUnusedWorkOrder } from "./history.ts";
import { assertViewPm } from "./preventive-maintenances.ts";
import { cleanText } from "./sanitize.ts";
import {
  canDeleteWorkOrder,
  canEditWorkOrder,
  editableWorkOrder,
  findWorkOrder,
  lockWorkOrder,
  workOrderUserIds,
  type WorkOrderRow,
} from "./work-order-access.ts";
import { recordWorkOrderRevision, updateWorkOrder } from "./work-order-audit.ts";
import { closureProblem, mayRecordHistory } from "./work-order-status.ts";
import { workOrderFileRows, workOrderShow } from "./work-order-dto.ts";
import { type WorkOrderPatch, type WorkOrderPost } from "./work-order-input.ts";
import { type AfterCommit, afterCommit } from "../lib/after-commit.ts";
import { writeBaseLinks, baseLinks, assertBaseRefs, baseColumns } from "./planning-base.ts";
import { mailRecipients, settingsManagers } from "./audience.ts";
import { assertTaskBaseRefs, replaceTasks } from "./tasks.ts";
import { linked } from "./links.ts";

export interface CreateWorkOrderInput {
  companyId: number;
  /** Defaults to the signed-in person; null for scheduled jobs. */
  createdBy?: number | null;
  title: string;
  description?: string | null;
  priority?: Priority | null;
  status?: StatusStatus | null;
  feedback?: string | null;
  estimatedDuration?: number | null;
  dueDate?: Date | null;
  estimatedStartDate?: Date | null;
  requiredSignature?: boolean | null;
  imageId?: number | null;
  categoryId?: number | null;
  locationId?: number | null;
  teamId?: number | null;
  primaryUserId?: number | null;
  assetId?: number | null;
  assignedToIds?: number[];
  customerIds?: number[];
  fileIds?: number[];
  customFields?: CustomFieldValueInput[];
  parentPreventiveMaintenanceId?: number | null;
  parentRequestId?: number | null;
}

/** Saves a work order. What it sets off (notices, mail, webhook, workflow rules) is added to `effects`, to run after the commit. */
export async function createWorkOrder(tx: Tx, input: CreateWorkOrderInput, effects: AfterCommit[]): Promise<number> {
  const author = input.createdBy === undefined ? (actorOrNull()?.id ?? null) : input.createdBy;
  const done = input.status === "COMPLETE";
  const [row] = await tx
    .insert(workOrder)
    .values({
      companyId: input.companyId,
      createdBy: author,
      updatedBy: author,
      customId: await nextCustomId("workOrder", input.companyId, tx),
      title: cleanText(input.title),
      description: cleanText(input.description ?? null),
      feedback: cleanText(input.feedback ?? null),
      priority: ordinal(Priority, input.priority ?? "NONE"),
      status: ordinal(StatusStatus, input.status ?? "OPEN"),
      completedById: done ? author : null,
      completedOn: done ? new Date() : null,
      estimatedDuration: input.estimatedDuration ?? 0,
      dueDate: input.dueDate ?? null,
      estimatedStartDate: input.estimatedStartDate ?? null,
      requiredSignature: input.requiredSignature ?? false,
      imageId: input.imageId ?? null,
      categoryId: input.categoryId ?? null,
      locationId: input.locationId ?? null,
      teamId: input.teamId ?? null,
      primaryUserId: input.primaryUserId ?? null,
      assetId: input.assetId ?? null,
      parentPreventiveMaintenanceId: input.parentPreventiveMaintenanceId ?? null,
      parentRequestId: input.parentRequestId ?? null,
      archived: false,
      isDemo: false,
      timerStatusRevision: 0,
    })
    .returning();
  const id = row!.id;
  await writeBaseLinks(tx, baseLinks.workOrder, id, { assignedTo: input.assignedToIds, customers: input.customerIds, files: input.fileIds });
  if (input.customFields?.length) {
    const [owner] = await tx
      .select({ settings: company.companySettingsId })
      .from(company)
      .where(eq(company.id, input.companyId));
    await setCustomFieldValues("WORK_ORDER", "workOrderId", id, input.customFields, tx, owner!.settings!);
  }
  if (input.parentRequestId)
    await tx.update(request).set({ workOrderId: id }).where(eq(request.id, input.parentRequestId));
  await recordWorkOrderRevision(null, row!, tx);
  effects.push(() => afterWorkOrderCreated(id));
  return id;
}

async function mailAssigned(userIds: number[], id: number, title: string): Promise<void> {
  await sendMail({
    to: await mailRecipients(userIds, "workOrders"),
    subjectKey: "email.newWorkOrderSubject",
    template: "new-work-order",
    params: { workOrderLink: appLinks.workOrder(id), workOrderTitle: title },
    locale: actorOrNull()?.locale ?? "en-CA",
  });
}

async function afterWorkOrderCreated(id: number): Promise<void> {
  const [row] = await db.select().from(workOrder).where(eq(workOrder.id, id));
  const userIds = await workOrderUserIds(row!);
  await notify({
    userIds,
    type: "WORK_ORDER",
    resourceId: id,
    messageKey: "workOrderCreated",
    params: { title: row!.title },
  });
  await mailAssigned(userIds, id, row!.title);
  await runWorkflows("WORK_ORDER_CREATED", row!.companyId, id);
  await emitWebhook(row!.companyId, "NEW_WORK_ORDER", { workOrderId: id }, { serialize: await workOrderShow(id) });
}

/** `POST /work-orders`. */
export async function createWorkOrderByUser(input: WorkOrderPost): Promise<number> {
  assertCan("create", "WORK_ORDERS");
  await assertBaseRefs({ ...input, priority: undefined });
  await assertRefs(preventiveMaintenance, "parentPreventiveMaintenance", input.parentPreventiveMaintenance);
  await assertTaskBaseRefs(input.tasks ?? []);
  // Its next run waits for this work order, and the reply names it.
  if (input.parentPreventiveMaintenance) await assertViewPm(await findOwned(preventiveMaintenance, input.parentPreventiveMaintenance));
  const { asset, assetStatus, tasks } = input;
  if (asset && assetStatus) await assertCanEditAsset(asset);
  const me = actor();
  const effects: AfterCommit[] = [];
  const id = await db.transaction(async (tx) => {
    if (asset && assetStatus) await changeStatusIn(tx, asset, assetStatus, effects);
    const created = await createWorkOrder(
      tx,
      {
        companyId: me.companyId,
        title: input.title,
        description: input.description,
        priority: input.priority,
        status: input.status,
        feedback: input.feedback,
        estimatedDuration: input.estimatedDuration,
        dueDate: input.dueDate,
        estimatedStartDate: input.estimatedStartDate,
        requiredSignature: input.requiredSignature,
        imageId: input.image,
        categoryId: input.category,
        locationId: input.location,
        teamId: input.team,
        primaryUserId: input.primaryUser ?? (me.preferences.autoAssignWorkOrders ? me.id : null),
        assetId: asset,
        assignedToIds: input.assignedTo,
        customerIds: input.customers,
        fileIds: input.files,
        customFields: input.customFields,
        parentPreventiveMaintenanceId: input.parentPreventiveMaintenance,
      },
      effects,
    );
    if (tasks?.length) await replaceTasks(tx, { workOrderId: created }, tasks, me.companyId);
    if (input.status === "COMPLETE" && !mayRecordHistory()) {
      const problem = await closureProblem(await lockWorkOrder(created, tx), tx);
      if (problem) throw badRequest(problem);
    }
    return created;
  });
  await afterCommit(effects);
  if (!me.company.firstWorkOrderCreated)
    await db.update(company).set({ firstWorkOrderCreated: true }).where(eq(company.id, me.companyId));
  return id;
}

async function assertNewFiles(ids: number[], tx: Tx, options?: { mustView: boolean }): Promise<void> {
  await assertRefs(file, "files", ids, tx);
  await assertAttachable(ids, [], { ...options, tx });
}

/** Writes the files a PATCH names and returns the image it leaves. */
async function applyAttachments(row: WorkOrderRow, patch: WorkOrderPatch, tx: Tx): Promise<number | null> {
  const base = patch.attachmentsBase;
  let imageId = row.imageId;
  if (patch.image !== undefined) {
    if (base && (base.imageId ?? null) !== row.imageId) throw conflict("workOrders.attachmentsConflict");
    if (patch.image !== null && patch.image !== row.imageId) await assertNewFiles([patch.image], tx);
    imageId = patch.image;
  }
  if (patch.files !== undefined) {
    const requested = new Set(patch.files);
    const current = new Set((await workOrderFileRows(row.id, tx)).map((f) => f.id));
    if (base && !base.fileIds) {
      if (current.size !== requested.size || [...requested].some((id) => !current.has(id)))
        throw conflict("workOrders.attachmentsBaseRequired");
    } else {
      const initial = base?.fileIds ? new Set(base.fileIds) : current;
      const additions = [...requested].filter((id) => !initial.has(id) && !current.has(id));
      await assertNewFiles(additions, tx);
      const removals = [...current].filter((id) => initial.has(id) && !requested.has(id));
      if (removals.length)
        await tx
          .delete(workOrderFiles)
          .where(and(eq(workOrderFiles.workOrderId, row.id), inArray(workOrderFiles.filesId, removals)));
      if (additions.length)
        await tx.insert(workOrderFiles).values(additions.map((filesId) => ({ workOrderId: row.id, filesId })));
    }
  }
  return imageId;
}

/** `PATCH /work-orders/{id}`. With `attachmentsOnly` nothing but the image and files changes. */
export async function patchWorkOrder(id: number, sent: WorkOrderPatch, attachmentsOnly: boolean): Promise<void> {
  const { image, files, attachmentsBase, ...fields } = sent;
  if (attachmentsOnly && image === undefined && files === undefined) throw badRequest("workOrders.attachmentsRequired");
  const patch: WorkOrderPatch = attachmentsOnly ? {} : fields;
  // Before the references: their check lets linked customers through, which would tell others who is linked.
  if ((await editableWorkOrder(id)).companyId !== actor().companyId) throw notFound();
  await assertBaseRefs(patch, { links: baseLinks.workOrder, row: { id, imageId: null } });
  const effects: AfterCommit[] = [];
  await db.transaction(async (tx) => {
    const before = await lockWorkOrder(id, tx);
    if (before.companyId !== actor().companyId) throw notFound();
    if (!(await canEditWorkOrder(before, tx))) throw forbidden();
    const usersBefore = await workOrderUserIds(before, tx);
    const held = {
      assignedTo: (await linked(baseLinks.workOrder.assignedTo, [id], tx)).get(id) ?? [],
      customers: (await linked(baseLinks.workOrder.customers, [id], tx)).get(id) ?? [],
    };
    const imageId = await applyAttachments(before, { image, files, attachmentsBase }, tx);
    const after = await updateWorkOrder(tx, before, {
      ...baseColumns(patch),
      archived: patch.archived,
      imageId,
      firstTimeToReact: before.firstTimeToReact ?? new Date(),
    });
    await writeBaseLinks(tx, baseLinks.workOrder, id, patch);
    await setCustomFieldValues("WORK_ORDER", "workOrderId", id, patch.customFields, tx);
    effects.push(() => afterWorkOrderPatched({ before, after, usersBefore, held }, patch));
  });
  await afterCommit(effects);
}

const sameIds = (next: number[] | undefined, held: number[]) => !next || (next.length === held.length && next.every((id) => held.includes(id)));

async function afterWorkOrderPatched(
  outcome: {
    before: WorkOrderRow;
    after: WorkOrderRow;
    usersBefore: number[];
    held: { assignedTo: number[]; customers: number[] };
  },
  patch: WorkOrderPatch,
): Promise<void> {
  const { before, after, usersBefore, held } = outcome;
  const changed: string[] = [];
  if (before.assetId !== after.assetId) changed.push("ASSET");
  if (!sameIds(patch.assignedTo, held.assignedTo)) changed.push("ASSIGNEES");
  if (before.categoryId !== after.categoryId) changed.push("CATEGORY");
  if (before.description !== after.description) changed.push("DESCRIPTION");
  if (before.dueDate?.getTime() !== after.dueDate?.getTime()) changed.push("DUE_DATE");
  if (before.estimatedDuration !== after.estimatedDuration) changed.push("ESTIMATED_DURATION");
  if (before.locationId !== after.locationId) changed.push("LOCATION");
  if (before.priority !== after.priority) changed.push("PRIORITY");
  if (before.title !== after.title) changed.push("TITLE");
  if (before.teamId !== after.teamId) changed.push("TEAM");
  if (!sameIds(patch.customers, held.customers)) changed.push("CUSTOMERS");
  const id = after.id;
  const serialize = await workOrderShow(id);
  const payload = { workOrderId: id, workOrderTitle: after.title };
  await emitWebhook(after.companyId, "WORK_ORDER_CHANGE", payload, { changedFields: changed, serialize });
  if (before.categoryId !== after.categoryId)
    await emitCategoryChange(after, before.categoryId, payload, changed, serialize);
  if (after.archived && !before.archived) await runWorkflows("WORK_ORDER_ARCHIVED", after.companyId, id);

  if (actor().preferences.disableClosedWorkOrdersNotif && after.status === ordinal(StatusStatus, "COMPLETE")) return;
  const added = (await workOrderUserIds(after)).filter((user) => !usersBefore.includes(user));
  await notify({
    userIds: added,
    type: "WORK_ORDER",
    resourceId: id,
    messageKey: "workOrderAssigned",
    params: { title: after.title },
  });
  await mailAssigned(added, id, after.title);
}

async function emitCategoryChange(
  row: WorkOrderRow,
  previousCategoryId: number | null,
  payload: Record<string, unknown>,
  changedFields: string[],
  serialize: Record<string, unknown>,
): Promise<void> {
  const [category] = row.categoryId
    ? await db
        .select({ name: workOrderCategory.name })
        .from(workOrderCategory)
        .where(eq(workOrderCategory.id, row.categoryId))
    : [];
  await emitWebhook(
    row.companyId,
    "NEW_CATEGORY_ON_WORK_ORDER",
    { ...payload, previousCategoryId, newCategoryId: row.categoryId, newCategoryName: category?.name ?? null },
    { changedFields, serialize },
  );
}

export async function deleteWorkOrder(id: number): Promise<void> {
  const me = actor();
  const row = await findWorkOrder(id);
  if (row.companyId !== me.companyId) throw notFound();
  if (!canDeleteWorkOrder(row)) throw forbidden();
  const serialize = await workOrderShow(id);
  await db.transaction(async (tx) => {
    const locked = await lockWorkOrder(id, tx);
    await assertUnusedWorkOrder(tx, id);
    await recordWorkOrderRevision(locked, null, tx);
    await tx.update(request).set({ workOrderId: null }).where(eq(request.workOrderId, id));
    await tx.delete(workOrder).where(eq(workOrder.id, id));
  });
  await sendMail({
    to: await mailRecipients(await settingsManagers(me.companyId), "workOrders"),
    subjectKey: "email.deletedWorkOrderSubject",
    template: "deleted-work-order",
    params: {
      workOrdersLink: appLinks.workOrders(),
      workOrderTitle: row.title,
      deleter: `${me.firstName} ${me.lastName}`,
    },
    locale: me.locale,
  });
  await emitWebhook(
    row.companyId,
    "WORK_ORDER_DELETE",
    { workOrderId: id, workOrderTitle: row.title },
    { serialize },
  );
}

/** Adds files the actor can see; returns the work order's files. */
export async function addWorkOrderFiles(id: number, fileIds: number[]) {
  const row = await findWorkOrder(id);
  if (row.companyId !== actor().companyId) throw notFound();
  if (!(await canEditWorkOrder(row))) throw forbidden();
  const current = new Set((await workOrderFileRows(id)).map((f) => f.id));
  const additions = [...new Set(fileIds)].filter((fileId) => !current.has(fileId));
  await assertRefs(file, "files", additions);
  await assertAttachable(additions, [], { mustView: true });
  if (additions.length)
    await db.insert(workOrderFiles).values(additions.map((filesId) => ({ workOrderId: id, filesId })));
  await db.update(workOrder).set(updatedByActor()).where(eq(workOrder.id, id));
  return workOrderFileRows(id);
}

export async function removeWorkOrderFile(id: number, fileId: number) {
  const row = await findWorkOrder(id);
  if (row.companyId !== actor().companyId) throw notFound();
  if (!(await canEditWorkOrder(row))) throw forbidden();
  await db.delete(workOrderFiles).where(and(eq(workOrderFiles.workOrderId, id), eq(workOrderFiles.filesId, fileId)));
  await db.update(workOrder).set(updatedByActor()).where(eq(workOrder.id, id));
  return workOrderFileRows(id);
}

