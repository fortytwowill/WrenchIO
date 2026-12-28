import { type NextFunction, Router, type Request, type Response } from "express";
import multer from "multer";
import Papa from "papaparse";
import { z } from "zod";
import { requireClient } from "../auth/require-actor.ts";
import { t } from "../i18n/index.ts";
import { actor } from "../lib/context.ts";
import { FORMULA_CELL } from "../lib/csv.ts";
import { ImportEntity, type PermissionEntity } from "../lib/enums.ts";
import { badRequest, HttpError } from "../lib/errors.ts";
import { assertCan } from "../lib/permissions.ts";
import { assertRowCount, bodyRows, csvRows, customFieldDefinitions, ImportFailure } from "../services/import-rows.ts";
import { importRows } from "../services/import.ts";

export const router = Router();

const PATHS: [string, ImportEntity, PermissionEntity][] = [
  ["work-orders", "WORK_ORDER", "WORK_ORDERS"],
  ["assets", "ASSET", "ASSETS"],
  ["locations", "LOCATION", "LOCATIONS"],
  ["meters", "METER", "METERS"],
  ["parts", "PART", "PARTS_AND_MULTIPARTS"],
  ["preventive-maintenances", "PREVENTIVE_MAINTENANCE", "PREVENTIVE_MAINTENANCES"],
];

const MB = 1024 * 1024;
// The file and the column mapping. Without these, any number of 1 MB fields would be held in memory.
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * MB, files: 1, fields: 5, parts: 6, fieldSize: MB / 4 } }).single("file");

function receiveFile(req: Request, res: Response, next: NextFunction): void {
  // Checked before any of it is read. A body that does not say its size is refused too.
  if (req.is("multipart/form-data") && !(Number(req.get("content-length")) <= 7 * MB)) throw new HttpError(413, "errors.http413");
  upload(req, res, (error: unknown) => {
    if (!(error instanceof multer.MulterError)) return next(error);
    next(error.code === "LIMIT_FILE_SIZE" ? new HttpError(413, "errors.http413") : badRequest("errors.http400"));
  });
}
const columnMapping = z.record(z.string(), z.string());

function parseMapping(raw: unknown): Record<string, string> | null {
  if (raw === undefined || raw === "") return null;
  try {
    return columnMapping.parse(JSON.parse(String(raw)));
  } catch {
    throw badRequest("errors.invalidField", { field: "mapping" });
  }
}

/** Java answered with an id and pushed the counts over a websocket; here they are the reply. */
async function runImport(req: Request, res: Response, entity: ImportEntity): Promise<void> {
  try {
    if (req.is("multipart/form-data")) {
      if (!req.file) throw badRequest("errors.invalidField", { field: "file" });
      const fields = await customFieldDefinitions(entity);
      const rows = csvRows(entity, req.file.buffer.toString("utf8"), parseMapping(req.body?.mapping), fields);
      assertRowCount(rows);
      res.json(await importRows(entity, rows, fields));
    } else {
      const rows = bodyRows(req.body);
      assertRowCount(rows);
      res.json(await importRows(entity, rows));
    }
  } catch (error) {
    if (!(error instanceof ImportFailure)) throw error;
    res.status(400).json({
      success: false,
      message: t(actor().locale, "data.invalidData"),
      code: "invalid_data",
      issues: error.issues,
    });
  }
}

for (const [path, entity, permission] of PATHS) {
  router.post(
    `/import/${path}`,
    requireClient,
    (_req, _res, next) => {
      assertCan("create", permission);
      next();
    },
    receiveFile,
    async (req, res) => runImport(req, res, entity),
  );
}

const templateQuery = z.object({ language: z.string(), importEntity: z.enum(ImportEntity) });

router.get("/import/download-template", requireClient, async (req, res) => {
  const { language, importEntity } = templateQuery.parse(req.query);
  const lang = ["en", "fr", "es"].includes(language.toLowerCase()) ? language.toLowerCase() : "en";
  const file = Bun.file(new URL(`../templates/import/${lang}/${importEntity.toLowerCase()}.csv`, import.meta.url));
  if (!(await file.exists())) throw new HttpError(404, "errors.notFound");
  let csv = (await file.text()).replace(/^\uFEFF/, "");
  const fields = await customFieldDefinitions(importEntity);
  if (fields.length) {
    const [headers = [], ...rows] = Papa.parse<string[]>(csv, { skipEmptyLines: true }).data;
    csv = Papa.unparse(
      [
        [...headers, ...fields.map((f) => `Custom field #${f.id}: ${f.label}`)],
        ...rows.map((row) => [...headers.map((_, i) => row[i] ?? ""), ...fields.map(() => "")]),
      ],
      { escapeFormulae: FORMULA_CELL },
    );
  }
  res
    .type("text/csv; charset=utf-8")
    .attachment(`${importEntity.toLowerCase()}.csv`)
    .send(`\uFEFF${csv}`);
});
