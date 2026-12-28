/** Work requests (Java RequestService): create, show, approve, reject. */
import { and, eq, exists, inArray, isNotNull, isNull, or, type SQL, sql } from "drizzle-orm";
import { db, file, ownUser, request, requestAssignedTo, requestPortal, type Tx, workOrder, tTeamUserAssociations } from "../db/index.ts";
import { appLinks } from "../lib/app-links.ts";
import { type Actor, actor, loadActor, runAs } from "../lib/context.ts";
import { fileMini, byIds, auditFields } from "../lib/dto.ts";
import { sendMail } from "../lib/emails.ts";
import { AssetStatus, Priority } from "../lib/enums.ts";
import { conflict, HttpError, notFound } from "../lib/errors.ts";
import { notify } from "../lib/notifications.ts";
import { can } from "../lib/permissions.ts";
import type { FilterField, SearchFields } from "../lib/search.ts";
import { nextCustomId } from "../lib/sequence.ts";
import { emitWebhook } from "../lib/webhooks.ts";
import { applyRequestWorkflows, runRequestWorkflows, type StillMeets } from "./workflows.ts";
import { changeStatusIn } from "./asset-status.ts";
import { assertCanEditAsset } from "./assets.ts";
import { customFieldValuesByOwner, type CustomFieldValueInput, setCustomFieldValues } from "./custom-fields.ts";
import { type BaseInput, baseLinks, workers, workOrderFrom, writeBaseLinks } from "./planning-base.ts";
import { miniOf, workOrderBaseShows } from "./work-order-dto.ts";
import { createWorkOrder } from "./work-orders.ts";
import { joined, linked } from "./links.ts";
import { listedCompanies } from "../lib/tenant.ts";
import { settingsManagers, limitedAdmins, mailRecipients } from "./audience.ts";
import { type AfterCommit, afterCommit } from "../lib/after-commit.ts";

export type RequestRow = typeof request.$inferSelect;
export type RequestInsert = typeof request.$inferInsert;

const links = baseLinks.request;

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
  assignedTo: joined(links.assignedTo, request.id),
  customers: joined(links.customers, request.id),
  files: joined(links.files, request.id),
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

/** Java `Request.canBeViewedBy`. `requestListScope` says the same in SQL. */
export async function canViewRequest(row: RequestRow): Promise<boolean> {
  if (!can("view", "REQUESTS")) return false;
  return can("viewOther", "REQUESTS") || row.createdBy === actor().id || (await worksOnRequest(row));
}

/** Its creator and the people it is assigned to may edit it too, while they may view requests. */
export async function canEditRequest(row: RequestRow): Promise<boolean> {
  if (can("editOther", "REQUESTS")) return true;
  return can("view", "REQUESTS") && (row.createdBy === actor().id || (await worksOnRequest(row)));
}

/** Whether the actor is the primary user, in the team or assigned. */
async function worksOnRequest(row: RequestRow): Promise<boolean> {
  return (await workers(row, (await linked(links.assignedTo, [row.id])).get(row.id) ?? [])).includes(actor().id);
}

/** The requests a list shows: what `canViewRequest` allows, in the companies the actor looks at. */
export function requestListScope(): SQL | undefined {
  const who = actor();
  if (who.isSuperAdmin) return undefined;
  const mine = or(
    eq(request.createdBy, who.id),
    eq(request.primaryUserId, who.id),
    inArray(request.teamId, db.select({ id: tTeamUserAssociations.idTeam }).from(tTeamUserAssociations).where(eq(tTeamUserAssociations.idUser, who.id))),
    joined(links.assignedTo, request.id).exists(eq(requestAssignedTo.assignedToId, who.id)),
  );
  return and(inArray(request.companyId, listedCompanies()), can("viewOther", "REQUESTS") ? undefined : mine);
}

/** `RequestShowDTO`, in the order of the rows. */
export async function requestShows(rows: RequestRow[]): Promise<Record<string, unknown>[]> {
  const [base, audio, orders, portals] = await Promise.all([
    workOrderBaseShows(rows, links),
    byIds(file, rows.map((r) => r.audioDescriptionId)),
    byIds(workOrder, rows.map((r) => r.workOrderId)),
    byIds(requestPortal, rows.map((r) => r.requestPortalId)),
  ]);
  return rows.map((row, i) => {
    const order = orders.get(row.workOrderId ?? 0);
    const portal = portals.get(row.requestPortalId ?? 0);
    return {
      ...base[i],
      cancelled: row.cancelled,
      cancellationReason: row.cancellationReason,
      workOrder: order ? miniOf(order) : null,
      audioDescription: fileMini(audio.get(row.audioDescriptionId ?? 0)),
      customId: row.customId,
      requestPortal: portal
        ? { ...auditFields(portal), title: portal.title, uuid: portal.uuid }
        : null,
      contact: row.contact,
    };
  });
}

export const requestShow = async (row: RequestRow) => (await requestShows([row]))[0]!;

export interface NewRequest {
  values: Omit<RequestInsert, "companyId" | "customId" | "cancelled" | "isDemo">;
  links: Partial<Pick<BaseInput, "assignedTo" | "customers" | "files">>;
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
    await writeBaseLinks(tx, links, created!.id, input.links);
    await setCustomFieldValues("WORK_ORDER", "requestId", created!.id, input.customFields, tx, company.settingsId);
    return created!;
  });
  await emitWebhook(company.id, "NEW_REQUEST", { requestId: row.id }, { serialize: await requestShow(row) });

  const deciders = [...(await settingsManagers(company.id)), ...(await limitedAdmins(company.id))];
  await notify({ userIds: deciders, type: "REQUEST", resourceId: row.id, messageKey: "newRequest", params: {} });
  await sendMail({
    to: await mailRecipients(deciders, "requests"),
    subjectKey: "email.newRequestSubject",
    template: "new-request",
    params: { requestLink: appLinks.request(row.id), requestTitle: row.title, requester: requesterName },
    locale,
  });
  await runRequestWorkflows(company.id, row.id, (assetStatus, stillMeets) =>
    asCompanyOwner(company.id, () => approveRequest(row.id, assetStatus, { stillMeets })),
  );
  return row;
}

/** Tells the requester and the limited administrators what was decided. */
async function announceDecision(
  row: RequestRow,
  workOrderId: number | null,
  keys: { requester: string; admins: string },
  mail: { subjectKey: string; template: string; params: Record<string, unknown> },
): Promise<void> {
  const who = actor();
  const target = workOrderId === null ? ({ type: "INFO", resourceId: row.id } as const) : ({ type: "WORK_ORDER", resourceId: workOrderId } as const);
  const requester = row.createdBy === null ? [] : [row.createdBy];
  const admins = await limitedAdmins(row.companyId);
  await notify({ userIds: requester, ...target, messageKey: keys.requester, params: { title: row.title }, includeActor: true });
  await notify({ userIds: admins, ...target, messageKey: keys.admins, params: { user: `${who.firstName} ${who.lastName}`, title: row.title } });
  await sendMail({ to: await mailRecipients([...requester, ...admins], "requests"), ...mail, locale: who.locale });
}

/** Locks the request; two approvals at once must not make two work orders. */
async function lockRequest(tx: Tx, id: number): Promise<RequestRow> {
  const [row] = await tx.select().from(request).where(and(eq(request.id, id), eq(request.companyId, actor().companyId))).for("update");
  if (!row) throw notFound();
  return row;
}

/**
 * Turns a request into a work order as the current actor. A workflow's approval passes `stillMeets`: it does not
 * run the approval rules again, and is a no-op when the request is already approved or no longer meets its rule.
 * `seen`: the `updatedAt` of the request the person decided on; one that changed since is not approved.
 */
export async function approveRequest(
  id: number,
  assetStatus: AssetStatus | null,
  { stillMeets, seen = null }: { stillMeets?: StillMeets; seen?: Date | null } = {},
): Promise<number | null> {
  const who = actor();
  const effects: AfterCommit[] = [];
  const outcome = await db.transaction(async (tx) => {
    let row = await lockRequest(tx, id);
    if (row.workOrderId !== null) {
      if (stillMeets) return { workOrderId: row.workOrderId, created: null };
      throw new HttpError(406, "planning.requestAlreadyApproved");
    }
    if (row.cancelled) throw new HttpError(406, "planning.requestCancelled");
    if (seen && seen.getTime() !== row.updatedAt.getTime()) throw conflict("planning.requestChanged");
    if (stillMeets) {
      if (!(await stillMeets(row, tx))) return { workOrderId: null, created: null };
    } else {
      await applyRequestWorkflows("REQUEST_APPROVED", row.companyId, id, tx);
      row = await lockRequest(tx, id);
      if (row.workOrderId !== null) return { workOrderId: row.workOrderId, created: null };
    }

    if (row.assetId !== null && assetStatus !== null) {
      if (!stillMeets) await assertCanEditAsset(row.assetId);
      // A downtime already recorded for now must not undo the approval.
      await changeStatusIn(tx, row.assetId, assetStatus, effects, { keepExisting: true });
    }

    const customers = await linked(links.customers, [id], tx);
    const fields = (await customFieldValuesByOwner("requestId", [id], tx)).get(id) ?? [];
    const source = await workOrderFrom(row, links, tx);
    const workOrderId = await createWorkOrder(
      tx,
      {
        ...source,
        primaryUserId: source.primaryUserId ?? (who.preferences.autoAssignRequests ? who.id : null),
        customerIds: customers.get(id),
        customFields: fields.map((f) => ({ id: f.customField.id as number, value: f.value ?? "" })),
        parentRequestId: id,
      },
      effects,
    );
    return { workOrderId, created: row };
  });
  const { created: row, workOrderId } = outcome;
  if (!row || workOrderId === null) return workOrderId;

  await afterCommit(effects);
  await emitWebhook(
    row.companyId,
    "WORK_REQUEST_STATUS_CHANGE",
    { requestId: id, requestTitle: row.title, previousStatus: "PENDING", newStatus: "APPROVED", workOrderId },
    { serialize: await requestShow({ ...row, workOrderId }) },
  );
  await announceDecision(row, workOrderId, { requester: "requestApproved", admins: "requestApprovedLimited" }, {
    subjectKey: "email.requestApprovedSubject",
    template: "approved-request",
    params: { workOrderLink: appLinks.workOrder(workOrderId), workOrderTitle: row.title },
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
  await announceDecision(saved, null, { requester: "requestRejected", admins: "requestRejectedLimited" }, {
    subjectKey: "email.requestRejectedSubject",
    template: "rejected-request",
    params: { requestLink: appLinks.request(id), requestTitle: saved.title },
  });
  return saved;
}

/** Runs `fn` as the company owner; public submissions and workflow rules have no signed-in manager. */
export async function asCompanyOwner<T>(companyId: number, fn: () => Promise<T>): Promise<T | null> {
  const [owner] = await db.select({ id: ownUser.id }).from(ownUser).where(and(eq(ownUser.companyId, companyId), eq(ownUser.ownsCompany, true))).limit(1);
  const who = owner ? await loadActor(owner.id) : null;
  return who ? runAs(who, fn) : null;
}
