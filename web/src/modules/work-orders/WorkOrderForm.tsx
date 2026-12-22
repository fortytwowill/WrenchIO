import { Checkbox, Input, NumberInput, Select, SimpleGrid, Textarea, TextInput } from "@mantine/core";
import { useState } from "react";
import { DateTimePicker } from "@mantine/dates";
import { useTranslation } from "react-i18next";
import { useSave } from "../../api/hooks";
import { EntityMultiSelect, EntitySelect } from "../../components/EntitySelect";
import { FormModal } from "../../components/FormModal";
import { FilePicker } from "../../components/Files";
import {
  blankForm,
  formBody,
  formFrom,
  PRIORITIES,
  toIso,
  type Priority,
  type WOBody,
  type WOForm,
  type WorkOrder,
} from "./api";

/** Create (no record) or edit. Mounted only while open, so each open starts from the record or prefill. */
export function WorkOrderForm({
  record,
  prefill,
  onClose,
}: {
  record?: WorkOrder;
  prefill?: { asset: number | null; location: number | null };
  onClose: () => void;
}) {
  const { t } = useTranslation("work-orders");
  const [form, setForm] = useState<WOForm>(() => (record ? formFrom(record) : blankForm(prefill)));
  const save = useSave<WOBody>("work-orders");
  const set = <K extends keyof WOForm>(key: K, value: WOForm[K]) => setForm((f) => ({ ...f, [key]: value }));

  return (
    <FormModal
      opened
      onClose={onClose}
      title={record ? t("actions.edit") : t("actions.new")}
      onSubmit={() => save.mutateAsync({ id: record?.id, values: formBody(form) })}
    >
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <TextInput
          label={t("fields.title")}
          required
          value={form.title}
          onChange={(e) => set("title", e.currentTarget.value)}
        />
        <Select
          label={t("fields.priority")}
          allowDeselect={false}
          data={PRIORITIES.map((p) => ({ value: p, label: t(`priorities.${p}`) }))}
          value={form.priority}
          onChange={(v) => v && set("priority", v as Priority)}
        />
        <Textarea
          label={t("fields.description")}
          autosize
          minRows={3}
          maxLength={10000}
          value={form.description}
          onChange={(e) => set("description", e.currentTarget.value)}
          style={{ gridColumn: "1 / -1" }}
        />
        <DateTimePicker
          label={t("fields.dueDate")}
          clearable
          value={form.dueDate ? new Date(form.dueDate) : null}
          onChange={(v) => set("dueDate", toIso(v))}
        />
        <DateTimePicker
          label={t("fields.estimatedStart")}
          clearable
          value={form.estimatedStartDate ? new Date(form.estimatedStartDate) : null}
          onChange={(v) => set("estimatedStartDate", toIso(v))}
        />
        <NumberInput
          label={t("fields.estimatedDuration")}
          description={t("fields.hours")}
          min={0}
          step={0.25}
          decimalScale={2}
          value={form.estimatedDuration}
          onChange={(v) => set("estimatedDuration", Number(v) || 0)}
        />
        <Checkbox
          label={t("fields.requiredSignature")}
          checked={form.requiredSignature}
          onChange={(e) => set("requiredSignature", e.currentTarget.checked)}
          style={{ alignSelf: "end" }}
        />
        <EntitySelect kind="asset" label={t("fields.asset")} value={form.asset} onChange={(v) => set("asset", v)} />
        <EntitySelect
          kind="location"
          label={t("fields.location")}
          value={form.location}
          onChange={(v) => set("location", v)}
        />
        <EntitySelect kind="team" label={t("fields.team")} value={form.team} onChange={(v) => set("team", v)} />
        <EntitySelect
          kind="user"
          label={t("fields.primaryUser")}
          value={form.primaryUser}
          onChange={(v) => set("primaryUser", v)}
        />
        <EntityMultiSelect
          kind="user"
          label={t("fields.assignees")}
          value={form.assignedTo}
          onChange={(v) => set("assignedTo", v)}
        />
        <EntitySelect
          kind="workOrderCategory"
          label={t("fields.category")}
          value={form.category}
          onChange={(v) => set("category", v)}
        />
        <Input.Wrapper label={t("fields.image")}>
          <FilePicker
            type="IMAGE"
            value={form.image ? [form.image] : []}
            onChange={(files) => set("image", files.at(-1) ?? null)}
          />
        </Input.Wrapper>
        <Input.Wrapper label={t("fields.files")}>
          <FilePicker value={form.files} onChange={(files) => set("files", files)} />
        </Input.Wrapper>
      </SimpleGrid>
    </FormModal>
  );
}
