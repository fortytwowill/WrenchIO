import i18next from "i18next";

type DateInput = string | number | Date | null | undefined;

const fmt = (value: DateInput, options: Intl.DateTimeFormatOptions) =>
  value ? new Intl.DateTimeFormat(i18next.language, options).format(new Date(value)) : "—";

export const formatDate = (v: DateInput) => fmt(v, { dateStyle: "medium" });
export const formatDateTime = (v: DateInput) => fmt(v, { dateStyle: "medium", timeStyle: "short" });

/** A calendar day, which the server stores as UTC midnight: the same day in every time zone. */
export const formatDay = (v: DateInput) => fmt(v, { dateStyle: "medium", timeZone: "UTC" });

export const formatNumber = (value: number | null | undefined, maximumFractionDigits = 2) =>
  value == null ? "—" : new Intl.NumberFormat(i18next.language, { maximumFractionDigits }).format(value);

let currency = "$";
/** The company's currency setting: an ISO code, or the symbol older records hold. */
export const setCurrency = (code: string | null | undefined) => {
  currency = code || "$";
};

/** Money in the viewer's number format, with the company's currency placed as the language expects. */
export function formatMoney(value: number | null | undefined): string {
  if (value == null) return "—";
  const iso = /^[A-Z]{3}$/.test(currency);
  const parts = new Intl.NumberFormat(i18next.language, {
    style: "currency",
    currency: iso ? currency : "CAD",
    currencyDisplay: "narrowSymbol",
  }).formatToParts(value);
  return parts.map((p) => (p.type === "currency" && !iso ? currency : p.value)).join("");
}

/** Hours, e.g. "1.5 h" / "1,5 h". */
export const formatHours = (hours: number | null | undefined) =>
  hours == null
    ? "—"
    : new Intl.NumberFormat(i18next.language, { style: "unit", unit: "hour", unitDisplay: "short", maximumFractionDigits: 2 }).format(hours);

export function formatFileSize(bytes: number): string {
  const unit = bytes < 1024 ? "byte" : bytes < 1024 ** 2 ? "kilobyte" : "megabyte";
  const size = unit === "byte" ? bytes : bytes / (unit === "kilobyte" ? 1024 : 1024 ** 2);
  return new Intl.NumberFormat(i18next.language, { style: "unit", unit, maximumFractionDigits: 1 }).format(size);
}

export type Named = { name?: string; title?: string; companyName?: string; firstName?: string; lastName?: string };
/** What to call any record the API names. */
export const nameOf = (r?: Named | null): string =>
  r ? (r.name ?? r.title ?? r.companyName ?? [r.firstName, r.lastName].filter(Boolean).join(" ")) : "";

export const personName = (p?: { firstName: string; lastName: string } | null) => (p ? nameOf(p) : "—");

/** Natural order, so "Pump 2" sorts before "Pump 10". */
export const byName = <T extends { name?: string; title?: string }>(a: T, b: T) =>
  (a.name ?? a.title ?? "").localeCompare(b.name ?? b.title ?? "", i18next.language, { numeric: true });
