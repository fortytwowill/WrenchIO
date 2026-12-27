/** Calendar days in a named time zone, counted as days since 1970-01-01. */
import { eq, inArray } from "drizzle-orm";
import { company, companySettings, db, generalPreferences } from "../db/index.ts";
import { fromWall, toWall } from "./recurrence.ts";

const DAY = 86_400_000;

export function dayOf(at: Date, zone: string): number {
  const { year, month, day } = toWall(at, zone);
  return Date.UTC(year, month - 1, day) / DAY;
}

/** The instant at which that day begins in `zone`. */
export const startOfDay = (day: number, zone: string): Date =>
  fromWall({ year: 1970, month: 1, day: day + 1, hour: 0, minute: 0, second: 0 }, zone);

/** A date picked in a form is stored as midnight UTC: in `zone` it means the start of that day. Other instants stay. */
export const pickedDay = (at: Date, zone: string): Date => (at.getTime() % DAY ? at : startOfDay(at.getTime() / DAY, zone));

export async function timeZonesOf(companyIds: number[]): Promise<Map<number, string>> {
  if (!companyIds.length) return new Map();
  const rows = await db
    .select({ id: company.id, timeZone: generalPreferences.timeZone })
    .from(company)
    .innerJoin(companySettings, eq(companySettings.id, company.companySettingsId))
    .innerJoin(generalPreferences, eq(generalPreferences.id, companySettings.generalPreferencesId))
    .where(inArray(company.id, companyIds));
  return new Map(rows.map((r) => [r.id, r.timeZone ?? "UTC"]));
}

export const timeZoneOf = async (companyId: number): Promise<string> => (await timeZonesOf([companyId])).get(companyId) ?? "UTC";
