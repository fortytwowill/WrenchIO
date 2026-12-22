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
};

/** Header only: lines go in a separate request, and approval after that. */
export const poBody = (d: PODraft): POBody => ({
  name: d.name,
  category: d.category === null ? null : { id: d.category },
  vendor: d.vendor === null ? null : { id: d.vendor },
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
});

/**
 * The server replaces the whole line list with this one: lines missing here
 * are deleted. Send every line on each save.
 */
export const lineBody = (lines: { part: number; quantity: number }[]): LineBody =>
  lines.map((l) => ({ quantity: l.quantity, part: { id: l.part } }));
