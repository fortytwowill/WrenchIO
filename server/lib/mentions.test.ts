import { expect, test } from "vitest";
import { mentionedIds, replaceMentions, withoutMentionIds } from "./mentions.ts";

test("finds mentions, also of names with brackets and after an unfinished one", () => {
  const text = "Ask @[Ann [HQ] Lee](user:5), @[ or @[Bo](user:12)";
  expect(mentionedIds(text)).toEqual([5, 12]);
  expect(withoutMentionIds(text)).toBe("Ask @Ann [HQ] Lee, @[ or @Bo");
  expect(replaceMentions("@[Two\nlines](user:5)", () => "x")).toBe("@[Two\nlines](user:5)");
});

test.each(["@[", "@[a](user:", "@[a](user:1", "]("])("reads a long comment of %s in linear time", (part) => {
  const text = part.repeat(100_000);
  const start = performance.now();
  expect(mentionedIds(text)).toEqual([]);
  // Milliseconds when linear, many seconds when every opening scans the rest of the text.
  expect(performance.now() - start).toBeLessThan(1000);
});
