import { NumberInput, Stack, Text, TextInput } from "@mantine/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSave } from "../../api/hooks";
import { CustomFieldInputs, toCustomFieldInputs, type CustomFieldValueInput } from "../../components/CustomFields";
import { EntityMultiSelect, EntitySelect } from "../../components/EntitySelect";
import { ref, refs } from "../../lib/refs";
import { FilePicker, type UploadedFile } from "../../components/Files";
import { FormModal } from "../../components/FormModal";
import type { MeterShowDTO } from "./types";

export type MeterBody = Record<string, unknown>;

type Form = {
  name: string;
  unit: string;
  updateFrequency: number | string;
  meterCategory: number | null;
  location: number | null;
  asset: number | null;
  users: number[];
  image: UploadedFile[];
  customFields: CustomFieldValueInput[];
};

const toForm = (m?: MeterShowDTO): Form => ({
  name: m?.name ?? "",
  unit: m?.unit ?? "",
  updateFrequency: m?.updateFrequency ?? 1,
  meterCategory: m?.meterCategory?.id ?? null,
  location: m?.location?.id ?? null,
  asset: m?.asset?.id ?? null,
  users: m?.users.map((u) => u.id) ?? [],
  image: m?.image ? [m.image] : [],
  customFields: toCustomFieldInputs(m?.customFieldValues),
});

/** The PATCH DTO has no asset field: it is only sent on create. */
function meterBody(form: Form, record?: MeterShowDTO): MeterBody {
  const common = {
    name: form.name,
    unit: form.unit,
    updateFrequency: Number(form.updateFrequency),
    meterCategory: ref(form.meterCategory),
    location: ref(form.location),
    users: refs(form.users),
    image: ref(form.image[0]?.id),
    customFields: form.customFields,
  };
  return record ? common : { ...common, asset: ref(form.asset) };
}

export function MeterFormModal({ record, onClose }: { record?: MeterShowDTO; onClose: () => void }) {
  const { t } = useTranslation(["meters", "common"]);
  const save = useSave<MeterBody, MeterShowDTO>("meters");
  const [form, setForm] = useState<Form>(() => toForm(record));
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((p) => ({ ...p, [key]: value }));

  return (
    <FormModal
      opened
      onClose={onClose}
      title={record ? t("editMeter") : t("newMeter")}
      onSubmit={() => save.mutateAsync({ id: record?.id, values: meterBody(form, record) })}
    >
      <TextInput label={t("fields.name")} required value={form.name} onChange={(e) => set("name", e.currentTarget.value)} />
      <TextInput label={t("fields.unit")} required value={form.unit} onChange={(e) => set("unit", e.currentTarget.value)} />
      <NumberInput
        label={t("fields.updateFrequency")}
        required
        min={1}
        allowDecimal={false}
        value={form.updateFrequency}
        onChange={(v) => set("updateFrequency", v)}
      />
      <EntitySelect
        kind="meterCategory"
        label={t("fields.meterCategory")}
        value={form.meterCategory}
        onChange={(id) => set("meterCategory", id)}
      />
      {!record && (
        <EntitySelect
          kind="asset"
          label={t("fields.asset")}
          required
          value={form.asset}
          onChange={(id) => set("asset", id)}
        />
      )}
      <EntitySelect kind="location" label={t("fields.location")} value={form.location} onChange={(id) => set("location", id)} />
      <EntityMultiSelect kind="user" label={t("fields.users")} value={form.users} onChange={(ids) => set("users", ids)} />
      <CustomFieldInputs entity="METER" value={form.customFields} onChange={(v) => set("customFields", v)} />
      <Stack gap={4}>
        <Text size="sm" fw={500}>
          {t("fields.image")}
        </Text>
        <FilePicker type="IMAGE" value={form.image} onChange={(images) => set("image", images.slice(-1))} />
      </Stack>
    </FormModal>
  );
}
