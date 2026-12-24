import type { CustomFieldValueInput } from "../../components/CustomFields";
import type { FileRef } from "./types";

export type PartDraft = {
  name: string;
  description: string;
  category: number | null;
  cost: number;
  quantity: number;
  minQuantity: number;
  unit: string;
  nonStock: boolean;
  barcode: string;
  area: string;
  additionalInfos: string;
  assignedTo: number[];
  teams: number[];
  vendors: number[];
  customers: number[];
  image: FileRef | null;
  files: FileRef[];
  customFields: CustomFieldValueInput[];
};

type Ref = { id: number };

export type PartBody = {
  name: string;
  description: string;
  category: Ref | null;
  cost: number;
  /** Absent when an edit leaves the stock alone. */
  quantity?: number;
  /** The stock this edit started from; the server refuses the edit when it has moved since. */
  expectedQuantity?: number;
  minQuantity: number;
  unit: string;
  nonStock: boolean;
  barcode: string | null;
  area: string;
  additionalInfos: string;
  assignedTo: Ref[];
  teams: Ref[];
  vendors: Ref[];
  customers: Ref[];
  image: Ref | null;
  files: Ref[];
  customFields: CustomFieldValueInput[];
};

export type SetBody = { name: string; parts: Ref[] };
export type RestockBody = { quantity: number; description: string };

const refs = (ids: number[]): Ref[] => ids.map((id) => ({ id }));

/**
 * Full body for POST and PATCH. The API's PATCH mapper nulls every omitted
 * field and stores primitives as 0, so the edit form always sends everything
 * but the stock: that goes along only when it was changed from `loaded`.
 */
export const partBody = (d: PartDraft, loaded?: number): PartBody => ({
  name: d.name,
  description: d.description,
  category: d.category === null ? null : { id: d.category },
  cost: d.cost,
  ...(loaded === undefined ? { quantity: d.quantity } : d.quantity === loaded ? {} : { quantity: d.quantity, expectedQuantity: loaded }),
  minQuantity: d.minQuantity,
  unit: d.unit,
  nonStock: d.nonStock,
  // An empty barcode would collide with every other part that has none.
  barcode: d.barcode.trim() || null,
  area: d.area,
  additionalInfos: d.additionalInfos,
  assignedTo: refs(d.assignedTo),
  teams: refs(d.teams),
  vendors: refs(d.vendors),
  customers: refs(d.customers),
  image: d.image ? { id: d.image.id } : null,
  files: refs(d.files.map((f) => f.id)),
  customFields: d.customFields,
});

export const setBody = (name: string, parts: number[]): SetBody => ({ name, parts: refs(parts) });

export const restockBody = (quantity: number, description: string): RestockBody => ({ quantity, description });
