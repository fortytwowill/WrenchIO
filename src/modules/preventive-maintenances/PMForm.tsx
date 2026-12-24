import { MultiSelect, NumberInput, Select, SimpleGrid, Stack, Switch, Text, Textarea, TextInput } from "@mantine/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { api } from "../../api/client";
import { CustomFieldInputs } from "../../components/CustomFields";
import { EntityMultiSelect, EntitySelect } from "../../components/EntitySelect";
import { FormModal } from "../../components/FormModal";
import { FilePicker, useCopiedFiles } from "../../components/Files";
import type { TaskBase } from "../../models/owns/tasks";
import type { Priority } from "../../models/owns/workOrder";
import { draftFrom, TaskEditor, type TaskDraft } from "../work-orders/TaskEditor";
import { PRIORITIES } from "../requests/lib";
import { BASED_ON, emptyPMValues, pmToValues, RECURRENCE_TYPES, usePMSave, weekdayName, type PMRecord, type PMValues } from "./lib";

/** Create, edit, or duplicate (`template`). Mount it only while open: its state starts from the record on each mount. */
export default function PMForm({ pm, template, onClose }: { pm?: PMRecord; template?: PMRecord; onClose: () => void }) {
  const { t, i18n } = useTranslation("preventive-maintenances");
  const navigate = useNavigate();
  const save = usePMSave();
  const copied = useCopiedFiles();
  const [v, setV] = useState<PMValues>(() => {
    if (pm) return pmToValues(pm);
    if (!template) return emptyPMValues();
    const copy = pmToValues(template);
    return { ...copy, image: copied(copy.image), files: copied(copy.files) };
  });
  const [tasks, setTasks] = useState<TaskDraft[]>([]);

  const submit = async () => {
    // A duplicate takes the source checklist; read it first so a failure cannot lose it.
    const copied = template
      ? (await api.get<{ taskBase: TaskBase }[]>(`tasks/preventive-maintenance/${template.id}`)).map((x) =>
          draftFrom(x.taskBase),
        )
      : tasks;
    const created = await save.mutateAsync({ pm, values: v, tasks: copied });
    if (template && created) navigate(`/preventive-maintenances/${created.id}`);
  };
  const set = <K extends keyof PMValues>(key: K, value: PMValues[K]) => setV((prev) => ({ ...prev, [key]: value }));
  const weekly = v.recurrenceType === "WEEKLY" && v.recurrenceBasedOn === "SCHEDULED_DATE";
  const weekdays = Array.from({ length: 7 }, (_, i) => ({ value: String(i), label: weekdayName(i18n.language, i) }));

  return (
    <FormModal
      opened
      onClose={onClose}
      title={pm ? t("dialogs.editTitle") : template ? t("dialogs.duplicateTitle") : t("dialogs.newTitle")}
      onSubmit={submit}
    >
      <TextInput label={t("fields.name")} required value={v.name} onChange={(e) => set("name", e.currentTarget.value)} />
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <NumberInput
          label={t("fields.every")}
          required
          min={1}
          allowDecimal={false}
          value={v.frequency}
          onChange={(n) => set("frequency", typeof n === "number" ? n : 0)}
        />
        <Select
          label={t("fields.period")}
          allowDeselect={false}
          data={RECURRENCE_TYPES.map((r) => ({ value: r, label: t(`unit.${r}`) }))}
          value={v.recurrenceType}
          onChange={(r) => set("recurrenceType", (r ?? "MONTHLY") as PMValues["recurrenceType"])}
        />
        <Select
          label={t("fields.basedOn")}
          allowDeselect={false}
          data={BASED_ON.map((b) => ({ value: b, label: t(`basedOn.${b}`) }))}
          value={v.recurrenceBasedOn}
          onChange={(b) => set("recurrenceBasedOn", (b ?? "SCHEDULED_DATE") as PMValues["recurrenceBasedOn"])}
        />
        <TextInput
          label={t("fields.startsOn")}
          type="date"
          required
          value={v.startsOn}
          onChange={(e) => set("startsOn", e.currentTarget.value)}
        />
        <TextInput label={t("fields.endsOn")} type="date" value={v.endsOn} onChange={(e) => set("endsOn", e.currentTarget.value)} />
        <NumberInput
          label={t("fields.dueDateDelay")}
          min={0}
          allowDecimal={false}
          value={v.dueDateDelay ?? ""}
          onChange={(n) => set("dueDateDelay", typeof n === "number" ? n : null)}
        />
      </SimpleGrid>
      {weekly && (
        <MultiSelect
          label={t("fields.days")}
          required
          clearable
          data={weekdays}
          value={v.daysOfWeek.map(String)}
          onChange={(days) => set("daysOfWeek", days.map(Number))}
        />
      )}
      <Text fw={600} mt="xs">
        {t("fields.workOrder")}
      </Text>
      <TextInput label={t("fields.title")} required value={v.title} onChange={(e) => set("title", e.currentTarget.value)} />
      <Textarea
        label={t("fields.description")}
        autosize
        minRows={2}
        value={v.description}
        onChange={(e) => set("description", e.currentTarget.value)}
      />
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <Select
          label={t("fields.priority")}
          allowDeselect={false}
          data={PRIORITIES.map((p) => ({ value: p, label: t(`priority.${p}`) }))}
          value={v.priority}
          onChange={(p) => set("priority", (p ?? "NONE") as Priority)}
        />
        <EntitySelect kind="asset" label={t("fields.asset")} value={v.asset} onChange={(id) => set("asset", id)} />
        <EntitySelect kind="location" label={t("fields.location")} value={v.location} onChange={(id) => set("location", id)} />
        <EntitySelect kind="user" label={t("fields.primaryUser")} value={v.primaryUser} onChange={(id) => set("primaryUser", id)} />
        <EntityMultiSelect kind="user" label={t("fields.assignedTo")} value={v.assignedTo} onChange={(ids) => set("assignedTo", ids)} />
        <EntitySelect kind="team" label={t("fields.team")} value={v.team} onChange={(id) => set("team", id)} />
        <EntitySelect kind="workOrderCategory" label={t("fields.category")} value={v.category} onChange={(id) => set("category", id)} />
        <NumberInput
          label={t("fields.estimatedDuration")}
          min={0}
          value={v.estimatedDuration}
          onChange={(n) => set("estimatedDuration", typeof n === "number" ? n : 0)}
        />
      </SimpleGrid>
      <CustomFieldInputs entity="WORK_ORDER" value={v.customFields} onChange={(x) => set("customFields", x)} />
      <Switch
        label={t("fields.requiredSignature")}
        checked={v.requiredSignature}
        onChange={(e) => set("requiredSignature", e.currentTarget.checked)}
      />
      <Stack gap="xs">
        <FilePicker type="IMAGE" value={v.image} onChange={(files) => set("image", files.slice(-1))} />
        <FilePicker value={v.files} onChange={(files) => set("files", files)} />
      </Stack>
      {!pm && !template && (
        <>
          <Text fw={600} mt="xs">
            {t("fields.checklist")}
          </Text>
          <TaskEditor value={tasks} onChange={setTasks} />
        </>
      )}
    </FormModal>
  );
}
