// Response shape of GET /locations/{id} (LocationShowDTO).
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
  vendors: Mini[];
  customers: Mini[];
  image: { id: number; name: string; url: string } | null;
  hasChildren?: boolean;
  createdBy?: number | null;
}
