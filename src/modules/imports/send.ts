// The upload keeps the server's per-row issues, which the shared API client drops.
import i18next from "i18next";
import type { ImportEntity, Mapping } from "./mapping";

export type ImportIssue = { row?: number; field?: string; column?: string; message: string };
export type ImportResult = { created: number; updated: number };

export class ImportError extends Error {
  constructor(
    message: string,
    readonly issues: ImportIssue[],
  ) {
    super(message);
  }
}

export async function sendImport(entity: ImportEntity, name: string, text: string, mapping: Mapping): Promise<ImportResult> {
  const body = new FormData();
  body.append("mapping", JSON.stringify(mapping));
  // Re-encoded as UTF-8, so the server reads the same headers the mapping names.
  body.append("file", new File([text], name, { type: "text/csv" }));
  const res = await fetch(`/api/import/${entity}`, {
    method: "POST",
    headers: { Accept: "application/json", "x-locale": i18next.language },
    credentials: "same-origin",
    body,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ImportError(typeof data?.message === "string" ? data.message : "", data?.issues ?? []);
  return data as ImportResult;
}
