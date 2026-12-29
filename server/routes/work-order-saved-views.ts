/** Personal saved views of the work order list: a name and the list's filters. Each person sees only their own. */
import { asc, count, eq } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { requireClient } from "../auth/require-actor.ts";
import { db, ownUser, savedWorkOrderView } from "../db/index.ts";
import { actor } from "../lib/context.ts";
import { badRequest, notFound } from "../lib/errors.ts";
import { body, intParam, ok } from "../lib/http.ts";
import { assertCan } from "../lib/permissions.ts";
import { findOwned } from "../lib/tenant.ts";
import { cleanText } from "../services/sanitize.ts";

export const router = Router();
const LIMIT = 50;
const MAX_KEYS = 40;
const MAX_KEY = 40;
const MAX_BYTES = 16 * 1024;

const nameInput = z.string().trim().min(1).max(80);
const configurationInput = z
  .object({
    version: z.literal(1),
    params: z.record(z.string().max(MAX_KEY), z.string()).refine((params) => Object.keys(params).length <= MAX_KEYS, "too many keys"),
  })
  .refine((configuration) => Buffer.byteLength(JSON.stringify(configuration)) <= MAX_BYTES, "too large");

const createInput = z.object({ name: nameInput, configuration: configurationInput });
const renameInput = z.object({ name: nameInput });

const show = (row: typeof savedWorkOrderView.$inferSelect) => ({ id: row.id, name: row.name, configuration: row.configuration });

/** A view of this person, in this company; anyone else's answers as missing. */
async function ownView(id: number): Promise<typeof savedWorkOrderView.$inferSelect> {
  const found = await findOwned(savedWorkOrderView, id);
  if (found.userId !== actor().id) throw notFound();
  return found;
}

router.get("/work-orders/saved-views", requireClient, async (_req, res) => {
  assertCan("view", "WORK_ORDERS");
  const rows = await db
    .select()
    .from(savedWorkOrderView)
    .where(eq(savedWorkOrderView.userId, actor().id))
    .orderBy(asc(savedWorkOrderView.name), asc(savedWorkOrderView.id));
  res.json(rows.map(show));
});

router.post("/work-orders/saved-views", requireClient, async (req, res) => {
  assertCan("view", "WORK_ORDERS");
  const input = body(req, createInput);
  const me = actor();
  const created = await db.transaction(async (tx) => {
    // The person's row is locked, so two saves at once cannot both pass the count.
    await tx.select({ id: ownUser.id }).from(ownUser).where(eq(ownUser.id, me.id)).for("update");
    const [{ n }] = await tx.select({ n: count() }).from(savedWorkOrderView).where(eq(savedWorkOrderView.userId, me.id));
    if (n >= LIMIT) throw badRequest("workOrders.savedViewLimit");
    const [row] = await tx
      .insert(savedWorkOrderView)
      .values({ userId: me.id, companyId: me.companyId, name: cleanText(input.name), configuration: input.configuration })
      .returning();
    return row!;
  });
  res.json(show(created));
});

router.patch("/work-orders/saved-views/:id", requireClient, async (req, res) => {
  assertCan("view", "WORK_ORDERS");
  const row = await ownView(intParam(req));
  const input = body(req, renameInput);
  const [renamed] = await db
    .update(savedWorkOrderView)
    .set({ name: cleanText(input.name) })
    .where(eq(savedWorkOrderView.id, row.id))
    .returning();
  res.json(show(renamed!));
});

router.delete("/work-orders/saved-views/:id", requireClient, async (req, res) => {
  assertCan("view", "WORK_ORDERS");
  const row = await ownView(intParam(req));
  await db.delete(savedWorkOrderView).where(eq(savedWorkOrderView.id, row.id));
  res.json(ok("Deleted successfully"));
});
