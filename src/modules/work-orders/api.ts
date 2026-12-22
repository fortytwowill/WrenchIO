// Work order shapes from the API (WorkOrderShowDTO), the form model, and error texts.
import dayjs from "dayjs";
import { ApiError } from "../../api/client";
import { useGet } from "../../api/hooks";
import { ref, refs } from "../../components/EntitySelect";
import { toCustomFieldInputs, type CustomFieldValueInput, type CustomFieldValueShow } from "../../components/CustomFields";

export const STATUSES = ["OPEN", "IN_PROGRESS", "ON_HOLD", "COMPLETE"] as const;
export type Status = (typeof STATUSES)[number];
export const PRIORITIES = ["NONE", "LOW", "MEDIUM", "HIGH"] as const;
export type Priority = (typeof PRIORITIES)[number];

type Mini = { id: number; name?: string; title?: string; companyName?: string; firstName?: string; lastName?: string };
export type FileRef = { id: number; name: string; url: string };

export type WorkOrder = {
  id: number;
  customId: string | null;
  title: string;
  description: string | null;
  priority: Priority;
  status: Status;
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
  files: FileRef[];
  image: FileRef | null;
  parentRequest: { createdBy: number | null } | null;
  customFieldValues?: CustomFieldValueShow[];
};

/** Primary user, assignee or team member: the people the server lets edit the work order besides its creator. */
export const isOnWorkOrder = (w: WorkOrder, me: number | undefined) =>
  me !== undefined &&
  (w.primaryUser?.id === me || w.assignedTo.some((u) => u.id === me) || !!w.team?.userIds.includes(me));

export const labelOf = (m?: Mini | null) =>
  m ? (m.name ?? m.title ?? m.companyName ?? [m.firstName, m.lastName].filter(Boolean).join(" ")) : "";

export const useWorkOrder = (id: number) => useGet<WorkOrder>(`work-orders/${id}`);

/** Form state. Relations are ids; `customers` and attachments are kept so a full PATCH does not clear them. */
export type WOForm = {
  title: string;
  description: string;
  priority: Priority;
  dueDate: string | null;
  estimatedStartDate: string | null;
  estimatedDuration: number;
  requiredSignature: boolean;
  archived: boolean;
  asset: number | null;
  location: number | null;
  team: number | null;
  primaryUser: number | null;
  assignedTo: number[];
  category: number | null;
  customers: number[];
  files: FileRef[];
  image: FileRef | null;
  customFields: CustomFieldValueInput[];
};

export type Prefill = { asset?: number | null; location?: number | null; dueDate?: string | null };

export const blankForm = (prefill?: Prefill): WOForm => ({
  title: "",
  description: "",
  priority: "NONE",
  dueDate: prefill?.dueDate ?? null,
  estimatedStartDate: null,
  estimatedDuration: 0,
  requiredSignature: false,
  archived: false,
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
  archived: wo.archived,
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

/** Body for POST /work-orders and PATCH /work-orders/{id}. The server maps every field, so send all of them. */
export type WOBody = {
  title: string;
  description: string | null;
  priority: Priority;
  dueDate: string | null;
  estimatedStartDate: string | null;
  estimatedDuration: number;
  requiredSignature: boolean;
  archived: boolean;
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
  archived: f.archived,
  asset: ref(f.asset),
  location: ref(f.location),
  team: ref(f.team),
  primaryUser: ref(f.primaryUser),
  assignedTo: refs(f.assignedTo),
  category: ref(f.category),
  customers: refs(f.customers),
  files: f.files.map((x) => ({ id: x.id })),
  image: f.image ? { id: f.image.id } : null,
  customFields: f.customFields,
});

/** Form dates travel as ISO strings; the picker gives "YYYY-MM-DD HH:mm:ss" (dayjs parses it on every browser). */
export const toIso = (v: string | null) => (v ? dayjs(v).toISOString() : null);

const CODES: Record<string, true> = {
  REQUIRED_FEEDBACK: true,
  REQUIRED_SIGNATURE: true,
  SIGNATURE_CAPTURE_REQUIRED: true,
  INVALID_SIGNATURE: true,
  STATUS_REVISION_CONFLICT: true,
  STATUS_TIMER_RUNS_CHANGED: true,
  STATUS_TIMER_RUNS_REQUIRED: true,
  ALREADY_COMPLETED: true,
  ACCESS_REVOKED: true,
  required_files_on_completion: true,
  required_tasks_on_completion: true,
  required_labor_on_completion: true,
  required_part_on_completion: true,
  required_cost_on_completion: true,
};

/** Server refusals arrive as codes or plain sentences; codes are translated, sentences (licence limits) shown as-is. */
export function explain(e: unknown, t: (key: string) => string): string {
  if (!(e instanceof ApiError)) return t("common:state.error");
  if (CODES[e.message]) return t(`errors.${e.message}`);
  return e.message || t("common:state.error");
}
