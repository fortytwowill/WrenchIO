// Pickers over the API's "mini" lists. Values are numeric ids.
import { MultiSelect, Select, type MultiSelectProps, type SelectProps } from "@mantine/core";
import { useGet } from "../api/hooks";

type Mini = { id: number; name?: string; title?: string; firstName?: string; lastName?: string; companyName?: string };

const PATHS = {
  user: "users/mini",
  team: "teams/mini",
  asset: "assets/mini",
  location: "locations/mini",
  vendor: "vendors/mini",
  customer: "customers/mini",
  part: "parts/mini",
  meter: "meters/mini",
  role: "roles",
  workOrderCategory: "work-order-categories",
  assetCategory: "asset-categories",
  partCategory: "part-categories",
  meterCategory: "meter-categories",
  costCategory: "cost-categories",
  timeCategory: "time-categories",
  purchaseOrderCategory: "purchase-order-categories",
  currency: "currencies",
} as const;

export type EntityKind = keyof typeof PATHS;

const label = (m: Mini) => m.name ?? m.title ?? m.companyName ?? `${m.firstName ?? ""} ${m.lastName ?? ""}`.trim();

export function useOptions(kind: EntityKind) {
  const query = useGet<Mini[]>(PATHS[kind]);
  return (query.data ?? [])
    .map((m) => ({ value: String(m.id), label: label(m) || `#${m.id}` }))
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
}

export function EntitySelect({
  kind,
  value,
  onChange,
  ...props
}: Omit<SelectProps, "value" | "onChange" | "data"> & {
  kind: EntityKind;
  value: number | null;
  onChange: (id: number | null) => void;
}) {
  const data = useOptions(kind);
  return (
    <Select
      searchable
      clearable
      data={data}
      value={value === null ? null : String(value)}
      onChange={(v) => onChange(v === null ? null : Number(v))}
      {...props}
    />
  );
}

export function EntityMultiSelect({
  kind,
  value,
  onChange,
  ...props
}: Omit<MultiSelectProps, "value" | "onChange" | "data"> & {
  kind: EntityKind;
  value: number[];
  onChange: (ids: number[]) => void;
}) {
  const data = useOptions(kind);
  return (
    <MultiSelect
      searchable
      clearable
      data={data}
      value={value.map(String)}
      onChange={(v) => onChange(v.map(Number))}
      {...props}
    />
  );
}

/** The API takes relations as `{ id }`. */
export const ref = (id: number | null | undefined) => (id ? { id } : null);
export const refs = (ids: number[]) => ids.map((id) => ({ id }));
