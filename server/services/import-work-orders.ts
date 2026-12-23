/** Import of work orders and preventive maintenances, which share their first columns. */
import { eq } from "drizzle-orm";
import {
  db,
  preventiveMaintenance,
  preventiveMaintenanceAssignedTo,
  schedule,
  scheduleDaysOfWeek,
  workOrder,
  workOrderAssignedTo,
  workOrderCategory,
  workOrderCustomers,
  type Tx,
} from "../db/index.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { Priority, RecurrenceBasedOn, RecurrenceType, StatusStatus } from "../lib/enums.ts";
import { nextCustomId } from "../lib/sequence.ts";
import { assetByName, category, customersByName, existingById, link, locationByName, mergeCustomFields, teamByName, userByEmail, usersByEmail } from "./import-lookups.ts";
import { forUpdate, rowFailure, type Row } from "./import-rows.ts";
import { enumFrom, isTrue } from "./import-values.ts";
import type { ImportResult } from "./import.ts";
import { cleanText } from "./sanitize.ts";
import { rescheduleSchedule } from "./schedules.ts";
import { recordWorkOrderRevision } from "./work-order-audit.ts";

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
      let saved: typeof workOrder.$inferSelect;
      if (current) {
        const written = forUpdate(row, values);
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
          .returning()) as [typeof workOrder.$inferSelect];
      } else {
        const customId = await nextCustomId("workOrder", companyId, tx);
        [saved] = (await tx.insert(workOrder).values({ isDemo: false, ...values, customId, ...createdByActor() }).returning()) as [typeof workOrder.$inferSelect];
      }
      await recordWorkOrderRevision(current ?? null, saved, tx);
      result[current ? "updated" : "created"]++;
      const id = saved.id;
      if (row.has("assignedToEmails")) await link(tx, workOrderAssignedTo, workOrderAssignedTo.workOrderId, id, await usersByEmail(tx, row.list("assignedToEmails")), (assignedToId) => ({ workOrderId: id, assignedToId }));
      if (row.has("customersNames")) await link(tx, workOrderCustomers, workOrderCustomers.workOrderId, id, await customersByName(tx, row.list("customersNames"), [workOrderCustomers.workOrderId, workOrderCustomers.customersId, id]), (customersId) => ({ workOrderId: id, customersId }));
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
  const days = row.list("daysOfWeek").map((day) => {
    const number = DAYS[day.toLowerCase()];
    if (number === undefined) throw rowFailure(row.number, "daysOfWeek", "templateValue");
    return number;
  });
  const delay = row.num("dueDateDelay");
  return {
    days,
    values: {
      frequency: Math.trunc(row.num("frequency")!),
      dueDateDelay: delay === null ? null : Math.trunc(delay),
      endsOn: row.date("endsOn"),
      startsOn: row.date("startsOn") ?? new Date(),
      recurrenceType,
      recurrenceBasedOn,
    },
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
      const values = {
        ...(await baseValues(tx, row)),
        name: cleanText(row.text("name")!),
      };
      const id = current
        ? current.id
        : (await tx.insert(preventiveMaintenance).values({ isDemo: false, requiredSignature: false, ...values, customId: await nextCustomId("preventiveMaintenance", companyId, tx), ...createdByActor() }).returning({ id: preventiveMaintenance.id }))[0]!.id;
      if (current) await tx.update(preventiveMaintenance).set({ ...forUpdate(row, values), ...updatedByActor() }).where(eq(preventiveMaintenance.id, id));
      counts[current ? "updated" : "created"]++;

      let scheduleId = current?.scheduleId;
      if (scheduleId) {
        await tx.update(schedule).set({ ...forUpdate(row, plan.values), ...updatedByActor() }).where(eq(schedule.id, scheduleId));
      } else {
        [{ id: scheduleId }] = (await tx
          .insert(schedule)
          .values({ disabled: false, isDemo: false, ...plan.values, preventiveMaintenanceId: id, ...createdByActor() })
          .returning({ id: schedule.id })) as [{ id: number }];
        await tx.update(preventiveMaintenance).set({ scheduleId }).where(eq(preventiveMaintenance.id, id));
      }
      if (row.has("daysOfWeek")) await link(tx, scheduleDaysOfWeek, scheduleDaysOfWeek.scheduleId, scheduleId, plan.days, (daysOfWeek) => ({ scheduleId, daysOfWeek }));
      schedules.push(scheduleId);
      if (row.has("assignedToEmails")) await link(tx, preventiveMaintenanceAssignedTo, preventiveMaintenanceAssignedTo.preventiveMaintenanceId, id, await usersByEmail(tx, row.list("assignedToEmails")), (assignedToId) => ({ preventiveMaintenanceId: id, assignedToId }));
      await mergeCustomFields(tx, "WORK_ORDER", "preventiveMaintenanceId", id, custom.get(row)!, !!current);
    }
    return counts;
  });
  for (const id of schedules) await rescheduleSchedule(id);
  return result;
}
