/** Meter readings and the triggers they fire (Java ReadingService). */
import { and, asc, between, eq } from "drizzle-orm";
import { db, meter as meters, reading, workOrderMeterTrigger, type Tx } from "../db/index.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { WorkOrderMeterTriggerCondition } from "../lib/enums.ts";
import { HttpError, notFound } from "../lib/errors.ts";
import { notify } from "../lib/notifications.ts";
import { emitWebhook } from "../lib/webhooks.ts";
import { dayOf, startOfDay } from "./days.ts";
import { lastReadings, meterUserIds, type MeterRow, nextReadingDay } from "./meters.ts";
import { workOrderInput } from "./triggers.ts";
import { type AfterCommit, afterCommit } from "../lib/after-commit.ts";
import { createWorkOrder } from "./work-orders.ts";

type ReadingRow = typeof reading.$inferSelect;
type TriggerRow = typeof workOrderMeterTrigger.$inferSelect;

const announce = (meter: MeterRow, trigger: TriggerRow, value: number, workOrderId: number): AfterCommit => async () => {
  const condition = WorkOrderMeterTriggerCondition[trigger.triggerCondition]!;
  await notify({
    userIds: await meterUserIds(meter.id),
    type: "METER",
    resourceId: meter.id,
    messageKey: condition === "LESS_THAN" ? "reading_less_than" : "reading_more_than",
    params: { name: meter.name, value: trigger.value, unit: meter.unit ?? "" },
  });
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
};

/** Creates the work order of every trigger this value sets off. */
async function fire(tx: Tx, meter: MeterRow, value: number, effects: AfterCommit[]): Promise<void> {
  const triggers = await tx
    .select()
    .from(workOrderMeterTrigger)
    .where(eq(workOrderMeterTrigger.meterId, meter.id))
    .orderBy(asc(workOrderMeterTrigger.id));
  for (const trigger of triggers) {
    const lessThan = WorkOrderMeterTriggerCondition[trigger.triggerCondition] === "LESS_THAN";
    if (lessThan ? value >= trigger.value : value <= trigger.value) continue;
    // Like a scheduled one, it has no author: whoever sent the reading gets no rights over it.
    const workOrderId = await createWorkOrder(tx, { ...(await workOrderInput(trigger, tx)), createdBy: null }, effects);
    effects.push(announce(meter, trigger, value, workOrderId));
  }
}

async function saveReading(meter: MeterRow, value: number, write: (tx: Tx) => Promise<ReadingRow[]>, check?: (tx: Tx) => Promise<void>): Promise<ReadingRow> {
  const effects: AfterCommit[] = [];
  const row = await db.transaction(async (tx) => {
    await check?.(tx);
    await fire(tx, meter, value, effects);
    return (await write(tx))[0]!;
  });
  await afterCommit(effects);
  return row;
}

/** Refuses a reading before the meter's next one is due. The lock makes two sent at once wait for each other. */
async function assertDue(tx: Tx, id: number): Promise<void> {
  const [found] = await tx.select({ frequency: meters.updateFrequency }).from(meters).where(eq(meters.id, id)).for("update");
  if (!found) throw notFound();
  const last = (await lastReadings([id], tx)).get(id);
  const zone = actor().preferences.timeZone;
  if (last && dayOf(new Date(), zone) < nextReadingDay(last, found.frequency, zone)) throw new HttpError(406, "assets.frequencyNotRespected");
}

export const recordReading = (meter: MeterRow, value: number) =>
  saveReading(
    meter,
    value,
    (tx) => tx.insert(reading).values({ meterId: meter.id, value, ...createdByActor() }).returning(),
    (tx) => assertDue(tx, meter.id),
  );

export const reviseReading = (meter: MeterRow, id: number, value: number) =>
  saveReading(meter, value, (tx) => tx.update(reading).set({ value, ...updatedByActor() }).where(eq(reading.id, id)).returning());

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
