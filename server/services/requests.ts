/** Work requests (Java RequestService): create, show, approve, reject. */
import { and, eq, exists, inArray, isNotNull, isNull, or, type SQL, sql } from "drizzle-orm";
import {
  asset,
  db,
  file,
  ownUser,
  request,
  requestAssignedTo,
  requestCustomers,
  requestFiles,
  requestPortal,
  role,
  roleViewPermissions,
  type Tx,
  userSettings,
  workOrder,
} from "../db/index.ts";
import { config } from "../config.ts";
import { type Actor, actor, loadActor, runAs } from "../lib/context.ts";
import { fileMini } from "../lib/dto.ts";
import { sendMail } from "../lib/emails.ts";
import { AssetStatus, enumName, PermissionEntity, Priority, RoleCode } from "../lib/enums.ts";
import { HttpError, notFound } from "../lib/errors.ts";
import { notify } from "../lib/notifications.ts";
import { can } from "../lib/permissions.ts";
import type { FilterField, SearchFields } from "../lib/search.ts";
import { nextCustomId } from "../lib/sequence.ts";
import { emitWebhook } from "../lib/webhooks.ts";
import { applyRequestWorkflows, runWorkflows } from "../lib/workflows.ts";
import { changeStatusIn, type Effect } from "./asset-status.ts";
import { assertCanEditAsset, runEffects } from "./assets.ts";
import { customFieldValuesByOwner, type CustomFieldValueInput, setCustomFieldValues } from "./custom-fields.ts";
import { workers } from "./planning-base.ts";
import { grouped, miniOf, workOrderBaseShows } from "./work-order-dto.ts";
import { afterWorkOrderCreated, createWorkOrder } from "./work-orders.ts";

export type RequestRow = typeof request.$inferSelect;
export type RequestInsert = typeof request.$inferInsert;

export const requestSearchFields: SearchFields = {
  id: request.id,
  title: request.title,
  customId: request.customId,
  description: request.description,
  contact: request.contact,
  cancelled: request.cancelled,
  cancellationReason: request.cancellationReason,
  estimatedDuration: request.estimatedDuration,
  dueDate: request.dueDate,
  estimatedStartDate: request.estimatedStartDate,
  requiredSignature: request.requiredSignature,
  image: request.imageId,
  category: request.categoryId,
  location: request.locationId,
  team: request.teamId,
  primaryUser: request.primaryUserId,
  asset: request.assetId,
  workOrder: request.workOrderId,
  requestPortal: request.requestPortalId,
  audioDescription: request.audioDescriptionId,
  company: request.companyId,
  createdBy: request.createdBy,
  createdAt: request.createdAt,
  updatedAt: request.updatedAt,
  // Only for sorting: filtering on these two is handled by `requestStateWhere`.
  priority: request.priority,
  assignedTo: {
    column: requestAssignedTo.assignedToId,
    exists: (c) => exists(db.select({ x: sql`1` }).from(requestAssignedTo).where(and(eq(requestAssignedTo.requestId, request.id), c))),
  },
  customers: {
    column: requestCustomers.customersId,
    exists: (c) => exists(db.select({ x: sql`1` }).from(requestCustomers).where(and(eq(requestCustomers.requestId, request.id), c))),
  },
  files: {
    column: requestFiles.filesId,
    exists: (c) => exists(db.select({ x: sql`1` }).from(requestFiles).where(and(eq(requestFiles.requestId, request.id), c))),
  },
};

/** The `status` and `priority` filters look at the request and at the work order it became. */
export function requestStateWhere(filters: FilterField[]): SQL | undefined {
  const parts: (SQL | undefined)[] = [];
  const priorities = (filters.find((f) => f.field === "priority")?.values ?? [])
    .map((v) => Priority.indexOf(v as Priority))
    .filter((v) => v >= 0);
  if (priorities.length) {
    const ofWorkOrder = db.select({ x: sql`1` }).from(workOrder).where(and(eq(workOrder.id, request.workOrderId), inArray(workOrder.priority, priorities)));
    parts.push(or(exists(ofWorkOrder), inArray(request.priority, priorities)));
  }
  const status = filters.find((f) => f.field === "status");
  if (status) {
    const states = (status.values ?? []).flatMap((value) => {
      if (value === "CANCELLED") return [eq(request.cancelled, true)];
      if (value === "APPROVED") return [isNotNull(request.workOrderId)];
      if (value === "PENDING") return [and(isNull(request.workOrderId), eq(request.cancelled, false))!];
      return [];
    });
    parts.push(states.length ? or(...states) : sql`false`);
  }
  return and(...parts);
}

export async function assignedByRequest(ids: number[], tx: Tx | typeof db = db): Promise<Map<number, number[]>> {
  if (!ids.length) return new Map();
  const rows = await tx.select().from(requestAssignedTo).where(inArray(requestAssignedTo.requestId, ids));
  return grouped(rows, (r) => r.requestId, (r) => r.assignedToId);
}

/** Java `Request.canBeViewedBy`. */
export async function canViewRequest(row: RequestRow): Promise<boolean> {
  const who = actor();
  if (!can("view", "REQUESTS")) return false;
  if (can("viewOther", "REQUESTS") || row.createdBy === who.id) return true;
  return (await workers(row, (await assignedByRequest([row.id])).get(row.id) ?? [])).includes(who.id);
}

/** `RequestShowDTO`, in the order of the rows. */
export async function requestShows(rows: RequestRow[]): Promise<Record<string, unknown>[]> {
  const ids = rows.map((r) => r.id);
  if (!ids.length) return [];
  const audioIds = rows.map((r) => r.audioDescriptionId).filter((id) => id !== null);
  const workOrderIds = rows.map((r) => r.workOrderId).filter((id) => id !== null);
  const portalIds = rows.map((r) => r.requestPortalId).filter((id) => id !== null);
  const [assignedTo, customers, files, customFieldValues, audio, orders, portals] = await Promise.all([
    assignedByRequest(ids),
    db.select().from(requestCustomers).where(inArray(requestCustomers.requestId, ids)),
    db.select().from(requestFiles).where(inArray(requestFiles.requestId, ids)),
    customFieldValuesByOwner("requestId", ids),
    audioIds.length ? db.select().from(file).where(inArray(file.id, audioIds)) : [],
    workOrderIds.length ? db.select().from(workOrder).where(inArray(workOrder.id, workOrderIds)) : [],
    portalIds.length ? db.select().from(requestPortal).where(inArray(requestPortal.id, portalIds)) : [],
  ]);
  const base = await workOrderBaseShows(rows, {
    assignedTo,
    customers: grouped(customers, (r) => r.requestId, (r) => r.customersId),
    files: grouped(files, (r) => r.requestId, (r) => r.filesId),
    customFieldValues,
  });
  return rows.map((row, i) => {
    const order = orders.find((o) => o.id === row.workOrderId);
    const portal = portals.find((p) => p.id === row.requestPortalId);
    return {
      ...base[i],
      cancelled: row.cancelled,
      cancellationReason: row.cancellationReason,
      workOrder: order ? miniOf(order) : null,
      audioDescription: fileMini(audio.find((f) => f.id === row.audioDescriptionId)),
      customId: row.customId,
      requestPortal: portal
        ? {
            id: portal.id,
            createdBy: portal.createdBy,
            updatedBy: portal.updatedBy,
            createdAt: portal.createdAt,
            updatedAt: portal.updatedAt,
            title: portal.title,
            uuid: portal.uuid,
          }
        : null,
      contact: row.contact,
    };
  });
}

export const requestShow = async (row: RequestRow) => (await requestShows([row]))[0]!;

export async function writeRequestLinks(tx: Tx, id: number, links: { assignedTo: number[]; customers: number[]; files: number[] }): Promise<void> {
  await tx.delete(requestAssignedTo).where(eq(requestAssignedTo.requestId, id));
  await tx.delete(requestCustomers).where(eq(requestCustomers.requestId, id));
  await tx.delete(requestFiles).where(eq(requestFiles.requestId, id));
  if (links.assignedTo.length) await tx.insert(requestAssignedTo).values(links.assignedTo.map((assignedToId) => ({ requestId: id, assignedToId })));
  if (links.customers.length) await tx.insert(requestCustomers).values(links.customers.map((customersId) => ({ requestId: id, customersId })));
  if (links.files.length) await tx.insert(requestFiles).values(links.files.map((filesId) => ({ requestId: id, filesId })));
}

/** Company people a request concerns: roles by code, or anyone who manages settings. */
async function companyPeople(companyId: number) {
  return db
    .select({
      id: ownUser.id,
      email: ownUser.email,
      enabled: ownUser.enabled,
      code: role.code,
      emailNotified: userSettings.emailNotified,
      settings: roleViewPermissions.viewPermissions,
    })
    .from(ownUser)
    .innerJoin(role, eq(role.id, ownUser.roleId))
    .leftJoin(userSettings, eq(userSettings.id, ownUser.userSettingsId))
    .leftJoin(roleViewPermissions, and(eq(roleViewPermissions.roleId, role.id), eq(roleViewPermissions.viewPermissions, PermissionEntity.indexOf("SETTINGS"))))
    .where(eq(ownUser.companyId, companyId));
}

export interface NewRequest {
  values: Omit<RequestInsert, "companyId" | "customId" | "cancelled" | "isDemo">;
  links: { assignedTo: number[]; customers: number[]; files: number[] };
  customFields: CustomFieldValueInput[];
}

/** Saves a request, then tells the webhooks, the managers and the workflow rules about it. */
export async function createRequest(
  input: NewRequest,
  company: { id: number; settingsId: number },
  requesterName: string,
  locale: Actor["locale"],
): Promise<RequestRow> {
  const row = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(request)
      .values({
        ...input.values,
        companyId: company.id,
        customId: await nextCustomId("request", company.id, tx),
        cancelled: false,
        isDemo: false,
      })
      .returning();
    await writeRequestLinks(tx, created!.id, input.links);
    if (input.customFields.length) {
      await setCustomFieldValues("WORK_ORDER", "requestId", created!.id, input.customFields, tx, company.settingsId);
    }
    return created!;
  });
  await emitWebhook(company.id, "NEW_REQUEST", { requestId: row.id }, { serialize: await requestShow(row) });

  const managers = (await companyPeople(company.id)).filter(
    (u) => (u.enabled && u.settings !== null) || u.code === RoleCode.indexOf("LIMITED_ADMIN"),
  );
  await notify({ userIds: managers.map((u) => u.id), type: "REQUEST", resourceId: row.id, messageKey: "newRequest", params: {} });
  if (managers.length) {
    await sendMail({
      to: managers.map((u) => u.email),
      subjectKey: "email.newRequestSubject",
      template: "new-request",
      params: { requestLink: `${config.APP_URL}/requests/${row.id}`, requestTitle: row.title, requester: requesterName },
      locale,
    });
  }
  await runWorkflows("REQUEST_CREATED", company.id, row.id);
  return row;
}

/** E-mail of the limited administrators (and the requester) when a request is decided. */
async function mailDecision(requesterId: number | null, mail: { subjectKey: string; template: string; params: Record<string, unknown> }): Promise<void> {
  const people = await companyPeople(actor().companyId);
  const to = people.filter((u) => u.code === RoleCode.indexOf("LIMITED_ADMIN") && u.enabled && u.emailNotified).map((u) => u.email);
  const requester = people.find((u) => u.id === requesterId);
  if (requester) to.push(requester.email);
  if (to.length) await sendMail({ to: [...new Set(to)], ...mail, locale: actor().locale });
}

async function notifyDecision(
  row: RequestRow,
  workOrderId: number | null,
  keys: { requester: string; admins: string },
): Promise<void> {
  const who = actor();
  const target = workOrderId === null ? ({ type: "INFO", resourceId: row.id } as const) : ({ type: "WORK_ORDER", resourceId: workOrderId } as const);
  if (row.createdBy !== null) {
    await notify({ userIds: [row.createdBy], ...target, messageKey: keys.requester, params: { title: row.title }, includeActor: true });
  }
  const admins = (await companyPeople(who.companyId)).filter((u) => u.code === RoleCode.indexOf("LIMITED_ADMIN") && u.id !== who.id);
  await notify({
    userIds: admins.map((u) => u.id),
    ...target,
    messageKey: keys.admins,
    params: { user: `${who.firstName} ${who.lastName}`, title: row.title },
  });
}

/** Locks the request; two approvals at once must not make two work orders. */
async function lockRequest(tx: Tx, id: number): Promise<RequestRow> {
  const [row] = await tx.select().from(request).where(and(eq(request.id, id), eq(request.companyId, actor().companyId))).for("update");
  if (!row) throw notFound();
  return row;
}

/**
 * Turns a request into a work order as the current actor. A workflow approval (`fromWorkflow`) does
 * not run the approval rules again and is a no-op when the request is already approved.
 */
export async function approveRequest(id: number, assetStatus: AssetStatus | null, fromWorkflow: boolean): Promise<number> {
  const who = actor();
  const effects: Effect[] = [];
  const outcome = await db.transaction(async (tx) => {
    let row = await lockRequest(tx, id);
    if (row.workOrderId !== null) {
      if (fromWorkflow) return { workOrderId: row.workOrderId, created: null };
      throw new HttpError(406, "planning.requestAlreadyApproved");
    }
    if (row.cancelled) throw new HttpError(406, "planning.requestCancelled");
    if (!fromWorkflow) {
      await applyRequestWorkflows("REQUEST_APPROVED", row.companyId, id, tx);
      row = await lockRequest(tx, id);
      if (row.workOrderId !== null) return { workOrderId: row.workOrderId, created: null };
    }

    if (!fromWorkflow && row.assetId !== null && assetStatus !== null) {
      await assertCanEditAsset(row.assetId);
      await changeStatusIn(tx, row.assetId, assetStatus, effects);
    }

    const assigned = (await assignedByRequest([id], tx)).get(id) ?? [];
    const customers = await tx.select().from(requestCustomers).where(eq(requestCustomers.requestId, id));
    const files = await tx.select().from(requestFiles).where(eq(requestFiles.requestId, id));
    const fields = (await customFieldValuesByOwner("requestId", [id])).get(id) ?? [];
    const workOrderId = await createWorkOrder({
      companyId: row.companyId,
      createdBy: who.id,
      title: row.title,
      description: row.description,
      priority: enumName(Priority, row.priority) ?? "NONE",
      estimatedDuration: row.estimatedDuration,
      requiredSignature: row.requiredSignature,
      imageId: row.imageId,
      categoryId: row.categoryId,
      locationId: row.locationId,
      teamId: row.teamId,
      primaryUserId: row.primaryUserId ?? (who.preferences.autoAssignRequests ? who.id : null),
      assetId: row.assetId,
      assignedToIds: assigned,
      customerIds: customers.map((c) => c.customersId),
      fileIds: files.map((f) => f.filesId),
      customFields: fields.map((f) => ({ id: f.customField.id as number, value: f.value ?? "" })),
      parentRequestId: id,
      tx,
    });
    if (fromWorkflow && row.assetId !== null && assetStatus !== null) {
      await tx.update(asset).set({ status: AssetStatus.indexOf(assetStatus) }).where(and(eq(asset.id, row.assetId), eq(asset.companyId, row.companyId)));
    }
    return { workOrderId, created: row };
  });
  const { created: row, workOrderId } = outcome;
  if (!row) return workOrderId;

  await runEffects(effects);
  await afterWorkOrderCreated(workOrderId);
  await emitWebhook(
    row.companyId,
    "WORK_REQUEST_STATUS_CHANGE",
    { requestId: id, requestTitle: row.title, previousStatus: "PENDING", newStatus: "APPROVED", workOrderId },
    { serialize: await requestShow({ ...row, workOrderId }) },
  );
  await notifyDecision(row, workOrderId, { requester: "requestApproved", admins: "requestApprovedLimited" });
  await mailDecision(row.createdBy, {
    subjectKey: "email.requestApprovedSubject",
    template: "approved-request",
    params: { workOrderLink: `${config.APP_URL}/work-orders/${workOrderId}`, workOrderTitle: row.title },
  });
  return workOrderId;
}

export async function cancelRequest(id: number, reason: string): Promise<RequestRow> {
  const saved = await db.transaction(async (tx) => {
    const row = await lockRequest(tx, id);
    if (row.workOrderId !== null) throw new HttpError(406, "planning.requestAlreadyApproved");
    if (row.cancelled) throw new HttpError(406, "planning.requestAlreadyCancelled");
    if (!reason.trim()) throw new HttpError(406, "planning.reasonRequired");
    await tx.update(request).set({ cancellationReason: reason, cancelled: true, updatedBy: actor().id }).where(eq(request.id, id));
    await applyRequestWorkflows("REQUEST_REJECTED", row.companyId, id, tx);
    return lockRequest(tx, id);
  });
  await emitWebhook(
    saved.companyId,
    "WORK_REQUEST_STATUS_CHANGE",
    { requestId: id, requestTitle: saved.title, previousStatus: "PENDING", newStatus: "CANCELLED", cancellationReason: reason },
    { serialize: await requestShow(saved) },
  );
  await notifyDecision(saved, null, { requester: "requestRejected", admins: "requestRejectedLimited" });
  await mailDecision(saved.createdBy, {
    subjectKey: "email.requestRejectedSubject",
    template: "rejected-request",
    params: { requestLink: `${config.APP_URL}/requests/${id}`, requestTitle: saved.title },
  });
  return saved;
}

/** Runs `fn` as the company owner; public submissions and workflow rules have no signed-in manager. */
export async function asCompanyOwner<T>(companyId: number, fn: () => Promise<T>): Promise<T | null> {
  const [owner] = await db.select({ id: ownUser.id }).from(ownUser).where(and(eq(ownUser.companyId, companyId), eq(ownUser.ownsCompany, true))).limit(1);
  const who = owner ? await loadActor(owner.id) : null;
  return who ? runAs(who, fn) : null;
}
