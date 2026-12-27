import type { DateFormat } from "../../../server/lib/enums";
import { api } from "../../api/client";
import { useGet, useWrite } from "../../api/hooks";

export type Preferences = {
  id: number;
  language: string;
  dateFormat: DateFormat;
  currency: { id: number };
  timeZone: string;
  businessType: string | null;
  daysBeforePrevMaintNotification: number;
  csvSeparator: string;
  color: string | null;
  autoAssignWorkOrders: boolean;
  autoAssignRequests: boolean;
  disableClosedWorkOrdersNotif: boolean;
  askFeedBackOnWOClosed: boolean;
  laborCostInTotalCost: boolean;
  woUpdateForRequesters: boolean;
  autoGenerateAssetBarcode: boolean;
};

export const usePreferences = () => useGet<Preferences[]>("general-preferences");

export const useSavePreferences = (id: number) =>
  useWrite((body: Partial<Preferences>) => api.patch(`general-preferences/${id}`, body), "general-preferences", "companies");
