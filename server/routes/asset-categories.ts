/** Asset and meter categories share every rule (Java CategoryAbstract). */
import { and, asc, eq, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { requireClient } from "../auth/require-actor.ts";
import { assetCategory, db, meterCategory } from "../db/index.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { auditFields } from "../lib/dto.ts";
import { forbidden, HttpError, notFound } from "../lib/errors.ts";
import { body, intParam, ok } from "../lib/http.ts";
import { can } from "../lib/permissions.ts";
import { zLong } from "../services/asset-schemas.ts";
import { cleanText } from "../services/sanitize.ts";

export const router = Router();

const categoryBody = z.object({ name: z.string().min(1).max(255), description: zLong });

type Table = typeof assetCategory | typeof meterCategory;

const show = (row: Table["$inferSelect"]) => ({
  ...auditFields(row),
  name: row.name,
  description: row.description,
  demo: row.isDemo,
});

const own = (table: Table) => eq(table.companySettingsId, actor().companySettings.id);

/** 404 when missing, 403 when it is another company's. */
async function load(table: Table, id: number) {
  const [row] = await db.select().from(table).where(eq(table.id, id));
  if (!row) throw notFound();
  if (row.companySettingsId !== actor().companySettings.id) throw forbidden();
  return row;
}

function mount(path: string, table: Table): void {
  router.get(path, async (_req, res) => {
    if (actor().role.type === "ROLE_CLIENT" && !can("view", "CATEGORIES")) throw forbidden();
    res.json((await db.select().from(table).where(own(table)).orderBy(asc(table.id))).map(show));
  });

  router.get(`${path}/:id`, async (req, res) => {
    const row = await load(table, intParam(req));
    if (!can("view", "CATEGORIES") || (!can("viewOther", "CATEGORIES") && row.createdBy !== actor().id)) {
      throw forbidden();
    }
    res.json(show(row));
  });

  router.post(path, requireClient, async (req, res) => {
    if (!can("create", "CATEGORIES")) throw forbidden();
    const input = body(req, categoryBody);
    const name = cleanText(input.name);
    const [same] = await db
      .select({ id: table.id })
      .from(table)
      .where(and(own(table), sql`lower(${table.name}) = lower(${name})`))
      .limit(1);
    if (same) throw new HttpError(406, "assets.categoryExists");
    const [row] = await db
      .insert(table)
      .values({
        name,
        description: cleanText(input.description),
        companySettingsId: actor().companySettings.id,
        isDemo: false,
        ...createdByActor(),
      })
      .returning();
    res.json(show(row!));
  });

  router.patch(`${path}/:id`, requireClient, async (req, res) => {
    const row = await load(table, intParam(req));
    if (!can("editOther", "CATEGORIES") && row.createdBy !== actor().id) throw forbidden();
    const input = body(req, categoryBody);
    const [updated] = await db
      .update(table)
      .set({ name: cleanText(input.name), description: cleanText(input.description), ...updatedByActor() })
      .where(eq(table.id, row.id))
      .returning();
    res.json(show(updated!));
  });

  router.delete(`${path}/:id`, requireClient, async (req, res) => {
    const row = await load(table, intParam(req));
    if (!can("deleteOther", "CATEGORIES") && row.createdBy !== actor().id) throw forbidden();
    await db.delete(table).where(eq(table.id, row.id));
    res.json(ok("Deleted successfully"));
  });
}

mount("/asset-categories", assetCategory);
mount("/meter-categories", meterCategory);
