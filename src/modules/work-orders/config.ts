// Company settings that drive the work order and request forms: hidden / required fields.
import { useGet } from "../../api/hooks";
import { useAuth } from "../../app/auth";
import type { Company } from "../../models/owns/company";
import { FieldType } from "../../models/owns/fieldConfiguration";

export type FieldConfig = {
  shown: (name: string) => boolean;
  required: (name: string) => boolean;
  /**
   * Required-field check for inputs where the browser cannot do it (pickers, multi-selects, files).
   * Returns the labels still missing.
   */
  missing: (fields: [name: string, label: string, value: unknown][]) => string[];
};

export function useFieldConfig(form: "workOrder" | "request"): FieldConfig {
  const { user } = useAuth();
  const company = useGet<Company>(`companies/${user?.companyId}`, !!user);
  const settings = company.data?.companySettings;
  const list =
    (form === "workOrder"
      ? settings?.workOrderConfiguration?.workOrderFieldConfigurations
      : settings?.workOrderRequestConfiguration?.fieldConfigurations) ?? [];
  const type = (name: string) => list.find((f) => f.fieldName === name)?.fieldType;
  const required = (name: string) => type(name) === FieldType.REQUIRED;
  return {
    shown: (name) => type(name) !== FieldType.HIDDEN,
    required,
    missing: (fields) =>
      fields
        .filter(([name, , value]) => required(name) && (Array.isArray(value) ? !value.length : !value))
        .map(([, label]) => label),
  };
}
