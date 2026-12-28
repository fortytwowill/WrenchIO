import { describe, expect, test } from "vitest";
import { addPeriod, latestOccurrence, nextOccurrence, occurrences, type Rule } from "./recurrence.ts";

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

  test("a monthly or yearly rule starts near the date asked for, on the days it always had", () => {
    const from = new Date("2126-03-15T00:00:00Z");
    for (const type of ["MONTHLY", "YEARLY"] as const) {
      for (const frequency of [1, 2, 3, 4, 5, 12, 48]) {
        for (const day of ["1896-02-29", "1999-01-29", "2023-01-31", "2024-02-29", "2024-03-30", "2025-12-31", "2126-02-10", "2130-01-31"]) {
          const plan = rule({ type, frequency, startsOn: new Date(`${day}T14:00:00Z`) });
          const all: Date[] = [];
          for (const at of occurrences(plan)) {
            all.push(at);
            if (at > from) break;
          }
          const near: Date[] = [];
          for (const at of occurrences(plan, from)) {
            near.push(at);
            if (at > from) break;
          }
          const name = `${type} ${frequency} ${day}`;
          expect(near, name).toEqual(all.slice(-near.length));
          expect(near.length, name).toBeLessThanOrEqual(4);
          expect(latestOccurrence(plan, from), name).toEqual(all.findLast((at) => at <= from) ?? null);
        }
      }
    }
  });

  test("a period longer than dates reach runs once", () => {
    for (const type of ["DAILY", "WEEKLY", "MONTHLY", "YEARLY"] as const) {
      const plan = rule({ type, frequency: 2_000_000_000, daysOfWeek: [5] });
      expect([...occurrences(plan)]).toHaveLength(1);
      expect(latestOccurrence(plan, new Date("2026-06-01T00:00:00Z"))).not.toBeNull();
      expect(nextOccurrence(plan, new Date("2026-06-01T00:00:00Z"))).toBeNull();
    }
  });

  test("a completion date plus a period longer than dates reach gives no date", () => {
    const done = new Date("2026-01-31T14:00:00Z");
    for (const type of ["DAILY", "WEEKLY", "MONTHLY", "YEARLY"] as const) expect(addPeriod(done, type, 2_000_000_000, "America/Toronto"), type).toBeNull();
    expect(addPeriod(done, "MONTHLY", 1, "America/Toronto")).toEqual(new Date("2026-02-28T14:00:00Z"));
  });

  test("nothing runs at or after the end date", () => {
    const ended = rule({ endsOn: new Date("2026-02-02T14:00:00Z") });
    expect(latestOccurrence(ended, new Date("2026-03-01T00:00:00Z"))).toEqual(new Date("2026-02-01T14:00:00Z"));
  });
});
