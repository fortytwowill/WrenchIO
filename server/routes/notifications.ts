/** A person only ever sees their own notifications. */
import { zBool } from "../lib/inputs.ts";
import { and, asc, eq } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { requireClient } from "../auth/require-actor.ts";
import { db, notification } from "../db/index.ts";
import { t } from "../i18n/index.ts";
import { actor } from "../lib/context.ts";
import { auditFields } from "../lib/dto.ts";
import { enumName, NotificationType } from "../lib/enums.ts";
import { forbidden, notFound } from "../lib/errors.ts";
import { body, intParam, ok, patchBody } from "../lib/http.ts";
import { searchCriteria, searchRows, type SearchFields } from "../lib/search.ts";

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
  res.json(await searchRows(notification, fields, body(req, searchCriteria), own(), (rows) => rows.map(show)));
});

// Not a GET: another site can make the browser open one with the session cookie.
router.post("/notifications/read-all", requireClient, async (_req, res) => {
  await db.update(notification).set({ seen: true }).where(and(own(), eq(notification.seen, false)));
  res.json(ok(t(actor().locale, "notifications.allRead")));
});

router.get("/notifications/:id", async (req, res) => {
  res.json(show(await findOwn(intParam(req))));
});

router.patch("/notifications/:id", requireClient, async (req, res) => {
  const row = await findOwn(intParam(req));
  const { seen } = patchBody(req, z.object({ seen: zBool }));
  const [saved] = await db
    .update(notification)
    .set({ seen, updatedBy: actor().id })
    .where(eq(notification.id, row.id))
    .returning();
  res.json(show(saved!));
});
