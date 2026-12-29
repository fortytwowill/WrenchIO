import { toCustomFieldInputs, type CustomFieldValueInput } from "../../components/CustomFields";
import { dayInput } from "../../lib/dates";
import { ref } from "../../lib/refs";
import type { PartLine, PORow } from "./types";

export type PODraft = {
  name: string;
  category: number | null;
  vendor: number | null;
  shippingDueDate: string;
  shippingAdditionalDetail: string;
  shippingCompanyName: string;
  shippingShipToName: string;
  shippingAddress: string;
  shippingCity: string;
  shippingState: string;
  shippingZipCode: string;
  shippingPhone: string;
  shippingFax: string;
  additionalInfoDate: string;
  additionalInfoRequisitionedName: string;
  additionalInfoShippingOrderCategory: string;
  additionalInfoTerm: string;
  additionalInfoNotes: string;
  customFields: CustomFieldValueInput[];
};

export type LineDraft = { key: number; part: number | null; quantity: number };

export type POBody = {
  name: string;
  category: { id: number } | null;
  vendor: { id: number } | null;
  shippingDueDate: string | null;
  shippingAdditionalDetail: string;
  shippingCompanyName: string;
  shippingShipToName: string;
  shippingAddress: string;
  shippingCity: string;
  shippingState: string;
  shippingZipCode: string;
  shippingPhone: string;
  shippingFax: string;
  additionalInfoDate: string | null;
  additionalInfoRequisitionedName: string;
  additionalInfoShippingOrderCategory: string;
  additionalInfoTerm: string;
  additionalInfoNotes: string;
  customFields: CustomFieldValueInput[];
};

export type LineBody = { quantity: number; part: { id: number } }[];

export const emptyPO: PODraft = {
  name: "",
  category: null,
  vendor: null,
  shippingDueDate: "",
  shippingAdditionalDetail: "",
  shippingCompanyName: "",
  shippingShipToName: "",
  shippingAddress: "",
  shippingCity: "",
  shippingState: "",
  shippingZipCode: "",
  shippingPhone: "",
  shippingFax: "",
  additionalInfoDate: "",
  additionalInfoRequisitionedName: "",
  additionalInfoShippingOrderCategory: "",
  additionalInfoTerm: "",
  additionalInfoNotes: "",
  customFields: [],
};

/** The header; the lines are added by `lineBody`. */
export const poBody = (d: PODraft): POBody => ({
  name: d.name,
  category: ref(d.category),
  vendor: ref(d.vendor),
  shippingDueDate: d.shippingDueDate || null,
  shippingAdditionalDetail: d.shippingAdditionalDetail,
  shippingCompanyName: d.shippingCompanyName,
  shippingShipToName: d.shippingShipToName,
  shippingAddress: d.shippingAddress,
  shippingCity: d.shippingCity,
  shippingState: d.shippingState,
  shippingZipCode: d.shippingZipCode,
  shippingPhone: d.shippingPhone,
  shippingFax: d.shippingFax,
  additionalInfoDate: d.additionalInfoDate || null,
  additionalInfoRequisitionedName: d.additionalInfoRequisitionedName,
  additionalInfoShippingOrderCategory: d.additionalInfoShippingOrderCategory,
  additionalInfoTerm: d.additionalInfoTerm,
  additionalInfoNotes: d.additionalInfoNotes,
  customFields: d.customFields,
});

/**
 * The server replaces the whole line list with this one: lines missing here
 * are deleted. Send every line on each save.
 */
export const lineBody = (lines: { part: number; quantity: number }[]): LineBody =>
  lines.map((l) => ({ quantity: l.quantity, part: { id: l.part } }));

/** The edit form's starting values. The API sends null for empty text. */
export const draftOf = (o: PORow): PODraft => {
  const text = Object.fromEntries(Object.keys(emptyPO).map((k) => [k, (o as Record<string, unknown>)[k] ?? ""])) as PODraft;
  return {
    ...text,
    category: o.category?.id ?? null,
    vendor: o.vendor?.id ?? null,
    shippingDueDate: dayInput(o.shippingDueDate),
    additionalInfoDate: dayInput(o.additionalInfoDate),
    customFields: toCustomFieldInputs(o.customFieldValues),
  };
};

export const linesChanged = (before: PartLine[], after: { part: number; quantity: number }[]) =>
  before.length !== after.length || after.some((l, i) => before[i]!.part.id !== l.part || before[i]!.quantity !== l.quantity);
