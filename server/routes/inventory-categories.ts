/** Part and purchase order categories: the same rules on two tables, scoped by company settings. */
import { and, eq, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { db, partCategory, purchaseOrderCategory, type Tx } from "../db/index.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { forbidden, HttpError, notFound } from "../lib/errors.ts";
import { body, intParam, ok } from "../lib/http.ts";
import { can } from "../lib/permissions.ts";
import { lockUnusedPartCategory } from "../services/history.ts";
import { canDelete, canEdit, canView, must, mustViewList, requireClient, text } from "../services/inventory.ts";
import { cleanText } from "../services/sanitize.ts";

export const router = Router();
const ENTITY = "CATEGORIES";
const categoryBody = z.object({ name: z.string(), description: text });

type Table = typeof partCategory | typeof purchaseOrderCategory;
type Row = typeof partCategory.$inferSelect;

const show = (r: Row) => ({
  id: r.id,
  createdBy: r.createdBy,
  updatedBy: r.updatedBy,
  createdAt: r.createdAt,
  updatedAt: r.updatedAt,
  name: r.name,
  description: r.description,
  demo: r.isDemo,
});

async function owned(table: Table, id: number): Promise<Row> {
  const [row] = await db.select().from(table).where(eq(table.id, id));
  if (!row) throw notFound();
  if (row.companySettingsId !== actor().companySettings.id) throw forbidden();
  return row;
}

function register(path: string, table: Table, clean: typeof cleanText, lockUnused?: (tx: Tx, id: number) => Promise<void>): void {
  router.get(path, async (_req, res) => {
    mustViewList(ENTITY);
    const rows = await db.select().from(table).where(eq(table.companySettingsId, actor().companySettings.id)).orderBy(table.id);
    res.json(rows.map(show));
  });

  router.get(`${path}/:id`, async (req, res) => {
    const row = await owned(table, intParam(req));
    must(canView(ENTITY, row.createdBy));
    res.json(show(row));
  });

  router.post(path, requireClient, async (req, res) => {
    const input = body(req, categoryBody);
    must(can("create", ENTITY));
    const name = clean(input.name);
    const [same] = await db
      .select({ id: table.id })
      .from(table)
      .where(and(eq(table.companySettingsId, actor().companySettings.id), sql`lower(${table.name}) = lower(${name})`))
      .limit(1);
    if (same) throw new HttpError(406, "inventory.categoryExists");
    const [row] = await db
      .insert(table)
      .values({
        name,
        description: clean(input.description),
        companySettingsId: actor().companySettings.id,
        isDemo: false,
        ...createdByActor(),
      })
      .returning();
    res.json(show(row!));
  });

  router.patch(`${path}/:id`, requireClient, async (req, res) => {
    const id = intParam(req);
    const input = body(req, categoryBody);
    const existing = await owned(table, id);
    must(canEdit(ENTITY, existing.createdBy));
    const [row] = await db
      .update(table)
      .set({ name: clean(input.name), description: clean(input.description), ...updatedByActor() })
      .where(eq(table.id, id))
      .returning();
    res.json(show(row!));
  });

  router.delete(`${path}/:id`, requireClient, async (req, res) => {
    const row = await owned(table, intParam(req));
    must(canDelete(ENTITY, row.createdBy));
    await db.transaction(async (tx) => {
      await lockUnused?.(tx, row.id);
      await tx.delete(table).where(eq(table.id, row.id));
    });
    res.json(ok("Deleted successfully"));
  });
}

register("/part-categories", partCategory, cleanText, lockUnusedPartCategory);
// Java never sanitised purchase order categories.
register("/purchase-order-categories", purchaseOrderCategory, (value) => value);
