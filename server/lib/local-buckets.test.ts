import { describe, expect, test } from "vitest";
import { type Band, LocalBuckets } from "./local-buckets.ts";

const SECOND = 1000;
const bands: Band[] = [
  { capacity: 2, refill: 2, periodMs: SECOND },
  { capacity: 3, refill: 3, periodMs: 10 * SECOND },
];

describe("limits counted in memory", () => {
  test("serves up to the budget, refuses beyond it, and refills with time", () => {
    const buckets = new LocalBuckets(10);
    expect([0, 0, 0].map((now) => buckets.take("a", bands, now))).toEqual([true, true, false]);
    expect(buckets.take("b", bands, 0)).toBe(true);
    // The short window is full again; the long one has one token left and a trickle.
    expect(buckets.take("a", bands, SECOND)).toBe(true);
    expect(buckets.take("a", bands, SECOND)).toBe(false);
    expect(buckets.take("a", bands, 11 * SECOND)).toBe(true);
  });

  test("never holds more than its maximum, and drops the client seen longest ago", () => {
    const buckets = new LocalBuckets(3);
    for (let i = 0; i < 2; i++) buckets.take("busy", bands, 0);
    for (let i = 0; i < 1000; i++) {
      buckets.take(`client-${i}`, bands, 1);
      // Asking again keeps a refused client in memory, so it stays refused.
      expect(buckets.take("busy", bands, 1)).toBe(false);
      expect(buckets.size).toBeLessThanOrEqual(3);
    }
  });

  test("forgets clients whose budget is full again", () => {
    const buckets = new LocalBuckets(100);
    for (let i = 0; i < 50; i++) buckets.take(`client-${i}`, bands, 0);
    expect(buckets.size).toBe(50);
    buckets.take("later", bands, 10 * SECOND);
    expect(buckets.size).toBe(1);
  });
});
