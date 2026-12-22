import { randomBytes } from "node:crypto";
import { and, asc, count, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { hashApiKey, requireClient } from "../auth/require-actor.ts";
import { apiKey, db, file, ownUser } from "../db/index.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { auditFields, byIds, userMini } from "../lib/dto.ts";
import { forbidden, HttpError } from "../lib/errors.ts";
import { body, intParam, ok } from "../lib/http.ts";
import { page } from "../lib/page.ts";
import { assertCan } from "../lib/permissions.ts";
import { findOwned, inCompany } from "../lib/tenant.ts";
import { cleanText } from "../services/sanitize.ts";

export const router = Router();

type KeyRow = typeof apiKey.$inferSelect;

async function showDtos(rows: KeyRow[]) {
  const owners = await byIds(ownUser, rows.map((k) => k.userId));
  const images = await byIds(file, [...owners.values()].map((u) => u.imageId));
  return rows.map((k) => {
    const owner = owners.get(k.userId);
    return {
      ...auditFields(k),
      label: k.label,
      code: k.code,
      user: userMini(owner, owner?.imageId == null ? null : images.get(owner.imageId)),
      lastUsed: k.lastUsed,
      expiresAt: k.expiresAt,
      revokedAt: k.revokedAt,
    };
  });
}

/** Makes a key and returns it with its one-time plain value. */
async function issue(label: string, expiresAt: Date | null) {
  const code = randomBytes(32).toString("base64url");
  const [made] = await db
    .insert(apiKey)
    .values({ ...createdByActor(), label, code: hashApiKey(code), userId: actor().id, companyId: actor().companyId, expiresAt })
    .returning();
  return { ...(await showDtos([made!]))[0]!, code };
}

const sortable = {
  id: apiKey.id,
  label: apiKey.label,
  createdAt: apiKey.createdAt,
  lastUsed: apiKey.lastUsed,
  expiresAt: apiKey.expiresAt,
};
const paging = z.object({
  page: z.coerce.number().int().min(0).default(0),
  size: z.coerce.number().int().min(1).max(2000).default(20),
  sort: z.string().default("id,asc"),
});

router.post("/api-keys/search", requireClient, async (req, res) => {
  assertCan("view", "SETTINGS");
  const { active } = body(req, z.object({ active: z.boolean().nullish() }));
  const { page: pageNum, size: pageSize, sort } = paging.parse(req.query);
  const [field, direction] = sort.split(",");
  const column = sortable[field as keyof typeof sortable] ?? apiKey.id;
  const where = and(inCompany(apiKey), active == null ? undefined : (active ? isNull : isNotNull)(apiKey.revokedAt));
  const [rows, [total]] = await Promise.all([
    db
      .select()
      .from(apiKey)
      .where(where)
      .orderBy(direction?.toLowerCase() === "desc" ? desc(column) : asc(column))
      .limit(pageSize)
      .offset(pageNum * pageSize),
    db.select({ n: count() }).from(apiKey).where(where),
  ]);
  res.json(page(await showDtos(rows), total!.n, { pageNum, pageSize }));
});

router.post("/api-keys", requireClient, async (req, res) => {
  const input = body(req, z.object({ label: z.string().trim().min(1), expiresAt: z.coerce.date().nullish() }));
  if (input.expiresAt && input.expiresAt < new Date()) throw new HttpError(406, "accounts.expiryInPast");
  assertCan("view", "SETTINGS");
  res.json(await issue(cleanText(input.label), input.expiresAt ?? null));
});

router.get("/api-keys/:id", requireClient, async (req, res) => {
  assertCan("view", "SETTINGS");
  res.json((await showDtos([await findOwned(apiKey, intParam(req))]))[0]);
});

router.post("/api-keys/:id/rotate", requireClient, async (req, res) => {
  assertCan("view", "SETTINGS");
  const old = await findOwned(apiKey, intParam(req));
  if (old.userId !== actor().id) throw forbidden();
  if (old.revokedAt) throw new HttpError(400, "accounts.keyRevoked");
  await db.update(apiKey).set({ ...updatedByActor(), revokedAt: new Date() }).where(eq(apiKey.id, old.id));
  // The new key gets what was left of the old one's life.
  res.json(await issue(old.label, old.expiresAt && new Date(Math.max(old.expiresAt.getTime(), Date.now()))));
});

router.delete("/api-keys/:id", requireClient, async (req, res) => {
  assertCan("view", "SETTINGS");
  const found = await findOwned(apiKey, intParam(req));
  await db.delete(apiKey).where(eq(apiKey.id, found.id));
  res.json(ok("Deleted successfully"));
});
