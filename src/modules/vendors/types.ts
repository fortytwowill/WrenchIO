import type { FilterField } from "../../api/hooks";
import type { CustomFieldValueShow } from "../../components/CustomFields";

export type VendorRow = {
  id: number;
  name: string;
  companyName: string;
  address: string;
  phone: string;
  website: string;
  email: string;
  vendorType: string;
  description: string;
  rate: number;
  createdBy: number | null;
  customFieldValues?: CustomFieldValueShow[];
};

export type CustomerRow = {
  id: number;
  name: string;
  address: string;
  phone: string;
  website: string;
  email: string;
  customerType: string;
  description: string;
  rate: number;
  billingName: string;
  billingAddress: string;
  billingAddress2: string;
  createdBy: number | null;
  customFieldValues?: CustomFieldValueShow[];
};

export type PurchaseOrderMini = { id: number; name: string };

export const num = (v: number | string) => (typeof v === "number" ? v : Number(v) || 0);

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
