import { api, ApiError } from "../../api/client";
import type { CsvEntity } from "../../app/permissions";
import type { Mapping } from "./mapping";

type ImportIssue = { row?: number; field?: string; column?: string; message: string };

/** What is wrong with each row, when the server refused the file for its content. */
export const importIssues = (error: unknown): ImportIssue[] =>
  (error instanceof ApiError && (error.data as { issues?: ImportIssue[] } | null)?.issues) || [];

export function sendImport(entity: CsvEntity, name: string, text: string, mapping: Mapping) {
  const body = new FormData();
  body.append("mapping", JSON.stringify(mapping));
  // Re-encoded as UTF-8, so the server reads the same headers the mapping names.
  body.append("file", new File([text], name, { type: "text/csv" }));
  return api.post<{ created: number; updated: number }>(`import/${entity}`, body);
}
