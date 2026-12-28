/** Request bodies of the work order endpoints. */
import { z } from "zod";
import { AssetStatus, Priority, StatusStatus } from "../lib/enums.ts";
import { zRef } from "../lib/inputs.ts";
import { baseShape } from "./planning-base.ts";
import { taskBaseInput } from "./tasks.ts";

export const workOrderPost = z.object({
  ...baseShape,
  priority: z.enum(Priority).nullish(),
  status: z.enum(StatusStatus).nullish(),
  feedback: z.string().nullish(),
  assetStatus: z.enum(AssetStatus).nullish(),
  parentPreventiveMaintenance: zRef,
  /** Saved with the work order, so a copy never misses its checklist. */
  tasks: z.array(taskBaseInput).nullish(),
});
export type WorkOrderPost = z.infer<typeof workOrderPost>;

export const workOrderPatch = z.object({
  ...baseShape,
  archived: z
    .boolean()
    .nullish()
    .transform((v) => v ?? false),
  /** The image and files the editor started from; the edit is refused when they changed since. */
  attachmentsBase: z
    .object({ imageId: z.number().int().nullish(), fileIds: z.array(z.number().int()).nullish() })
    .nullish(),
});
export type WorkOrderPatch = Partial<z.infer<typeof workOrderPatch>>;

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
