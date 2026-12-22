import type { CustomFieldValueInput } from "../../components/CustomFields";
import type { CustomerRow, VendorRow } from "./types";

export type VendorDraft = Omit<VendorRow, "id" | "createdBy" | "customFieldValues"> & { customFields: CustomFieldValueInput[] };

export type VendorBody = {
  /** Required on PATCH: the DTO inherits `id`, and omitting it nulls the entity id. */
  id?: number;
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

export type CustomerDraft = Omit<CustomerRow, "id" | "createdBy" | "customFieldValues"> & {
  billingCurrency: number | null;
  customFields: CustomFieldValueInput[];
};

export type CustomerBody = {
  id?: number;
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
  customerType?: string;
  customFields: CustomFieldValueInput[];
};

/** The vendor PATCH takes every field, so the edit form always sends all of them. */
export const vendorBody = (d: VendorDraft, id?: number): VendorBody => ({
  id,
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

/**
 * `id` is set on edit only. customerType is sent on create only: the customer
 * PATCH has no such field, so sending it on edit would be ignored and mislead.
 */
export const customerBody = (d: CustomerDraft, id?: number): CustomerBody => ({
  id,
  name: d.name,
  address: d.address,
  phone: d.phone,
  website: d.website,
  email: d.email,
  description: d.description,
  rate: Math.trunc(d.rate),
  customFields: d.customFields,
  billingName: d.billingName,
  billingAddress: d.billingAddress,
  billingAddress2: d.billingAddress2,
  billingCurrency: d.billingCurrency === null ? null : { id: d.billingCurrency },
  ...(id === undefined ? { customerType: d.customerType } : {}),
});
