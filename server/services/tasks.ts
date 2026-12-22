/** Tasks of work orders and preventive maintenances, and the task definitions behind them. */
import { asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { asset, db, file, meter, ownUser, task, taskBase, taskOption, type Tx } from "../db/index.ts";
import { createdByActor } from "../lib/audit.ts";
import { assetMini, auditFields, byIds, fileShow, named } from "../lib/dto.ts";
import { enumName, ordinal, TaskType } from "../lib/enums.ts";
import { assertRefs } from "../lib/tenant.ts";
import { cleanText } from "./sanitize.ts";
import { idRef } from "./work-order-input.ts";
import { userMinisById } from "./work-order-dto.ts";

export const taskBaseInput = z.object({
  label: z.string(),
  taskType: z.enum(TaskType).nullish(),
  user: idRef.nullish(),
  asset: idRef.nullish(),
  meter: idRef.nullish(),
  options: z.array(z.string()).nullish(),
});
export type TaskBaseInput = z.infer<typeof taskBaseInput>;

export type TaskRow = typeof task.$inferSelect;
type TaskBaseRow = typeof taskBase.$inferSelect;

export type TaskOwner = { workOrderId: number } | { preventiveMaintenanceId: number };

const optionsOf = async (baseIds: number[], tx: Tx | typeof db = db) =>
  baseIds.length
    ? tx.select().from(taskOption).where(inArray(taskOption.taskBaseId, baseIds)).orderBy(asc(taskOption.id))
    : [];

/** The type and links of task definitions, without their user. */
export async function taskBaseParts(rows: TaskBaseRow[]) {
  const [options, assets, meters] = await Promise.all([
    optionsOf(rows.map((r) => r.id)),
    byIds(asset, rows.map((r) => r.assetId)),
    byIds(meter, rows.map((r) => r.meterId)),
  ]);
  return new Map(
    rows.map((r) => [
      r.id,
      {
        ...auditFields(r),
        label: r.label,
        taskType: enumName(TaskType, r.taskType) ?? "SUBTASK",
        options: options.filter((o) => o.taskBaseId === r.id).map((o) => ({ ...auditFields(o), label: o.label })),
        asset: assetMini(r.assetId ? assets.get(r.assetId) : null),
        meter: named(r.meterId ? meters.get(r.meterId) : null),
      },
    ]),
  );
}

export async function taskShows(rows: TaskRow[]): Promise<Record<string, unknown>[]> {
  if (!rows.length) return [];
  const bases = await byIds(taskBase, rows.map((r) => r.taskBaseId));
  const [parts, users, images] = await Promise.all([
    taskBaseParts([...bases.values()]),
    userMinisById([...bases.values()].map((b) => b.userId)),
    db.select().from(file).where(inArray(file.taskId, rows.map((r) => r.id))).orderBy(asc(file.id)),
  ]);
  return rows.map((r) => {
    const userId = bases.get(r.taskBaseId)!.userId;
    return {
      ...auditFields(r),
      version: r.version,
      taskBase: { ...parts.get(r.taskBaseId)!, user: userId ? (users.get(userId) ?? null) : null },
      notes: r.notes,
      value: r.value,
      images: images.filter((f) => f.taskId === r.id).map(fileShow),
    };
  });
}

export const tasksOf = (owner: TaskOwner, tx: Tx | typeof db = db) =>
  tx
    .select()
    .from(task)
    .where(
      "workOrderId" in owner
        ? eq(task.workOrderId, owner.workOrderId)
        : eq(task.preventiveMaintenanceId, owner.preventiveMaintenanceId),
    )
    .orderBy(asc(task.createdAt), asc(task.id));

export async function assertTaskBaseRefs(inputs: TaskBaseInput[]): Promise<void> {
  await Promise.all([
    assertRefs(ownUser, "user", inputs.flatMap((i) => i.user ?? [])),
    assertRefs(asset, "asset", inputs.flatMap((i) => i.asset ?? [])),
    assertRefs(meter, "meter", inputs.flatMap((i) => i.meter ?? [])),
  ]);
}

export async function createTaskBase(input: TaskBaseInput, companyId: number, tx: Tx): Promise<TaskBaseRow> {
  const [base] = await tx
    .insert(taskBase)
    .values({
      companyId,
      label: cleanText(input.label),
      taskType: ordinal(TaskType, input.taskType ?? "SUBTASK"),
      userId: input.user?.id ?? null,
      assetId: input.asset?.id ?? null,
      meterId: input.meter?.id ?? null,
      ...createdByActor(),
    })
    .returning();
  const options = (input.options ?? []).filter((o) => o.trim());
  if (options.length)
    await tx
      .insert(taskOption)
      .values(options.map((label) => ({ companyId, taskBaseId: base!.id, label: cleanText(label), ...createdByActor() })));
  return base!;
}

const initialValue = (taskType: number | null): string => {
  const name = enumName(TaskType, taskType);
  return name === "SUBTASK" ? "OPEN" : name === "INSPECTION" ? "FLAG" : "";
};

/** Gives a generated work order its preventive maintenance's tasks, values included. */
export async function copyPmTasks(
  preventiveMaintenanceId: number,
  workOrderId: number,
  companyId: number,
  tx: Tx,
): Promise<void> {
  const tasks = await tasksOf({ preventiveMaintenanceId }, tx);
  const createdAt = Date.now();
  if (tasks.length)
    await tx.insert(task).values(
      tasks.map((t, index) => ({
        companyId,
        workOrderId,
        taskBaseId: t.taskBaseId,
        value: t.value,
        version: 0,
        createdAt: new Date(createdAt + index),
        ...createdByActor(),
      })),
    );
}

/** Same definition: label, type, links and option labels. */
function matches(
  saved: TaskBaseRow,
  savedOptions: string[],
  input: TaskBaseInput,
): boolean {
  const wanted = [...(input.options ?? [])].sort();
  return (
    saved.label === input.label &&
    enumName(TaskType, saved.taskType) === (input.taskType ?? "SUBTASK") &&
    saved.userId === (input.user?.id ?? null) &&
    saved.assetId === (input.asset?.id ?? null) &&
    saved.meterId === (input.meter?.id ?? null) &&
    savedOptions.length === wanted.length &&
    [...savedOptions].sort().every((o, i) => o === wanted[i])
  );
}

/**
 * Makes the owner's tasks equal `incoming`, in that order. Unchanged definitions keep their task
 * with its value, notes and images.
 */
export async function replaceTasks(owner: TaskOwner, incoming: TaskBaseInput[], companyId: number): Promise<TaskRow[]> {
  await assertTaskBaseRefs(incoming);
  return db.transaction(async (tx) => {
    const saved = await tasksOf(owner, tx);
    const baseIds = saved.map((t) => t.taskBaseId);
    const bases = baseIds.length ? await tx.select().from(taskBase).where(inArray(taskBase.id, baseIds)) : [];
    const options = await optionsOf(baseIds, tx);
    const unused = new Set(saved);
    const kept = incoming.map((input) => {
      const found = [...unused].find((t) =>
        matches(
          bases.find((b) => b.id === t.taskBaseId)!,
          options.filter((o) => o.taskBaseId === t.taskBaseId).map((o) => o.label!),
          input,
        ),
      );
      if (found) unused.delete(found);
      return found;
    });
    if (unused.size) await tx.delete(task).where(inArray(task.id, [...unused].map((t) => t.id)));
    // Tasks are listed by creation time, so the requested order is written into it when it changed.
    const reorder = kept.some((t, i) => t !== saved[i]);
    const start = Date.now();
    const result: TaskRow[] = [];
    for (const [index, input] of incoming.entries()) {
      const existing = kept[index];
      const createdAt = new Date(start + index);
      if (existing) {
        if (!reorder) result.push(existing);
        else {
          const [moved] = await tx.update(task).set({ createdAt }).where(eq(task.id, existing.id)).returning();
          result.push(moved!);
        }
        continue;
      }
      const base = await createTaskBase(input, companyId, tx);
      const [created] = await tx
        .insert(task)
        .values({
          companyId,
          ...owner,
          taskBaseId: base.id,
          value: initialValue(base.taskType),
          version: 0,
          createdAt,
          ...createdByActor(),
        })
        .returning();
      result.push(created!);
    }
    return result;
  });
}
