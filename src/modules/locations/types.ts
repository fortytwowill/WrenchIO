// Response shape of GET /locations/{id} (LocationShowDTO).
import type { CustomFieldValueShow } from "../../components/CustomFields";

type Mini = { id: number; name: string };

export interface LocationShowDTO {
  id: number;
  name: string;
  address: string | null;
  customId: string;
  longitude: number | null;
  latitude: number | null;
  parentLocation: (Mini & { customId?: string }) | null;
  workers: { id: number; firstName: string; lastName: string }[];
  teams: Mini[];
  vendors: { id: number; companyName: string }[];
  customers: Mini[];
  image: { id: number; name: string; url: string } | null;
  files: { id: number; name: string; url: string }[];
  customFieldValues: CustomFieldValueShow[];
  hasChildren?: boolean;
  createdBy?: number | null;
}
