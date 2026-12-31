import { Checkbox, Input, NumberInput, Select, SimpleGrid, Textarea, TextInput } from "@mantine/core";
import { useState } from "react";
import { DateTimePicker } from "@mantine/dates";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { api } from "../../api/client";
import { useSave } from "../../api/hooks";
import { CustomFieldInputs } from "../../components/CustomFields";
import { EntityMultiSelect, EntitySelect } from "../../components/EntitySelect";
import { FormModal } from "../../components/FormModal";
import { FilePicker, useCopiedFiles } from "../../components/Files";
import {
  blankForm,
  formBody,
  formFrom,
  toIso,
  type Prefill,
  type WOBody,
  type WOForm,
  type WorkOrder,
} from "./api";
import { Priority } from "../../../server/lib/enums";
import { useFieldConfig } from "../../components/field-config";
import { draftFrom, taskBodies, type TaskBase } from "../../components/TaskEditor";

/**
 * Create (no record), edit, or duplicate (`template`, which also copies the checklist).
 * Mounted only while open, so each open starts from the record or prefill.
 */
export function WorkOrderForm({
  record,
  template,
  prefill,
  onSaved,
  onClose,
}: {
  record?: WorkOrder;
  template?: WorkOrder;
  prefill?: Prefill;
  onSaved?: (saved: WorkOrder) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("work-orders");
  const navigate = useNavigate();
  const config = useFieldConfig("workOrder");
  const copied = useCopiedFiles();
  const [form, setForm] = useState<WOForm>(() => {
    if (record) return formFrom(record);
    if (!template) return blankForm(prefill);
    const copy = formFrom(template);
    return { ...copy, image: copied(copy.image ? [copy.image] : [])[0] ?? null, files: copied(copy.files) };
  });
  const save = useSave<WOBody & { tasks?: ReturnType<typeof taskBodies> }, WorkOrder>("work-orders");
  const set = <K extends keyof WOForm>(key: K, value: WOForm[K]) => setForm((f) => ({ ...f, [key]: value }));
  const title = record ? t("actions.edit") : template ? t("actions.duplicate") : t("actions.new");

  const submit = async () => {
    const missing = config.missing([
      ["description", t("fields.description"), form.description.trim()],
      ["asset", t("fields.asset"), form.asset],
      ["location", t("fields.location"), form.location],
      ["team", t("fields.team"), form.team],
      ["primaryUser", t("fields.primaryUser"), form.primaryUser],
      ["assignedTo", t("fields.assignees"), form.assignedTo],
      ["dueDate", t("fields.dueDate"), form.dueDate],
      ["category", t("fields.category"), form.category],
      ["images", t("fields.image"), form.image],
      ["files", t("fields.files"), form.files],
    ]);
    if (missing.length) throw new Error(t("form.missing", { fields: missing.join(", ") }));
    if (!template) {
      const saved = await save.mutateAsync({ id: record?.id, values: formBody(form) });
      onSaved?.(saved);
      return;
    }
    const tasks = await api.get<{ taskBase: TaskBase }[]>(`tasks/work-order/${template.id}`);
    const copy = await save.mutateAsync({
      values: { ...formBody(form), tasks: taskBodies(tasks.map((x) => draftFrom(x.taskBase))) },
    });
    navigate(`/work-orders/${copy.id}`);
  };

  return (
    <FormModal opened onClose={onClose} title={title} onSubmit={submit}>
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <TextInput
          label={t("fields.title")}
          required
          value={form.title}
          onChange={(e) => set("title", e.currentTarget.value)}
        />
        {config.shown("priority") && (
          <Select
            label={t("fields.priority")}
            allowDeselect={false}
            data={Priority.map((p) => ({ value: p, label: t(`common:priorities.${p}`) }))}
            value={form.priority}
            onChange={(v) => v && set("priority", v as Priority)}
          />
        )}
        {config.shown("description") && (
          <Textarea
            label={t("fields.description")}
            required={config.required("description")}
            autosize
            minRows={3}
            maxLength={10000}
            value={form.description}
            onChange={(e) => set("description", e.currentTarget.value)}
            style={{ gridColumn: "1 / -1" }}
          />
        )}
        {config.shown("dueDate") && (
          <DateTimePicker
            label={t("fields.dueDate")}
            withAsterisk={config.required("dueDate")}
            clearable
            value={form.dueDate ? new Date(form.dueDate) : null}
            onChange={(v) => set("dueDate", toIso(v))}
          />
        )}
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
        {config.shown("signature") && (
          <Checkbox
            label={t("fields.requiredSignature")}
            checked={form.requiredSignature}
            onChange={(e) => set("requiredSignature", e.currentTarget.checked)}
            style={{ alignSelf: "end" }}
          />
        )}
        {config.shown("asset") && (
          <EntitySelect
            kind="asset"
            label={t("fields.asset")}
            withAsterisk={config.required("asset")}
            value={form.asset}
            onChange={(v) => set("asset", v)}
          />
        )}
        {config.shown("location") && (
          <EntitySelect
            kind="location"
            label={t("fields.location")}
            withAsterisk={config.required("location")}
            value={form.location}
            onChange={(v) => set("location", v)}
          />
        )}
        {config.shown("team") && (
          <EntitySelect
            kind="team"
            label={t("fields.team")}
            withAsterisk={config.required("team")}
            value={form.team}
            onChange={(v) => set("team", v)}
          />
        )}
        {config.shown("primaryUser") && (
          <EntitySelect
            kind="user"
            label={t("fields.primaryUser")}
            withAsterisk={config.required("primaryUser")}
            value={form.primaryUser}
            onChange={(v) => set("primaryUser", v)}
          />
        )}
        {config.shown("assignedTo") && (
          <EntityMultiSelect
            kind="user"
            label={t("fields.assignees")}
            withAsterisk={config.required("assignedTo")}
            value={form.assignedTo}
            onChange={(v) => set("assignedTo", v)}
          />
        )}
        {config.shown("category") && (
          <EntitySelect
            kind="workOrderCategory"
            label={t("fields.category")}
            withAsterisk={config.required("category")}
            value={form.category}
            onChange={(v) => set("category", v)}
          />
        )}
        <EntityMultiSelect
          kind="customer"
          label={t("fields.customers")}
          known={(record ?? template)?.customers}
          value={form.customers}
          onChange={(v) => set("customers", v)}
        />
        <CustomFieldInputs entity="WORK_ORDER" value={form.customFields} onChange={(v) => set("customFields", v)} />
        {config.shown("images") && (
          <Input.Wrapper label={t("fields.image")} withAsterisk={config.required("images")}>
            <FilePicker
              type="IMAGE"
              value={form.image ? [form.image] : []}
              onChange={(files) => set("image", files.at(-1) ?? null)}
            />
          </Input.Wrapper>
        )}
        {config.shown("files") && (
          <Input.Wrapper label={t("fields.files")} withAsterisk={config.required("files")}>
            <FilePicker value={form.files} onChange={(files) => set("files", files)} />
          </Input.Wrapper>
        )}
      </SimpleGrid>
    </FormModal>
  );
}
