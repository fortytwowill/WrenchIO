// Company-defined fields on records: inputs for forms, read-only list for detail pages.
import { Anchor, NumberInput, Select, Textarea, TextInput } from "@mantine/core";
import { useGet } from "../api/hooks";
import { formatDate, formatDateTime, formatNumber } from "../lib/format";
import { Field } from "./Field";
import { Failed, Loading } from "./States";

export type CustomFieldEntity =
  | "WORK_ORDER"
  | "ASSET"
  | "LOCATION"
  | "CUSTOMER"
  | "VENDOR"
  | "PART"
  | "PURCHASE_REQUEST"
  | "METER";

export type CustomFieldDefinition = {
  id: number;
  label: string;
  fieldType: "SHORT_TEXT" | "LONG_TEXT" | "NUMBER" | "SINGLE_CHOICE" | "DATE" | "DATE_TIME" | "LINK";
  entityType: CustomFieldEntity;
  required: boolean;
  options?: string[] | null;
  order: number;
};

/** One item of a record's `customFieldValues` as the API returns it. */
export type CustomFieldValueShow = { customField: CustomFieldDefinition; value: string | null };

/** One item of the `customFields` array the API accepts; `id` is the custom field's id. */
export type CustomFieldValueInput = { id: number; value: string };

/** Seed a form from a record. */
export const toCustomFieldInputs = (values?: CustomFieldValueShow[] | null): CustomFieldValueInput[] =>
  (values ?? []).map((v) => ({ id: v.customField.id, value: v.value ?? "" }));

const asDate = (value: string) => new Date(value.length === 10 ? `${value}T00:00` : value);

/** Value for a `date` or `datetime-local` input, in the viewer's time zone. */
export function toDateInput(value: string | null | undefined, withTime = false): string {
  if (!value) return "";
  const d = asDate(value);
  if (Number.isNaN(d.getTime())) return "";
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString();
  return local.slice(0, withTime ? 16 : 10);
}

/** Back to ISO. A day without a time is stored at local noon so nearby zones show the same day. */
export const fromDateInput = (value: string): string =>
  value ? new Date(value.length === 10 ? `${value}T12:00` : value).toISOString() : "";

export function CustomFieldInputs({
  entity,
  value,
  onChange,
}: {
  entity: CustomFieldEntity;
  value: CustomFieldValueInput[];
  onChange: (value: CustomFieldValueInput[]) => void;
}) {
  const query = useGet<CustomFieldDefinition[]>("custom-fields");
  if (query.isError && !query.data) return <Failed error={query.error} onRetry={() => void query.refetch()} />;
  if (!query.data) return <Loading rows={1} />;
  const fields = query.data.filter((f) => f.entityType === entity).sort((a, b) => a.order - b.order);
  // A cleared field stays in the list as "": the server reads an empty list as "unchanged".
  const set = (id: number, next: string) =>
    onChange([...value.filter((v) => v.id !== id), { id, value: next }]);

  return (
    <>
      {fields.map((f) => {
        const current = value.find((v) => v.id === f.id)?.value ?? "";
        const common = { key: f.id, label: f.label, required: f.required };
        switch (f.fieldType) {
          case "LONG_TEXT":
            return <Textarea {...common} key={f.id} autosize minRows={2} value={current} onChange={(e) => set(f.id, e.currentTarget.value)} />;
          case "NUMBER":
            return (
              <NumberInput
                {...common}
                key={f.id}
                value={current === "" ? "" : Number(current)}
                onChange={(v) => set(f.id, String(v))}
              />
            );
          case "SINGLE_CHOICE":
            return (
              <Select
                {...common}
                key={f.id}
                clearable={!f.required}
                data={[...new Set([...(f.options ?? []), ...(current ? [current] : [])])]}
                value={current || null}
                onChange={(v) => set(f.id, v ?? "")}
              />
            );
          case "DATE":
          case "DATE_TIME": {
            const withTime = f.fieldType === "DATE_TIME";
            return (
              <TextInput
                {...common}
                key={f.id}
                type={withTime ? "datetime-local" : "date"}
                value={toDateInput(current, withTime)}
                onChange={(e) => set(f.id, fromDateInput(e.currentTarget.value))}
              />
            );
          }
          default:
            return (
              <TextInput
                {...common}
                key={f.id}
                type={f.fieldType === "LINK" ? "url" : "text"}
                value={current}
                onChange={(e) => set(f.id, e.currentTarget.value)}
              />
            );
        }
      })}
    </>
  );
}

function display({ customField, value }: CustomFieldValueShow) {
  if (!value) return null;
  switch (customField.fieldType) {
    case "DATE":
      return formatDate(asDate(value));
    case "DATE_TIME":
      return formatDateTime(asDate(value));
    case "NUMBER":
      return Number.isFinite(Number(value)) ? formatNumber(Number(value), 6) : value;
    case "LINK":
      // Only web addresses become links, so a stored "javascript:" value stays inert.
      return /^https?:\/\//i.test(value) ? (
        <Anchor href={value} target="_blank" rel="noreferrer">
          {value}
        </Anchor>
      ) : (
        value
      );
    default:
      return value;
  }
}

export function CustomFieldList({ values }: { values?: CustomFieldValueShow[] | null }) {
  return (
    <>
      {[...(values ?? [])]
        .sort((a, b) => a.customField.order - b.customField.order)
        .map((v) => (
          <Field key={v.customField.id} label={v.customField.label}>
            {display(v)}
          </Field>
        ))}
    </>
  );
}
