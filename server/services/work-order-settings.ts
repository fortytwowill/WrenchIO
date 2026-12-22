/** Lookups that hang off a company's settings: the three category lists and checklists. */
import { and, eq } from "drizzle-orm";
import { costCategory, db, timeCategory, workOrderCategory } from "../db/index.ts";
import { actor } from "../lib/context.ts";
import { badRequest } from "../lib/errors.ts";

export type CategoryTable = typeof workOrderCategory | typeof timeCategory | typeof costCategory;

/** Categories carry no company id, so `assertRefs` cannot check them. */
export async function assertCompanyCategory(
  table: CategoryTable,
  field: string,
  ref: { id: number } | null | undefined,
): Promise<void> {
  if (!ref) return;
  const [found] = await db
    .select({ id: table.id })
    .from(table)
    .where(and(eq(table.id, ref.id), eq(table.companySettingsId, actor().companySettings.id)));
  if (!found) throw badRequest("errors.invalidReference", { field });
}
