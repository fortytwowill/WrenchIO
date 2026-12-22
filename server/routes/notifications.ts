/** A person only ever sees their own notifications. */
import { and, asc, eq } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { requireClient } from "../auth/require-actor.ts";
import { db, notification } from "../db/index.ts";
import { t } from "../i18n/index.ts";
import { actor } from "../lib/context.ts";
import { auditFields, byIds } from "../lib/dto.ts";
import { enumName, NotificationType } from "../lib/enums.ts";
import { forbidden, notFound } from "../lib/errors.ts";
import { body, intParam, ok } from "../lib/http.ts";
import { searchCriteria, searchPage, type SearchFields } from "../lib/search.ts";

export const router = Router();

const show = (row: typeof notification.$inferSelect) => ({
  ...auditFields(row),
  message: row.message,
  seen: row.seen,
  notificationType: enumName(NotificationType, row.notificationType),
  resourceId: row.resourceId,
});

const own = () => eq(notification.userId, actor().id);

async function findOwn(id: number) {
  const [row] = await db.select().from(notification).where(eq(notification.id, id));
  if (!row) throw notFound();
  if (row.userId !== actor().id) throw forbidden();
  return row;
}

router.get("/notifications", async (_req, res) => {
  const rows = await db.select().from(notification).where(own()).orderBy(asc(notification.id));
  res.json(rows.map(show));
});

const fields: SearchFields = {
  id: notification.id,
  user: notification.userId,
  seen: notification.seen,
  message: notification.message,
  notificationType: { column: notification.notificationType, enum: NotificationType },
  resourceId: notification.resourceId,
  createdAt: notification.createdAt,
  updatedAt: notification.updatedAt,
};

router.post("/notifications/search", async (req, res) => {
  const found = await searchPage(notification, fields, body(req, searchCriteria), own());
  const rows = await byIds(notification, found.content);
  res.json({ ...found, content: found.content.map((id) => show(rows.get(id)!)) });
});

router.get("/notifications/read-all", requireClient, async (_req, res) => {
  await db.update(notification).set({ seen: true }).where(and(own(), eq(notification.seen, false)));
  res.json(ok(t(actor().locale, "notifications.allRead")));
});

router.get("/notifications/:id", async (req, res) => {
  res.json(show(await findOwn(intParam(req))));
});

router.patch("/notifications/:id", requireClient, async (req, res) => {
  const row = await findOwn(intParam(req));
  // Java's field is a primitive: left out means false.
  const { seen } = body(req, z.object({ seen: z.boolean().nullish() }));
  const [saved] = await db
    .update(notification)
    .set({ seen: seen ?? false, updatedBy: actor().id })
    .where(eq(notification.id, row.id))
    .returning();
  res.json(show(saved!));
});
