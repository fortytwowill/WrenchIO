import type { CustomFieldValueInput } from "../../components/CustomFields";
import { ref, refs } from "../../lib/refs";
import type { UploadedFile } from "../../components/Files";
import type { Priority } from "../../../server/lib/enums";
import type { Request } from "./types";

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

export const statusKey = (r: Request) => (r.cancelled ? "REJECTED" : r.workOrder ? "APPROVED" : "PENDING");
