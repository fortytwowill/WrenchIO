import { describe, expect, test } from "vitest";
import { latestOccurrence, nextOccurrence, type Rule } from "./recurrence.ts";

const rule = (over: Partial<Rule>): Rule => ({
  startsOn: new Date("2026-01-31T14:00:00Z"),
  endsOn: null,
  frequency: 1,
  type: "DAILY",
  daysOfWeek: [],
  timeZone: "America/Toronto",
  ...over,
});

describe("recurrence", () => {
  test("keeps the local time across daylight saving", () => {
    const next = nextOccurrence(rule({ startsOn: new Date("2026-03-07T14:00:00Z") }), new Date("2026-03-07T15:00:00Z"));
    // 09:00 in Toronto is 13:00 UTC once clocks move forward.
    expect(next).toEqual(new Date("2026-03-08T13:00:00Z"));
  });

  test("a short month clamps and stays clamped", () => {
    const monthly = rule({ type: "MONTHLY" });
    expect(latestOccurrence(monthly, new Date("2026-03-30T00:00:00Z"))).toEqual(new Date("2026-03-28T13:00:00Z"));
  });

  test("every second week counts weeks from the start date", () => {
    // Starts on Monday 2026-06-01; runs Mondays and Wednesdays of weeks 0, 2, 4...
    const weekly = rule({ type: "WEEKLY", frequency: 2, daysOfWeek: [0, 2], startsOn: new Date("2026-06-01T13:00:00Z") });
    expect(nextOccurrence(weekly, new Date("2026-06-03T14:00:00Z"))).toEqual(new Date("2026-06-15T13:00:00Z"));
  });

  test("nothing runs at or after the end date", () => {
    const ended = rule({ endsOn: new Date("2026-02-02T14:00:00Z") });
    expect(latestOccurrence(ended, new Date("2026-03-01T00:00:00Z"))).toEqual(new Date("2026-02-01T14:00:00Z"));
  });
});
