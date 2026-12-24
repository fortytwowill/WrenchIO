import { describe, expect, test } from "vitest";
import { partBody, type PartDraft } from "./body";

const draft: PartDraft = {
  name: "Belt", description: "", category: null, cost: 1, quantity: 10, minQuantity: 0, unit: "", nonStock: false, barcode: "", area: "",
  additionalInfos: "", assignedTo: [], teams: [], vendors: [], customers: [], image: null, files: [], customFields: [],
};

describe("the stock in what the part form sends", () => {
  test("a new part carries it", () => {
    expect(partBody(draft)).toMatchObject({ quantity: 10 });
    expect(partBody(draft)).not.toHaveProperty("expectedQuantity");
  });
  test("an edit that did not touch it leaves it out", () => {
    const body = partBody({ ...draft, description: "new" }, 10);
    expect(body).not.toHaveProperty("quantity");
    expect(body).not.toHaveProperty("expectedQuantity");
  });
  test("an edit that changed it says what it was based on", () => {
    expect(partBody({ ...draft, quantity: 0 }, 10)).toMatchObject({ quantity: 0, expectedQuantity: 10 });
  });
});
