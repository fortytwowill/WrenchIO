import type { CustomFieldValueShow } from "../../components/CustomFields";
import { formatNumber } from "../../lib/format";

export type Named = { id: number; name: string };
export type FileRef = { id: number; name: string; url: string };

export type PartRow = {
  id: number;
  name: string;
  description: string;
  cost: number;
  quantity: number;
  minQuantity: number;
  unit: string;
  barcode: string;
  area: string;
  additionalInfos: string;
  nonStock: boolean;
  category: Named | null;
  image: (FileRef & { thumbnailUrl: string | null }) | null;
  files: FileRef[];
  assignedTo: { id: number; firstName: string; lastName: string }[];
  teams: Named[];
  vendors: { id: number; companyName: string }[];
  customers: Named[];
  createdBy: number | null;
  customFieldValues?: CustomFieldValueShow[];
};

export type PartMini = { id: number; name: string; cost: number; unit: string; description: string };
export type SetRow = { id: number; name: string; parts: PartMini[]; createdBy: number | null };
export type AssetMini = { id: number; name: string };
export type WorkOrderRow = { id: number; title: string; completedOn: string | null; createdAt: string; quantity: number };

export const isLowStock = (p: Pick<PartRow, "quantity" | "minQuantity">) => p.quantity < p.minQuantity;
export const withUnit = (n: number, unit: string) => [formatNumber(n), unit].filter(Boolean).join(" ");
