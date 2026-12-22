/** What preventive maintenances and requests share: Java `WorkOrderBase`. */
import { and, eq, inArray } from "drizzle-orm";
import { asset, customer, db, file, location, ownUser, team, tTeamUserAssociations, type Tx, workOrderCategory } from "../db/index.ts";
import { z } from "zod";
import { actor } from "../lib/context.ts";
import { Priority } from "../lib/enums.ts";
import { badRequest } from "../lib/errors.ts";
import { assertPickable, assertRefs, refId } from "../lib/tenant.ts";
import { cleanText } from "./sanitize.ts";

export const ref = z.object({ id: z.number().int() }).nullish();
export const refs = z.array(z.object({ id: z.number().int() })).nullish();
export const date = z.union([z.iso.datetime({ offset: true }), z.iso.date(), z.number()]).pipe(z.coerce.date()).nullish();

export const baseShape = {
  dueDate: date,
  priority: z.enum(Priority).nullable().default("NONE"),
  estimatedDuration: z.number().min(0).nullish(),
  estimatedStartDate: date,
  description: z.string().max(10_000).nullish(),
  title: z.string().max(255).refine((t) => t.trim() !== ""),
  requiredSignature: z.boolean().nullish(),
  image: ref,
  category: ref,
  location: ref,
  team: ref,
  primaryUser: ref,
  assignedTo: refs,
  customers: refs,
  files: refs,
  asset: ref,
  customFields: z.array(z.object({ id: z.number().int(), value: z.string().nullish() })).nullish(),
};
const baseSchema = z.object(baseShape);
export type BaseInput = z.infer<typeof baseSchema>;

/** Every record the body points at must belong to the actor's company. */
export async function assertBaseRefs(input: Partial<BaseInput>, currentCustomers: number[] = [], tx: Tx | typeof db = db): Promise<void> {
  await assertRefs(file, "image", input.image, tx);
  await assertRefs(file, "files", input.files ?? [], tx);
  await assertRefs(location, "location", input.location, tx);
  await assertRefs(team, "team", input.team, tx);
  await assertRefs(ownUser, "primaryUser", input.primaryUser, tx);
  await assertRefs(ownUser, "assignedTo", input.assignedTo ?? [], tx);
  await assertRefs(customer, "customers", input.customers ?? [], tx);
  await assertPickable(customer, input.customers ?? [], currentCustomers, tx);
  await assertRefs(asset, "asset", input.asset, tx);
  const categoryId = refId(input.category);
  if (categoryId !== null) {
    // Categories belong to the company settings, not to the company.
    const [found] = await tx
      .select({ id: workOrderCategory.id })
      .from(workOrderCategory)
      .where(and(eq(workOrderCategory.id, categoryId), eq(workOrderCategory.companySettingsId, actor().companySettings.id)));
    if (!found) throw badRequest("errors.invalidReference", { field: "category" });
  }
}

/** Columns written by create and PATCH; PATCH overwrites every one, as the Java mappers did. */
export const baseColumns = (input: BaseInput) => ({
  dueDate: input.dueDate ?? null,
  priority: input.priority ? Priority.indexOf(input.priority) : null,
  estimatedDuration: input.estimatedDuration ?? 0,
  estimatedStartDate: input.estimatedStartDate ?? null,
  description: cleanText(input.description ?? null),
  title: cleanText(input.title),
  requiredSignature: input.requiredSignature ?? false,
  imageId: refId(input.image),
  categoryId: refId(input.category),
  locationId: refId(input.location),
  teamId: refId(input.team),
  primaryUserId: refId(input.primaryUser),
  assetId: refId(input.asset),
});

export const idsOf = (list: { id: number }[] | null | undefined) => [...new Set((list ?? []).map((r) => r.id))];

/** Ids of the people who work on a record: primary user, team members and assignees. */
export async function workers(row: { primaryUserId: number | null; teamId: number | null }, assignedTo: number[], tx: Tx | typeof db = db): Promise<number[]> {
  const members = row.teamId
    ? await tx.select({ id: tTeamUserAssociations.idUser }).from(tTeamUserAssociations).where(inArray(tTeamUserAssociations.idTeam, [row.teamId]))
    : [];
  return [...new Set([...(row.primaryUserId ? [row.primaryUserId] : []), ...members.map((m) => m.id), ...assignedTo])];
}
