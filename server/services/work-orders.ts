/** Creating, editing and deleting work orders (Java `WorkOrderService`). */
import { and, eq, inArray } from "drizzle-orm";
import {
  company,
  db,
  ownUser,
  request,
  userSettings,
  workOrder,
  workOrderAssignedTo,
  workOrderCategory,
  workOrderCustomers,
  workOrderFiles,
  file,
  preventiveMaintenance,
  type Tx,
} from "../db/index.ts";
import { config } from "../config.ts";
import { updatedByActor } from "../lib/audit.ts";
import { actor, actorOrNull } from "../lib/context.ts";
import { sendMail } from "../lib/emails.ts";
import { ordinal, PermissionEntity, Priority, StatusStatus } from "../lib/enums.ts";
import { badRequest, conflict, forbidden, notFound } from "../lib/errors.ts";
import { notify } from "../lib/notifications.ts";
import { assertCan, can } from "../lib/permissions.ts";
import { nextCustomId } from "../lib/sequence.ts";
import { findOwned } from "../lib/tenant.ts";
import { emitWebhook } from "../lib/webhooks.ts";
import { runWorkflows } from "../lib/workflows.ts";
import { changeStatusIn, type Effect } from "./asset-status.ts";
import { assertCanEditAsset, runEffects } from "./assets.ts";
import { setCustomFieldValues } from "./custom-fields.ts";
import { assertUnusedWorkOrder } from "./history.ts";
import { assertViewPm } from "./preventive-maintenances.ts";
import { cleanText } from "./sanitize.ts";
import {
  canDeleteWorkOrder,
  canEditWorkOrder,
  findWorkOrder,
  lockWorkOrder,
  workOrderUserIds,
  type WorkOrderRow,
} from "./work-order-access.ts";
import { recordWorkOrderRevision } from "./work-order-audit.ts";
import { workOrderFileRows, workOrderShow } from "./work-order-dto.ts";
import { assertPostRefs, assertWorkOrderRefs, type WorkOrderPatch, type WorkOrderPost } from "./work-order-input.ts";

export { canEditWorkOrder, canViewWorkOrder } from "./work-order-access.ts";
export { workOrderMinis, workOrderShows } from "./work-order-dto.ts";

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
  customFields?: { id: number; value?: string | null }[];
  parentPreventiveMaintenanceId?: number | null;
  parentRequestId?: number | null;
  /** When given, nothing is sent: call `afterWorkOrderCreated` after the commit. */
  tx?: Tx;
}

const unique = (ids: number[] | undefined) => [...new Set(ids ?? [])];

async function insertWorkOrder(input: CreateWorkOrderInput, tx: Tx): Promise<number> {
  const author = input.createdBy === undefined ? (actorOrNull()?.id ?? null) : input.createdBy;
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
  const assigned = unique(input.assignedToIds);
  const customers = unique(input.customerIds);
  const files = unique(input.fileIds);
  if (assigned.length)
    await tx.insert(workOrderAssignedTo).values(assigned.map((assignedToId) => ({ workOrderId: id, assignedToId })));
  if (customers.length)
    await tx.insert(workOrderCustomers).values(customers.map((customersId) => ({ workOrderId: id, customersId })));
  if (files.length) await tx.insert(workOrderFiles).values(files.map((filesId) => ({ workOrderId: id, filesId })));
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
  return id;
}

export async function createWorkOrder(input: CreateWorkOrderInput): Promise<number> {
  if (input.tx) return insertWorkOrder(input, input.tx);
  const id = await db.transaction((tx) => insertWorkOrder(input, tx));
  await afterWorkOrderCreated(id);
  return id;
}

/** Addresses of the enabled users among `userIds` who want work order e-mails. */
export async function emailRecipients(userIds: number[]): Promise<string[]> {
  if (!userIds.length) return [];
  const rows = await db
    .select({ email: ownUser.email })
    .from(ownUser)
    .innerJoin(userSettings, eq(userSettings.id, ownUser.userSettingsId))
    .where(
      and(inArray(ownUser.id, userIds), eq(ownUser.enabled, true), eq(userSettings.emailUpdatesForWorkOrders, true)),
    )
    .orderBy(ownUser.id);
  return rows.map((r) => r.email);
}

async function mailAssigned(userIds: number[], id: number, title: string): Promise<void> {
  const to = await emailRecipients(userIds);
  if (!to.length) return;
  await sendMail({
    to,
    subjectKey: "email.newWorkOrderSubject",
    template: "new-work-order",
    params: { workOrderLink: `${config.APP_URL}/app/work-orders/${id}`, workOrderTitle: title },
    locale: actorOrNull()?.locale ?? "en-CA",
  });
}

/** Notifications, e-mail, workflows and webhook of a committed new work order. */
export async function afterWorkOrderCreated(id: number): Promise<void> {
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
  await assertPostRefs(input);
  // Its next run waits for this work order, and the reply names it.
  if (input.parentPreventiveMaintenance) await assertViewPm(await findOwned(preventiveMaintenance, input.parentPreventiveMaintenance.id));
  const { asset, assetStatus, ...fields } = input;
  if (asset && assetStatus) await assertCanEditAsset(asset.id);
  const me = actor();
  const autoAssign = me.preferences.autoAssignWorkOrders;
  const effects: Effect[] = [];
  const id = await db.transaction(async (tx) => {
    if (asset && assetStatus) await changeStatusIn(tx, asset.id, assetStatus, effects);
    return createWorkOrder({
      ...fields,
      companyId: me.companyId,
      imageId: input.image?.id,
      categoryId: input.category?.id,
      locationId: input.location?.id,
      teamId: input.team?.id,
      primaryUserId: input.primaryUser?.id ?? (autoAssign ? me.id : null),
      assetId: asset?.id,
      assignedToIds: input.assignedTo?.map((u) => u.id),
      customerIds: input.customers?.map((c) => c.id),
      fileIds: input.files?.map((f) => f.id),
      customFields: input.customFields ?? [],
      parentPreventiveMaintenanceId: input.parentPreventiveMaintenance?.id,
      tx,
    });
  });
  await runEffects(effects);
  await afterWorkOrderCreated(id);
  if (!me.company.firstWorkOrderCreated)
    await db.update(company).set({ firstWorkOrderCreated: true }).where(eq(company.id, me.companyId));
  return id;
}

/** A file the actor may attach: of this company, and visible to them or uploaded by them. */
async function assertAttachable(id: number, mustSee: boolean): Promise<void> {
  const [found] = await db
    .select({ createdBy: file.createdBy })
    .from(file)
    .where(and(eq(file.id, id), eq(file.companyId, actor().companyId)));
  if (!found) throw notFound();
  if (can("view", "FILES") && (can("viewOther", "FILES") || found.createdBy === actor().id)) return;
  if (mustSee || found.createdBy !== actor().id) throw forbidden();
  assertCan("create", "FILES");
}

/** Image and files of a PATCH, only when the body names them. */
async function applyAttachments(
  row: WorkOrderRow,
  patch: WorkOrderPatch,
  present: { image: boolean; files: boolean },
  tx: Tx,
): Promise<number | null> {
  const base = patch.attachmentsBase;
  let imageId = row.imageId;
  if (present.image) {
    if (base && (base.imageId ?? null) !== row.imageId) throw conflict("workOrders.attachmentsConflict");
    const requested = patch.image?.id ?? null;
    if (requested !== row.imageId) {
      if (requested !== null) await assertAttachable(requested, false);
      imageId = requested;
    }
  }
  if (present.files) {
    const requested = new Set((patch.files ?? []).map((f) => f.id));
    const current = new Set((await workOrderFileRows(row.id)).map((f) => f.id));
    if (base && !base.fileIds) {
      if (current.size !== requested.size || [...requested].some((id) => !current.has(id)))
        throw conflict("workOrders.attachmentsBaseRequired");
    } else {
      const initial = base?.fileIds ? new Set(base.fileIds) : current;
      const additions = [...requested].filter((id) => !initial.has(id) && !current.has(id));
      for (const id of additions) await assertAttachable(id, false);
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

const sameIds = (a: { id: number }[] | null | undefined, b: number[]) =>
  !!a && a.length === b.length && a.every((item) => b.includes(item.id));

async function linkIds(id: number, tx: Tx | typeof db) {
  const assigned = await tx.select().from(workOrderAssignedTo).where(eq(workOrderAssignedTo.workOrderId, id));
  const customers = await tx.select().from(workOrderCustomers).where(eq(workOrderCustomers.workOrderId, id));
  return { assigned: assigned.map((r) => r.assignedToId), customers: customers.map((r) => r.customersId) };
}

/**
 * `PATCH /work-orders/{id}`. `present` says whether the body named `image`/`files`; with
 * `attachmentsOnly` every other field keeps its current value.
 */
export async function patchWorkOrder(
  id: number,
  patch: WorkOrderPatch,
  present: { image: boolean; files: boolean },
  attachmentsOnly: boolean,
): Promise<void> {
  const me = actor();
  if (attachmentsOnly && !present.image && !present.files) throw badRequest("workOrders.attachmentsRequired");
  if (!attachmentsOnly) {
    if (!patch.title) throw badRequest("errors.invalidField", { field: "title" });
    await assertWorkOrderRefs(patch, (await linkIds(id, db)).customers);
  }
  const outcome = await db.transaction(async (tx) => {
    const before = await lockWorkOrder(id, tx);
    if (before.companyId !== me.companyId) throw notFound();
    if (!(await canEditWorkOrder(before))) throw forbidden();
    const usersBefore = await workOrderUserIds(before, tx);
    const links = await linkIds(id, tx);
    const imageId = await applyAttachments(before, patch, present, tx);
    const fields = attachmentsOnly
      ? {}
      : {
          title: cleanText(patch.title!),
          description: cleanText(patch.description ?? null),
          priority: ordinal(Priority, patch.priority),
          estimatedDuration: patch.estimatedDuration,
          estimatedStartDate: patch.estimatedStartDate ?? null,
          dueDate: patch.dueDate ?? null,
          requiredSignature: patch.requiredSignature ?? false,
          archived: patch.archived ?? false,
          categoryId: patch.category?.id ?? null,
          locationId: patch.location?.id ?? null,
          teamId: patch.team?.id ?? null,
          primaryUserId: patch.primaryUser?.id ?? null,
          assetId: patch.asset?.id ?? null,
        };
    const [after] = await tx
      .update(workOrder)
      .set({ ...fields, imageId, firstTimeToReact: before.firstTimeToReact ?? new Date(), ...updatedByActor() })
      .where(eq(workOrder.id, id))
      .returning();
    if (!attachmentsOnly) {
      await tx.delete(workOrderAssignedTo).where(eq(workOrderAssignedTo.workOrderId, id));
      await tx.delete(workOrderCustomers).where(eq(workOrderCustomers.workOrderId, id));
      const assigned = unique(patch.assignedTo?.map((u) => u.id));
      const customers = unique(patch.customers?.map((c) => c.id));
      if (assigned.length)
        await tx.insert(workOrderAssignedTo).values(assigned.map((assignedToId) => ({ workOrderId: id, assignedToId })));
      if (customers.length)
        await tx.insert(workOrderCustomers).values(customers.map((customersId) => ({ workOrderId: id, customersId })));
      if (patch.customFields?.length)
        await setCustomFieldValues("WORK_ORDER", "workOrderId", id, patch.customFields, tx);
    }
    await recordWorkOrderRevision(before, after!, tx);
    return { before, after: after!, usersBefore, links };
  });
  await afterWorkOrderPatched(outcome, attachmentsOnly ? null : patch);
}

async function afterWorkOrderPatched(
  outcome: {
    before: WorkOrderRow;
    after: WorkOrderRow;
    usersBefore: number[];
    links: { assigned: number[]; customers: number[] };
  },
  patch: WorkOrderPatch | null,
): Promise<void> {
  const { before, after, usersBefore, links } = outcome;
  const changed: string[] = [];
  if (patch) {
    if (before.assetId !== after.assetId) changed.push("ASSET");
    if (!sameIds(patch.assignedTo, links.assigned)) changed.push("ASSIGNEES");
    if (before.categoryId !== after.categoryId) changed.push("CATEGORY");
    if (before.description !== after.description) changed.push("DESCRIPTION");
    if (before.dueDate?.getTime() !== after.dueDate?.getTime()) changed.push("DUE_DATE");
    if (before.estimatedDuration !== after.estimatedDuration) changed.push("ESTIMATED_DURATION");
    if (before.locationId !== after.locationId) changed.push("LOCATION");
    if (before.priority !== after.priority) changed.push("PRIORITY");
    if (before.title !== after.title) changed.push("TITLE");
    if (before.teamId !== after.teamId) changed.push("TEAM");
    if (!sameIds(patch.customers, links.customers)) changed.push("CUSTOMERS");
  }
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

export async function emitCategoryChange(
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
  if (!canDeleteWorkOrder(row)) throw forbidden();
  const serialize = await workOrderShow(id);
  await db.transaction(async (tx) => {
    const locked = await lockWorkOrder(id, tx);
    await assertUnusedWorkOrder(tx, id);
    await recordWorkOrderRevision(locked, null, tx);
    await tx.update(request).set({ workOrderId: null }).where(eq(request.workOrderId, id));
    await tx.delete(workOrder).where(eq(workOrder.id, id));
  });
  // Company people who can see settings and accept e-mail.
  const admins = await db.query.ownUser.findMany({
    where: and(eq(ownUser.companyId, me.companyId), eq(ownUser.enabled, true)),
    columns: { email: true, roleId: true, userSettingsId: true },
  });
  const to = await settingsViewers(admins);
  if (to.length)
    await sendMail({
      to,
      subjectKey: "email.deletedWorkOrderSubject",
      template: "deleted-work-order",
      params: {
        workOrdersLink: `${config.APP_URL}/app/work-orders`,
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

async function settingsViewers(users: { email: string; roleId: number | null; userSettingsId: number | null }[]) {
  const viewers = await rolesViewingSettings(users.map((u) => u.roleId));
  const settingsIds = users.flatMap((u) => u.userSettingsId ?? []);
  if (!settingsIds.length) return [];
  const notified = await db
    .select({ id: userSettings.id })
    .from(userSettings)
    .where(and(inArray(userSettings.id, settingsIds), eq(userSettings.emailNotified, true)));
  const accepting = new Set(notified.map((s) => s.id));
  return users
    .filter((u) => u.roleId && viewers.has(u.roleId) && u.userSettingsId && accepting.has(u.userSettingsId))
    .map((u) => u.email);
}

export async function rolesViewingSettings(roleIds: (number | null)[]): Promise<Set<number>> {
  const ids = [...new Set(roleIds.filter((id) => id !== null))];
  if (!ids.length) return new Set();
  const rows = await db.query.roleViewPermissions.findMany({
    where: (t, { and, eq, inArray }) =>
      and(inArray(t.roleId, ids), eq(t.viewPermissions, PermissionEntity.indexOf("SETTINGS"))),
  });
  return new Set(rows.map((r) => r.roleId!));
}

/** Adds files the actor can see; returns the work order's files. */
export async function addWorkOrderFiles(id: number, fileIds: number[]) {
  const row = await findWorkOrder(id);
  if (row.companyId !== actor().companyId) throw notFound();
  if (!(await canEditWorkOrder(row))) throw forbidden();
  for (const fileId of fileIds) await assertAttachable(fileId, true);
  const current = new Set((await workOrderFileRows(id)).map((f) => f.id));
  const additions = unique(fileIds).filter((fileId) => !current.has(fileId));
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

