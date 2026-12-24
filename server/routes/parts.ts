import { and, eq, exists, inArray, type SQL, sql } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { Router } from "express";
import { z } from "zod";
import {
  db,
  type Tx,
  customer,
  file,
  ownUser,
  part,
  partCategory,
  team,
  tPartCustomerAssociations,
  tPartFileAssociations,
  tPartTeamAssociations,
  tPartUserAssociations,
  tPartVendorAssociations,
  vendor,
} from "../db/index.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { badRequest, conflict, HttpError } from "../lib/errors.ts";
import { body, intParam, ok } from "../lib/http.ts";
import { notify } from "../lib/notifications.ts";
import { can } from "../lib/permissions.ts";
import { searchCriteria, type SearchFields, searchPage } from "../lib/search.ts";
import { assertAttachable, assertPickable, assertRefs, findOwned, inCompany, type Ref } from "../lib/tenant.ts";
import { linked } from "../services/links.ts";
import { emitWebhook } from "../lib/webhooks.ts";
import { runWorkflows } from "../lib/workflows.ts";
import { setCustomFieldValues } from "../services/custom-fields.ts";
import { lockUnusedPart } from "../services/history.ts";
import { canDelete, canEdit, customFields, must, mustViewList, number, ref, refs, requireClient, text } from "../services/inventory.ts";
import {
  afterCommit,
  assertFreeBarcode,
  lockPart,
  partMini,
  type PartRow,
  partShow,
  partsShow,
  partUserIds,
  quantityChanged,
  restockPart,
  viewablePart,
} from "../services/parts.ts";
import { cleanText } from "../services/sanitize.ts";

export const router = Router();
const ENTITY = "PARTS_AND_MULTIPARTS";

const partBody = z.object({
  name: z.string(),
  cost: number,
  category: ref,
  nonStock: z.boolean().nullish().transform((v) => v ?? false),
  barcode: text,
  description: text,
  quantity: number,
  additionalInfos: text,
  area: text,
  minQuantity: number,
  image: ref,
  assignedTo: refs,
  files: refs,
  customers: refs,
  vendors: refs,
  teams: refs,
  unit: text,
  customFields,
});
type PartBody = z.infer<typeof partBody>;

const partPatch = partBody.extend({
  /** Left out, the stock stays as it is: others move it while someone edits the part. */
  quantity: z.number().nullish(),
  /** The stock the new quantity was based on. The edit is refused when it is no longer that. */
  expectedQuantity: z.number().nullish(),
});

/** A many-to-many link searched by the other side's id. */
const searched = (join: PgTable, partId: PgColumn, other: PgColumn) => ({
  column: other,
  exists: (condition: SQL) => exists(db.select({ x: sql`1` }).from(join).where(and(eq(partId, part.id), condition))),
});

const fields: SearchFields = {
  id: part.id,
  name: part.name,
  description: part.description,
  cost: part.cost,
  quantity: part.quantity,
  minQuantity: part.minQuantity,
  unit: part.unit,
  barcode: part.barcode,
  area: part.area,
  additionalInfos: part.additionalInfos,
  nonStock: part.nonStock,
  createdBy: part.createdBy,
  createdAt: part.createdAt,
  updatedAt: part.updatedAt,
  category: part.categoryId,
  "category.id": part.categoryId,
  assignedTo: searched(tPartUserAssociations, tPartUserAssociations.idPart, tPartUserAssociations.idUser),
  teams: searched(tPartTeamAssociations, tPartTeamAssociations.idPart, tPartTeamAssociations.idTeam),
  vendors: searched(tPartVendorAssociations, tPartVendorAssociations.idPart, tPartVendorAssociations.idVendor),
  customers: searched(tPartCustomerAssociations, tPartCustomerAssociations.idPart, tPartCustomerAssociations.idCustomer),
};

async function checkRefs(input: PartBody, current?: PartRow): Promise<void> {
  if (input.quantity < 0 || input.minQuantity < 0) throw new HttpError(406, "inventory.negativeQuantity");
  await assertRefs(ownUser, "assignedTo", input.assignedTo);
  await assertRefs(team, "teams", input.teams);
  await assertRefs(customer, "customers", input.customers);
  await assertRefs(vendor, "vendors", input.vendors);
  const held = async (table: PgTable, ref: string) => (current ? (await linked({ table, owner: "idPart", ref }, [current.id])).get(current.id) : undefined);
  await assertPickable(customer, input.customers, await held(tPartCustomerAssociations, "idCustomer"));
  await assertPickable(vendor, input.vendors, await held(tPartVendorAssociations, "idVendor"));
  await assertRefs(file, "files", input.files);
  await assertRefs(file, "image", input.image as Ref);
  await assertAttachable([input.image, ...input.files], [current?.imageId, ...((await held(tPartFileAssociations, "idFile")) ?? [])]);
  if (input.category) {
    const [found] = await db
      .select({ id: partCategory.id })
      .from(partCategory)
      .where(and(eq(partCategory.id, input.category.id), eq(partCategory.companySettingsId, actor().companySettings.id)));
    if (!found) throw badRequest("errors.invalidReference", { field: "category" });
  }
}

const columns = (input: PartBody) => ({
  name: cleanText(input.name),
  cost: input.cost,
  categoryId: input.category?.id ?? null,
  nonStock: input.nonStock,
  barcode: input.barcode,
  description: cleanText(input.description),
  quantity: input.quantity,
  additionalInfos: cleanText(input.additionalInfos),
  area: cleanText(input.area),
  minQuantity: input.minQuantity,
  imageId: input.image?.id ?? null,
  unit: cleanText(input.unit),
});

const ids = (list: { id: number }[]) => [...new Set(list.map((r) => r.id))];

async function replaceLinks(tx: Tx, partId: number, input: PartBody): Promise<void> {
  await tx.delete(tPartUserAssociations).where(eq(tPartUserAssociations.idPart, partId));
  await tx.delete(tPartTeamAssociations).where(eq(tPartTeamAssociations.idPart, partId));
  await tx.delete(tPartCustomerAssociations).where(eq(tPartCustomerAssociations.idPart, partId));
  await tx.delete(tPartVendorAssociations).where(eq(tPartVendorAssociations.idPart, partId));
  await tx.delete(tPartFileAssociations).where(eq(tPartFileAssociations.idPart, partId));
  const link = <T>(list: { id: number }[], row: (id: number) => T) => ids(list).map(row);
  if (input.assignedTo.length)
    await tx.insert(tPartUserAssociations).values(link(input.assignedTo, (idUser) => ({ idPart: partId, idUser })));
  if (input.teams.length)
    await tx.insert(tPartTeamAssociations).values(link(input.teams, (idTeam) => ({ idPart: partId, idTeam })));
  if (input.customers.length)
    await tx.insert(tPartCustomerAssociations).values(link(input.customers, (idCustomer) => ({ idPart: partId, idCustomer })));
  if (input.vendors.length)
    await tx.insert(tPartVendorAssociations).values(link(input.vendors, (idVendor) => ({ idPart: partId, idVendor })));
  if (input.files.length)
    await tx.insert(tPartFileAssociations).values(link(input.files, (idFile) => ({ idPart: partId, idFile })));
}

const notifyAssigned = async (row: PartRow, userIds: number[]) => {
  if (userIds.length)
    await notify({ userIds, type: "PART", resourceId: row.id, messageKey: "partAssigned", params: { name: row.name } });
};

router.post("/parts/search", async (req, res) => {
  const criteria = body(req, searchCriteria);
  mustViewList(ENTITY);
  const own = can("viewOther", ENTITY) ? undefined : eq(part.createdBy, actor().id);
  const found = await searchPage(part, fields, criteria, and(inCompany(part), own));
  const rows = found.content.length ? await db.select().from(part).where(inArray(part.id, found.content)) : [];
  const byId = new Map(rows.map((r) => [r.id, r]));
  res.json({ ...found, content: await partsShow(found.content.map((id) => byId.get(id)!)) });
});

router.get("/parts/mini", requireClient, async (_req, res) => {
  mustViewList(ENTITY);
  const rows = await db.select().from(part).where(inCompany(part)).orderBy(part.id);
  res.json(rows.map(partMini));
});

router.get("/parts/:id", async (req, res) => {
  res.json(await partShow(await viewablePart(intParam(req))));
});

router.post("/parts", requireClient, async (req, res) => {
  const input = body(req, partBody);
  must(can("create", ENTITY));
  await checkRefs(input);
  await assertFreeBarcode(input.barcode);
  const row = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(part)
      .values({ ...columns(input), companyId: actor().companyId, isDemo: false, ...createdByActor() })
      .returning();
    await replaceLinks(tx, created!.id, input);
    if (input.customFields.length)
      await setCustomFieldValues("PART", "partId", created!.id, input.customFields, tx);
    return created!;
  });
  const shown = await partShow(row);
  const users = (await partUserIds([row.id])).get(row.id) ?? [];
  await afterCommit([
    () => emitWebhook(row.companyId, "NEW_PART", { partId: row.id }, { serialize: shown }),
    () => notifyAssigned(row, users),
  ]);
  res.json(shown);
});

router.post("/parts/:id/restock", requireClient, async (req, res) => {
  const id = intParam(req);
  const input = body(req, z.object({ quantity: z.number().min(0), description: text }));
  const existing = await findOwned(part, id);
  const assigned = (await partUserIds([id])).get(id)?.includes(actor().id) ?? false;
  must(canEdit(ENTITY, existing.createdBy) || assigned);
  const effect = await db.transaction((tx) => restockPart(tx, id, input.quantity, input.description));
  await afterCommit([effect]);
  res.json(ok("Restocked successfully"));
});

type Linked = ({ id: number } | null)[];
/** What a part looked like before an update, in response shape. */
interface Snapshot {
  name: string;
  cost: number;
  category: { id: number } | null;
  nonStock: boolean;
  barcode: string | null;
  description: string | null;
  quantity: number;
  additionalInfos: string | null;
  area: string | null;
  minQuantity: number;
  assignedTo: Linked;
  customers: Linked;
  vendors: Linked;
  teams: Linked;
  unit: string | null;
}

/** Fields whose change is reported with `PART_CHANGE`. */
function changedFields(before: Snapshot, input: PartBody): string[] {
  const textChanged = (next: string | null, previous: string | null) => next !== null && next !== previous;
  const listChanged = (next: { id: number }[], previous: Linked) =>
    next.length !== previous.length || next.some((n) => !previous.some((p) => p?.id === n.id));
  const changes: [string, boolean][] = [
    ["NAME", textChanged(input.name, before.name)],
    ["COST", input.cost !== 0 && input.cost !== before.cost],
    ["CATEGORY", input.category != null && input.category.id !== before.category?.id],
    ["NON_STOCK", input.nonStock !== before.nonStock],
    ["BARCODE", textChanged(input.barcode, before.barcode)],
    ["DESCRIPTION", textChanged(input.description, before.description)],
    ["QUANTITY", input.quantity !== before.quantity],
    ["ADDITIONAL_INFOS", textChanged(input.additionalInfos, before.additionalInfos)],
    ["AREA", textChanged(input.area, before.area)],
    ["MIN_QUANTITY", input.minQuantity !== 0 && input.minQuantity !== before.minQuantity],
    ["ASSIGNED_TO", listChanged(input.assignedTo, before.assignedTo)],
    ["CUSTOMERS", listChanged(input.customers, before.customers)],
    ["VENDORS", listChanged(input.vendors, before.vendors)],
    ["TEAMS", listChanged(input.teams, before.teams)],
    ["UNIT", textChanged(input.unit, before.unit)],
  ];
  return changes.filter(([, changed]) => changed).map(([name]) => name);
}

router.patch("/parts/:id", requireClient, async (req, res) => {
  const id = intParam(req);
  const { expectedQuantity, quantity: counted, ...rest } = body(req, partPatch);
  const existing = await findOwned(part, id);
  const usersBefore = (await partUserIds([id])).get(id) ?? [];
  must(canEdit(ENTITY, existing.createdBy) || usersBefore.includes(actor().id));
  await checkRefs({ ...rest, quantity: counted ?? existing.quantity }, existing);
  await assertFreeBarcode(rest.barcode, id);
  const before = await partShow(existing);

  const { row, previousQuantity, changed } = await db.transaction(async (tx) => {
    const locked = await lockPart(tx, id);
    if (counted != null && expectedQuantity != null && expectedQuantity !== locked.quantity) throw conflict("inventory.stockChanged");
    const input = { ...rest, quantity: counted ?? locked.quantity };
    const [updated] = await tx
      .update(part)
      .set({ ...columns(input), version: locked.version + 1, ...updatedByActor() })
      .where(eq(part.id, id))
      .returning();
    await replaceLinks(tx, id, input);
    if (input.customFields.length) await setCustomFieldValues("PART", "partId", id, input.customFields, tx);
    return { row: updated!, previousQuantity: locked.quantity, changed: changedFields({ ...before, quantity: locked.quantity }, input) };
  });
  const shown = await partShow(row);
  const added = ((await partUserIds([id])).get(id) ?? []).filter((user) => !usersBefore.includes(user));
  await afterCommit([
    () => emitWebhook(row.companyId, "PART_CHANGE", { partId: id }, { serialize: shown, changedFields: changed }),
    ...(row.quantity === previousQuantity ? [] : [quantityChanged(row, previousQuantity)]),
    () => runWorkflows("PART_UPDATED", actor().companyId, id),
    () => notifyAssigned(row, added),
  ]);
  res.json(await partShow(await findOwned(part, id)));
});

router.delete("/parts/:id", requireClient, async (req, res) => {
  const id = intParam(req);
  const row = await findOwned(part, id);
  must(canDelete(ENTITY, row.createdBy));
  const shown = await partShow(row);
  await db.transaction(async (tx) => {
    await lockUnusedPart(tx, id);
    await tx.delete(part).where(eq(part.id, id));
  });
  await afterCommit([() => emitWebhook(row.companyId, "PART_DELETE", { partId: id }, { serialize: shown })]);
  res.json(ok("Deleted successfully"));
});
