/** `/workflows` (Java WorkflowController). */
import { teamMinis } from "../services/links.ts";
import { zRef, zDate, zShort, zName } from "../lib/inputs.ts";
import { asc, eq, inArray } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { requireClient } from "../auth/require-actor.ts";
import { asset, checklist, db, location, ownUser, part, purchaseOrderCategory, team, type Tx, vendor, workflow, workflowAction, workflowCondition, workflowSecondaryConditions, workOrderCategory } from "../db/index.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { assetMini, auditFields, byIds, locationMini, named, vendorMini, userMinis, partMini } from "../lib/dto.ts";
import { ApprovalStatus, AssetStatus, enumName, PartAction, PartCondition, Priority, PurchaseOrderAction, PurchaseOrderCondition, RequestAction, RequestCondition, StatusStatus, TaskAction, TaskCondition, WFMainCondition, WorkOrderAction, WorkOrderCondition, ordinal } from "../lib/enums.ts";
import { badRequest } from "../lib/errors.ts";
import { body, intParam, ok, patchBody } from "../lib/http.ts";
import { assertCan } from "../lib/permissions.ts";
import { assertPickable, assertRefs, findOwned, assertSettingsRefs } from "../lib/tenant.ts";
import { WORKFLOW_ACTIONS, WORKFLOW_CONDITIONS, WORKFLOW_FAMILIES, WORKFLOW_TRIGGERS } from "../lib/workflow-catalogue.ts";
import { cleanText } from "../services/sanitize.ts";

export const router = Router();

const shared = {
  priority: z.enum(Priority).nullish(),
  asset: zRef,
  location: zRef,
  user: zRef,
  team: zRef,
  workOrderCategory: zRef,
  vendor: zRef,
};

const conditionInput = z.object({
  ...shared,
  workOrderCondition: z.enum(WORKFLOW_CONDITIONS.workOrder).nullish(),
  requestCondition: z.enum(WORKFLOW_CONDITIONS.request).nullish(),
  purchaseOrderCondition: z.enum(WORKFLOW_CONDITIONS.purchaseOrder).nullish(),
  taskCondition: z.enum(WORKFLOW_CONDITIONS.task).nullish(),
  createdTimeStart: z.number().int().nullish(),
  createdTimeEnd: z.number().int().nullish(),
  purchaseOrderCategory: zRef,
  workOrderStatus: z.enum(StatusStatus).nullish(),
  purchaseOrderStatus: z.enum(ApprovalStatus).nullish(),
  startDate: zDate,
  endDate: zDate,
  label: zShort,
  value: zShort,
  numberValue: z.number().int().nullish(),
});

const actionInput = z.object({
  ...shared,
  workOrderAction: z.enum(WORKFLOW_ACTIONS.workOrder).nullish(),
  requestAction: z.enum(WORKFLOW_ACTIONS.request).nullish(),
  purchaseOrderAction: z.enum(WORKFLOW_ACTIONS.purchaseOrder).nullish(),
  taskAction: z.enum(WORKFLOW_ACTIONS.task).nullish(),
  assetStatus: z.enum(AssetStatus).nullish(),
});

const workflowInput = z.object({
  title: zName,
  mainCondition: z.enum(WORKFLOW_FAMILIES.flatMap((family) => [...WORKFLOW_TRIGGERS[family]])),
  secondaryConditions: z
    .array(conditionInput)
    .max(50)
    .nullish()
    .transform((list) => list ?? []),
  action: actionInput,
});
type ConditionInput = z.infer<typeof conditionInput>;
type ActionInput = z.infer<typeof actionInput>;

/** A rule watches one kind of record, so its conditions and its action must be of the trigger's kind. */
function assertFamily(trigger: string | null, conditions: object[], action: object): void {
  const family = WORKFLOW_FAMILIES.find((name) => (WORKFLOW_TRIGGERS[name] as readonly string[]).includes(trigger ?? ""));
  if (!family) throw badRequest("errors.invalidField", { field: "mainCondition" });
  const check = (part: object, suffix: "Condition" | "Action", field: string) => {
    const named = Object.entries(part).flatMap(([key, value]) => (value != null && key.endsWith(suffix) ? [key] : []));
    if (named.length !== 1 || named[0] !== `${family}${suffix}`) throw badRequest("errors.invalidField", { field });
  };
  for (const condition of conditions) check(condition, "Condition", "secondaryConditions");
  check(action, "Action", "action");
}

/** A rule that decides on requests or orders takes the rights deciding on them by hand takes. */
function assertMayDecide(action: { requestAction?: string | null; purchaseOrderAction?: string | null }): void {
  if (action.requestAction === "APPROVE") {
    assertCan("editOther", "REQUESTS");
    assertCan("create", "WORK_ORDERS");
    // Always: an approval without a status chosen sets the asset down.
    assertCan("editOther", "ASSETS");
  }
  if (action.purchaseOrderAction === "APPROVE" || action.purchaseOrderAction === "REJECT") assertCan("editOther", "PURCHASE_ORDERS");
}

async function assertInputRefs(action: ActionInput | undefined, conditions: ConditionInput[], currentVendors: (number | null)[] = []): Promise<void> {
  const both = [...(action ? [action] : []), ...conditions];
  await assertRefs(asset, "asset", both.map((p) => p.asset));
  await assertRefs(location, "location", both.map((p) => p.location));
  await assertRefs(ownUser, "user", both.map((p) => p.user));
  await assertRefs(team, "team", both.map((p) => p.team));
  await assertRefs(vendor, "vendor", both.map((p) => p.vendor));
  await assertPickable(vendor, both.map((p) => p.vendor), currentVendors);
  await assertSettingsRefs(workOrderCategory, "workOrderCategory", both.map((p) => p.workOrderCategory));
  await assertSettingsRefs(purchaseOrderCategory, "purchaseOrderCategory", conditions.map((c) => c.purchaseOrderCategory));
}

const sharedColumns = (input: ActionInput | ConditionInput) => ({
  priority: ordinal(Priority, input.priority),
  assetId: input.asset,
  locationId: input.location,
  userId: input.user,
  teamId: input.team,
  workOrderCategoryId: input.workOrderCategory,
  vendorId: input.vendor,
});

const actionColumns = (a: ActionInput) => ({
  ...sharedColumns(a),
  workOrderAction: ordinal(WorkOrderAction, a.workOrderAction),
  requestAction: ordinal(RequestAction, a.requestAction),
  purchaseOrderAction: ordinal(PurchaseOrderAction, a.purchaseOrderAction),
  partAction: null,
  taskAction: ordinal(TaskAction, a.taskAction),
  assetStatus: ordinal(AssetStatus, a.assetStatus),
});

async function writeConditions(tx: Tx, workflowId: number, conditions: ConditionInput[]): Promise<void> {
  const links = await tx.delete(workflowSecondaryConditions).where(eq(workflowSecondaryConditions.workflowId, workflowId)).returning();
  if (links.length) await tx.delete(workflowCondition).where(inArray(workflowCondition.id, links.map((l) => l.secondaryConditionsId)));
  if (!conditions.length) return;
  const made = await tx
    .insert(workflowCondition)
    .values(
      conditions.map((c) => ({
        ...sharedColumns(c),
        companyId: actor().companyId,
        workOrderCondition: ordinal(WorkOrderCondition, c.workOrderCondition),
        requestCondition: ordinal(RequestCondition, c.requestCondition),
        purchaseOrderCondition: ordinal(PurchaseOrderCondition, c.purchaseOrderCondition),
        taskCondition: ordinal(TaskCondition, c.taskCondition),
        purchaseOrderCategoryId: c.purchaseOrderCategory,
        workOrderStatus: ordinal(StatusStatus, c.workOrderStatus),
        purchaseOrderStatus: ordinal(ApprovalStatus, c.purchaseOrderStatus),
        createdTimeStart: c.createdTimeStart,
        createdTimeEnd: c.createdTimeEnd,
        startDate: c.startDate,
        endDate: c.endDate,
        label: cleanText(c.label),
        value: c.value,
        numberValue: c.numberValue,
        ...createdByActor(),
      })),
    )
    .returning({ id: workflowCondition.id });
  await tx.insert(workflowSecondaryConditions).values(made.map((m) => ({ workflowId, secondaryConditionsId: m.id })));
}

/** `WorkflowShowDTO`, in the order of the rows. */
async function shows(rows: (typeof workflow.$inferSelect)[]) {
  if (!rows.length) return [];
  const [links, actions] = await Promise.all([
    db
      .select({ workflowId: workflowSecondaryConditions.workflowId, condition: workflowCondition })
      .from(workflowSecondaryConditions)
      .innerJoin(workflowCondition, eq(workflowCondition.id, workflowSecondaryConditions.secondaryConditionsId))
      .where(inArray(workflowSecondaryConditions.workflowId, rows.map((r) => r.id)))
      .orderBy(asc(workflowCondition.id)),
    byIds(workflowAction, rows.map((r) => r.actionId)),
  ]);
  const parts = [...links.map((l) => l.condition), ...actions.values()];
  const [users, assets, locations, teams, vendors, categories, poCategories, products, checklists] = await Promise.all([
    userMinis(parts.map((p) => p.userId)),
    byIds(asset, parts.map((p) => p.assetId)),
    byIds(location, parts.map((p) => p.locationId)),
    teamMinis(parts.map((p) => p.teamId).filter((id) => id !== null)),
    byIds(vendor, parts.map((p) => p.vendorId)),
    byIds(workOrderCategory, parts.map((p) => p.workOrderCategoryId)),
    byIds(purchaseOrderCategory, parts.map((p) => p.purchaseOrderCategoryId)),
    byIds(part, links.map((l) => l.condition.partId)),
    byIds(checklist, [...actions.values()].map((a) => a.checklistId)),
  ]);
  const refsOf = (p: (typeof parts)[number]) => ({
    priority: enumName(Priority, p.priority),
    asset: assetMini(assets.get(p.assetId!)),
    location: locationMini(locations.get(p.locationId!)),
    user: users.get(p.userId!) ?? null,
    team: teams.get(p.teamId!) ?? null,
    vendor: vendorMini(vendors.get(p.vendorId!)),
    workOrderCategory: named(categories.get(p.workOrderCategoryId!)),
    purchaseOrderCategory: named(poCategories.get(p.purchaseOrderCategoryId!)),
    value: p.value,
    numberValue: p.numberValue,
  });
  return rows.map((row) => {
    const action = actions.get(row.actionId)!;
    return {
      ...auditFields(row),
      title: row.title,
      mainCondition: enumName(WFMainCondition, row.mainCondition),
      secondaryConditions: links
        .filter((l) => l.workflowId === row.id)
        .map(({ condition: c }) => {
          const product = products.get(c.partId!);
          return {
            ...auditFields(c),
            ...refsOf(c),
            workOrderCondition: enumName(WorkOrderCondition, c.workOrderCondition),
            requestCondition: enumName(RequestCondition, c.requestCondition),
            purchaseOrderCondition: enumName(PurchaseOrderCondition, c.purchaseOrderCondition),
            partCondition: enumName(PartCondition, c.partCondition),
            taskCondition: enumName(TaskCondition, c.taskCondition),
            part: product ? partMini(product) : null,
            workOrderStatus: enumName(StatusStatus, c.workOrderStatus),
            purchaseOrderStatus: enumName(ApprovalStatus, c.purchaseOrderStatus),
            createdTimeStart: c.createdTimeStart,
            createdTimeEnd: c.createdTimeEnd,
            startDate: c.startDate,
            endDate: c.endDate,
            label: c.label,
          };
        }),
      action: {
        ...auditFields(action),
        ...refsOf(action),
        workOrderAction: enumName(WorkOrderAction, action.workOrderAction),
        requestAction: enumName(RequestAction, action.requestAction),
        purchaseOrderAction: enumName(PurchaseOrderAction, action.purchaseOrderAction),
        partAction: enumName(PartAction, action.partAction),
        taskAction: enumName(TaskAction, action.taskAction),
        checklist: named(checklists.get(action.checklistId!)),
        assetStatus: enumName(AssetStatus, action.assetStatus),
      },
      enabled: row.enabled,
    };
  });
}

const show = async (id: number) => (await shows(await db.select().from(workflow).where(eq(workflow.id, id))))[0];

router.get("/workflows", async (_req, res) => {
  const who = actor();
  if (!who.isSuperAdmin) assertCan("view", "SETTINGS");
  const rows = await db
    .select()
    .from(workflow)
    .where(who.isSuperAdmin ? undefined : eq(workflow.companyId, who.companyId))
    .orderBy(asc(workflow.id));
  res.json(await shows(rows));
});

router.post("/workflows", requireClient, async (req, res) => {
  assertCan("view", "SETTINGS");
  const input = body(req, workflowInput);
  assertFamily(input.mainCondition, input.secondaryConditions, input.action);
  assertMayDecide(input.action);
  await assertInputRefs(input.action, input.secondaryConditions);
  const { companyId } = actor();
  const id = await db.transaction(async (tx) => {
    const [action] = await tx
      .insert(workflowAction)
      .values({ ...actionColumns(input.action), companyId, ...createdByActor() })
      .returning({ id: workflowAction.id });
    const [row] = await tx
      .insert(workflow)
      .values({
        companyId,
        title: cleanText(input.title),
        mainCondition: WFMainCondition.indexOf(input.mainCondition),
        actionId: action!.id,
        enabled: true,
        ...createdByActor(),
      })
      .returning({ id: workflow.id });
    await writeConditions(tx, row!.id, input.secondaryConditions);
    return row!.id;
  });
  res.json(await show(id));
});

router.get("/workflows/:id", async (req, res) => {
  assertCan("view", "SETTINGS");
  const row = await findOwned(workflow, intParam(req));
  res.json((await shows([row]))[0]);
});

router.patch("/workflows/:id", requireClient, async (req, res) => {
  assertCan("view", "SETTINGS");
  const row = await findOwned(workflow, intParam(req));
  const { title, mainCondition, secondaryConditions, action } = patchBody(req, workflowInput);
  const before = (await show(row.id))!;
  if (mainCondition || secondaryConditions || action)
    assertFamily(mainCondition ?? before.mainCondition, secondaryConditions ?? before.secondaryConditions, action ?? before.action);
  // Also for the action it already has: a changed condition, or switching it on again, decides anew.
  assertMayDecide(action ?? before.action);
  const held = [before.action, ...before.secondaryConditions].map((p) => p.vendor?.id ?? null);
  await assertInputRefs(action, secondaryConditions ?? [], held);
  await db.transaction(async (tx) => {
    // Saving a rule that was switched off starts it again.
    await tx
      .update(workflow)
      .set({ title: cleanText(title), mainCondition: mainCondition && WFMainCondition.indexOf(mainCondition), enabled: true, ...updatedByActor() })
      .where(eq(workflow.id, row.id));
    if (action) await tx.update(workflowAction).set({ ...actionColumns(action), ...updatedByActor() }).where(eq(workflowAction.id, row.actionId));
    if (secondaryConditions) await writeConditions(tx, row.id, secondaryConditions);
  });
  res.json(await show(row.id));
});

router.delete("/workflows/:id", requireClient, async (req, res) => {
  assertCan("view", "SETTINGS");
  const row = await findOwned(workflow, intParam(req));
  await db.transaction(async (tx) => {
    await writeConditions(tx, row.id, []);
    await tx.delete(workflow).where(eq(workflow.id, row.id));
    await tx.delete(workflowAction).where(eq(workflowAction.id, row.actionId));
  });
  res.json(ok("Deleted successfully"));
});
