/** Turns a CSV file or a JSON array into typed import rows, collecting problems per row. */
import { and, eq } from "drizzle-orm";
import Papa from "papaparse";
import { z } from "zod";
import { customField, db } from "../db/index.ts";
import { t } from "../i18n/index.ts";
import { actor } from "../lib/context.ts";
import { unescapeCell } from "../lib/csv.ts";
import type { CustomFieldType, ImportEntity } from "../lib/enums.ts";
import { badRequest, HttpError } from "../lib/errors.ts";
import { optionsByField } from "./custom-fields.ts";
import { IMPORT_COLUMNS, matchHeader, normalizeHeader, type ImportColumn } from "./import-columns.ts";

const MAX_ROWS = 10_000;
const MAX_COLUMNS = 500;
/** What a spreadsheet cell holds. */
const MAX_LIST_LENGTH = 32_767;
/** Rows times required fields has no useful end; the page shows the first few. */
const MAX_ISSUES = 1_000;

export interface ImportIssue {
  row: number | null;
  index: number | null;
  field: string | null;
  column: string | null;
  message: string;
  code: string | null;
  params: Record<string, unknown> | null;
}

export class ImportFailure extends Error {
  constructor(readonly issues: ImportIssue[]) {
    super("invalid_data");
  }
}

export function issue(
  row: number | null,
  field: string | null,
  key: string,
  params: Record<string, unknown> | null = null,
  extra: Partial<ImportIssue> = {},
): ImportIssue {
  return { row, index: null, field, column: null, message: t(actor().locale, `data.${key}`, params ?? undefined), code: null, params, ...extra };
}

export const rowFailure = (row: number, field: string | null, key: string, params?: Record<string, unknown>): ImportFailure =>
  new ImportFailure([issue(row, field, key, params)]);

/** Collects a problem, and gives up on the file once there are enough of them. */
function collect(issues: ImportIssue[], found: ImportIssue): void {
  if (issues.push(found) === MAX_ISSUES) throw new ImportFailure(issues);
}

export interface RawRow {
  spreadsheetRow: number;
  values: Record<string, unknown>;
  customFields: { id: number; value: string | null }[];
}

export type CustomFieldDef = { id: number; label: string; fieldType: string; required: boolean; fieldOrder: number; options: ReadonlySet<string> };

export async function customFieldDefinitions(entity: ImportEntity): Promise<CustomFieldDef[]> {
  const type = entity === "PREVENTIVE_MAINTENANCE" ? "WORK_ORDER" : entity;
  const rows = await db
    .select()
    .from(customField)
    .where(and(eq(customField.companySettingsId, actor().companySettings.id), eq(customField.entityType, type)))
    .orderBy(customField.fieldOrder, customField.id);
  if (!rows.length) return [];
  const options = await optionsByField(rows.map((f) => f.id));
  return rows.map((f) => ({
    id: f.id,
    label: f.label,
    fieldType: f.fieldType,
    required: f.required,
    fieldOrder: f.fieldOrder,
    options: new Set(options.get(f.id)),
  }));
}

const customHeader = /^Custom field #(\d+):/i;

export function csvRows(
  entity: ImportEntity,
  text: string,
  mapping: Record<string, string> | null,
  fields: CustomFieldDef[],
): RawRow[] {
  const parsed = Papa.parse<string[]>(text.replace(/^\uFEFF/, ""), {
    skipEmptyLines: "greedy",
    delimitersToGuess: [actor().preferences.csvSeparator ?? ",", ",", ";", "\t", "|"],
  });
  const [headers, ...lines] = parsed.data;
  if (!headers) throw badRequest("data.noRows");
  // Before anything is done per column and per line.
  if (headers.length > MAX_COLUMNS) throw new HttpError(400, "data.tooManyColumns", { max: MAX_COLUMNS });
  assertRowCount(lines);
  const labels = fields.map((f) => normalizeHeader(f.label));
  const columns: ImportColumn[] = IMPORT_COLUMNS[entity];
  const targets = headers.map((header) => {
    if (mapping) return Object.hasOwn(mapping, header) ? mapping[header]! : null;
    const numbered = customHeader.exec(header.trim())?.[1];
    if (numbered) return `customField_${numbered}`;
    const builtIn = matchHeader(columns, header);
    if (builtIn) return builtIn;
    const wanted = normalizeHeader(header);
    const field = fields.filter((_, i) => labels[i] === wanted);
    return field.length === 1 ? `customField_${field[0]!.id}` : null;
  });
  return lines.map((line, index) => {
    const row: RawRow = { spreadsheetRow: index + 2, values: {}, customFields: [] };
    targets.forEach((target, column) => {
      if (!target) return;
      const cell = unescapeCell(line[column] ?? "");
      const custom = /^customField_(\d+)$/.exec(target)?.[1];
      if (custom) row.customFields.push({ id: Number(custom), value: cell });
      else row.values[target] = cell;
    });
    return row;
  });
}

const jsonRows = z.array(
  z.looseObject({
    spreadsheetRow: z.number().int().nullish(),
    customFields: z.array(z.object({ id: z.number().int(), value: z.string().nullish() })).nullish(),
  }),
);

export function bodyRows(body: unknown): RawRow[] {
  return jsonRows.parse(body).map(({ spreadsheetRow, customFields, ...values }, index) => ({
    spreadsheetRow: spreadsheetRow ?? index + 2,
    values,
    customFields: (customFields ?? []).map((c) => ({ id: c.id, value: c.value ?? null })),
  }));
}

export function assertRowCount(rows: unknown[]): void {
  if (!rows.length) throw badRequest("data.noRows");
  if (rows.length > MAX_ROWS) throw new HttpError(400, "data.tooManyRows", { max: MAX_ROWS });
}

const EXCEL_EPOCH = 25569;
const DAY = 86_400_000;

function toNumber(value: unknown): number | null {
  if (typeof value === "number") return value;
  const text = String(value).replace(/\s/g, "").replace(/^(-?\d+),(\d+)$/, "$1.$2");
  const n = Number(text);
  return text && Number.isFinite(n) ? n : null;
}

/** An Excel serial number (what Java received) or a written date, read as UTC. */
function toDate(value: unknown): Date | null {
  const serial = toNumber(value);
  if (serial !== null) return new Date(Math.round((serial - EXCEL_EPOCH) * DAY));
  const text = String(value).trim().replace(" ", "T");
  const date = new Date(/T[\d:.]+$/.test(text) ? `${text}Z` : text);
  return /^\d{4}-\d\d-\d\d/.test(text) && !Number.isNaN(date.getTime()) ? date : null;
}

export class Row {
  constructor(
    private readonly values: Record<string, unknown>,
    readonly number: number,
    readonly customFields: RawRow["customFields"],
  ) {}

  /** Text, or null when the cell was blank or absent. */
  text(key: string): string | null {
    const value = this.values[key];
    return value == null || String(value).trim() === "" ? null : String(value);
  }

  /** Whether the file (or request) has this field at all, blank or not. */
  has(key: string): boolean {
    return key in this.values;
  }

  num(key: string): number | null {
    const value = this.text(key);
    return value === null ? null : toNumber(this.values[key]);
  }

  date(key: string): Date | null {
    return this.text(key) === null ? null : toDate(this.values[key]);
  }

  list(key: string): string[] {
    const value = this.values[key];
    const text = Array.isArray(value) ? value.join(",") : (this.text(key) ?? "");
    if (text.length > MAX_LIST_LENGTH) throw rowFailure(this.number, key, "listTooLong", { max: MAX_LIST_LENGTH });
    const items = Array.isArray(value) ? value.map(String) : text.split(",");
    return items.map((item) => item.trim()).filter(Boolean);
  }

  get id(): number | null {
    return this.num("id");
  }
}

const COLUMNS: ImportColumn[] = Object.values(IMPORT_COLUMNS).flat();
const KEYS = new Set(COLUMNS.map((c) => c.key));
/** The row field a record column is read from. */
const FIELD_OF = new Map(COLUMNS.map((c) => [c.column ?? c.key, c.key]));

/**
 * What an update may write: columns whose field the file does not carry are left as they are, so
 * importing a few columns (or an export, which omits some) never blanks the others.
 */
export function forUpdate<T extends object>(row: Row, values: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(values).filter(([column]) => {
      const field = FIELD_OF.get(column) ?? column;
      return !KEYS.has(field) || row.has(field);
    }),
  ) as Partial<T>;
}

/** Rejects cells whose type is wrong and required cells that are blank, for every row at once. */
export function typedRows(entity: ImportEntity, raw: RawRow[]): Row[] {
  const issues: ImportIssue[] = [];
  const columns: ImportColumn[] = IMPORT_COLUMNS[entity];
  const rows = raw.map((r) => new Row(r.values, r.spreadsheetRow, r.customFields));
  for (const row of rows) {
    for (const { key, required, type, min, max } of columns) {
      if (row.text(key) === null) {
        if (required) collect(issues, issue(row.number, key, "requiredValue"));
      } else if (type === "number") {
        const value = row.num(key);
        if (value === null) collect(issues, issue(row.number, key, "invalidNumber"));
        else if (min !== undefined && value < min) collect(issues, issue(row.number, key, "numberTooLow", { min }));
        else if (max !== undefined && value > max) collect(issues, issue(row.number, key, "numberTooHigh", { max }));
      } else if (type === "date" && row.date(key) === null) collect(issues, issue(row.number, key, "invalidDate"));
    }
  }
  if (issues.length) throw new ImportFailure(issues);
  return rows;
}

const EXPECTED: Record<CustomFieldType, string> = {
  SHORT_TEXT: "expectedText",
  LONG_TEXT: "expectedText",
  NUMBER: "expectedNumber",
  SINGLE_CHOICE: "expectedChoice",
  DATE: "expectedDate",
  DATE_TIME: "expectedDateTime",
  LINK: "expectedLink",
};

/** The stored form of a custom field cell, or null when it does not fit the field's type. */
function normalizeValue(field: CustomFieldDef, raw: string): string | null {
  const value = raw.trim();
  switch (field.fieldType as CustomFieldType) {
    case "SHORT_TEXT":
    case "LONG_TEXT":
      return value;
    case "NUMBER":
      return /^[+-]?(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?$/i.test(value) && Number.isFinite(Number(value)) ? value : null;
    case "SINGLE_CHOICE":
      return field.options.has(raw) ? raw : field.options.has(value) ? value : null;
    case "DATE": {
      const date = new Date(`${value}T00:00:00Z`);
      return /^\d{4}-\d\d-\d\d$/.test(value) && !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value) ? value : null;
    }
    case "DATE_TIME": {
      const date = new Date(value);
      return /^\d{4}-\d\d-\d\dT.*(Z|[+-]\d\d:\d\d)$/i.test(value) && !Number.isNaN(date.getTime())
        ? date.toISOString().replace(".000Z", "Z")
        : null;
    }
    case "LINK":
      return /^https?:\/\//i.test(value) && URL.canParse(value) ? value : null;
  }
}

/** Java `CustomFieldImportService.validate`: normalised values per row, all problems at once. */
export function validateCustomFields(
  rows: Row[],
  fields: CustomFieldDef[],
  existingIds: Set<number>,
): Map<Row, Map<number, string>> {
  const byId = new Map(fields.map((f) => [f.id, f]));
  const required = fields.filter((f) => f.required);
  const issues: ImportIssue[] = [];
  const result = new Map<Row, Map<number, string>>();
  const fail = (row: Row, id: number, column: string, key: string) =>
    collect(issues, issue(row.number, `customField_${id}`, key, null, { column }));
  for (const row of rows) {
    const supplied = new Set<number>();
    const filled = new Set<number>();
    const values = new Map<number, string>();
    for (const cell of row.customFields) {
      const field = byId.get(cell.id);
      if (!field) fail(row, cell.id, `Custom field #${cell.id}`, "customNotAvailable");
      else if (supplied.has(cell.id)) fail(row, cell.id, field.label, "customTwice");
      else {
        supplied.add(cell.id);
        if (!cell.value?.trim()) continue;
        filled.add(cell.id);
        const value = normalizeValue(field, cell.value);
        if (value === null) fail(row, cell.id, field.label, EXPECTED[field.fieldType as CustomFieldType]);
        else values.set(cell.id, value);
      }
    }
    if (row.id === null || !existingIds.has(row.id)) {
      for (const field of required) {
        if (!filled.has(field.id)) fail(row, field.id, field.label, "customRequired");
      }
    }
    result.set(row, values);
  }
  if (issues.length) throw new ImportFailure(issues);
  return result;
}
