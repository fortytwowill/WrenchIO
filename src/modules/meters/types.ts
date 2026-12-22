// Response shapes of GET /meters/{id}, GET /meters/search and GET /readings/meter/{id}.
import type { CustomFieldValueShow } from "../../components/CustomFields";

type Mini = { id: number; name: string };

export interface MeterShowDTO {
  id: number;
  name: string;
  unit: string;
  updateFrequency: number;
  meterCategory: Mini | null;
  image: { id: number; name: string; url: string } | null;
  users: { id: number; firstName: string; lastName: string }[];
  location: (Mini & { customId?: string }) | null;
  asset: (Mini & { customId?: string }) | null;
  customFieldValues: CustomFieldValueShow[];
  lastReading: string | null;
  nextReading: string | null;
  createdBy?: number | null;
}

export interface ReadingRow {
  id: number;
  value: number;
  createdAt: string;
  createdBy?: number | null;
}

/** GET /work-order-meter-triggers/meter/{id} */
export interface TriggerShowDTO {
  id: number;
  name: string;
  triggerCondition: "LESS_THAN" | "MORE_THAN";
  value: number;
  waitBefore: number;
  recurrent: boolean;
  title: string;
  description: string | null;
  priority: "NONE" | "LOW" | "MEDIUM" | "HIGH";
  estimatedDuration: number;
  estimatedStartDate: string | null;
  dueDate: string | null;
  requiredSignature: boolean;
  category: Mini | null;
  location: Mini | null;
  asset: Mini | null;
  team: Mini | null;
  primaryUser: { id: number } | null;
  assignedTo: { id: number }[];
  customers: Mini[];
  files: { id: number; name: string; url: string }[];
  image: { id: number } | null;
  customFieldValues: CustomFieldValueShow[];
}
