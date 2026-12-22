// Response shapes of GET /meters/{id}, GET /meters/search and GET /readings/meter/{id}.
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
