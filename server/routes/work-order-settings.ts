/** Checklists and the work order field configuration. */
import { zName, zLong, zShort } from "../lib/inputs.ts";
import { Router } from "express";
import { and, asc, eq, inArray, notInArray } from "drizzle-orm";
import { z } from "zod";
import { requireClient } from "../auth/require-actor.ts";
import { checklist, checklistTaskBases, db, fieldConfiguration, task, taskBase, workOrderConfiguration, type Tx } from "../db/index.ts";
import { actor } from "../lib/context.ts";
import { byIds, groupBy, userMinis } from "../lib/dto.ts";
import { enumName, FieldType } from "../lib/enums.ts";
import { forbidden, notFound } from "../lib/errors.ts";
import { body, intParam, ok, patchBody } from "../lib/http.ts";
import { assertCan } from "../lib/permissions.ts";
import { cleanText } from "../services/sanitize.ts";
import { assertTaskBaseRefs, createTaskBase, taskBasesInput, taskBaseParts } from "../services/tasks.ts";

export const router = Router();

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
    userMinis(links.map((l) => l.base.userId)),
  ]);
  const linksByChecklist = groupBy(links, (l) => l.checklistId);
  return rows.map((row) => ({
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    id: row.id,
    taskBases: (linksByChecklist.get(row.id) ?? []).map((l) => ({ ...parts.get(l.base.id)!, user: l.base.userId ? (users.get(l.base.userId) ?? null) : null })),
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
  name: zName,
  description: zLong,
  category: zShort,
  taskBases: taskBasesInput,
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
        description: cleanText(input.description),
        category: cleanText(input.category),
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
  const input = patchBody(req, checklistBody);
  await assertTaskBaseRefs(input.taskBases ?? []);
  const row = await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(checklist)
      .set({
        id: found.id,
        name: cleanText(input.name),
        description: cleanText(input.description),
        category: cleanText(input.category),
      })
      .where(eq(checklist.id, found.id))
      .returning();
    if (input.taskBases) {
      await unlinkTaskBases(found.id, tx);
      await linkTaskBases(found.id, input.taskBases, tx);
    }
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
