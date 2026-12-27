import type { CustomFieldValueInput } from "../../components/CustomFields";
import { ref } from "../../lib/refs";
import type { CustomerRow, VendorRow } from "./types";

export type VendorDraft = Omit<VendorRow, "id" | "createdBy" | "customFieldValues"> & { customFields: CustomFieldValueInput[] };

export type VendorBody = {
  name: string;
  companyName: string;
  address: string;
  phone: string;
  website: string;
  email: string;
  vendorType: string;
  description: string;
  rate: number;
  customFields: CustomFieldValueInput[];
};

export type CustomerDraft = Omit<CustomerRow, "id" | "createdBy" | "customFieldValues" | "billingCurrency"> & {
  billingCurrency: number | null;
  customFields: CustomFieldValueInput[];
};

export type CustomerBody = {
  name: string;
  address: string;
  phone: string;
  website: string;
  email: string;
  description: string;
  rate: number;
  billingName: string;
  billingAddress: string;
  billingAddress2: string;
  billingCurrency: { id: number } | null;
  customerType: string;
  customFields: CustomFieldValueInput[];
};

export const vendorBody = (d: VendorDraft): VendorBody => ({
  name: d.name,
  companyName: d.companyName,
  address: d.address,
  phone: d.phone,
  website: d.website,
  email: d.email,
  vendorType: d.vendorType,
  description: d.description,
  rate: Math.trunc(d.rate),
  customFields: d.customFields,
});

export const customerBody = (d: CustomerDraft): CustomerBody => ({
  name: d.name,
  address: d.address,
  phone: d.phone,
  website: d.website,
  email: d.email,
  customerType: d.customerType,
  description: d.description,
  rate: Math.trunc(d.rate),
  customFields: d.customFields,
  billingName: d.billingName,
  billingAddress: d.billingAddress,
  billingAddress2: d.billingAddress2,
  billingCurrency: ref(d.billingCurrency),
});
