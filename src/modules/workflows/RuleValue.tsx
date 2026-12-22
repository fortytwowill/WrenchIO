import { Group, NumberInput, Select, TextInput } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { useGet } from "../../api/hooks";
import { EntitySelect } from "../../components/EntitySelect";
import { kindOf, type Draft, type Family } from "./model";

/** The input or inputs a condition or action needs, if any. */
export function RuleValue({
  draft,
  group,
  known,
  onChange,
}: {
  draft: Draft;
  group: Family;
  /** Names the saved rule already uses. */
  known?: { id: number; companyName?: string }[];
  onChange: (next: Partial<Draft>) => void;
}) {
  const { t } = useTranslation("workflows");
  const kind = kindOf(draft.type, group);

  switch (kind.kind) {
    case "none":
      return null;
    case "entity":
      if (kind.entity === "checklist")
        return <ChecklistSelect value={draft.value as number | null} onChange={(value) => onChange({ value })} />;
      return (
        <EntitySelect
          key={kind.entity}
          kind={kind.entity}
          known={kind.entity === "vendor" ? known : undefined}
          label={t("value")}
          required
          value={draft.value as number | null}
          onChange={(value) => onChange({ value })}
        />
      );
    case "enum":
      return (
        <Select
          label={t("value")}
          required
          allowDeselect={false}
          data={kind.values.map((value) => ({ value, label: t(`${kind.labels}.${value}`) }))}
          value={draft.value as string | null}
          onChange={(value) => onChange({ value })}
        />
      );
    case "text":
      return <TextInput label={t("value")} required value={(draft.value as string | null) ?? ""} onChange={(e) => onChange({ value: e.currentTarget.value })} />;
    case "number":
      return (
        <NumberInput
          label={t("value")}
          required
          value={draft.value ?? ""}
          onChange={(value) => onChange({ value: value === "" ? null : Number(value) })}
        />
      );
    case "date":
      return <TextInput type="date" label={t("value")} required value={(draft.value as string | null) ?? ""} onChange={(e) => onChange({ value: e.currentTarget.value })} />;
    case "dateRange":
      return (
        <Group grow>
          <TextInput type="date" label={t("from")} required value={(draft.value as string | null) ?? ""} onChange={(e) => onChange({ value: e.currentTarget.value })} />
          <TextInput type="date" label={t("to")} required value={(draft.second as string | null) ?? ""} onChange={(e) => onChange({ second: e.currentTarget.value })} />
        </Group>
      );
    case "hourRange":
      return (
        <Group grow>
          {(["value", "second"] as const).map((key) => (
            <NumberInput
              key={key}
              label={t(key === "value" ? "fromHour" : "toHour")}
              required
              min={0}
              max={23}
              allowDecimal={false}
              value={draft[key] ?? ""}
              onChange={(v) => onChange({ [key]: v === "" ? null : Number(v) })}
            />
          ))}
        </Group>
      );
  }
}

function ChecklistSelect({ value, onChange }: { value: number | null; onChange: (id: number | null) => void }) {
  const { t } = useTranslation("workflows");
  const lists = useGet<{ id: number; name: string }[]>("checklists");
  return (
    <Select
      label={t("value")}
      required
      searchable
      data={(lists.data ?? []).map((l) => ({ value: String(l.id), label: l.name }))}
      value={value === null ? null : String(value)}
      onChange={(v) => onChange(v === null ? null : Number(v))}
    />
  );
}
