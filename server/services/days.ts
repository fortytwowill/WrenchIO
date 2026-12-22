/** Calendar days in a named time zone, counted as days since 1970-01-01. */
const DAY = 86_400_000;

function offset(at: number, zone: string): number {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(at);
  const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)!.value);
  const local = Date.UTC(part("year"), part("month") - 1, part("day"), part("hour"), part("minute"), part("second"));
  return local - Math.floor(at / 1000) * 1000;
}

export const dayOf = (at: Date, zone: string): number => Math.floor((at.getTime() + offset(at.getTime(), zone)) / DAY);

/** The instant at which that day begins in `zone`. */
export function startOfDay(day: number, zone: string): Date {
  const utc = day * DAY;
  const guess = utc - offset(utc, zone);
  return new Date(utc - offset(guess, zone));
}
