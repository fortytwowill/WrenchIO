import { expect, test } from "vitest";
import { collectMetadata } from "./metadata";

const EDGE = "Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/140.0 Safari/537.36 Edg/140.0";

test("never sends a query string or fragment, which can hold tokens", () => {
  const data = collectMetadata("/sign-up?invitationToken=secret#x", EDGE, { width: 390, height: 844 });
  expect(data.pageUrl).toBe("/sign-up");
  expect(JSON.stringify(data)).not.toContain("secret");
});

test("names the browser and system", () => {
  expect(collectMetadata("/", EDGE, { width: 1, height: 1 })).toMatchObject({ browser: "Edg 140", os: "Windows" });
});
