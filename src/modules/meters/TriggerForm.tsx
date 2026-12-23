import { NumberInput, Select, Stack, Switch, Text, Textarea, TextInput } from "@mantine/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSave } from "../../api/hooks";
import { CustomFieldInputs, toCustomFieldInputs } from "../../components/CustomFields";
import { EntityMultiSelect, EntitySelect, ref, refs } from "../../components/EntitySelect";
import { FilePicker } from "../../components/Files";
import { FormModal } from "../../components/FormModal";
import type { MeterShowDTO, TriggerShowDTO } from "./types";

const CONDITIONS = ["MORE_THAN", "LESS_THAN"] as const;
const PRIORITIES = ["NONE", "LOW", "MEDIUM", "HIGH"] as const;

const toForm = (meter: MeterShowDTO, r?: TriggerShowDTO) => ({
  name: r?.name ?? "",
  triggerCondition: r?.triggerCondition ?? ("MORE_THAN" as TriggerShowDTO["triggerCondition"]),
  value: (r?.value ?? "") as number | string,
  title: r?.title ?? "",
  description: r?.description ?? "",
  priority: r?.priority ?? "NONE",
  estimatedDuration: (r?.estimatedDuration ?? "") as number | string,
  requiredSignature: r?.requiredSignature ?? false,
  category: r?.category?.id ?? null,
  location: r ? (r.location?.id ?? null) : (meter.location?.id ?? null),
  asset: r ? (r.asset?.id ?? null) : (meter.asset?.id ?? null),
  team: r?.team?.id ?? null,
  primaryUser: r?.primaryUser?.id ?? null,
  assignedTo: r?.assignedTo.map((u) => u.id) ?? [],
  customers: r?.customers.map((c) => c.id) ?? [],
  files: r?.files ?? [],
  customFields: toCustomFieldInputs(r?.customFieldValues),
});

type Form = ReturnType<typeof toForm>;

export function TriggerFormModal({
  meter,
  record,
  onClose,
}: {
  meter: MeterShowDTO;
  record?: TriggerShowDTO;
  onClose: () => void;
}) {
  const { t } = useTranslation(["meters", "common"]);
  const save = useSave<Record<string, unknown>>("work-order-meter-triggers");
  const [form, setForm] = useState<Form>(() => toForm(meter, record));
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((p) => ({ ...p, [key]: value }));

  // PATCH replaces every field: carry back the ones this form does not edit.
  const body = () => ({
    name: form.name,
    triggerCondition: form.triggerCondition,
    value: Number(form.value),
    title: form.title,
    description: form.description || null,
    priority: form.priority,
    estimatedDuration: Number(form.estimatedDuration) || 0,
    requiredSignature: form.requiredSignature,
    category: ref(form.category),
    location: ref(form.location),
    asset: ref(form.asset),
    team: ref(form.team),
    primaryUser: ref(form.primaryUser),
    assignedTo: refs(form.assignedTo),
    customers: refs(form.customers),
    files: refs(form.files.map((f) => f.id)),
    customFields: form.customFields,
    dueDate: record?.dueDate ?? null,
    estimatedStartDate: record?.estimatedStartDate ?? null,
    waitBefore: record?.waitBefore ?? 0,
    recurrent: record?.recurrent ?? false,
    image: record?.image ? { id: record.image.id } : null,
    ...(record ? {} : { meter: { id: meter.id } }),
  });

  return (
    <FormModal
      opened
      onClose={onClose}
      title={record ? t("triggers.edit") : t("triggers.add")}
      onSubmit={() => save.mutateAsync({ id: record?.id, values: body() })}
    >
      <TextInput label={t("triggers.name")} required maxLength={255} value={form.name} onChange={(e) => set("name", e.currentTarget.value)} />
      <Select
        label={t("triggers.condition")}
        allowDeselect={false}
        data={CONDITIONS.map((c) => ({ value: c, label: t(`triggers.conditions.${c}`) }))}
        value={form.triggerCondition}
        onChange={(v) => v && set("triggerCondition", v as Form["triggerCondition"])}
      />
      {/* The server stores whole numbers. */}
      <NumberInput
        label={t("triggers.threshold", { unit: meter.unit })}
        required
        allowDecimal={false}
        value={form.value}
        onChange={(v) => set("value", v)}
      />
      <Text fw={600}>{t("triggers.workOrder")}</Text>
      <TextInput label={t("triggers.woTitle")} required maxLength={255} value={form.title} onChange={(e) => set("title", e.currentTarget.value)} />
      <Textarea
        label={t("triggers.description")}
        autosize
        minRows={2}
        value={form.description}
        onChange={(e) => set("description", e.currentTarget.value)}
      />
      <Select
        label={t("triggers.priority")}
        allowDeselect={false}
        data={PRIORITIES.map((p) => ({ value: p, label: t(`priority.${p}`) }))}
        value={form.priority}
        onChange={(v) => v && set("priority", v as Form["priority"])}
      />
      <EntitySelect kind="workOrderCategory" label={t("fields.meterCategory")} value={form.category} onChange={(v) => set("category", v)} />
      <NumberInput
        label={t("triggers.estimatedDuration")}
        min={0}
        value={form.estimatedDuration}
        onChange={(v) => set("estimatedDuration", v)}
      />
      <EntitySelect kind="asset" label={t("fields.asset")} value={form.asset} onChange={(v) => set("asset", v)} />
      <EntitySelect kind="location" label={t("fields.location")} value={form.location} onChange={(v) => set("location", v)} />
      <EntitySelect kind="user" label={t("triggers.primaryUser")} value={form.primaryUser} onChange={(v) => set("primaryUser", v)} />
      <EntitySelect kind="team" label={t("triggers.team")} value={form.team} onChange={(v) => set("team", v)} />
      <EntityMultiSelect kind="user" label={t("triggers.assignedTo")} value={form.assignedTo} onChange={(v) => set("assignedTo", v)} />
      <EntityMultiSelect kind="customer" known={record?.customers} label={t("triggers.customers")} value={form.customers} onChange={(v) => set("customers", v)} />
      <Switch
        label={t("triggers.requiredSignature")}
        checked={form.requiredSignature}
        onChange={(e) => set("requiredSignature", e.currentTarget.checked)}
      />
      <CustomFieldInputs entity="WORK_ORDER" value={form.customFields} onChange={(v) => set("customFields", v)} />
      <Stack gap={4}>
        <Text size="sm" fw={500}>
          {t("fields.files")}
        </Text>
        <FilePicker value={form.files} onChange={(v) => set("files", v)} />
      </Stack>
    </FormModal>
  );
}
