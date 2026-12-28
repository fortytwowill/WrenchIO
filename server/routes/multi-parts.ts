/** Sets of parts. */
import { type Link, linked, pick, setLinks } from "../services/links.ts";
import { zName, zRefs } from "../lib/inputs.ts";
import { eq } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { db, multiParts, part, tMultiPartsPartAssociations } from "../db/index.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { auditFields, byIds, partMini } from "../lib/dto.ts";
import { body, intParam, ok, patchBody } from "../lib/http.ts";
import { can, canEdit, assertCanDelete } from "../lib/permissions.ts";
import { assertRefs, findOwned, inCompany } from "../lib/tenant.ts";
import { canView, must, mustViewList } from "../services/inventory.ts";
import { readableParts } from "../services/parts.ts";
import { requireClient } from "../auth/require-actor.ts";

export const router = Router();
const ENTITY = "PARTS_AND_MULTIPARTS";
const setBody = z.object({ name: zName, parts: zRefs });

type Row = typeof multiParts.$inferSelect;

const partsLink: Link = { table: tMultiPartsPartAssociations, owner: "idMultiParts", ref: "idPart" };

async function withParts(rows: Row[]) {
  const ids = await linked(partsLink, rows.map((r) => r.id));
  const parts = await byIds(part, [...ids.values()].flat());
  return rows.map((row) => ({ row, parts: pick(parts, ids.get(row.id)).map(partMini) }));
}

const show = async (rows: Row[]) =>
  (await withParts(rows)).map(({ row, parts }) => ({ ...auditFields(row), name: row.name, parts }));

const list = () => db.select().from(multiParts).where(inCompany(multiParts)).orderBy(multiParts.id);

router.get("/multi-parts", async (_req, res) => {
  mustViewList(ENTITY);
  res.json(await show((await list()).filter((r) => canView(ENTITY, r.createdBy))));
});

router.get("/multi-parts/mini", requireClient, async (_req, res) => {
  mustViewList(ENTITY);
  const sets = await withParts(await list());
  const parts = new Map((await readableParts([...new Map(sets.flatMap((s) => s.parts).map((p) => [p.id, p])).values()])).map((p) => [p.id, p]));
  res.json(sets.map((s) => ({ id: s.row.id, name: s.row.name, parts: s.parts.map((p) => parts.get(p.id)!) })));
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
    await setLinks(partsLink, created!.id, input.parts, tx);
    return created!;
  });
  res.json((await show([row]))[0]);
});

router.patch("/multi-parts/:id", requireClient, async (req, res) => {
  const id = intParam(req);
  const input = patchBody(req, setBody);
  const existing = await findOwned(multiParts, id);
  must(canEdit(ENTITY, existing.createdBy));
  await assertRefs(part, "parts", input.parts ?? []);
  const row = await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(multiParts)
      .set({ name: input.name, ...updatedByActor() })
      .where(eq(multiParts.id, id))
      .returning();
    await setLinks(partsLink, id, input.parts, tx);
    return updated!;
  });
  res.json((await show([row]))[0]);
});

router.delete("/multi-parts/:id", requireClient, async (req, res) => {
  const row = await findOwned(multiParts, intParam(req));
  assertCanDelete(ENTITY, row.createdBy);
  await db.delete(multiParts).where(eq(multiParts.id, row.id));
  res.json(ok("Deleted successfully"));
});
