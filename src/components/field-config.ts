// Company settings that drive the work order and request forms: hidden / required fields.
import { useCompany } from "../api/company";

export function useFieldConfig(form: "workOrder" | "request") {
  const settings = useCompany().data?.companySettings;
  const list =
    (form === "workOrder"
      ? settings?.workOrderConfiguration.workOrderFieldConfigurations
      : settings?.workOrderRequestConfiguration.fieldConfigurations) ?? [];
  const type = (name: string) => list.find((f) => f.fieldName === name)?.fieldType;
  const required = (name: string) => type(name) === "REQUIRED";
  return {
    shown: (name: string) => type(name) !== "HIDDEN",
    required,
    /**
     * Required-field check for inputs where the browser cannot do it (pickers, multi-selects, files).
     * Returns the labels still missing.
     */
    missing: (fields: [name: string, label: string, value: unknown][]) =>
      fields
        .filter(([name, , value]) => required(name) && (Array.isArray(value) ? !value.length : !value))
        .map(([, label]) => label),
  };
}
