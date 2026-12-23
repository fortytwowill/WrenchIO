import { and, eq } from "drizzle-orm";
import { type Request, type Response, Router } from "express";
import multer, { MulterError } from "multer";
import { z } from "zod";
import { requireClient } from "../auth/require-actor.ts";
import { config } from "../config.ts";
import {
  db,
  file,
  requestPortal,
  tAssetFileAssociations,
  tLocationFileAssociations,
  tPartFileAssociations,
  tRequestFileAssociations,
  tWorkOrderFileAssociations,
  task,
} from "../db/index.ts";
import { t } from "../i18n/index.ts";
import { actor } from "../lib/context.ts";
import { byIds, fileShow } from "../lib/dto.ts";
import { FileType } from "../lib/enums.ts";
import { badRequest, forbidden, HttpError, notFound } from "../lib/errors.ts";
import { body, intParam, ok } from "../lib/http.ts";
import { assertCan, can } from "../lib/permissions.ts";
import { addressKey } from "../lib/client-ip.ts";
import { tryConsume } from "../lib/rate-limit.ts";
import { searchCriteria, searchPage, type SearchFields } from "../lib/search.ts";
import { objectKey, putObject } from "../lib/storage.ts";
import { assertRefs, findOwned, inCompany } from "../lib/tenant.ts";
import { accessibleTask } from "../services/task-access.ts";

export const router = Router();
export const publicRouter = Router();

/** Java's `max-request-size`. */
const MAX_REQUEST_MB = 100;
const MB = 1024 * 1024;

const multipart = multer({
  storage: multer.memoryStorage(),
  // Without a count, one anonymous request could hold hundreds of thousands of tiny files.
  limits: { fileSize: config.UPLOAD_MAX_FILE_MB * MB, files: 50, fields: 10 },
  defParamCharset: "utf8",
}).array("files");

async function receiveFiles(req: Request, res: Response): Promise<Express.Multer.File[]> {
  // Files are held in memory, so the declared size is checked before any of it is read.
  if (!(Number(req.get("content-length")) <= MAX_REQUEST_MB * MB))
    throw new HttpError(413, "files.requestTooLarge", { max: MAX_REQUEST_MB });
  const { promise, resolve, reject } = Promise.withResolvers<void>();
  multipart(req, res, (error: unknown) => {
    if (!error) return resolve();
    if (error instanceof MulterError && error.code === "LIMIT_FILE_SIZE")
      return reject(new HttpError(413, "files.tooLarge", { max: config.UPLOAD_MAX_FILE_MB }));
    reject(badRequest("errors.http400"));
  });
  await promise;
  const files = (req.files ?? []) as Express.Multer.File[];
  if (!files.length) throw badRequest("files.noFiles");
  if (files.some((f) => !f.size)) throw badRequest("files.empty");
  return files;
}

/** The content type by signature where one is recognisable; a client can claim anything. */
function contentType(data: Buffer, claimed: string): string {
  const starts = (hex: string, at = 0) => data.subarray(at, at + hex.length / 2).toString("hex") === hex;
  if (starts("89504e470d0a1a0a")) return "image/png";
  if (starts("ffd8ff")) return "image/jpeg";
  if (starts("47494638")) return "image/gif";
  if (starts("52494646") && starts("57454250", 8)) return "image/webp";
  if (starts("25504446")) return "application/pdf";
  return claimed || "application/octet-stream";
}

interface Owner {
  folder: string;
  companyId: number;
  createdBy: number | null;
  type: FileType;
  hidden: boolean;
  taskId: number | null;
}

/** Puts each file in object storage and records it. */
async function storeFiles(files: Express.Multer.File[], owner: Owner) {
  const values = await Promise.all(
    files.map(async (f) => {
      const name = f.originalname.replaceAll("\0", "").slice(0, 255) || "unnamed";
      const path = objectKey(name, owner.folder);
      await putObject(path, f.buffer, contentType(f.buffer, f.mimetype));
      return {
        name,
        path,
        type: FileType.indexOf(owner.type),
        hidden: owner.hidden,
        companyId: owner.companyId,
        taskId: owner.taskId,
        createdBy: owner.createdBy,
        updatedBy: owner.createdBy,
      };
    }),
  );
  const rows = await db.insert(file).values(values).returning();
  return rows.map(fileShow);
}

const uploadParams = z.object({
  hidden: z.string(),
  type: z.enum(FileType),
  bypass: z.string().optional(),
  taskId: z.coerce.number().int().optional(),
});

router.post("/files/upload", async (req, res) => {
  const who = actor();
  const files = await receiveFiles(req, res);
  const params = uploadParams.parse({ ...req.query, ...req.body });
  const bypass = params.bypass === "true";
  // The bypass exists for people completing a task, so it needs a task they may work on.
  if (!bypass) assertCan("create", "FILES");
  else if (params.taskId == null) throw forbidden();
  if (!(await tryConsume(bypass ? "uploadBypass" : "upload", String(who.id)))) throw new HttpError(429, "errors.tooManyRequests");
  if (params.taskId != null) {
    await assertRefs(task, "taskId", params.taskId);
    await accessibleTask(params.taskId, "edit");
  }
  res.json(
    await storeFiles(files, {
      folder: `company ${who.companyId}`,
      companyId: who.companyId,
      createdBy: who.id,
      type: params.type,
      hidden: params.hidden === "true",
      taskId: params.taskId ?? null,
    }),
  );
});

publicRouter.post("/files/upload/request-portal/:uuid", async (req, res) => {
  if (!(await tryConsume("portalUpload", addressKey(req.ip)))) throw new HttpError(429, "errors.tooManyRequests");
  const [portal] = await db
    .select({ uuid: requestPortal.uuid, companyId: requestPortal.companyId })
    .from(requestPortal)
    .where(eq(requestPortal.uuid, req.params.uuid));
  if (!portal) throw notFound("files.portalNotFound");
  const files = await receiveFiles(req, res);
  const { type } = uploadParams.pick({ type: true }).parse({ ...req.query, ...req.body });
  res.json(
    await storeFiles(files, {
      folder: `company ${portal.companyId}/request-portal/${portal.uuid}`,
      companyId: portal.companyId,
      createdBy: null,
      type,
      hidden: true,
      taskId: null,
    }),
  );
});

const fields: SearchFields = {
  id: file.id,
  name: file.name,
  type: { column: file.type, enum: FileType },
  hidden: file.hidden,
  createdBy: file.createdBy,
  createdAt: file.createdAt,
  updatedAt: file.updatedAt,
};

router.post("/files/search", async (req, res) => {
  const criteria = body(req, searchCriteria);
  assertCan("view", "FILES");
  const found = await searchPage(
    file,
    fields,
    criteria,
    and(inCompany(file), eq(file.hidden, false), can("viewOther", "FILES") ? undefined : eq(file.createdBy, actor().id)),
  );
  const rows = await byIds(file, found.content);
  res.json({ ...found, content: found.content.map((id) => fileShow(rows.get(id)!)) });
});

router.get("/files/:id", async (req, res) => {
  const row = await findOwned(file, intParam(req));
  if (!can("view", "FILES") || (!can("viewOther", "FILES") && row.createdBy !== actor().id)) throw forbidden();
  res.json(fileShow(row));
});

router.patch("/files/:id", requireClient, async (req, res) => {
  const row = await findOwned(file, intParam(req));
  if (!can("editOther", "FILES") && row.createdBy !== actor().id) throw forbidden();
  const { name } = body(req, z.object({ name: z.string().max(255) }));
  const [saved] = await db.update(file).set({ name, updatedBy: actor().id }).where(eq(file.id, row.id)).returning();
  res.json(fileShow(saved!));
});

router.delete("/files/:id", requireClient, async (req, res) => {
  const row = await findOwned(file, intParam(req));
  if (!can("deleteOther", "FILES") && row.createdBy !== actor().id) throw forbidden();
  // Like Java, the stored object is kept: other records may point at copies of this link.
  await db.transaction(async (tx) => {
    for (const links of [
      tAssetFileAssociations,
      tLocationFileAssociations,
      tPartFileAssociations,
      tRequestFileAssociations,
      tWorkOrderFileAssociations,
    ])
      await tx.delete(links).where(eq(links.idFile, row.id));
    await tx.delete(file).where(eq(file.id, row.id));
  });
  res.json(ok(t(actor().locale, "files.deleted")));
});
