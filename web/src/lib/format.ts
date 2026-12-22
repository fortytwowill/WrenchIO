import i18next from "i18next";

const fmt = (value: string | number | Date | null | undefined, options: Intl.DateTimeFormatOptions) =>
  value ? new Intl.DateTimeFormat(i18next.language, options).format(new Date(value)) : "—";

export const formatDate = (v: string | number | Date | null | undefined) => fmt(v, { dateStyle: "medium" });
export const formatDateTime = (v: string | number | Date | null | undefined) =>
  fmt(v, { dateStyle: "medium", timeStyle: "short" });

export const personName = (p?: { firstName: string; lastName: string } | null) =>
  p ? `${p.firstName} ${p.lastName}`.trim() : "—";

/** Natural order, so "Pump 2" sorts before "Pump 10". */
export const byName = <T extends { name?: string; title?: string }>(a: T, b: T) =>
  (a.name ?? a.title ?? "").localeCompare(b.name ?? b.title ?? "", undefined, { numeric: true });
