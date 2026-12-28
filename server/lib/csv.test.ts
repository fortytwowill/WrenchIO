import Papa from "papaparse";
import { describe, expect, test } from "vitest";
import { toCsv, unescapeCell } from "./csv.ts";

const signs = /^\s*[=+\-@]/;
/** What a spreadsheet that splits on `separator` shows. It knows a quote only at the start of a cell. */
const cells = (csv: string, separator: string) => csv.split(/\r?\n/).flatMap((line) => line.split(separator));

describe("formulas in exported cells", () => {
  const texts = ["=1+1", "x;=HYPERLINK(1)", "x; =1", "x,=1;y", "x\t@sum", "x\n+1", "\n=1", "a,b", "it's; '=1", "x;''-1", "plain - text", "'quoted"];

  test.each([";", ",", "\t"])("none starts a cell, whichever separator the spreadsheet uses (%j)", (separator) => {
    for (const delimiter of [",", ";"]) {
      for (const text of texts) {
        const csv = toCsv([["first", text, "last"]], delimiter);
        expect(cells(csv, separator).filter((c) => signs.test(c)), JSON.stringify(csv)).toEqual([]);
      }
    }
  });

  test("the text comes back unchanged on import", () => {
    const [row] = Papa.parse<string[]>(toCsv([texts]), { delimiter: "," }).data;
    expect(row!.map(unescapeCell)).toEqual(texts);
  });

  test("numbers stay numbers", () => expect(toCsv([[-5, "a"]])).toBe("-5,a"));
});
