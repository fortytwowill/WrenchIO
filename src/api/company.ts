import type { FieldType } from "../../server/lib/enums";
import { useAuth } from "../app/auth";
import type { UploadedFile } from "../components/Files";
import { useGet } from "./hooks";

export type FieldConfiguration = { id: number; fieldName: string; fieldType: FieldType };

export type Company = {
  id: number;
  name: string;
  address: string | null;
  phone: string | null;
  website: string | null;
  email: string | null;
  city: string | null;
  state: string | null;
  zipCode: string | null;
  logo: UploadedFile | null;
  companySettings: {
    generalPreferences: { currency: { code: string } | null };
    workOrderConfiguration: { workOrderFieldConfigurations: FieldConfiguration[] };
    workOrderRequestConfiguration: { fieldConfigurations: FieldConfiguration[] };
  };
};

/** The signed-in person's company, with the settings that drive forms and money. */
export function useCompany() {
  const { user } = useAuth();
  return useGet<Company>(`companies/${user?.companyId}`, !!user);
}
