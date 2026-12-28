// Two kinds of dates. A calendar day (due date of a request, start of a schedule) travels as "YYYY-MM-DD" and
// comes back as UTC midnight: read it with `dayInput`, show it with `formatDay`. An instant is shown in the
// viewer's time zone.

/** A stored calendar day, for a `date` input. */
export const dayInput = (iso: string | null | undefined) => iso?.slice(0, 10) ?? "";

/** First and last instant of a day in the viewer's time zone. */
export const dayStart = (day: string) => new Date(`${day}T00:00:00`).toISOString();
export const dayEnd = (day: string) => new Date(`${day}T23:59:59.999`).toISOString();

/** A date without a time is a day where the viewer is, not UTC midnight. */
export const asDate = (value: string) => new Date(value.length === 10 ? `${value}T00:00` : value);

/** An instant, for a `date` or `datetime-local` input, in the viewer's time zone. */
export function toDateInput(value: string | null | undefined, withTime = false): string {
  if (!value) return "";
  const d = asDate(value);
  if (Number.isNaN(d.getTime())) return "";
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString();
  return local.slice(0, withTime ? 16 : 10);
}

/** Back to ISO. A day without a time is stored at local noon so nearby zones show the same day. */
export const fromDateInput = (value: string): string =>
  value ? new Date(value.length === 10 ? `${value}T12:00` : value).toISOString() : "";

/** Today where the viewer is. */
export const today = () => toDateInput(new Date().toISOString());
