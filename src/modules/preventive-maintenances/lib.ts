import { api } from "../../api/client";
import { toCustomFieldInputs, type CustomFieldValueInput, type CustomFieldValueShow } from "../../components/CustomFields";
import { taskBodies, type TaskDraft } from "../work-orders/TaskEditor";
import { useWrite } from "../../api/hooks";
import { ref, refs } from "../../components/EntitySelect";
import type { UploadedFile } from "../../components/Files";
import { dateInput } from "../requests/lib";
import type PreventiveMaintenance from "../../models/owns/preventiveMaintenance";
import type Schedule from "../../models/owns/schedule";
import type { Priority } from "../../models/owns/workOrder";

export const RECURRENCE_TYPES: Schedule["recurrenceType"][] = ["DAILY", "WEEKLY", "MONTHLY", "YEARLY"];
export const BASED_ON: Schedule["recurrenceBasedOn"][] = ["SCHEDULED_DATE", "COMPLETED_DATE"];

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
  recurrenceBasedOn: Schedule["recurrenceBasedOn"];
  recurrenceType: Schedule["recurrenceType"];
  frequency: number;
  dueDateDelay: number | null;
  startsOn: string;
  endsOn: string;
  daysOfWeek: number[];
  customFields: CustomFieldValueInput[];
};

export type PMRecord = PreventiveMaintenance & { customFieldValues?: CustomFieldValueShow[] };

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
  startsOn: dateInput(new Date().toISOString()),
  endsOn: "",
  daysOfWeek: [],
  customFields: [],
});

export const pmToValues = (pm: PMRecord): PMValues => ({
  name: pm.name,
  title: pm.title,
  description: pm.description,
  priority: pm.priority,
  asset: pm.asset?.id ?? null,
  location: pm.location?.id ?? null,
  primaryUser: pm.primaryUser?.id ?? null,
  assignedTo: (pm.assignedTo ?? []).map((u) => u.id),
  team: pm.team?.id ?? null,
  category: pm.category?.id ?? null,
  estimatedDuration: pm.estimatedDuration,
  requiredSignature: pm.requiredSignature,
  files: pm.files ?? [],
  image: pm.image ? [pm.image] : [],
  recurrenceBasedOn: pm.schedule.recurrenceBasedOn,
  recurrenceType: pm.schedule.recurrenceType,
  frequency: pm.schedule.frequency,
  dueDateDelay: pm.schedule.dueDateDelay ?? null,
  startsOn: dateInput(pm.schedule.startsOn),
  endsOn: dateInput(pm.schedule.endsOn),
  daysOfWeek: pm.schedule.daysOfWeek ?? [],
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

const scheduleFields = (v: PMValues) => ({
  frequency: v.frequency,
  startsOn: v.startsOn || null,
  endsOn: v.endsOn || null,
  dueDateDelay: v.dueDateDelay,
  recurrenceType: v.recurrenceType,
  recurrenceBasedOn: v.recurrenceBasedOn,
  daysOfWeek: usesDays(v) ? v.daysOfWeek : [],
});

/**
 * Edit sends the whole work order template, so the fields the form does not
 * show are carried over from the record instead of being nulled.
 */
const carriedFields = (pm: PreventiveMaintenance) => ({
  dueDate: pm.dueDate,
  estimatedStartDate: pm.estimatedStartDate,
  customers: refs((pm.customers ?? []).map((c) => c.id)),
});

export function usePMSave() {
  return useWrite(
    async ({
      pm,
      values,
      tasks,
    }: {
      pm?: PreventiveMaintenance;
      values: PMValues;
      /** Checklist for a new record; existing ones are edited separately. */
      tasks?: TaskDraft[];
    }): Promise<PreventiveMaintenance | null> => {
      if (!pm) {
        const created = await api.post<PreventiveMaintenance>("preventive-maintenances", {
          name: values.name.trim(),
          ...workOrderFields(values),
          ...scheduleFields(values),
        });
        if (tasks?.length) await api.patch(`tasks/preventive-maintenance/${created.id}`, taskBodies(tasks));
        return created;
      }
      await api.patch(`preventive-maintenances/${pm.id}`, {
        ...carriedFields(pm),
        name: values.name.trim(),
        ...workOrderFields(values),
      });
      // Saving the PM re-enables it; the schedule update reschedules its work orders.
      await api.patch(`schedules/${pm.schedule.id}`, scheduleFields(values));
      return null;
    },
    "preventive-maintenances",
    "tasks",
  );
}
