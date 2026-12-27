import { zName, zAmount, zRef, zBool, zShort, zLong, zRefs, zCustomValues, complete } from "../lib/inputs.ts";
import { and, eq } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { db, type Tx, customer, file, ownUser, part, partCategory, team, vendor } from "../db/index.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { conflict, HttpError } from "../lib/errors.ts";
import { body, intParam, ok, patchBody } from "../lib/http.ts";
import { notify } from "../lib/notifications.ts";
import { must, mustViewList } from "../services/inventory.ts";
import { can, canEdit, assertCanDelete } from "../lib/permissions.ts";
import { searchCriteria, type SearchFields, searchRows } from "../lib/search.ts";
import { assertAttachable, assertPickable, assertRefs, findOwned, inCompany, assertSettingsRefs } from "../lib/tenant.ts";
import { joined, type Link, linked, setLinks } from "../services/links.ts";
import { emitWebhook } from "../lib/webhooks.ts";
import { setCustomFieldValues } from "../services/custom-fields.ts";
import { lockUnusedPart } from "../services/history.ts";
import { assertFreeBarcode, lockPart, type PartRow, partShow, partsShow, partUserIds, quantityChanged, restockPart, viewablePart, partLinks, visibleParts } from "../services/parts.ts";
import { cleanText } from "../services/sanitize.ts";
import { requireClient } from "../auth/require-actor.ts";
import { partMini } from "../lib/dto.ts";
import { afterCommit } from "../lib/after-commit.ts";

export const router = Router();
const ENTITY = "PARTS_AND_MULTIPARTS";

const partBody = z.object({
  name: zName,
  cost: zAmount,
  category: zRef,
  nonStock: zBool,
  barcode: zShort,
  description: zLong,
  quantity: zAmount,
  additionalInfos: zLong,
  area: zShort,
  minQuantity: zAmount,
  image: zRef,
  assignedTo: zRefs,
  files: zRefs,
  customers: zRefs,
  vendors: zRefs,
  teams: zRefs,
  unit: zShort,
  customFields: zCustomValues,
});
type PartBody = z.infer<typeof partBody>;

const partPatch = partBody.extend({
  /** Stock cannot be cleared, so null leaves it alone, like a missing key. */
  quantity: z
    .number()
    .nullish()
    .transform((v) => v ?? undefined),
  /** The stock the new quantity was based on. The edit is refused when it is no longer that. */
  expectedQuantity: z.number().nullish(),
});

const links = Object.entries(partLinks);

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
  ...Object.fromEntries(links.map(([name, link]) => [name, joined(link, part.id)])),
};

async function checkRefs(input: Partial<PartBody>, current?: PartRow): Promise<void> {
  if ((input.quantity ?? 0) < 0 || (input.minQuantity ?? 0) < 0) throw new HttpError(406, "inventory.negativeQuantity");
  const held = async (link: Link) => (current && (await linked(link, [current.id])).get(current.id)) ?? [];
  await assertRefs(ownUser, "assignedTo", input.assignedTo ?? []);
  await assertRefs(team, "teams", input.teams ?? []);
  await assertRefs(customer, "customers", input.customers ?? []);
  await assertRefs(vendor, "vendors", input.vendors ?? []);
  await assertPickable(customer, input.customers ?? [], await held(partLinks.customers));
  await assertPickable(vendor, input.vendors ?? [], await held(partLinks.vendors));
  await assertRefs(file, "files", input.files ?? []);
  await assertRefs(file, "image", input.image);
  await assertAttachable([input.image, ...(input.files ?? [])], [current?.imageId, ...(await held(partLinks.files))]);
  await assertSettingsRefs(partCategory, "category", input.category);
}

const columns = (input: Partial<PartBody>) => ({
  name: cleanText(input.name),
  cost: input.cost,
  categoryId: input.category,
  nonStock: input.nonStock,
  barcode: input.barcode,
  description: cleanText(input.description),
  quantity: input.quantity,
  additionalInfos: cleanText(input.additionalInfos),
  area: cleanText(input.area),
  minQuantity: input.minQuantity,
  imageId: input.image,
  unit: cleanText(input.unit),
});

async function saveLinks(tx: Tx, id: number, input: Partial<PartBody>): Promise<void> {
  for (const [name, link] of links) await setLinks(link, id, input[name as keyof typeof partLinks], tx);
  await setCustomFieldValues("PART", "partId", id, input.customFields, tx);
}

const notifyAssigned = (row: PartRow, userIds: number[]) =>
  notify({ userIds, type: "PART", resourceId: row.id, messageKey: "partAssigned", params: { name: row.name } });

router.post("/parts/search", async (req, res) => {
  const criteria = body(req, searchCriteria);
  mustViewList(ENTITY);
  const visible = actor().role.type === "ROLE_CLIENT" ? visibleParts() : undefined;
  res.json(await searchRows(part, fields, criteria, and(inCompany(part), visible), partsShow));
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
      .values({ ...complete(columns(input)), companyId: actor().companyId, isDemo: false, ...createdByActor() })
      .returning();
    await saveLinks(tx, created!.id, input);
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
  const input = body(req, z.object({ quantity: z.number().min(0), description: zLong }));
  const existing = await findOwned(part, id);
  const assigned = (await partUserIds([id])).get(id)?.includes(actor().id) ?? false;
  must(canEdit(ENTITY, existing.createdBy) || assigned);
  const effect = await db.transaction((tx) => restockPart(tx, id, input.quantity, input.description));
  await afterCommit([effect]);
  res.json(ok("Restocked successfully"));
});

type Shown = Awaited<ReturnType<typeof partShow>>;
/** What `PART_CHANGE` names when it changed. */
const REPORTED = {
  NAME: "name",
  COST: "cost",
  CATEGORY: "category",
  NON_STOCK: "nonStock",
  BARCODE: "barcode",
  DESCRIPTION: "description",
  QUANTITY: "quantity",
  ADDITIONAL_INFOS: "additionalInfos",
  AREA: "area",
  MIN_QUANTITY: "minQuantity",
  ASSIGNED_TO: "assignedTo",
  CUSTOMERS: "customers",
  VENDORS: "vendors",
  TEAMS: "teams",
  UNIT: "unit",
} as const satisfies Record<string, keyof Shown>;

/** The value, or which records it links. */
const identity = (value: unknown) => JSON.stringify(value, (key, v) => (key !== "id" && v && typeof v === "object" && "id" in v ? v.id : v));

const changedFields = (before: Shown, after: Shown): string[] =>
  Object.entries(REPORTED).flatMap(([name, key]) => (identity(before[key]) === identity(after[key]) ? [] : [name]));

router.patch("/parts/:id", requireClient, async (req, res) => {
  const id = intParam(req);
  const { expectedQuantity, ...input } = patchBody(req, partPatch);
  const existing = await findOwned(part, id);
  const usersBefore = (await partUserIds([id])).get(id) ?? [];
  must(canEdit(ENTITY, existing.createdBy) || usersBefore.includes(actor().id));
  await checkRefs(input, existing);
  await assertFreeBarcode(input.barcode, id);
  const before = await partShow(existing);

  const { row, previousQuantity } = await db.transaction(async (tx) => {
    const locked = await lockPart(tx, id);
    if (input.quantity !== undefined && expectedQuantity != null && expectedQuantity !== locked.quantity) throw conflict("inventory.stockChanged");
    const [updated] = await tx
      .update(part)
      .set({ ...columns(input), version: locked.version + 1, ...updatedByActor() })
      .where(eq(part.id, id))
      .returning();
    await saveLinks(tx, id, input);
    return { row: updated!, previousQuantity: locked.quantity };
  });
  const shown = await partShow(row);
  const added = ((await partUserIds([id])).get(id) ?? []).filter((user) => !usersBefore.includes(user));
  await afterCommit([
    () =>
      emitWebhook(row.companyId, "PART_CHANGE", { partId: id }, { serialize: shown, changedFields: changedFields({ ...before, quantity: previousQuantity }, shown) }),
    ...(row.quantity === previousQuantity ? [] : [quantityChanged(row, previousQuantity)]),
    () => notifyAssigned(row, added),
  ]);
  res.json(shown);
});

router.delete("/parts/:id", requireClient, async (req, res) => {
  const id = intParam(req);
  const row = await findOwned(part, id);
  assertCanDelete(ENTITY, row.createdBy);
  const shown = await partShow(row);
  await db.transaction(async (tx) => {
    await lockUnusedPart(tx, id);
    await tx.delete(part).where(eq(part.id, id));
  });
  await afterCommit([() => emitWebhook(row.companyId, "PART_DELETE", { partId: id }, { serialize: shown })]);
  res.json(ok("Deleted successfully"));
});
