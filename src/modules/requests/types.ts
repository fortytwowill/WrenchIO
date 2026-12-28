import type { PortalFieldType, Priority } from "../../../server/lib/enums";
import type { CustomFieldValueShow } from "../../components/CustomFields";
import type { UploadedFile } from "../../components/Files";

type Mini = { id: number; name: string };

export type Request = {
  id: number;
  customId: string;
  title: string;
  description: string;
  priority: Priority;
  /** A calendar day. */
  dueDate: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: number | null;
  asset: Mini | null;
  location: Mini | null;
  primaryUser: { id: number; firstName: string; lastName: string } | null;
  team: Mini | null;
  category: Mini | null;
  image: UploadedFile | null;
  files: UploadedFile[];
  contact: string | null;
  cancelled: boolean;
  cancellationReason: string | null;
  requestPortal: { id: number; title: string } | null;
  workOrder: { id: number; title: string } | null;
  customFieldValues?: CustomFieldValueShow[];
};

type PortalField = { type: PortalFieldType; location: Mini | null; asset: Mini | null; required: boolean };

export type RequestPortal = {
  id: number;
  title: string;
  welcomeMessage: string;
  uuid: string;
  createdAt: string;
  fields: PortalField[];
};

/** What anyone with the link sees. */
export type PublicRequestPortal = {
  title: string;
  welcomeMessage: string;
  companyName: string;
  companyLogo: string;
  fields: PortalField[];
};
