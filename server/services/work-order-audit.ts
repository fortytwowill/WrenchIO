/**
 * The Hibernate Envers rows (`revinfo` + `work_order_aud`) that work order history is read from.
 * Every write to `work_order` records one revision here.
 */
import { and, asc, eq } from "drizzle-orm";
import {
  asset,
  db,
  location,
  ownUser,
  preventiveMaintenance,
  request,
  revinfo,
  team,
  workOrderAud,
  workOrderCategory,
  type Tx,
  workOrder,
} from "../db/index.ts";
import { actorOrNull } from "../lib/context.ts";
import { byIds, type UserMini, userMinis } from "../lib/dto.ts";
import { enumName, Priority, StatusStatus } from "../lib/enums.ts";
import { t } from "../i18n/index.ts";
import type { Locale } from "../i18n/locales.ts";
import { localeOfLanguage } from "../lib/recipients.ts";
import type { WorkOrderRow } from "./work-order-access.ts";
import { updatedByActor } from "../lib/audit.ts";

/** Audited column → its "modified" flag column. */
const AUDITED = {
  dueDate: "dueDateMod",
  priority: "priorityMod",
  estimatedDuration: "estimatedDurationMod",
  estimatedStartDate: "estimatedStartDateMod",
  description: "descriptionMod",
  title: "titleMod",
  requiredSignature: "requiredSignatureMod",
  imageId: "imageMod",
  categoryId: "categoryMod",
  locationId: "locationMod",
  teamId: "teamMod",
  primaryUserId: "primaryUserMod",
  assetId: "assetMod",
  completedById: "completedByMod",
  completedOn: "completedOnMod",
  status: "statusMod",
  signature: "signatureMod",
  archived: "archivedMod",
  parentRequestId: "parentRequestMod",
  parentPreventiveMaintenanceId: "parentPreventiveMaintenanceMod",
  feedback: "feedbackMod",
  customId: "customIdMod",
  isDemo: "isDemoMod",
} as const;

const same = (a: unknown, b: unknown): boolean =>
  a instanceof Date && b instanceof Date ? a.getTime() === b.getTime() : a === b;

/** `before` null: insert. `after` null: delete. Writes nothing when no audited column changed. */
export async function recordWorkOrderRevision(
  before: WorkOrderRow | null,
  after: WorkOrderRow | null,
  tx: Tx | typeof db = db,
): Promise<void> {
  const current = (after ?? before)!;
  const values: Record<string, unknown> = {};
  let changed = !before || !after;
  for (const [column, flag] of Object.entries(AUDITED)) {
    const key = column as keyof typeof AUDITED;
    const next = after?.[key] ?? null;
    const previous = before?.[key] ?? null;
    const modified = !same(previous, next);
    values[flag] = modified;
    values[column] = next;
    if (modified) changed = true;
  }
  if (!changed) return;
  const [revision] = await tx
    .insert(revinfo)
    .values({ revtstmp: Date.now(), userId: actorOrNull()?.id ?? null })
    .returning({ rev: revinfo.rev });
  await tx.insert(workOrderAud).values({
    ...values,
    rev: revision!.rev,
    revtype: !before ? 0 : after ? 1 : 2,
    id: current.id,
  } as typeof workOrderAud.$inferInsert);
}

/** Changes a work order and records the revision its history is read from. The caller holds the row lock. */
export async function updateWorkOrder(tx: Tx, before: WorkOrderRow, patch: Partial<typeof workOrder.$inferInsert>): Promise<WorkOrderRow> {
  const [after] = await tx
    .update(workOrder)
    .set({ ...updatedByActor(), ...patch })
    .where(eq(workOrder.id, before.id))
    .returning();
  await recordWorkOrderRevision(before, after!, tx);
  return after!;
}

/** Stamps the first time someone worked on a work order. */
export async function markReacted(tx: Tx, row: WorkOrderRow): Promise<void> {
  if (!row.firstTimeToReact) await tx.update(workOrder).set({ firstTimeToReact: new Date() }).where(eq(workOrder.id, row.id));
}

export interface HistoryEntry {
  id: null;
  revision: number;
  createdBy: null;
  updatedBy: null;
  createdAt: Date;
  updatedAt: null;
  name: string;
  user: UserMini | null;
}

/** One line per modification revision (inserts and deletes are not history), oldest first. */
export async function workOrderHistoryEntries(workOrderId: number, companyLocale: Locale): Promise<HistoryEntry[]> {
  const rows = await db
    .select({ aud: workOrderAud, at: revinfo.revtstmp, userId: revinfo.userId })
    .from(workOrderAud)
    .innerJoin(revinfo, eq(revinfo.rev, workOrderAud.rev))
    .where(and(eq(workOrderAud.id, workOrderId), eq(workOrderAud.revtype, 1)))
    .orderBy(asc(workOrderAud.rev));
  if (!rows.length) return [];
  const audits = rows.map((r) => r.aud);
  const timeZone = actorOrNull()?.preferences.timeZone || "UTC";
  const minis = await userMinis(rows.map((r) => r.userId));
  const [users, categories, locations, teams, assets, requests, maintenances] = await Promise.all([
    byIds(ownUser, [...rows.map((r) => r.userId), ...audits.flatMap((a) => [a.primaryUserId, a.completedById])]),
    byIds(workOrderCategory, audits.map((a) => a.categoryId)),
    byIds(location, audits.map((a) => a.locationId)),
    byIds(team, audits.map((a) => a.teamId)),
    byIds(asset, audits.map((a) => a.assetId)),
    byIds(request, audits.map((a) => a.parentRequestId)),
    byIds(preventiveMaintenance, audits.map((a) => a.parentPreventiveMaintenanceId)),
  ]);
  const fullName = (id: number | null) => {
    const user = id ? users.get(id) : undefined;
    return user ? `${user.firstName} ${user.lastName}` : null;
  };
  return rows.map(({ aud, at, userId }) => {
    const author = userId ? users.get(userId) : undefined;
    const locale = author?.language == null ? companyLocale : localeOfLanguage(author.language);
    const label = (key: string) => t(locale, `workOrders.${key}`);
    const when = (date: Date) =>
      new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone }).format(date);
    const yesNo = (value: boolean | null) => (value === null ? "" : label(value ? "value_yes" : "value_no"));
    const parts: string[] = [];
    const add = (modified: boolean | null, key: string, value?: unknown) => {
      if (modified) parts.push(value === undefined ? label(key) : `${label(key)}: ${value}`);
    };
    add(aud.dueDateMod, "history_dueDate", aud.dueDate ? when(aud.dueDate) : label("value_none"));
    add(aud.priorityMod, "history_priority", label(`priority_${enumName(Priority, aud.priority) ?? "NONE"}`));
    add(
      aud.estimatedDurationMod,
      "history_estimatedDuration",
      aud.estimatedDuration?.toLocaleString(locale),
    );
    add(aud.descriptionMod, "history_description", aud.description);
    add(aud.titleMod, "history_title", aud.title);
    add(aud.requiredSignatureMod, "history_requiredSignature", yesNo(aud.requiredSignature));
    add(aud.imageMod, "history_image");
    add(aud.categoryMod, "history_category", (aud.categoryId && categories.get(aud.categoryId)?.name) || label("value_none"));
    add(aud.locationMod, "history_location", (aud.locationId && locations.get(aud.locationId)?.name) || label("value_none"));
    add(aud.teamMod, "history_team", (aud.teamId && teams.get(aud.teamId)?.name) || label("value_none"));
    add(aud.primaryUserMod, "history_primaryUser", fullName(aud.primaryUserId) ?? label("value_none"));
    add(aud.completedByMod, "history_completedBy", fullName(aud.completedById) ?? label("value_none"));
    add(aud.completedOnMod, "history_completedOn", aud.completedOn ? when(aud.completedOn) : label("value_none"));
    add(aud.statusMod, "history_status", label(`status_${enumName(StatusStatus, aud.status) ?? "OPEN"}`));
    add(aud.signatureMod, "history_signature");
    add(aud.archivedMod, "history_archived", yesNo(aud.archived));
    add(
      aud.parentRequestMod,
      "history_parentRequest",
      (aud.parentRequestId && requests.get(aud.parentRequestId)?.title) || label("value_none"),
    );
    add(aud.feedbackMod, "history_feedback", aud.feedback);
    add(
      aud.parentPreventiveMaintenanceMod,
      "history_parentPreventiveMaintenance",
      (aud.parentPreventiveMaintenanceId && maintenances.get(aud.parentPreventiveMaintenanceId)?.name) || label("value_none"),
    );
    add(aud.assetMod, "history_asset", (aud.assetId && assets.get(aud.assetId)?.name) || label("value_none"));
    return {
      id: null,
      revision: aud.rev,
      createdBy: null,
      updatedBy: null,
      createdAt: new Date(at),
      updatedAt: null,
      name: parts.join(", "),
      user: (userId && minis.get(userId)) || null,
    };
  });
}
