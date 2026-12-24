/** Request bodies of the work order endpoints and the checks on every id they point at. */
import { z } from "zod";
import {
  asset,
  customer,
  file,
  location,
  ownUser,
  preventiveMaintenance,
  team,
  workOrderCategory,
} from "../db/index.ts";
import { AssetStatus, Priority, StatusStatus } from "../lib/enums.ts";
import { HttpError } from "../lib/errors.ts";
import { assertAttachable, assertPickable, assertRefs } from "../lib/tenant.ts";
import { assertCompanyCategory } from "./work-order-settings.ts";

export const idRef = z.object({ id: z.number().int() });
const date = z.coerce.date().nullish();
const duration = z
  .number()
  .nullish()
  .transform((value) => {
    if ((value ?? 0) < 0) throw new HttpError(406, "workOrders.negativeDuration");
    return value ?? 0;
  });
const customFields = z.array(z.object({ id: z.number().int(), value: z.string().nullish() })).nullish();

/** Fields of Java's `WorkOrderBase`, shared by create and patch. */
const base = {
  description: z.string().max(10_000).nullish(),
  estimatedDuration: duration,
  estimatedStartDate: date,
  dueDate: date,
  requiredSignature: z.boolean().nullish(),
  image: idRef.nullish(),
  category: idRef.nullish(),
  location: idRef.nullish(),
  team: idRef.nullish(),
  primaryUser: idRef.nullish(),
  asset: idRef.nullish(),
  assignedTo: z.array(idRef).nullish(),
  customers: z.array(idRef).nullish(),
  files: z.array(idRef).nullish(),
  customFields,
};

export const postBody = z.object({
  ...base,
  title: z.string().min(1),
  priority: z.enum(Priority).nullish(),
  status: z.enum(StatusStatus).nullish(),
  feedback: z.string().nullish(),
  assetStatus: z.enum(AssetStatus).nullish(),
  parentPreventiveMaintenance: idRef.nullish(),
});
export type WorkOrderPost = z.infer<typeof postBody>;

/** Java overwrites every field with the DTO's value, so an omitted field is cleared. */
export const patchBody = z.object({
  ...base,
  title: z.string().nullish(),
  priority: z.enum(Priority).nullable().default("NONE"),
  archived: z.boolean().nullish(),
  attachmentsBase: z
    .object({ imageId: z.number().int().nullish(), fileIds: z.array(z.number().int()).nullish() })
    .nullish(),
});
export type WorkOrderPatch = z.infer<typeof patchBody>;

export const changeStatusBody = z.object({
  baseRevision: z.number().int().nullish(),
  activeTimerRuns: z
    .array(z.object({ laborId: z.number().int().nullish(), timerRunId: z.string().nullish() }).nullable())
    .nullish(),
  status: z.enum(StatusStatus).nullish(),
  signature: z.string().nullish(),
  feedback: z.string().nullish(),
});
export type StatusChange = z.infer<typeof changeStatusBody>;

/** Every referenced record must belong to the actor's company. Files are checked by the caller. */
export async function assertWorkOrderRefs(input: WorkOrderPost | WorkOrderPatch, currentCustomers: number[] = []): Promise<void> {
  await assertPickable(customer, input.customers ?? [], currentCustomers);
  await Promise.all([
    assertRefs(asset, "asset", input.asset),
    assertRefs(location, "location", input.location),
    assertRefs(team, "team", input.team),
    assertRefs(ownUser, "primaryUser", input.primaryUser),
    assertRefs(ownUser, "assignedTo", input.assignedTo ?? []),
    assertRefs(customer, "customers", input.customers ?? []),
    assertCompanyCategory(workOrderCategory, "category", input.category),
  ]);
}

export async function assertPostRefs(input: WorkOrderPost): Promise<void> {
  await Promise.all([
    assertWorkOrderRefs(input),
    assertRefs(file, "image", input.image),
    assertRefs(file, "files", input.files ?? []),
    assertRefs(preventiveMaintenance, "parentPreventiveMaintenance", input.parentPreventiveMaintenance),
  ]);
  await assertAttachable([input.image, ...(input.files ?? [])]);
}
