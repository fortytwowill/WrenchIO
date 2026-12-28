/** Import of work orders and preventive maintenances, which share their first columns. */
import { baseLinks } from "./planning-base.ts";
import { eq } from "drizzle-orm";
import { db, preventiveMaintenance, workOrder, workOrderCategory, type Tx } from "../db/index.ts";
import { t } from "../i18n/index.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { Priority, RecurrenceBasedOn, RecurrenceType, StatusStatus } from "../lib/enums.ts";
import { can } from "../lib/permissions.ts";
import { nextCustomId } from "../lib/sequence.ts";
import { assetByName, category, customersByName, existingById, linkNamed, locationByName, mergeCustomFields, teamByName, userByEmail, usersByEmail } from "./import-lookups.ts";
import { forUpdate, ImportFailure, issue, rowFailure, type Row } from "./import-rows.ts";
import { enumFrom, isTrue } from "./import-values.ts";
import type { ImportResult } from "./import.ts";
import { cleanText } from "./sanitize.ts";
import { createSchedule, needsDays, rescheduleSchedule, updateSchedule } from "./schedules.ts";
import { recordWorkOrderRevision } from "./work-order-audit.ts";
import { closureProblem, stopTimers } from "./work-order-status.ts";

type Custom = Map<Row, Map<number, string>>;

/** The columns both kinds share. References the row does not resolve are left as they were. */
async function baseValues(tx: Tx, row: Row) {
  const categoryId = await category(tx, workOrderCategory, row.text("category"));
  const locationId = await locationByName(tx, row.text("locationName"));
  const teamId = await teamByName(tx, row.text("teamName"));
  const primaryUserId = await userByEmail(tx, row.text("primaryUserEmail"));
  const assetId = await assetByName(tx, row.text("assetName"));
  return {
    companyId: actor().companyId,
    title: cleanText(row.text("title")!),
    description: cleanText(row.text("description")),
    priority: Priority.indexOf(enumFrom(Priority, row.text("priority")) ?? "NONE"),
    estimatedDuration: row.num("estimatedDuration") ?? 0,
    ...(categoryId ? { categoryId } : {}),
    ...(locationId ? { locationId } : {}),
    ...(teamId ? { teamId } : {}),
    ...(primaryUserId ? { primaryUserId } : {}),
    ...(assetId ? { assetId } : {}),
  };
}

const sameDate = (a: Date | null, b: Date | null) => a?.getTime() === b?.getTime();

const COMPLETE = StatusStatus.indexOf("COMPLETE");
type WorkOrderRow = typeof workOrder.$inferSelect;
type Completion = Pick<WorkOrderRow, "status" | "completedById" | "completedOn">;

/** Bringing over finished work from elsewhere, which lacks what closing asks for, is for those trusted with everyone's work orders. */
const mayRecordHistory = () => can("editOther", "WORK_ORDERS");

/** Who completed the work order, and when: as the file says for those who may record it, otherwise the actor, now. */
function completion(row: Row, current: Completion | undefined, next: Completion): Partial<Completion> {
  const before = current ?? { status: null, completedById: null, completedOn: null };
  if (!mayRecordHistory()) {
    if (next.completedById !== before.completedById && next.completedById !== actor().id) throw rowFailure(row.number, "completedByEmail", "completionNotYours");
    if (!sameDate(next.completedOn, before.completedOn)) throw rowFailure(row.number, "completedOn", "completionNotYours");
  }
  if (next.status !== COMPLETE || before.status === COMPLETE || (!current && mayRecordHistory())) return {};
  return { completedById: next.completedById ?? actor().id, completedOn: next.completedOn ?? new Date() };
}

export async function importWorkOrders(rows: Row[], custom: Custom): Promise<ImportResult> {
  return db.transaction(async (tx) => {
    const { companyId } = actor();
    const existing = await existingById<typeof workOrder.$inferSelect>(tx, workOrder, rows.flatMap((r) => r.id ?? []), "WORK_ORDERS");
    const result = { created: 0, updated: 0 };
    for (const row of rows) {
      const current = row.id === null ? undefined : existing.get(row.id);
      const completedById = await userByEmail(tx, row.text("completedByEmail"));
      const values = {
        ...(await baseValues(tx, row)),
        dueDate: row.date("dueDate"),
        requiredSignature: isTrue(row.text("requiredSignature")),
        ...(completedById ? { completedById } : {}),
        completedOn: row.date("completedOn"),
        archived: isTrue(row.text("archived")),
        status: StatusStatus.indexOf(enumFrom(StatusStatus, row.text("status")) ?? "OPEN"),
        feedback: cleanText(row.text("feedback")),
      };
      let saved: WorkOrderRow;
      if (current) {
        const written = forUpdate(row, values);
        Object.assign(written, completion(row, current, { ...current, ...written }));
        const next = { ...current, ...written };
        const changed =
          current.status !== next.status ||
          current.feedback !== next.feedback ||
          !sameDate(current.completedOn, next.completedOn) ||
          current.completedById !== next.completedById ||
          current.requiredSignature !== next.requiredSignature;
        [saved] = (await tx
          .update(workOrder)
          .set({ ...written, timerStatusRevision: current.timerStatusRevision + (changed ? 1 : 0), ...updatedByActor() })
          .where(eq(workOrder.id, current.id))
          .returning()) as [WorkOrderRow];
      } else {
        const done = completion(row, undefined, { completedById: null, ...values });
        const customId = await nextCustomId("workOrder", companyId, tx);
        [saved] = (await tx.insert(workOrder).values({ isDemo: false, ...values, ...done, customId, ...createdByActor() }).returning()) as [WorkOrderRow];
      }
      if (current && current.status !== saved.status) {
        const problem = saved.status === COMPLETE && !mayRecordHistory() ? await closureProblem(saved, tx) : null;
        if (problem) throw new ImportFailure([issue(row.number, "status", "invalidData", null, { message: t(actor().locale, problem) })]);
        if (StatusStatus[saved.status!] !== "IN_PROGRESS") await stopTimers(saved.id, tx);
      }
      await recordWorkOrderRevision(current ?? null, saved, tx);
      result[current ? "updated" : "created"]++;
      const id = saved.id;
      await linkNamed(tx, row, id, [
        ["assignedToEmails", baseLinks.workOrder.assignedTo, usersByEmail],
        ["customersNames", baseLinks.workOrder.customers, customersByName],
      ]);
      await mergeCustomFields(tx, "WORK_ORDER", "workOrderId", id, custom.get(row)!, !!current);
    }
    return result;
  });
}

const DAYS: Record<string, number> = {
  monday: 0, lundi: 0, lunes: 0,
  tuesday: 1, mardi: 1, martes: 1,
  wednesday: 2, mercredi: 2, "miércoles": 2, miercoles: 2,
  thursday: 3, jeudi: 3, jueves: 3,
  friday: 4, vendredi: 4, viernes: 4,
  saturday: 5, samedi: 5, "sábado": 5, sabado: 5,
  sunday: 6, dimanche: 6, domingo: 6,
};

const BASED_ON_WORDS: Record<string, RecurrenceBasedOn> = {
  "date prévue": "SCHEDULED_DATE",
  "date planifiée": "SCHEDULED_DATE",
  "fecha programada": "SCHEDULED_DATE",
  "date d'achèvement": "COMPLETED_DATE",
  "fecha de finalización": "COMPLETED_DATE",
};

function scheduleValues(row: Row) {
  const recurrenceType = enumFrom(RecurrenceType, row.text("recurrenceType"));
  if (!recurrenceType) throw rowFailure(row.number, "recurrenceType", "templateValue");
  const basedOn = row.text("recurrenceBasedOn")!.trim().toLowerCase();
  const recurrenceBasedOn = BASED_ON_WORDS[basedOn] ?? enumFrom(RecurrenceBasedOn, basedOn);
  if (!recurrenceBasedOn) throw rowFailure(row.number, "recurrenceBasedOn", "templateValue");
  const daysOfWeek = row.list("daysOfWeek").map((day) => {
    const number = DAYS[day.toLowerCase()];
    if (number === undefined) throw rowFailure(row.number, "daysOfWeek", "templateValue");
    return number;
  });
  const delay = row.num("dueDateDelay");
  return {
    frequency: Math.trunc(row.num("frequency")!),
    dueDateDelay: delay === null ? null : Math.trunc(delay),
    endsOn: row.date("endsOn"),
    startsOn: row.date("startsOn"),
    recurrenceType,
    recurrenceBasedOn,
    daysOfWeek,
  };
}

export async function importPreventiveMaintenances(rows: Row[], custom: Custom): Promise<ImportResult> {
  const schedules: number[] = [];
  const result = await db.transaction(async (tx) => {
    const { companyId } = actor();
    const existing = await existingById<typeof preventiveMaintenance.$inferSelect>(
      tx,
      preventiveMaintenance,
      rows.flatMap((r) => r.id ?? []),
      "PREVENTIVE_MAINTENANCES",
    );
    const counts = { created: 0, updated: 0 };
    for (const row of rows) {
      const current = row.id === null ? undefined : existing.get(row.id);
      const plan = scheduleValues(row);
      if (needsDays(plan) && (!current || row.has("daysOfWeek"))) throw rowFailure(row.number, "daysOfWeek", "requiredValue");
      const values = {
        ...(await baseValues(tx, row)),
        name: cleanText(row.text("name")!),
        requiredSignature: isTrue(row.text("requiredSignature")),
      };
      const id = current
        ? current.id
        : (await tx.insert(preventiveMaintenance).values({ isDemo: false, ...values, customId: await nextCustomId("preventiveMaintenance", companyId, tx), ...createdByActor() }).returning({ id: preventiveMaintenance.id }))[0]!.id;
      if (current) await tx.update(preventiveMaintenance).set({ ...forUpdate(row, values), ...updatedByActor() }).where(eq(preventiveMaintenance.id, id));
      counts[current ? "updated" : "created"]++;

      const scheduleId = current?.scheduleId ?? (await createSchedule(tx, id, plan));
      if (current?.scheduleId) await updateSchedule(tx, scheduleId, forUpdate(row, plan));
      schedules.push(scheduleId);
      await linkNamed(tx, row, id, [
        ["assignedToEmails", baseLinks.preventiveMaintenance.assignedTo, usersByEmail],
        ["customersNames", baseLinks.preventiveMaintenance.customers, customersByName],
      ]);
      await mergeCustomFields(tx, "WORK_ORDER", "preventiveMaintenanceId", id, custom.get(row)!, !!current);
    }
    return counts;
  });
  for (const id of schedules) await rescheduleSchedule(id);
  return result;
}
