/** Work order, time and cost categories, checklists and the work order field configuration. */
import { Router } from "express";
import { and, asc, eq, inArray, notInArray, sql } from "drizzle-orm";
import { z } from "zod";
import { requireClient } from "../auth/require-actor.ts";
import {
  checklist,
  checklistTaskBases,
  costCategory,
  db,
  fieldConfiguration,
  task,
  taskBase,
  timeCategory,
  workOrderCategory,
  workOrderConfiguration,
  type Tx,
} from "../db/index.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { auditFields, byIds } from "../lib/dto.ts";
import { enumName, FieldType } from "../lib/enums.ts";
import { forbidden, HttpError, notFound } from "../lib/errors.ts";
import { body, intParam, ok } from "../lib/http.ts";
import { assertCan, can } from "../lib/permissions.ts";
import { cleanText } from "../services/sanitize.ts";
import { assertTaskBaseRefs, createTaskBase, taskBaseInput, taskBaseParts } from "../services/tasks.ts";
import type { CategoryTable } from "../services/work-order-settings.ts";
import { userEntities } from "../services/work-order-users.ts";

export const router = Router();

const categoryBody = z.object({ name: z.string().min(1), description: z.string().nullish() });

type CategoryRow = typeof workOrderCategory.$inferSelect;

const categoryShow = (row: CategoryRow) => ({
  ...auditFields(row),
  name: row.name,
  description: row.description,
  demo: row.isDemo,
});

/** The three category kinds behave identically. */
function categoryRoutes(path: string, table: CategoryTable): void {
  const own = () => eq(table.companySettingsId, actor().companySettings.id);
  const find = async (id: number) => {
    const [row] = await db.select().from(table).where(and(eq(table.id, id), own()));
    if (!row) throw notFound();
    return row;
  };
  const may = (kind: "viewOther" | "editOther" | "deleteOther", row: CategoryRow) =>
    can(kind, "CATEGORIES") || row.createdBy === actor().id;

  router.get(path, async (_req, res) => {
    assertCan("view", "CATEGORIES");
    res.json((await db.select().from(table).where(own()).orderBy(asc(table.id))).map(categoryShow));
  });

  router.get(`${path}/:id`, async (req, res) => {
    const row = await find(intParam(req));
    if (!can("view", "CATEGORIES") || !may("viewOther", row)) throw forbidden();
    res.json(categoryShow(row));
  });

  router.post(path, requireClient, async (req, res) => {
    assertCan("create", "CATEGORIES");
    const input = body(req, categoryBody);
    const name = cleanText(input.name);
    const [same] = await db
      .select({ id: table.id })
      .from(table)
      .where(and(own(), sql`lower(${table.name}) = lower(${name})`));
    if (same) throw new HttpError(406, "workOrders.categoryExists");
    const [row] = await db
      .insert(table)
      .values({
        name,
        description: cleanText(input.description ?? null),
        companySettingsId: actor().companySettings.id,
        isDemo: false,
        ...createdByActor(),
      })
      .returning();
    res.json(categoryShow(row!));
  });

  router.patch(`${path}/:id`, requireClient, async (req, res) => {
    const found = await find(intParam(req));
    if (!may("editOther", found)) throw forbidden();
    const input = body(req, categoryBody);
    const [row] = await db
      .update(table)
      .set({
        name: cleanText(input.name),
        description: cleanText(input.description ?? null),
        ...updatedByActor(),
      })
      .where(eq(table.id, found.id))
      .returning();
    res.json(categoryShow(row!));
  });

  router.delete(`${path}/:id`, requireClient, async (req, res) => {
    const found = await find(intParam(req));
    if (!may("deleteOther", found)) throw forbidden();
    await db.delete(table).where(eq(table.id, found.id));
    res.json(ok("Deleted successfully"));
  });
}

categoryRoutes("/work-order-categories", workOrderCategory);
categoryRoutes("/time-categories", timeCategory);
categoryRoutes("/cost-categories", costCategory);

type ChecklistRow = typeof checklist.$inferSelect;

async function checklistShows(rows: ChecklistRow[]) {
  if (!rows.length) return [];
  const links = await db
    .select({ checklistId: checklistTaskBases.checklistId, base: taskBase })
    .from(checklistTaskBases)
    .innerJoin(taskBase, eq(taskBase.id, checklistTaskBases.taskBasesId))
    .where(inArray(checklistTaskBases.checklistId, rows.map((r) => r.id)))
    .orderBy(asc(taskBase.createdAt), asc(taskBase.id));
  const [parts, users] = await Promise.all([
    taskBaseParts(links.map((l) => l.base)),
    userEntities(links.map((l) => l.base.userId)),
  ]);
  return rows.map((row) => ({
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    id: row.id,
    taskBases: links
      .filter((l) => l.checklistId === row.id)
      .map((l) => ({ ...parts.get(l.base.id)!, user: l.base.userId ? (users.get(l.base.userId) ?? null) : null })),
    name: row.name,
    description: row.description,
    category: row.category,
  }));
}

async function ownChecklist(id: number): Promise<ChecklistRow> {
  const [row] = await db.select().from(checklist).where(eq(checklist.id, id));
  if (!row) throw notFound();
  if (row.companySettingsId !== actor().companySettings.id) throw forbidden();
  return row;
}

const checklistBody = z.object({
  name: z.string().min(1),
  description: z.string().nullish(),
  category: z.string().nullish(),
  taskBases: z.array(taskBaseInput),
});

async function linkTaskBases(checklistId: number, inputs: z.infer<typeof checklistBody>["taskBases"], tx: Tx) {
  for (const input of inputs) {
    const base = await createTaskBase(input, actor().companyId, tx);
    await tx.insert(checklistTaskBases).values({ checklistId, taskBasesId: base.id });
  }
}

/** Removes a checklist's task definitions, keeping the ones a task still uses. */
async function unlinkTaskBases(checklistId: number, tx: Tx): Promise<void> {
  const removed = await tx
    .delete(checklistTaskBases)
    .where(eq(checklistTaskBases.checklistId, checklistId))
    .returning({ id: checklistTaskBases.taskBasesId });
  if (removed.length)
    await tx.delete(taskBase).where(
      and(
        inArray(taskBase.id, removed.map((r) => r.id)),
        notInArray(taskBase.id, tx.select({ id: task.taskBaseId }).from(task)),
      ),
    );
}

router.get("/checklists", async (_req, res) => {
  const rows = await db
    .select()
    .from(checklist)
    .where(eq(checklist.companySettingsId, actor().companySettings.id))
    .orderBy(asc(checklist.id));
  res.json(await checklistShows(rows));
});

router.get("/checklists/:id", async (req, res) => {
  const [shown] = await checklistShows([await ownChecklist(intParam(req))]);
  res.json(shown);
});

router.post("/checklists", requireClient, async (req, res) => {
  assertCan("view", "SETTINGS");
  const input = body(req, checklistBody);
  await assertTaskBaseRefs(input.taskBases);
  const row = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(checklist)
      .values({
        name: cleanText(input.name),
        description: cleanText(input.description ?? null),
        category: cleanText(input.category ?? null),
        companySettingsId: actor().companySettings.id,
      })
      .returning();
    await linkTaskBases(created!.id, input.taskBases, tx);
    return created!;
  });
  const [shown] = await checklistShows([row]);
  res.json(shown);
});

router.patch("/checklists/:id", requireClient, async (req, res) => {
  const found = await ownChecklist(intParam(req));
  assertCan("view", "SETTINGS");
  const input = body(req, checklistBody);
  await assertTaskBaseRefs(input.taskBases);
  const row = await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(checklist)
      .set({
        name: cleanText(input.name),
        description: cleanText(input.description ?? null),
        category: cleanText(input.category ?? null),
      })
      .where(eq(checklist.id, found.id))
      .returning();
    await unlinkTaskBases(found.id, tx);
    await linkTaskBases(found.id, input.taskBases, tx);
    return updated!;
  });
  const [shown] = await checklistShows([row]);
  res.json(shown);
});

router.delete("/checklists/:id", requireClient, async (req, res) => {
  const found = await ownChecklist(intParam(req));
  assertCan("view", "SETTINGS");
  await db.transaction(async (tx) => {
    await unlinkTaskBases(found.id, tx);
    await tx.delete(checklist).where(eq(checklist.id, found.id));
  });
  res.json(ok("Deleted successfully"));
});

router.get("/work-order-configurations/:id", async (req, res) => {
  const rows = await byIds(workOrderConfiguration, [intParam(req)]);
  const [row] = [...rows.values()];
  if (!row) throw notFound();
  if (row.companySettingsId !== actor().companySettings.id) throw forbidden();
  const fields = await db
    .select()
    .from(fieldConfiguration)
    .where(eq(fieldConfiguration.workOrderConfigurationId, row.id))
    .orderBy(asc(fieldConfiguration.id));
  res.json({
    id: row.id,
    workOrderFieldConfigurations: fields.map((f) => ({
      id: f.id,
      fieldName: f.fieldName,
      fieldType: enumName(FieldType, f.fieldType) ?? "OPTIONAL",
    })),
  });
});
