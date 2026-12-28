import { randomBytes } from "node:crypto";
import { and, asc, count, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { hashApiKey, requireClient, requireSession } from "../auth/require-actor.ts";
import { apiKey, db, file, ownUser, session } from "../db/index.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { auditFields, byIds, userMini } from "../lib/dto.ts";
import { forbidden, HttpError } from "../lib/errors.ts";
import { body, intParam, ok } from "../lib/http.ts";
import { page } from "../lib/page.ts";
import { assertCan } from "../lib/permissions.ts";
import { findOwned } from "../lib/tenant.ts";
import { cleanText } from "../services/sanitize.ts";

export const router = Router();

type KeyRow = typeof apiKey.$inferSelect;

/** Without the stored hash: only `issue` returns a key, once. */
async function showDtos(rows: KeyRow[]) {
  const owners = await byIds(ownUser, rows.map((k) => k.userId));
  const images = await byIds(file, [...owners.values()].map((u) => u.imageId));
  return rows.map((k) => {
    const owner = owners.get(k.userId);
    return {
      ...auditFields(k),
      label: k.label,
      user: userMini(owner, owner?.imageId == null ? null : images.get(owner.imageId)),
      lastUsed: k.lastUsed,
      expiresAt: k.expiresAt,
      revokedAt: k.revokedAt,
    };
  });
}

/** A key acts as its owner, so nobody else reads, replaces or deletes it. */
async function ownKey(id: number): Promise<KeyRow> {
  const found = await findOwned(apiKey, id);
  if (found.userId !== actor().id) throw forbidden();
  return found;
}

/** Makes a key and returns it with its one-time plain value. */
async function issue(credential: NonNullable<Express.Request["credential"]>, label: string, expiresAt: Date | null, replaces?: number) {
  const code = randomBytes(32).toString("base64url");
  const [made] = await db.transaction(async (tx) => {
    // A password reset locks this row while it ends sessions and deletes keys: a request it cut off makes none.
    await tx.select({ id: ownUser.id }).from(ownUser).where(eq(ownUser.id, actor().id)).for("update");
    const [live] =
      "sessionId" in credential
        ? await tx.select({ switchedFrom: session.switchedFrom }).from(session).where(eq(session.id, credential.sessionId))
        : await tx.select({ switchedFrom: apiKey.switchedFrom }).from(apiKey).where(and(eq(apiKey.id, credential.apiKeyId), isNull(apiKey.revokedAt)));
    if (!live) throw new HttpError(401, "errors.unauthorized");
    if (replaces !== undefined) {
      // Still live now: of two rotations of one key, only the first makes a successor.
      const [revoked] = await tx
        .update(apiKey)
        .set({ ...updatedByActor(), revokedAt: new Date() })
        .where(and(eq(apiKey.id, replaces), isNull(apiKey.revokedAt)))
        .returning({ id: apiKey.id });
      if (!revoked) throw new HttpError(400, "accounts.keyRevoked");
    }
    return tx
      .insert(apiKey)
      .values({ ...createdByActor(), label, code: hashApiKey(code), userId: actor().id, companyId: actor().companyId, expiresAt, switchedFrom: live.switchedFrom })
      .returning();
  });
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
  const where = and(eq(apiKey.userId, actor().id), active == null ? undefined : (active ? isNull : isNotNull)(apiKey.revokedAt));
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

router.post("/api-keys", requireClient, requireSession, async (req, res) => {
  const input = body(req, z.object({ label: z.string().trim().min(1), expiresAt: z.coerce.date().nullish() }));
  if (input.expiresAt && input.expiresAt < new Date()) throw new HttpError(406, "accounts.expiryInPast");
  assertCan("view", "SETTINGS");
  res.json(await issue(req.credential!, cleanText(input.label), input.expiresAt ?? null));
});

router.get("/api-keys/:id", requireClient, async (req, res) => {
  assertCan("view", "SETTINGS");
  res.json((await showDtos([await ownKey(intParam(req))]))[0]);
});

router.post("/api-keys/:id/rotate", requireClient, async (req, res) => {
  assertCan("view", "SETTINGS");
  const old = await ownKey(intParam(req));
  // A key may replace itself, not take over the life of a longer one.
  const by = req.credential!;
  if ("apiKeyId" in by && by.apiKeyId !== old.id) throw forbidden();
  if (old.revokedAt) throw new HttpError(400, "accounts.keyRevoked");
  // The new key gets what was left of the old one's life.
  res.json(await issue(by, old.label, old.expiresAt && new Date(Math.max(old.expiresAt.getTime(), Date.now())), old.id));
});

router.delete("/api-keys/:id", requireClient, async (req, res) => {
  assertCan("view", "SETTINGS");
  const found = await ownKey(intParam(req));
  await db.delete(apiKey).where(eq(apiKey.id, found.id));
  res.json(ok("Deleted successfully"));
});
