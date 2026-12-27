import { asc, eq } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { requireClient } from "../auth/require-actor.ts";
import { db, meter, reading } from "../db/index.ts";
import { actor } from "../lib/context.ts";
import { auditFields } from "../lib/dto.ts";
import { badRequest, forbidden, HttpError, notFound } from "../lib/errors.ts";
import { body, intParam, ok } from "../lib/http.ts";
import { findOwned } from "../lib/tenant.ts";
import { accessibleMeter, lastReadings, meterEditable, nextReadingDay } from "../services/meters.ts";
import { histogram, recordReading, reviseReading } from "../services/readings.ts";
import { dayOf } from "../services/days.ts";
import { zRef, zDate } from "../lib/inputs.ts";

export const router = Router();

const value = z.coerce.number().finite();
const createBody = z.object({ value, meter: zRef });
const patchBody = z.object({ value: value.nullish() });
const rangeBody = z.object({ start: zDate, end: zDate });

const readingShow = (row: typeof reading.$inferSelect) => ({ ...auditFields(row), value: row.value });

router.get("/readings/meter/:id", async (req, res) => {
  const found = await accessibleMeter(intParam(req), "view");
  const rows = await db.select().from(reading).where(eq(reading.meterId, found.id)).orderBy(asc(reading.id));
  res.json(rows.map(readingShow));
});

router.post("/readings/meter/:id/histogram", async (req, res) => {
  const found = await accessibleMeter(intParam(req), "view");
  const { start, end } = body(req, rangeBody);
  if (!start || !end) throw badRequest("assets.startEndRequired");
  if (start > end) throw badRequest("assets.startAfterEnd");
  res.json(await histogram(found.id, start, end, actor().preferences.timeZone));
});

router.post("/readings", requireClient, async (req, res) => {
  const input = body(req, createBody);
  if (input.meter == null) throw badRequest("errors.invalidReference", { field: "meter" });
  const found = await accessibleMeter(input.meter, "edit");
  const last = (await lastReadings([found.id])).get(found.id);
  if (last) {
    const zone = actor().preferences.timeZone;
    if (dayOf(new Date(), zone) < nextReadingDay(last, found.updateFrequency, zone)) throw new HttpError(406, "assets.frequencyNotRespected");
  }
  res.json(readingShow(await recordReading(found, input.value)));
});

/** The reading and its meter, when the actor may change that meter's readings. */
async function load(id: number) {
  const [row] = await db.select().from(reading).where(eq(reading.id, id));
  if (!row) throw notFound();
  const owner = await findOwned(meter, row.meterId);
  if (!(await meterEditable(owner))) throw forbidden();
  return { row, owner };
}

router.patch("/readings/:id", requireClient, async (req, res) => {
  const { row, owner } = await load(intParam(req));
  const input = body(req, patchBody);
  res.json(readingShow(await reviseReading(owner, row.id, input.value ?? row.value)));
});

router.delete("/readings/:id", requireClient, async (req, res) => {
  const { row } = await load(intParam(req));
  await db.delete(reading).where(eq(reading.id, row.id));
  res.json(ok("Deleted successfully"));
});
