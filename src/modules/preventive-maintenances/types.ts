import type { Priority, RecurrenceBasedOn, RecurrenceType } from "../../../server/lib/enums";
import type { CustomFieldValueShow } from "../../components/CustomFields";
import type { UploadedFile } from "../../components/Files";

type Mini = { id: number; name: string };
type Person = { id: number; firstName: string; lastName: string };

export type PreventiveMaintenance = {
  id: number;
  customId: string;
  name: string;
  title: string;
  description: string;
  priority: Priority;
  asset: Mini | null;
  location: Mini | null;
  primaryUser: Person | null;
  assignedTo: Person[];
  team: Mini | null;
  category: Mini | null;
  estimatedDuration: number;
  requiredSignature: boolean;
  image: UploadedFile | null;
  files: UploadedFile[];
  createdBy: number | null;
  /** An instant; the schedule's start and end are calendar days. */
  nextWorkOrderDate: string | null;
  schedule: {
    id: number;
    disabled: boolean;
    startsOn: string;
    endsOn: string | null;
    frequency: number;
    dueDateDelay: number | null;
    recurrenceBasedOn: RecurrenceBasedOn;
    recurrenceType: RecurrenceType;
    daysOfWeek: number[];
  };
  customFieldValues?: CustomFieldValueShow[];
};
