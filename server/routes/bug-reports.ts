/**
 * Bug reports from the app footer. Anyone using the app can send one, signed in or not; only the
 * platform super admin can read them. Screenshots are re-encoded, which drops EXIF and other
 * metadata, and stored in object storage.
 */
import { randomUUID } from "node:crypto";
import { fromNodeHeaders } from "better-auth/node";
import { desc, eq } from "drizzle-orm";
import { type Request, Router } from "express";
import multer from "multer";
import { z } from "zod";
import { auth } from "../auth/auth.ts";
import { inSystem, limitPublicRead, requireSuperAdmin } from "../auth/require-actor.ts";
import { config } from "../config.ts";
import { bugReport, db, ownUser } from "../db/index.ts";
import { sendMail } from "../lib/emails.ts";
import { badRequest, HttpError } from "../lib/errors.ts";
import { addressKey } from "../lib/client-ip.ts";
import { orTooManyRequests, tryConsume } from "../lib/rate-limit.ts";
import { logFailure } from "../lib/sentry.ts";
import { putObject, signedUrl } from "../lib/storage.ts";
import { localeOf } from "../i18n/index.ts";

const maxFiles = config.BUG_REPORT_MAX_ATTACHMENTS;
const maxBytes = config.BUG_REPORT_MAX_ATTACHMENT_MB * 1024 * 1024;
const MAX_PIXELS = 40_000_000;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { files: maxFiles, fileSize: maxBytes, fields: 20, fieldSize: 20_000 },
}).array("screenshots", maxFiles);

/** A path without query or fragment: those can carry invitation and reset tokens. */
const pagePath = z
  .string()
  .max(500)
  .transform((v) => v.split(/[?#]/)[0]!)
  .refine((v) => v === "" || v.startsWith("/"));
const text = (max: number) => z.string().trim().max(max).default("");

const report = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().min(1).max(5000),
  steps: text(5000),
  expected: text(2000),
  actual: text(2000),
  pageUrl: pagePath.default(""),
  appVersion: text(100),
  browser: text(100),
  os: text(100),
  viewport: z.string().regex(/^\d{2,5}x\d{2,5}$/).or(z.literal("")).default(""),
  timestamp: z.iso.datetime().or(z.literal("")).default(""),
});

interface Attachment {
  key: string;
  type: string;
  size: number;
}

/** PNG, JPEG or WebP by content; returns a clean re-encoded copy. */
async function sanitizeImage(data: Buffer): Promise<{ bytes: Uint8Array; ext: string; type: string }> {
  try {
    const source = new Bun.Image(data, { maxPixels: MAX_PIXELS });
    const { format } = await source.metadata();
    if (format === "png") return { bytes: await source.png().bytes(), ext: "png", type: "image/png" };
    if (format === "jpeg") return { bytes: await source.jpeg({ quality: 90 }).bytes(), ext: "jpg", type: "image/jpeg" };
    if (format === "webp") return { bytes: await source.webp({ quality: 90 }).bytes(), ext: "webp", type: "image/webp" };
  } catch {
    // Not an image, or too large to decode: refused below.
  }
  throw badRequest("bugReports.imageType");
}

let decoding: Promise<unknown> = Promise.resolve();
/**
 * One image at a time for the whole process: a small upload can unpack to 160 MB, and anyone may send
 * several.
 */
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const turn = decoding.then(work);
  decoding = turn.catch(() => {});
  return turn;
}

async function sender(req: Request): Promise<{ userId: number; companyId: number; email: string } | null> {
  const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
  if (!session) return null;
  const [person] = await db
    .select({ userId: ownUser.id, companyId: ownUser.companyId, email: ownUser.email })
    .from(ownUser)
    .where(eq(ownUser.authUserId, session.user.id));
  return person ? { userId: person.userId, companyId: person.companyId!, email: person.email } : null;
}

export const publicRouter = Router();

publicRouter.get("/bug-reports/limits", limitPublicRead, inSystem, (_req, res) => {
  res.json({ maxAttachments: maxFiles, maxAttachmentBytes: maxBytes, appVersion: config.APP_VERSION });
});

publicRouter.post("/bug-reports", inSystem, async (req, res, next) => {
  await orTooManyRequests(tryConsume("publicMini", `bug:${addressKey(req.ip)}`));
  upload(req, res, (error: unknown) => {
    if (error instanceof multer.MulterError) {
      return next(
        error.code === "LIMIT_FILE_SIZE"
          ? new HttpError(413, "bugReports.imageTooLarge", { mb: config.BUG_REPORT_MAX_ATTACHMENT_MB })
          : badRequest("bugReports.tooManyImages", { count: maxFiles }),
      );
    }
    if (error) return next(error);
    void save(req)
      .then((id) => res.status(201).json({ success: true, id }))
      .catch(next);
  });
});

async function save(req: Request): Promise<string> {
  const data = report.parse(req.body ?? {});
  const who = await sender(req);
  const id = randomUUID();
  const images: Awaited<ReturnType<typeof sanitizeImage>>[] = [];
  for (const file of (req.files as Express.Multer.File[] | undefined) ?? []) images.push(await inTurn(() => sanitizeImage(file.buffer)));

  const attachments: Attachment[] = [];
  for (const [index, image] of images.entries()) {
    const key = `bug-reports/${id}/screenshot-${index + 1}.${image.ext}`;
    await putObject(key, image.bytes, image.type);
    attachments.push({ key, type: image.type, size: image.bytes.length });
  }
  const { title, description, steps, expected, actual, ...client } = data;
  const metadata = {
    ...client,
    userAgent: (req.get("user-agent") ?? "").slice(0, 400),
    language: localeOf(req),
    serverVersion: config.APP_VERSION,
    receivedAt: new Date().toISOString(),
  };
  await db.insert(bugReport).values({
    id,
    companyId: who?.companyId ?? null,
    userId: who?.userId ?? null,
    title,
    description,
    steps,
    expected,
    actual,
    metadata: JSON.stringify(metadata),
    attachments: JSON.stringify(attachments),
  });

  if (config.BUG_REPORT_EMAIL) {
    // The report is stored; a mail failure must not tell the reporter it was lost.
    await sendMail({
      to: [config.BUG_REPORT_EMAIL],
      subjectKey: "email.bugReportSubject",
      template: "bug-report",
      params: { id, title, description, steps, expected, actual, reporter: who?.email ?? "", ...metadata },
      locale: "en-CA",
      attachments: images.map((image, i) => ({
        filename: `screenshot-${i + 1}.${image.ext}`,
        content: image.bytes,
        contentType: image.type,
      })),
    }).catch((error) => logFailure(error));
  }
  return id;
}

export const router = Router();

router.get("/bug-reports", requireSuperAdmin, async (_req, res) => {
  const rows = await db.select().from(bugReport).orderBy(desc(bugReport.createdAt)).limit(200);
  res.json(
    rows.map((row) => ({
      ...row,
      metadata: JSON.parse(row.metadata) as unknown,
      attachments: (JSON.parse(row.attachments) as Attachment[]).map((a) => ({ ...a, url: signedUrl(a.key, 600) })),
    })),
  );
});
