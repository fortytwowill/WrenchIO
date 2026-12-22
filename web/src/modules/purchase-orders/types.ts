import i18next from "i18next";
import type { FilterField } from "../../api/hooks";

export type ApprovalStatus = "PENDING" | "APPROVED" | "REJECTED";

export type PORow = {
  id: number;
  name: string;
  status: ApprovalStatus;
  category: { id: number; name: string } | null;
  vendor: { id: number; companyName: string } | null;
  shippingDueDate: string | null;
  shippingAdditionalDetail: string;
  shippingShipToName: string;
  shippingCompanyName: string;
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
  partQuantities: PartLine[];
  createdBy: number | null;
  createdAt: string;
};

export type PartLine = {
  id: number;
  quantity: number;
  part: { id: number; name: string; cost: number; unit: string; description: string };
};

export const money = (n: number) =>
  n.toLocaleString(i18next.language, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const num = (v: number | string) => (typeof v === "number" ? v : Number(v) || 0);
export const errorText = (e: unknown) => (e instanceof Error ? e.message : "");

/** Case-insensitive "contains" over several fields, OR-ed by the server. */
export const textFilter = (q: string, fields: string[]): FilterField[] => {
  if (!q) return [];
  const [first, ...rest] = fields;
  return [
    {
      field: first,
      operation: "cn",
      value: q,
      alternatives: rest.map((field) => ({ field, operation: "cn", value: q })),
    },
  ];
};
