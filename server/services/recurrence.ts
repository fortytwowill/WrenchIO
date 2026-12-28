/**
 * Fire dates of a preventive maintenance schedule, in the company's time zone. Replaces the Quartz
 * triggers: everything is computed from the `schedule` row, so no scheduler state has to be migrated.
 */
import type { RecurrenceType } from "../lib/enums.ts";

export interface Rule {
  startsOn: Date;
  /** Fire dates are strictly before this. */
  endsOn: Date | null;
  frequency: number;
  type: RecurrenceType;
  /** 0 = Monday. Weekly rules only. */
  daysOfWeek: number[];
  timeZone: string;
}

/** A wall clock reading. `day` and `month` may overflow; they roll over like `Date.UTC`. */
interface Wall {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

const DAY = 86_400_000;
const formats = new Map<string, Intl.DateTimeFormat>();

function format(timeZone: string): Intl.DateTimeFormat {
  let found = formats.get(timeZone);
  if (!found) {
    const options: Intl.DateTimeFormatOptions = {
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    };
    try {
      found = new Intl.DateTimeFormat("en-US", { ...options, timeZone });
    } catch {
      // Java's TimeZone.getTimeZone fell back to GMT for names it did not know.
      found = new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" });
    }
    formats.set(timeZone, found);
  }
  return found;
}

export function toWall(date: Date, timeZone: string): Wall {
  const parts: Record<string, number> = {};
  for (const part of format(timeZone).formatToParts(date)) parts[part.type] = Number(part.value);
  return { year: parts.year!, month: parts.month!, day: parts.day!, hour: parts.hour!, minute: parts.minute!, second: parts.second! };
}

const asUtc = (w: Wall) => Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);

/** The instant of a wall clock reading. A time skipped by daylight saving moves forward, as in Java. */
export function fromWall(wall: Wall, timeZone: string, millisecond = 0): Date {
  const naive = asUtc(wall);
  const offset = (at: number) => asUtc(toWall(new Date(at), timeZone)) - at;
  const first = naive - offset(naive);
  const second = naive - offset(first);
  const exact = asUtc(toWall(new Date(second), timeZone)) === naive;
  return new Date((exact ? second : first) + millisecond);
}

/** Calendar arithmetic on the local date: the time of day survives daylight saving changes. */
export function addDays(date: Date, days: number, timeZone: string): Date {
  const wall = toWall(date, timeZone);
  return fromWall({ ...wall, day: wall.day + days }, timeZone, date.getUTCMilliseconds());
}

const daysInMonth = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

/** Adds months, keeping a short month's clamp (31 January + 1 month = 28 February). */
function addMonths(wall: Wall, months: number): Wall {
  const total = wall.year * 12 + wall.month - 1 + months;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  return { ...wall, year, month, day: Math.min(wall.day, daysInMonth(year, month)) };
}

/** No schedule runs from this date on: a date object holds a few hundred thousand years more, then fails. */
export const LAST_DATE = Date.UTC(9999, 0, 1);

/** `frequency` periods after a date: the next run of a completion-based schedule. Null from `LAST_DATE` on. */
export function addPeriod(date: Date, type: RecurrenceType, frequency: number, timeZone: string): Date | null {
  const from = toWall(date, timeZone);
  const wall =
    type === "DAILY" || type === "WEEKLY"
      ? { ...from, day: from.day + frequency * (type === "WEEKLY" ? 7 : 1) }
      : addMonths(from, frequency * (type === "YEARLY" ? 12 : 1));
  // A date out of range is NaN, which is not less either.
  return asUtc(wall) < LAST_DATE ? fromWall(wall, timeZone, date.getUTCMilliseconds()) : null;
}

/**
 * The wall clock `periods` steps of `months` later, as if stepped one at a time: a day clamped by a short
 * month on the way stays clamped. Steps only while a later month can still clamp it.
 */
function skipMonths(start: Wall, months: number, periods: number): Wall {
  let wall = start;
  let meetsFebruary = false;
  for (let k = 0; k < periods; k++) {
    // The same months come round after at most 12 steps; from then on only a February can be shorter.
    if (wall.day <= 28 || (k >= 12 && !meetsFebruary)) return addMonths(wall, months * (periods - k));
    wall = addMonths(wall, months);
    meetsFebruary ||= wall.month === 2;
  }
  return wall;
}

/** How long before a run its reminder may be sent. */
export const MAX_REMINDER_DAYS = 365;

/**
 * Fire dates in order, from `startsOn` to `endsOn`. `from` only lets the rule skip ahead; some earlier
 * dates are still produced, so callers filter.
 */
export function* occurrences(rule: Rule, from: Date = rule.startsOn): Generator<Date> {
  const { startsOn, endsOn, timeZone, type } = rule;
  const frequency = Math.max(1, rule.frequency);
  const start = toWall(startsOn, timeZone);
  const millisecond = startsOn.getUTCMilliseconds();
  const ended = (at: Date) => endsOn !== null && at >= endsOn;
  const skip = (periodDays: number) =>
    Math.max(0, Math.floor((from.getTime() - startsOn.getTime()) / (periodDays * DAY)) - 1);

  if (type === "DAILY") {
    for (let k = skip(frequency); ; k++) {
      const wall = { ...start, day: start.day + k * frequency };
      if (!(asUtc(wall) < LAST_DATE)) return;
      const at = fromWall(wall, timeZone, millisecond);
      if (ended(at)) return;
      yield at;
    }
  }
  if (type === "WEEKLY") {
    const days = new Set(rule.daysOfWeek.filter((d) => d >= 0 && d <= 6));
    if (!days.size) return;
    const startDay = (new Date(Date.UTC(start.year, start.month - 1, start.day)).getUTCDay() + 6) % 7;
    // Week 0 is the seven days beginning on the start date; every `frequency`th week counts.
    for (let week = skip(7 * frequency) * frequency; ; week += frequency) {
      for (let offset = 0; offset < 7; offset++) {
        if (!days.has((startDay + offset) % 7)) continue;
        // The Java cron expression fired on the minute.
        const wall = { ...start, day: start.day + week * 7 + offset, second: 0 };
        if (!(asUtc(wall) < LAST_DATE)) return;
        const at = fromWall(wall, timeZone);
        if (ended(at)) return;
        if (at >= startsOn) yield at;
      }
    }
  }
  const months = frequency * (type === "YEARLY" ? 12 : 1);
  // Stepped one period at a time, so a clamped day (31 -> 28) stays clamped, as in Quartz.
  const near = toWall(from, timeZone);
  const between = (near.year - start.year) * 12 + near.month - start.month;
  for (let wall = skipMonths(start, months, Math.floor((between - 1) / months)); wall.year < 9999; wall = addMonths(wall, months)) {
    const at = fromWall(wall, timeZone, millisecond);
    if (ended(at)) return;
    yield at;
  }
}

/** The latest fire date at or before `now`: the only one a missed run still creates. */
export function latestOccurrence(rule: Rule, now: Date): Date | null {
  const periodDays = Math.max(1, rule.frequency) * (rule.type === "WEEKLY" ? 7 : 1);
  const until = rule.endsOn && rule.endsOn < now ? rule.endsOn : now;
  const from = new Date(Math.max(rule.startsOn.getTime(), until.getTime() - (periodDays + 8) * DAY));
  let latest: Date | null = null;
  for (const at of occurrences(rule, from)) {
    if (at > now) break;
    latest = at;
  }
  return latest;
}

export function nextOccurrence(rule: Rule, after: Date): Date | null {
  for (const at of occurrences(rule, after)) if (at > after) return at;
  return null;
}
