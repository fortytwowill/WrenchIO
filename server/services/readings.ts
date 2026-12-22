/** Meter readings and the triggers they fire (Java ReadingService). */
import { and, asc, between, eq } from "drizzle-orm";
import { db, reading, workOrderMeterTrigger, type Tx } from "../db/index.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { WorkOrderMeterTriggerCondition } from "../lib/enums.ts";
import { notify } from "../lib/notifications.ts";
import { emitWebhook } from "../lib/webhooks.ts";
import { dayOf, startOfDay } from "./days.ts";
import { meterUserIds, type MeterRow } from "./meters.ts";
import { workOrderInput } from "./triggers.ts";
import { afterWorkOrderCreated, createWorkOrder } from "./work-orders.ts";

type ReadingRow = typeof reading.$inferSelect;
type TriggerRow = typeof workOrderMeterTrigger.$inferSelect;

interface Fired {
  trigger: TriggerRow;
  workOrderId: number;
}

async function fire(tx: Tx, meterId: number, value: number): Promise<Fired[]> {
  const triggers = await tx
    .select()
    .from(workOrderMeterTrigger)
    .where(eq(workOrderMeterTrigger.meterId, meterId))
    .orderBy(asc(workOrderMeterTrigger.id));
  const fired: Fired[] = [];
  for (const trigger of triggers) {
    const lessThan = WorkOrderMeterTriggerCondition[trigger.triggerCondition] === "LESS_THAN";
    if (lessThan ? value < trigger.value : value > trigger.value) {
      fired.push({ trigger, workOrderId: await createWorkOrder({ ...(await workOrderInput(trigger, tx)), tx }) });
    }
  }
  return fired;
}

async function announce(meter: MeterRow, value: number, fired: Fired[]): Promise<void> {
  if (!fired.length) return;
  const userIds = await meterUserIds(meter.id);
  for (const { trigger, workOrderId } of fired) {
    const condition = WorkOrderMeterTriggerCondition[trigger.triggerCondition]!;
    if (userIds.length) {
      await notify({
        userIds,
        type: "METER",
        resourceId: meter.id,
        messageKey: condition === "LESS_THAN" ? "reading_less_than" : "reading_more_than",
        params: { name: meter.name, value: trigger.value, unit: meter.unit ?? "" },
      });
    }
    await afterWorkOrderCreated(workOrderId);
    await emitWebhook(actor().companyId, "METER_TRIGGER_STATUS_CHANGE", {
      meterId: meter.id,
      meterName: meter.name,
      meterTriggerId: trigger.id,
      meterTriggerName: trigger.name,
      readingValue: value,
      triggerValue: trigger.value,
      triggerCondition: condition,
      workOrderId,
    });
  }
}

export async function recordReading(meter: MeterRow, value: number): Promise<ReadingRow> {
  const { row, fired } = await db.transaction(async (tx) => {
    const fired = await fire(tx, meter.id, value);
    const [row] = await tx.insert(reading).values({ meterId: meter.id, value, ...createdByActor() }).returning();
    return { row: row!, fired };
  });
  await announce(meter, value, fired);
  return row;
}

export async function reviseReading(meter: MeterRow, id: number, value: number): Promise<ReadingRow> {
  const { row, fired } = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(reading)
      .set({ value, ...updatedByActor() })
      .where(eq(reading.id, id))
      .returning();
    return { row: row!, fired: await fire(tx, meter.id, value) };
  });
  await announce(meter, value, fired);
  return row;
}

/** At most 30 buckets of whole days in the company's zone; each gives the mean of its readings. */
export async function histogram(meterId: number, start: Date, end: Date, zone: string) {
  const rows = await db
    .select({ at: reading.createdAt, value: reading.value })
    .from(reading)
    .where(and(eq(reading.meterId, meterId), between(reading.createdAt, start, end)))
    .orderBy(asc(reading.createdAt));
  const result: { date: Date; value: number; count: number }[] = [];
  if (!rows.length) return result;
  const totalDays = Math.floor((end.getTime() - start.getTime()) / 86_400_000) + 1;
  const size = Math.max(1, Math.ceil(totalDays / 30));
  for (let day = dayOf(start, "UTC"); startOfDay(day, zone) <= end; day += size) {
    const from = startOfDay(day, zone);
    const to = new Date(Math.min(startOfDay(day + size, zone).getTime() - 1, end.getTime()));
    const bucket = rows.filter((r) => r.at >= from && r.at <= to);
    if (!bucket.length) continue;
    const mean = bucket.reduce((sum, r) => sum + r.value, 0) / bucket.length;
    result.push({
      date: new Date((from.getTime() + to.getTime()) / 2),
      value: Math.round(mean * 100) / 100,
      count: bucket.length,
    });
  }
  return result;
}
