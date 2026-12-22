// Response shape of GET /assets/{id} and POST /assets/search (AssetShowDTO).
import type { CustomFieldValueShow } from "../../components/CustomFields";
import type { AssetStatus } from "../../models/owns/asset";

type Mini = { id: number; name: string };

export interface AssetShowDTO {
  id: number;
  name: string;
  description: string | null;
  customId: string;
  archived: boolean;
  area: string | null;
  barCode: string | null;
  nfcId: string | null;
  model: string | null;
  manufacturer: string | null;
  serialNumber: string | null;
  power: string | null;
  additionalInfos: string | null;
  acquisitionCost: number | null;
  inServiceDate: string | null;
  warrantyExpirationDate: string | null;
  status: AssetStatus;
  hasChildren?: boolean;
  location: (Mini & { address?: string; customId?: string; parentId?: number | null }) | null;
  parentAsset: (Mini & { customId?: string; parentId?: number | null; locationId?: number | null }) | null;
  category: Mini | null;
  primaryUser: { id: number; firstName: string; lastName: string } | null;
  teams: Mini[];
  vendors: Mini[];
  customers: Mini[];
  assignedTo: { id: number; firstName: string; lastName: string }[];
  parts: Mini[];
  deprecation: { id: number } | null;
  image: { id: number; name: string; url: string } | null;
  files: { id: number; name: string; url: string }[];
  customFieldValues: CustomFieldValueShow[];
  createdBy?: number | null;
}
