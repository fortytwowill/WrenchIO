/** Additional costs of work orders and the links between work orders. */
import { Router } from "express";
import { and, asc, eq, or } from "drizzle-orm";
import { z } from "zod";
import { requireClient } from "../auth/require-actor.ts";
import { additionalCost, costCategory, db, ownUser, relation, workOrder } from "../db/index.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { RelationType, RelationTypeInternal } from "../lib/enums.ts";
import { badRequest, HttpError } from "../lib/errors.ts";
import { body, intParam, ok, patchBody } from "../lib/http.ts";
import { assertRefs, findOwned, assertSettingsRefs } from "../lib/tenant.ts";
import { additionalCostShows, openLinks, relationShows } from "../services/work-order-extras.ts";
import { editableWorkOrder, viewableWorkOrder } from "../services/work-order-access.ts";
import { zLong, zRef, zBool, zDate, zRequiredRef, complete } from "../lib/inputs.ts";
import { markReacted } from "../services/work-order-audit.ts";

export const router = Router();

const costFields = z.object({
  description: zLong,
  assignedTo: zRef,
  cost: z.number(),
  includeToTotalCost: zBool,
  date: zDate,
  category: zRef,
});
type CostInput = z.infer<typeof costFields>;

const costColumns = (input: Partial<CostInput>) => ({
  description: input.description,
  assignedToId: input.assignedTo,
  cost: input.cost,
  includeToTotalCost: input.includeToTotalCost,
  date: input.date,
  categoryId: input.category,
});

async function assertCostRefs(input: Partial<CostInput>): Promise<void> {
  await assertRefs(ownUser, "assignedTo", input.assignedTo);
  await assertSettingsRefs(costCategory, "category", input.category);
}

async function ownCost(id: number) {
  const [row] = await db.select().from(additionalCost).where(eq(additionalCost.id, id));
  if (!row) throw new HttpError(404, "errors.notFound");
  return row;
}

router.get("/additional-costs/work-order/:id", async (req, res) => {
  const wo = await viewableWorkOrder(intParam(req));
  const rows = await db
    .select()
    .from(additionalCost)
    .where(eq(additionalCost.workOrderId, wo.id))
    .orderBy(asc(additionalCost.id));
  res.json(await additionalCostShows(rows));
});

router.get("/additional-costs/:id", async (req, res) => {
  const row = await ownCost(intParam(req));
  await viewableWorkOrder(row.workOrderId);
  const [shown] = await additionalCostShows([row]);
  res.json(shown);
});

router.post("/additional-costs", requireClient, async (req, res) => {
  const input = body(req, costFields.extend({ workOrder: zRequiredRef }));
  await assertCostRefs(input);
  const wo = await editableWorkOrder(input.workOrder);
  const row = await db.transaction(async (tx) => {
    await markReacted(tx, wo);
    const [created] = await tx
      .insert(additionalCost)
      .values({ ...complete(costColumns(input)), workOrderId: wo.id, isDemo: false, ...createdByActor() })
      .returning();
    return created!;
  });
  const [shown] = await additionalCostShows([row]);
  res.json(shown);
});

router.patch("/additional-costs/:id", requireClient, async (req, res) => {
  const found = await ownCost(intParam(req));
  await editableWorkOrder(found.workOrderId);
  const input = patchBody(req, costFields);
  await assertCostRefs(input);
  const [row] = await db
    .update(additionalCost)
    .set({ ...costColumns(input), ...updatedByActor() })
    .where(eq(additionalCost.id, found.id))
    .returning();
  const [shown] = await additionalCostShows([row!]);
  res.json(shown);
});

router.delete("/additional-costs/:id", requireClient, async (req, res) => {
  const found = await ownCost(intParam(req));
  await editableWorkOrder(found.workOrderId);
  await db.delete(additionalCost).where(eq(additionalCost.id, found.id));
  res.json(ok("Deleted successfully"));
});

router.get("/relations/work-order/:id", async (req, res) => {
  const wo = await viewableWorkOrder(intParam(req));
  const rows = await db
    .select()
    .from(relation)
    .where(or(eq(relation.parentId, wo.id), eq(relation.childId, wo.id)))
    .orderBy(asc(relation.id));
  // Java listed the relations where this work order is the parent first.
  rows.sort((a, b) => Number(b.parentId === wo.id) - Number(a.parentId === wo.id));
  res.json(await relationShows(await openLinks(rows)));
});

router.post("/relations", requireClient, async (req, res) => {
  const input = body(
    req,
    z.object({ parent: zRequiredRef, child: zRequiredRef, relationType: z.enum(RelationType).default("RELATED_TO") }),
  );
  let { parent: parentId, child: childId } = input;
  if (parentId === childId) throw new HttpError(406, "workOrders.selfRelation");
  await assertRefs(workOrder, "parent", input.parent);
  await assertRefs(workOrder, "child", input.child);
  const companyId = await sharedCompany(parentId, childId);
  const [existing] = await db
    .select({ id: relation.id })
    .from(relation)
    .where(
      or(
        and(eq(relation.parentId, parentId), eq(relation.childId, childId)),
        and(eq(relation.parentId, childId), eq(relation.childId, parentId)),
      ),
    );
  if (existing) throw new HttpError(406, "workOrders.relationExists");
  await editableWorkOrder(parentId);
  // The passive forms are stored as the active relation in the other direction.
  const reversed = ["BLOCKED_BY", "DUPLICATED_BY", "SPLIT_TO"].includes(input.relationType);
  if (reversed) [parentId, childId] = [childId, parentId];
  const stored =
    input.relationType === "BLOCKED_BY"
      ? "BLOCKS"
      : input.relationType === "DUPLICATED_BY"
        ? "DUPLICATE_OF"
        : input.relationType === "SPLIT_TO"
          ? "SPLIT_FROM"
          : input.relationType;
  const [row] = await db
    .insert(relation)
    .values({
      companyId,
      parentId,
      childId,
      relationType: RelationTypeInternal.indexOf(stored),
      ...createdByActor(),
    })
    .returning();
  const [shown] = await relationShows([row!]);
  res.json(shown);
});

/** The company of two viewable work orders. A super account reaches several, and a link stays inside one. */
async function sharedCompany(parentId: number, childId: number): Promise<number> {
  const parent = await viewableWorkOrder(parentId);
  const child = await viewableWorkOrder(childId);
  if (parent.companyId !== child.companyId) throw badRequest("errors.invalidReference", { field: "child" });
  return parent.companyId;
}

async function editableRelation(id: number) {
  const found = await findOwned(relation, id);
  await editableWorkOrder(found.parentId);
  return found;
}

router.patch("/relations/:id", requireClient, async (req, res) => {
  const found = await editableRelation(intParam(req));
  const { parent = found.parentId, child = found.childId } = patchBody(req, z.object({ parent: zRequiredRef, child: zRequiredRef }));
  if (parent === child) throw new HttpError(406, "workOrders.selfRelation");
  await assertRefs(workOrder, "parent", parent);
  await assertRefs(workOrder, "child", child);
  const companyId = await sharedCompany(parent, child);
  if (parent !== found.parentId) await editableWorkOrder(parent);
  const [row] = await db
    .update(relation)
    .set({ companyId, parentId: parent, childId: child, ...updatedByActor() })
    .where(eq(relation.id, found.id))
    .returning();
  const [shown] = await relationShows([row!]);
  res.json(shown);
});

router.delete("/relations/:id", requireClient, async (req, res) => {
  const found = await editableRelation(intParam(req));
  await db.delete(relation).where(eq(relation.id, found.id));
  res.json(ok("Deleted successfully"));
});
