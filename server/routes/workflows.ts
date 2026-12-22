/** `/workflows` (Java WorkflowController). */
import { asc, eq, inArray } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { requireClient } from "../auth/require-actor.ts";
import {
  asset,
  checklist,
  db,
  location,
  ownUser,
  part,
  purchaseOrderCategory,
  team,
  tTeamUserAssociations,
  type Tx,
  vendor,
  workflow,
  workflowAction,
  workflowCondition,
  workflowSecondaryConditions,
  workOrderCategory,
} from "../db/index.ts";
import { createdByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { assetMini, auditFields, byIds, locationMini, named, teamMini, vendorMini } from "../lib/dto.ts";
import {
  ApprovalStatus,
  AssetStatus,
  enumName,
  PartAction,
  PartCondition,
  Priority,
  PurchaseOrderAction,
  PurchaseOrderCondition,
  RequestAction,
  RequestCondition,
  StatusStatus,
  TaskAction,
  TaskCondition,
  WFMainCondition,
  WorkOrderAction,
  WorkOrderCondition,
} from "../lib/enums.ts";
import { badRequest } from "../lib/errors.ts";
import { body, intParam, ok } from "../lib/http.ts";
import { assertCan } from "../lib/permissions.ts";
import { assertPickable, assertRefs, findOwned, refId } from "../lib/tenant.ts";
import { date, ref } from "../services/planning-base.ts";
import { cleanText } from "../services/sanitize.ts";
import { grouped, userMinisById } from "../services/work-order-dto.ts";

export const router = Router();

const conditionInput = z.object({
  workOrderCondition: z.enum(WorkOrderCondition).nullish(),
  requestCondition: z.enum(RequestCondition).nullish(),
  purchaseOrderCondition: z.enum(PurchaseOrderCondition).nullish(),
  partCondition: z.enum(PartCondition).nullish(),
  taskCondition: z.enum(TaskCondition).nullish(),
  priority: z.enum(Priority).nullish(),
  asset: ref,
  location: ref,
  user: ref,
  team: ref,
  workOrderCategory: ref,
  createdTimeStart: z.number().int().nullish(),
  createdTimeEnd: z.number().int().nullish(),
  vendor: ref,
  part: ref,
  purchaseOrderCategory: ref,
  workOrderStatus: z.enum(StatusStatus).nullish(),
  purchaseOrderStatus: z.enum(ApprovalStatus).nullish(),
  startDate: date,
  endDate: date,
  label: z.string().max(255).nullish(),
  value: z.string().max(255).nullish(),
  numberValue: z.number().int().nullish(),
});

const actionInput = z.object({
  workOrderAction: z.enum(WorkOrderAction).nullish(),
  requestAction: z.enum(RequestAction).nullish(),
  purchaseOrderAction: z.enum(PurchaseOrderAction).nullish(),
  partAction: z.enum(PartAction).nullish(),
  taskAction: z.enum(TaskAction).nullish(),
  priority: z.enum(Priority).nullish(),
  asset: ref,
  location: ref,
  user: ref,
  team: ref,
  workOrderCategory: ref,
  checklist: ref,
  vendor: ref,
  purchaseOrderCategory: ref,
  value: z.string().max(255).nullish(),
  assetStatus: z.enum(AssetStatus).nullish(),
  numberValue: z.number().int().nullish(),
});

const workflowInput = z.object({
  title: z.string().max(255),
  mainCondition: z.enum(WFMainCondition),
  secondaryConditions: z.array(conditionInput).max(50).nullish(),
  action: actionInput,
});
type WorkflowInput = z.infer<typeof workflowInput>;
type ConditionInput = z.infer<typeof conditionInput>;
type ActionInput = z.infer<typeof actionInput>;

const ordinal = (names: readonly string[], name: string | null | undefined) => (name ? names.indexOf(name) : null);

/** Ids of categories and checklists are scoped by company settings, not by company. */
async function assertSettingsRefs(table: typeof workOrderCategory | typeof purchaseOrderCategory | typeof checklist, field: string, ids: (number | null)[]): Promise<void> {
  const wanted = [...new Set(ids.filter((id) => id !== null))];
  if (!wanted.length) return;
  const found = await db.select({ id: table.id, settings: table.companySettingsId }).from(table).where(inArray(table.id, wanted));
  if (found.filter((f) => f.settings === actor().companySettings.id).length !== wanted.length) {
    throw badRequest("errors.invalidReference", { field });
  }
}

async function assertInputRefs(action: ActionInput, conditions: ConditionInput[], currentVendors: (number | null)[] = []): Promise<void> {
  const both = [action, ...conditions];
  await assertRefs(asset, "asset", both.map((p) => p.asset));
  await assertRefs(location, "location", both.map((p) => p.location));
  await assertRefs(ownUser, "user", both.map((p) => p.user));
  await assertRefs(team, "team", both.map((p) => p.team));
  await assertRefs(vendor, "vendor", both.map((p) => p.vendor));
  await assertPickable(vendor, both.map((p) => p.vendor), currentVendors);
  await assertRefs(part, "part", conditions.map((c) => c.part));
  await assertSettingsRefs(workOrderCategory, "workOrderCategory", both.map((p) => refId(p.workOrderCategory)));
  await assertSettingsRefs(purchaseOrderCategory, "purchaseOrderCategory", both.map((p) => refId(p.purchaseOrderCategory)));
  await assertSettingsRefs(checklist, "checklist", [refId(action.checklist)]);
}

async function insertWorkflow(tx: Tx, input: WorkflowInput): Promise<number> {
  const companyId = actor().companyId;
  const a = input.action;
  const [action] = await tx
    .insert(workflowAction)
    .values({
      companyId,
      workOrderAction: ordinal(WorkOrderAction, a.workOrderAction),
      requestAction: ordinal(RequestAction, a.requestAction),
      purchaseOrderAction: ordinal(PurchaseOrderAction, a.purchaseOrderAction),
      partAction: ordinal(PartAction, a.partAction),
      taskAction: ordinal(TaskAction, a.taskAction),
      priority: ordinal(Priority, a.priority),
      assetId: refId(a.asset),
      locationId: refId(a.location),
      userId: refId(a.user),
      teamId: refId(a.team),
      workOrderCategoryId: refId(a.workOrderCategory),
      checklistId: refId(a.checklist),
      vendorId: refId(a.vendor),
      purchaseOrderCategoryId: refId(a.purchaseOrderCategory),
      value: a.value ?? null,
      assetStatus: ordinal(AssetStatus, a.assetStatus),
      numberValue: a.numberValue ?? null,
      ...createdByActor(),
    })
    .returning({ id: workflowAction.id });
  const [row] = await tx
    .insert(workflow)
    .values({ companyId, title: cleanText(input.title), mainCondition: WFMainCondition.indexOf(input.mainCondition), actionId: action!.id, enabled: true, ...createdByActor() })
    .returning({ id: workflow.id });
  for (const c of input.secondaryConditions ?? []) {
    const [condition] = await tx
      .insert(workflowCondition)
      .values({
        companyId,
        workOrderCondition: ordinal(WorkOrderCondition, c.workOrderCondition),
        requestCondition: ordinal(RequestCondition, c.requestCondition),
        purchaseOrderCondition: ordinal(PurchaseOrderCondition, c.purchaseOrderCondition),
        partCondition: ordinal(PartCondition, c.partCondition),
        taskCondition: ordinal(TaskCondition, c.taskCondition),
        priority: ordinal(Priority, c.priority),
        assetId: refId(c.asset),
        locationId: refId(c.location),
        userId: refId(c.user),
        teamId: refId(c.team),
        workOrderCategoryId: refId(c.workOrderCategory),
        vendorId: refId(c.vendor),
        partId: refId(c.part),
        purchaseOrderCategoryId: refId(c.purchaseOrderCategory),
        workOrderStatus: ordinal(StatusStatus, c.workOrderStatus),
        purchaseOrderStatus: ordinal(ApprovalStatus, c.purchaseOrderStatus),
        createdTimeStart: c.createdTimeStart ?? null,
        createdTimeEnd: c.createdTimeEnd ?? null,
        startDate: c.startDate ?? null,
        endDate: c.endDate ?? null,
        label: cleanText(c.label ?? null),
        value: c.value ?? null,
        numberValue: c.numberValue ?? null,
        ...createdByActor(),
      })
      .returning({ id: workflowCondition.id });
    await tx.insert(workflowSecondaryConditions).values({ workflowId: row!.id, secondaryConditionsId: condition!.id });
  }
  return row!.id;
}

async function removeWorkflow(tx: Tx, row: typeof workflow.$inferSelect): Promise<void> {
  const links = await tx.delete(workflowSecondaryConditions).where(eq(workflowSecondaryConditions.workflowId, row.id)).returning();
  if (links.length) await tx.delete(workflowCondition).where(inArray(workflowCondition.id, links.map((l) => l.secondaryConditionsId)));
  await tx.delete(workflow).where(eq(workflow.id, row.id));
  await tx.delete(workflowAction).where(eq(workflowAction.id, row.actionId));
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
  const teamIds = parts.map((p) => p.teamId).filter((id) => id !== null);
  const members = teamIds.length ? await db.select().from(tTeamUserAssociations).where(inArray(tTeamUserAssociations.idTeam, teamIds)) : [];
  const membersByTeam = grouped(members, (m) => m.idTeam, (m) => m.idUser);
  const [users, assets, locations, teams, vendors, categories, poCategories, products, checklists] = await Promise.all([
    userMinisById([...parts.map((p) => p.userId), ...members.map((m) => m.idUser)]),
    byIds(asset, parts.map((p) => p.assetId)),
    byIds(location, parts.map((p) => p.locationId)),
    byIds(team, teamIds),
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
    team: teamMini(teams.get(p.teamId!), (membersByTeam.get(p.teamId!) ?? []).map((id) => users.get(id) ?? null)),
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
            part: product
              ? { id: product.id, name: product.name, description: product.description, cost: product.cost, unit: product.unit, nonStock: product.nonStock }
              : null,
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
  await assertInputRefs(input.action, input.secondaryConditions ?? []);
  res.json(await show(await db.transaction((tx) => insertWorkflow(tx, input))));
});

router.get("/workflows/:id", async (req, res) => {
  assertCan("view", "SETTINGS");
  const row = await findOwned(workflow, intParam(req));
  res.json((await shows([row]))[0]);
});

router.patch("/workflows/:id", requireClient, async (req, res) => {
  assertCan("view", "SETTINGS");
  const row = await findOwned(workflow, intParam(req));
  const input = body(req, workflowInput);
  const before = (await show(row.id))!;
  const held = [before.action, ...before.secondaryConditions].map((p) => p.vendor?.id ?? null);
  await assertInputRefs(input.action, input.secondaryConditions ?? [], held);
  // As in Java, an edit replaces the workflow, so it gets a new id.
  const id = await db.transaction(async (tx) => {
    await removeWorkflow(tx, row);
    return insertWorkflow(tx, input);
  });
  res.json(await show(id));
});

router.delete("/workflows/:id", requireClient, async (req, res) => {
  assertCan("view", "SETTINGS");
  const row = await findOwned(workflow, intParam(req));
  await db.transaction((tx) => removeWorkflow(tx, row));
  res.json(ok("Deleted successfully"));
});
