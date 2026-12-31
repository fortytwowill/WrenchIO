// Work order shapes from the API and the form model.
import dayjs from "dayjs";
import { useGet } from "../../api/hooks";
import { ref, refs } from "../../lib/refs";
import { toCustomFieldInputs, type CustomFieldValueInput, type CustomFieldValueShow } from "../../components/CustomFields";
import type { UploadedFile } from "../../components/Files";
import type { Named } from "../../lib/format";
import type { Priority, StatusStatus } from "../../../server/lib/enums";

type Mini = Named & { id: number };

export type WorkOrder = {
  id: number;
  customId: string | null;
  title: string;
  description: string | null;
  priority: Priority;
  status: StatusStatus;
  dueDate: string | null;
  estimatedStartDate: string | null;
  estimatedDuration: number;
  requiredSignature: boolean;
  archived: boolean;
  createdBy: number | null;
  createdAt: string;
  completedBy: Mini | null;
  completedOn: string | null;
  signature: string | null;
  feedback: string | null;
  category: Mini | null;
  location: Mini | null;
  team: (Mini & { userIds: number[] }) | null;
  primaryUser: Mini | null;
  asset: Mini | null;
  assignedTo: Mini[];
  customers: Mini[];
  files: UploadedFile[];
  image: UploadedFile | null;
  parentRequest: { createdBy: number | null } | null;
  customFieldValues?: CustomFieldValueShow[];
};

/** Primary user, assignee or team member: the people the server lets edit the work order besides its creator. */
export const isOnWorkOrder = (w: WorkOrder, me: number | undefined) =>
  me !== undefined &&
  (w.primaryUser?.id === me || w.assignedTo.some((u) => u.id === me) || !!w.team?.userIds.includes(me));

export const useWorkOrder = (id: number) => useGet<WorkOrder>(`work-orders/${id}`);

/** Form state. Relations are ids. */
export type WOForm = {
  title: string;
  description: string;
  priority: Priority;
  dueDate: string | null;
  estimatedStartDate: string | null;
  estimatedDuration: number;
  requiredSignature: boolean;
  asset: number | null;
  location: number | null;
  team: number | null;
  primaryUser: number | null;
  assignedTo: number[];
  category: number | null;
  customers: number[];
  files: UploadedFile[];
  image: UploadedFile | null;
  customFields: CustomFieldValueInput[];
};

export type Prefill = Partial<Pick<WOForm, "title" | "description" | "priority" | "dueDate">> & {
  asset?: number | null;
  location?: number | null;
};

export const blankForm = (prefill?: Prefill): WOForm => ({
  title: prefill?.title ?? "",
  description: prefill?.description ?? "",
  priority: prefill?.priority ?? "NONE",
  dueDate: prefill?.dueDate ?? null,
  estimatedStartDate: null,
  estimatedDuration: 0,
  requiredSignature: false,
  asset: prefill?.asset ?? null,
  location: prefill?.location ?? null,
  team: null,
  primaryUser: null,
  assignedTo: [],
  category: null,
  customers: [],
  files: [],
  image: null,
  customFields: [],
});

export const formFrom = (wo: WorkOrder): WOForm => ({
  title: wo.title,
  description: wo.description ?? "",
  priority: wo.priority,
  dueDate: wo.dueDate,
  estimatedStartDate: wo.estimatedStartDate,
  estimatedDuration: wo.estimatedDuration,
  requiredSignature: wo.requiredSignature,
  asset: wo.asset?.id ?? null,
  location: wo.location?.id ?? null,
  team: wo.team?.id ?? null,
  primaryUser: wo.primaryUser?.id ?? null,
  assignedTo: wo.assignedTo.map((u) => u.id),
  category: wo.category?.id ?? null,
  customers: wo.customers.map((c) => c.id),
  files: wo.files,
  image: wo.image,
  customFields: toCustomFieldInputs(wo.customFieldValues),
});

/** Body for POST /work-orders and PATCH /work-orders/{id}: every field of the form. */
export type WOBody = {
  title: string;
  description: string | null;
  priority: Priority;
  dueDate: string | null;
  estimatedStartDate: string | null;
  estimatedDuration: number;
  requiredSignature: boolean;
  asset: { id: number } | null;
  location: { id: number } | null;
  team: { id: number } | null;
  primaryUser: { id: number } | null;
  assignedTo: { id: number }[];
  category: { id: number } | null;
  customers: { id: number }[];
  files: { id: number }[];
  image: { id: number } | null;
  customFields: CustomFieldValueInput[];
};

export const formBody = (f: WOForm): WOBody => ({
  title: f.title,
  description: f.description || null,
  priority: f.priority,
  dueDate: f.dueDate,
  estimatedStartDate: f.estimatedStartDate,
  estimatedDuration: f.estimatedDuration,
  requiredSignature: f.requiredSignature,
  asset: ref(f.asset),
  location: ref(f.location),
  team: ref(f.team),
  primaryUser: ref(f.primaryUser),
  assignedTo: refs(f.assignedTo),
  category: ref(f.category),
  customers: refs(f.customers),
  files: refs(f.files.map((x) => x.id)),
  image: ref(f.image?.id),
  customFields: f.customFields,
});

/** Form dates travel as ISO strings; the picker gives "YYYY-MM-DD HH:mm:ss" (dayjs parses it on every browser). */
export const toIso = (v: string | null) => (v ? dayjs(v).toISOString() : null);
