import { describe, expect, it } from "vitest";
import { decode, guessMapping, mappingProblems, readSheet } from "./mapping";

describe("import mapping", () => {
  it("reads semicolon files with quoted cells and matches French headers", () => {
    const sheet = readSheet('Nom;Coût;Inconnu\n"Filtre; 10 po";4,5;x\n\n');
    expect(sheet.rows).toEqual([["Filtre; 10 po", "4,5", "x"]]);
    expect(guessMapping("parts", sheet.headers, [])).toEqual({ Nom: "name", Coût: "cost" });
  });

  it("falls back to Windows-1252", () => {
    expect(decode(new Uint8Array([0x43, 0x6f, 0xfb, 0x74]).buffer)).toBe("Coût");
  });

  it("reports missing and doubled fields", () => {
    expect(mappingProblems("parts", ["a", "b"], { a: "cost", b: "cost" })).toEqual({
      duplicateHeaders: [],
      duplicateFields: ["cost"],
      missing: ["name"],
    });
  });
});
