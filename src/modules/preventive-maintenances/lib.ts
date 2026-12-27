import { api } from "../../api/client";
import { toCustomFieldInputs, type CustomFieldValueInput } from "../../components/CustomFields";
import { taskBodies, type TaskDraft } from "../../components/TaskEditor";
import { useWrite } from "../../api/hooks";
import { ref, refs } from "../../lib/refs";
import type { UploadedFile } from "../../components/Files";
import type { Priority, RecurrenceBasedOn, RecurrenceType } from "../../../server/lib/enums";
import { dayInput, today } from "../../lib/dates";
import type { PreventiveMaintenance } from "./types";

export type PMValues = {
  name: string;
  title: string;
  description: string;
  priority: Priority;
  asset: number | null;
  location: number | null;
  primaryUser: number | null;
  assignedTo: number[];
  team: number | null;
  category: number | null;
  estimatedDuration: number;
  requiredSignature: boolean;
  files: UploadedFile[];
  image: UploadedFile[];
  recurrenceBasedOn: RecurrenceBasedOn;
  recurrenceType: RecurrenceType;
  frequency: number;
  dueDateDelay: number | null;
  startsOn: string;
  endsOn: string;
  daysOfWeek: number[];
  customFields: CustomFieldValueInput[];
};

export const emptyPMValues = (): PMValues => ({
  name: "",
  title: "",
  description: "",
  priority: "NONE",
  asset: null,
  location: null,
  primaryUser: null,
  assignedTo: [],
  team: null,
  category: null,
  estimatedDuration: 0,
  requiredSignature: false,
  files: [],
  image: [],
  recurrenceBasedOn: "SCHEDULED_DATE",
  recurrenceType: "MONTHLY",
  frequency: 1,
  dueDateDelay: null,
  startsOn: today(),
  endsOn: "",
  daysOfWeek: [],
  customFields: [],
});

export const pmToValues = (pm: PreventiveMaintenance): PMValues => ({
  name: pm.name,
  title: pm.title,
  description: pm.description,
  priority: pm.priority,
  asset: pm.asset?.id ?? null,
  location: pm.location?.id ?? null,
  primaryUser: pm.primaryUser?.id ?? null,
  assignedTo: pm.assignedTo.map((u) => u.id),
  team: pm.team?.id ?? null,
  category: pm.category?.id ?? null,
  estimatedDuration: pm.estimatedDuration,
  requiredSignature: pm.requiredSignature,
  files: pm.files,
  image: pm.image ? [pm.image] : [],
  recurrenceBasedOn: pm.schedule.recurrenceBasedOn,
  recurrenceType: pm.schedule.recurrenceType,
  frequency: pm.schedule.frequency,
  dueDateDelay: pm.schedule.dueDateDelay,
  startsOn: dayInput(pm.schedule.startsOn),
  endsOn: dayInput(pm.schedule.endsOn),
  daysOfWeek: pm.schedule.daysOfWeek,
  customFields: toCustomFieldInputs(pm.customFieldValues),
});

/** Weekday names; the API numbers days from 0 = Monday. */
export const weekdayName = (lang: string, index: number) =>
  new Intl.DateTimeFormat(lang, { weekday: "long" }).format(new Date(2024, 0, 1 + index));

const usesDays = (v: PMValues) => v.recurrenceType === "WEEKLY" && v.recurrenceBasedOn === "SCHEDULED_DATE";

const workOrderFields = (v: PMValues) => ({
  title: v.title.trim(),
  description: v.description,
  priority: v.priority,
  asset: ref(v.asset),
  location: ref(v.location),
  primaryUser: ref(v.primaryUser),
  assignedTo: refs(v.assignedTo),
  team: ref(v.team),
  category: ref(v.category),
  estimatedDuration: v.estimatedDuration,
  requiredSignature: v.requiredSignature,
  files: refs(v.files.map((f) => f.id)),
  image: ref(v.image.at(-1)?.id),
  customFields: v.customFields,
});

export const scheduleFields = (v: PMValues) => ({
  frequency: v.frequency,
  startsOn: v.startsOn || null,
  endsOn: v.endsOn || null,
  dueDateDelay: v.dueDateDelay,
  recurrenceType: v.recurrenceType,
  recurrenceBasedOn: v.recurrenceBasedOn,
  daysOfWeek: usesDays(v) ? v.daysOfWeek : [],
});

/** Creates (no `pm`) or edits a plan with its schedule, in one request. */
export function usePMSave() {
  return useWrite(
    ({
      pm,
      values,
      tasks,
    }: {
      pm?: PreventiveMaintenance;
      values: PMValues;
      /** Checklist for a new record; existing ones are edited separately. */
      tasks: TaskDraft[];
    }) => {
      const plan = { name: values.name.trim(), ...workOrderFields(values) };
      return pm
        ? api.patch<PreventiveMaintenance>(`preventive-maintenances/${pm.id}`, { ...plan, schedule: scheduleFields(values) })
        : api.post<PreventiveMaintenance>("preventive-maintenances", { ...plan, ...scheduleFields(values), tasks: taskBodies(tasks) });
    },
    "preventive-maintenances",
    "tasks",
  );
}
