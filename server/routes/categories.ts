/** The seven kinds of category: the same rules on seven tables, scoped by company settings. */
import { and, asc, eq, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { requireClient } from "../auth/require-actor.ts";
import {
  assetCategory,
  costCategory,
  db,
  meterCategory,
  partCategory,
  purchaseOrderCategory,
  timeCategory,
  type Tx,
  workOrderCategory,
} from "../db/index.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { categoryShow } from "../lib/dto.ts";
import { forbidden, HttpError, notFound } from "../lib/errors.ts";
import { body, intParam, ok, patchBody } from "../lib/http.ts";
import { zLong, zName } from "../lib/inputs.ts";
import { assertCan, assertCanDelete, assertCanEdit } from "../lib/permissions.ts";
import { lockUnusedPartCategory } from "../services/history.ts";
import { canView, must, mustViewList } from "../services/inventory.ts";
import { cleanText } from "../services/sanitize.ts";

export const router = Router();
const ENTITY = "CATEGORIES";
const categoryBody = z.object({ name: zName, description: zLong });

type Table =
  | typeof assetCategory
  | typeof costCategory
  | typeof meterCategory
  | typeof partCategory
  | typeof purchaseOrderCategory
  | typeof timeCategory
  | typeof workOrderCategory;

function register(path: string, table: Table, lockUnused?: (tx: Tx, id: number) => Promise<void>): void {
  const own = () => eq(table.companySettingsId, actor().companySettings.id);
  const load = async (id: number) => {
    const [row] = await db.select().from(table).where(eq(table.id, id));
    if (!row) throw notFound();
    if (row.companySettingsId !== actor().companySettings.id) throw forbidden();
    return row;
  };

  router.get(path, async (_req, res) => {
    mustViewList(ENTITY);
    res.json((await db.select().from(table).where(own()).orderBy(asc(table.id))).map(categoryShow));
  });

  router.get(`${path}/:id`, async (req, res) => {
    const row = await load(intParam(req));
    must(canView(ENTITY, row.createdBy));
    res.json(categoryShow(row));
  });

  router.post(path, requireClient, async (req, res) => {
    assertCan("create", ENTITY);
    const input = body(req, categoryBody);
    const name = cleanText(input.name);
    const [same] = await db
      .select({ id: table.id })
      .from(table)
      .where(and(own(), sql`lower(${table.name}) = lower(${name})`))
      .limit(1);
    if (same) throw new HttpError(406, "errors.categoryExists");
    const [row] = await db
      .insert(table)
      .values({ name, description: cleanText(input.description), companySettingsId: actor().companySettings.id, isDemo: false, ...createdByActor() })
      .returning();
    res.json(categoryShow(row!));
  });

  router.patch(`${path}/:id`, requireClient, async (req, res) => {
    const { id, createdBy } = await load(intParam(req));
    assertCanEdit(ENTITY, createdBy);
    const input = patchBody(req, categoryBody);
    const [row] = await db
      .update(table)
      .set({ name: cleanText(input.name), description: cleanText(input.description), ...updatedByActor() })
      .where(eq(table.id, id))
      .returning();
    res.json(categoryShow(row!));
  });

  router.delete(`${path}/:id`, requireClient, async (req, res) => {
    const { id, createdBy } = await load(intParam(req));
    assertCanDelete(ENTITY, createdBy);
    await db.transaction(async (tx) => {
      await lockUnused?.(tx, id);
      await tx.delete(table).where(eq(table.id, id));
    });
    res.json(ok("Deleted successfully"));
  });
}

register("/asset-categories", assetCategory);
register("/meter-categories", meterCategory);
register("/part-categories", partCategory, lockUnusedPartCategory);
register("/purchase-order-categories", purchaseOrderCategory);
register("/work-order-categories", workOrderCategory);
register("/time-categories", timeCategory);
register("/cost-categories", costCategory);
