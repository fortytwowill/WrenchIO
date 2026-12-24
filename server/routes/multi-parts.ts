/** Sets of parts. */
import { eq, inArray } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { db, type Tx, multiParts, part, tMultiPartsPartAssociations } from "../db/index.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { auditFields, byIds } from "../lib/dto.ts";
import { body, intParam, ok } from "../lib/http.ts";
import { can } from "../lib/permissions.ts";
import { assertRefs, findOwned, inCompany } from "../lib/tenant.ts";
import { canDelete, canEdit, canView, groupBy, must, mustViewList, refs, requireClient } from "../services/inventory.ts";
import { partMini } from "../services/parts.ts";

export const router = Router();
const ENTITY = "PARTS_AND_MULTIPARTS";
const setBody = z.object({ name: z.string(), parts: refs });

type Row = typeof multiParts.$inferSelect;

async function withParts(rows: Row[]) {
  const links = rows.length
    ? await db
        .select()
        .from(tMultiPartsPartAssociations)
        .where(inArray(tMultiPartsPartAssociations.idMultiParts, rows.map((r) => r.id)))
    : [];
  const parts = await byIds(part, links.map((l) => l.idPart));
  const bySet = groupBy(links, (l) => l.idMultiParts);
  return rows.map((row) => ({ row, parts: (bySet.get(row.id) ?? []).map((l) => partMini(parts.get(l.idPart)!)) }));
}

const show = async (rows: Row[]) =>
  (await withParts(rows)).map(({ row, parts }) => ({ ...auditFields(row), name: row.name, parts }));

const list = () => db.select().from(multiParts).where(inCompany(multiParts)).orderBy(multiParts.id);

async function replaceParts(tx: Tx, id: number, parts: { id: number }[]): Promise<void> {
  await tx.delete(tMultiPartsPartAssociations).where(eq(tMultiPartsPartAssociations.idMultiParts, id));
  const values = [...new Set(parts.map((p) => p.id))].map((idPart) => ({ idPart, idMultiParts: id }));
  if (values.length) await tx.insert(tMultiPartsPartAssociations).values(values);
}

router.get("/multi-parts", async (_req, res) => {
  mustViewList(ENTITY);
  res.json(await show((await list()).filter((r) => canView(ENTITY, r.createdBy))));
});

router.get("/multi-parts/mini", requireClient, async (_req, res) => {
  mustViewList(ENTITY);
  res.json((await withParts(await list())).map(({ row, parts }) => ({ id: row.id, name: row.name, parts })));
});

router.get("/multi-parts/:id", async (req, res) => {
  const row = await findOwned(multiParts, intParam(req));
  must(canView(ENTITY, row.createdBy));
  res.json((await show([row]))[0]);
});

router.post("/multi-parts", requireClient, async (req, res) => {
  const input = body(req, setBody);
  must(can("create", ENTITY));
  await assertRefs(part, "parts", input.parts);
  const row = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(multiParts)
      .values({ name: input.name, companyId: actor().companyId, ...createdByActor() })
      .returning();
    await replaceParts(tx, created!.id, input.parts);
    return created!;
  });
  res.json((await show([row]))[0]);
});

router.patch("/multi-parts/:id", requireClient, async (req, res) => {
  const id = intParam(req);
  const input = body(req, setBody);
  const existing = await findOwned(multiParts, id);
  must(canEdit(ENTITY, existing.createdBy));
  await assertRefs(part, "parts", input.parts);
  const row = await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(multiParts)
      .set({ name: input.name, ...updatedByActor() })
      .where(eq(multiParts.id, id))
      .returning();
    await replaceParts(tx, id, input.parts);
    return updated!;
  });
  res.json((await show([row]))[0]);
});

router.delete("/multi-parts/:id", requireClient, async (req, res) => {
  const row = await findOwned(multiParts, intParam(req));
  must(canDelete(ENTITY, row.createdBy));
  await db.delete(multiParts).where(eq(multiParts.id, row.id));
  res.json(ok("Deleted successfully"));
});
