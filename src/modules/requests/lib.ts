import type { CustomFieldValueInput, CustomFieldValueShow } from "../../components/CustomFields";
import { ref, refs } from "../../components/EntitySelect";
import type { UploadedFile } from "../../components/Files";
import type Request from "../../models/owns/request";
import type { Priority } from "../../models/owns/workOrder";
import { assetStatuses } from "../../models/owns/asset";

export const PRIORITIES: Priority[] = ["NONE", "LOW", "MEDIUM", "HIGH"];
export const ASSET_STATUSES = assetStatuses.map((s) => s.status);

// The server stores dates at UTC midnight, so the UTC calendar day is the stored day.
export const dateInput = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : "");

export type RequestFormValues = {
  title: string;
  description: string;
  priority: Priority;
  asset: number | null;
  location: number | null;
  primaryUser: number | null;
  team: number | null;
  category: number | null;
  dueDate: string;
  files: UploadedFile[];
  image: UploadedFile[];
  customFields: CustomFieldValueInput[];
};

export type RequestRecord = Request & { customFieldValues?: CustomFieldValueShow[] };

export const toRequestBody = (v: RequestFormValues) => ({
  title: v.title.trim(),
  description: v.description,
  priority: v.priority,
  dueDate: v.dueDate || null,
  asset: ref(v.asset),
  location: ref(v.location),
  primaryUser: ref(v.primaryUser),
  team: ref(v.team),
  category: ref(v.category),
  files: refs(v.files.map((f) => f.id)),
  image: ref(v.image.at(-1)?.id),
  customFields: v.customFields,
});

/**
 * PATCH replaces every field it receives, and mapstruct writes nulls for
 * omitted ones. Fields the form does not show are sent back unchanged.
 */
export const carryRequestFields = (r: Request) => ({
  estimatedDuration: r.estimatedDuration,
  estimatedStartDate: r.estimatedStartDate,
  requiredSignature: r.requiredSignature,
  customers: refs((r.customers ?? []).map((c) => c.id)),
  assignedTo: refs((r.assignedTo ?? []).map((u) => u.id)),
  audioDescription: r.audioDescription ? { id: r.audioDescription.id } : null,
  cancelled: false,
});

export const statusKey = (r: Request) => (r.cancelled ? "REJECTED" : r.workOrder ? "APPROVED" : "PENDING");
