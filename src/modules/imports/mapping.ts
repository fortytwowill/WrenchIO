// CSV reading and column matching. Column names are the server's own list.
import Papa from "papaparse";
import { IMPORT_COLUMNS, matchHeader, normalizeHeader, type ImportColumn } from "../../../server/services/import-columns";
import type { ImportEntity } from "../../../server/lib/enums";
import type { CsvEntity } from "../../app/permissions";
import type { CustomFieldDefinition } from "../../components/CustomFields";

export const ENTITIES = {
  "work-orders": "WORK_ORDER",
  assets: "ASSET",
  locations: "LOCATION",
  parts: "PART",
  meters: "METER",
  "preventive-maintenances": "PREVENTIVE_MAINTENANCE",
} as const satisfies Record<CsvEntity, ImportEntity>;

export const columnsOf = (entity: CsvEntity): ImportColumn[] => IMPORT_COLUMNS[ENTITIES[entity]];

/** CSV header → field key. Headers left out are not imported. */
export type Mapping = Record<string, string>;

export type Sheet = { text: string; headers: string[]; rows: string[][] };

/** UTF-8, or the Windows encoding Excel writes by default. */
export function decode(bytes: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

export function readSheet(text: string): Sheet {
  const [headers = [], ...rows] = Papa.parse<string[]>(text, { skipEmptyLines: "greedy" }).data;
  return { text, headers, rows };
}

export function guessMapping(entity: CsvEntity, headers: string[], custom: CustomFieldDefinition[]): Mapping {
  const columns = columnsOf(entity);
  const used = new Set<string>();
  const mapping: Mapping = {};
  for (const header of headers) {
    const numbered = /^custom field #(\d+)/i.exec(header)?.[1];
    const field = custom.find((f) =>
      numbered ? f.id === Number(numbered) : normalizeHeader(f.label) === normalizeHeader(header),
    );
    const key = matchHeader(columns, header) ?? (field ? `customField_${field.id}` : null);
    if (key && !used.has(key)) {
      used.add(key);
      mapping[header] = key;
    }
  }
  return mapping;
}

/** Why the mapping cannot be sent yet. */
export function mappingProblems(entity: CsvEntity, headers: string[], mapping: Mapping) {
  const keys = Object.values(mapping);
  return {
    duplicateHeaders: headers.filter((h, i) => headers.indexOf(h) !== i),
    duplicateFields: [...new Set(keys.filter((k, i) => keys.indexOf(k) !== i))],
    missing: columnsOf(entity)
      .filter((c) => c.required && !keys.includes(c.key))
      .map((c) => c.key),
  };
}
