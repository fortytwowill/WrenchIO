/** Response shapes of additional costs, relations and comments. */
import { and, asc, eq, inArray } from "drizzle-orm";
import {
  comment,
  commentFiles,
  costCategory,
  db,
  file,
  type additionalCost,
  type relation,
  workOrder,
} from "../db/index.ts";
import { auditFields, byIds, fileShow } from "../lib/dto.ts";
import { enumName, RelationTypeInternal } from "../lib/enums.ts";
import { viewableWhere } from "./work-order-access.ts";
import { userMinisById, workOrderMinis } from "./work-order-dto.ts";

/** Keeps the links whose both work orders the actor may open; a link to a hidden one is not listed. */
export async function openLinks(rows: (typeof relation.$inferSelect)[]) {
  if (!rows.length) return rows;
  const ids = [...new Set(rows.flatMap((r) => [r.parentId, r.childId]))];
  const open = new Set(
    (await db.select({ id: workOrder.id }).from(workOrder).where(and(inArray(workOrder.id, ids), viewableWhere()))).map(
      (r) => r.id,
    ),
  );
  return rows.filter((r) => open.has(r.parentId) && open.has(r.childId));
}

export async function additionalCostShows(rows: (typeof additionalCost.$inferSelect)[]) {
  const [users, categories] = await Promise.all([
    userMinisById(rows.map((r) => r.assignedToId)),
    byIds(costCategory, rows.map((r) => r.categoryId)),
  ]);
  return rows.map((r) => {
    const category = r.categoryId ? categories.get(r.categoryId) : null;
    return {
      ...auditFields(r),
      cost: r.cost,
      category: category
        ? { ...auditFields(category), name: category.name, description: category.description, demo: category.isDemo }
        : null,
      description: r.description,
      assignedTo: r.assignedToId ? (users.get(r.assignedToId) ?? null) : null,
      includeToTotalCost: r.includeToTotalCost,
      date: r.date,
      demo: r.isDemo,
    };
  });
}

export async function relationShows(rows: (typeof relation.$inferSelect)[]) {
  const minis = await workOrderMinis([...new Set(rows.flatMap((r) => [r.parentId, r.childId]))]);
  const byId = new Map(minis.map((m) => [m.id, m]));
  return rows.map((r) => ({
    ...auditFields(r),
    relationType: enumName(RelationTypeInternal, r.relationType),
    parent: byId.get(r.parentId),
    child: byId.get(r.childId),
  }));
}

export async function commentShows(rows: (typeof comment.$inferSelect)[]) {
  if (!rows.length) return [];
  const [users, links] = await Promise.all([
    userMinisById(rows.map((r) => r.userId)),
    db
      .select({ commentId: commentFiles.commentId, file })
      .from(commentFiles)
      .innerJoin(file, eq(file.id, commentFiles.filesId))
      .where(inArray(commentFiles.commentId, rows.map((r) => r.id!)))
      .orderBy(asc(file.id)),
  ]);
  return rows.map((r) => ({
    ...auditFields({ ...r, id: r.id! }),
    sourceOperationId: r.sourceOperationId,
    // A missing `user` may also be a supervising company's person, whom a child company cannot see.
    user: (r.userId && users.get(r.userId)) || null,
    authorDeleted: r.userId === null,
    content: r.content,
    files: links.filter((l) => l.commentId === r.id).map((l) => fileShow(l.file)),
    system: false,
  }));
}
