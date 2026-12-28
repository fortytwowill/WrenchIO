import { zName } from "../lib/inputs.ts";
import { and, eq, inArray, or } from "drizzle-orm";
import { type Request, type Response, Router } from "express";
import multer, { MulterError } from "multer";
import { z } from "zod";
import { requireClient } from "../auth/require-actor.ts";
import { config } from "../config.ts";
import {
  db, systemDb,
  file,
  requestPortal,
  requestPortalField,
  tAssetFileAssociations,
  tLocationFileAssociations,
  tPartFileAssociations,
  tRequestFileAssociations,
  tWorkOrderFileAssociations,
  task,
} from "../db/index.ts";
import { t } from "../i18n/index.ts";
import { actor } from "../lib/context.ts";
import { fileShow } from "../lib/dto.ts";
import { FileType } from "../lib/enums.ts";
import { badRequest, forbidden, HttpError, notFound } from "../lib/errors.ts";
import { body, intParam, ok } from "../lib/http.ts";
import { assertCan, can } from "../lib/permissions.ts";
import { addressKey } from "../lib/client-ip.ts";
import { portalClaim, portalFolder } from "../lib/portal-uploads.ts";
import { giveBack, orTooManyRequests, tryConsume } from "../lib/rate-limit.ts";
import { searchCriteria, searchRows, type SearchFields } from "../lib/search.ts";
import { logFailure } from "../lib/sentry.ts";
import { deleteObject, objectKey, putObject, safeContentType } from "../lib/storage.ts";
import { assertRefs, findOwned, inCompany } from "../lib/tenant.ts";
import { accessibleTask } from "../services/task-access.ts";
import { asCompanies } from "../db/scope.ts";

export const router = Router();
export const publicRouter = Router();

/** Java's `max-request-size`. */
const MAX_REQUEST_MB = 100;
const MB = 1024 * 1024;
/** What a portal upload counts at least against its portal's allowance, so small ones are bounded too. */
const PORTAL_MIN_MB = 5;

const multipart = multer({
  storage: multer.memoryStorage(),
  // Without a count, one anonymous request could hold hundreds of thousands of tiny files.
  limits: { fileSize: config.UPLOAD_MAX_FILE_MB * MB, files: 50, fields: 10 },
  defParamCharset: "utf8",
}).array("files");

/** Files are held in memory, so the declared size is checked before any of it is read. */
function declaredSize(req: Request): number {
  const size = Number(req.get("content-length"));
  if (!(size <= MAX_REQUEST_MB * MB)) throw new HttpError(413, "files.requestTooLarge", { max: MAX_REQUEST_MB });
  return size;
}

async function receiveFiles(req: Request, res: Response): Promise<Express.Multer.File[]> {
  declaredSize(req);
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

interface Owner {
  folder: string;
  companyId: number;
  createdBy: number | null;
  type: FileType;
  hidden: boolean;
  taskId: number | null;
}

/** Removes the stored objects of a deleted file that no file record, of any company, still names. */
async function deleteUnusedObjects(keys: (string | null)[]): Promise<void> {
  for (const key of new Set(keys)) {
    if (!key) continue;
    try {
      const [used] = await systemDb.select({ id: file.id }).from(file).where(or(eq(file.path, key), eq(file.thumbnailPath, key))).limit(1);
      if (!used) await deleteObject(key);
    } catch (error) {
      // The record is already gone: a storage fault must not turn the delete into a failure.
      logFailure(error);
    }
  }
}

/** Puts each file in object storage and records it. */
async function storeFiles(files: Express.Multer.File[], owner: Owner) {
  const values = await Promise.all(
    files.map(async (f) => {
      const name = f.originalname.replaceAll("\0", "").slice(0, 255) || "unnamed";
      const path = objectKey(name, owner.folder);
      await putObject(path, f.buffer, safeContentType(f.buffer, f.mimetype));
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
  hidden: z.string().optional(),
  type: z.enum(FileType),
  taskId: z.coerce.number().int().optional(),
});

async function assertEditableTask(id: number): Promise<void> {
  await assertRefs(task, "taskId", id);
  await accessibleTask(id, "edit");
}

router.post("/files/upload", async (req, res) => {
  const who = actor();
  // Decided from the address alone: reading the body holds up to 100 MB in memory.
  const bypass = req.query.bypass === "true";
  // The bypass exists for people completing a task, so it needs a task they may work on.
  if (!bypass) assertCan("create", "FILES");
  else if (!req.query.taskId) throw forbidden();
  else await assertEditableTask(intParam(req, "taskId"));
  await orTooManyRequests(tryConsume(bypass ? "uploadBypass" : "upload", String(who.id)));

  const files = await receiveFiles(req, res);
  const params = uploadParams.parse({ ...req.body, ...req.query });
  if (!bypass && params.taskId != null) await assertEditableTask(params.taskId);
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
  await orTooManyRequests(tryConsume("portalUpload", addressKey(req.ip)));
  const [portal] = await systemDb
    .select({ id: requestPortal.id, uuid: requestPortal.uuid, companyId: requestPortal.companyId })
    .from(requestPortal)
    .where(eq(requestPortal.uuid, req.params.uuid));
  if (!portal) throw notFound("files.portalNotFound");
  const asked = and(eq(requestPortalField.requestPortalId, portal.id), inArray(requestPortalField.type, ["IMAGE", "FILES"]));
  if (!(await systemDb.$count(requestPortalField, asked))) throw forbidden();
  const megabytes = Math.max(PORTAL_MIN_MB, Math.ceil(declaredSize(req) / MB));
  await orTooManyRequests(tryConsume("portalUploadTotal", portal.uuid, megabytes));
  // Anonymous: from here on, the portal company's rows only.
  await asCompanies([portal.companyId], async () => {
    const files = await receiveFiles(req, res).catch(async (error: unknown) => {
      // Nothing arrived whole. Announcing large files and leaving must not use up everyone's allowance.
      await giveBack("portalUploadTotal", portal.uuid, megabytes);
      throw error;
    });
    const { type } = uploadParams.pick({ type: true }).parse({ ...req.query, ...req.body });
    const stored = await storeFiles(files, {
      folder: portalFolder(portal.companyId, portal.uuid),
      companyId: portal.companyId,
      createdBy: null,
      type,
      hidden: true,
      taskId: null,
    });
    res.json(stored.map((f) => ({ ...f, claim: portalClaim(f.id) })));
  });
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
  const scope = and(inCompany(file), eq(file.hidden, false), can("viewOther", "FILES") ? undefined : eq(file.createdBy, actor().id));
  res.json(await searchRows(file, fields, criteria, scope, (rows) => rows.map(fileShow)));
});

const mayOpen = (row: typeof file.$inferSelect) => can("view", "FILES") && (can("viewOther", "FILES") || row.createdBy === actor().id);

router.get("/files/:id", async (req, res) => {
  const row = await findOwned(file, intParam(req));
  if (!mayOpen(row)) throw forbidden();
  res.json(fileShow(row));
});

router.patch("/files/:id", requireClient, async (req, res) => {
  const row = await findOwned(file, intParam(req));
  if (!can("editOther", "FILES") && row.createdBy !== actor().id) throw forbidden();
  const { name } = body(req, z.object({ name: zName }));
  const [saved] = await db.update(file).set({ name, updatedBy: actor().id }).where(eq(file.id, row.id)).returning();
  // The right to rename a file is not the right to download it.
  res.json({ ...fileShow(saved!), ...(!mayOpen(saved!) && { url: null }) });
});

router.delete("/files/:id", requireClient, async (req, res) => {
  const row = await findOwned(file, intParam(req));
  if (!can("deleteOther", "FILES") && row.createdBy !== actor().id) throw forbidden();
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
  await deleteUnusedObjects([row.path, row.thumbnailPath]);
  res.json(ok(t(actor().locale, "files.deleted")));
});
