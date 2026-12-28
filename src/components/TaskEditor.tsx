// Checklist authoring, shared by work orders, preventive maintenance and saved checklists.
import { ActionIcon, Button, Group, Paper, Select, SimpleGrid, Stack, TagsInput, Text, TextInput } from "@mantine/core";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../api/client";
import { useGet, useWrite } from "../api/hooks";
import { EntitySelect } from "./EntitySelect";
import { ref } from "../lib/refs";
import { FormModal } from "./FormModal";
import { Failed, Loading } from "./States";
import { TaskType } from "../../server/lib/enums";

export type TaskBase = {
  id: number;
  label: string;
  taskType: TaskType;
  options?: { label: string }[] | null;
  user?: { id: number } | null;
  asset?: { id: number } | null;
  meter?: { id: number } | null;
};

export type Checklist = {
  id: number;
  name: string;
  category: string | null;
  description: string | null;
  taskBases: TaskBase[];
};

export type TaskDraft = {
  key: string;
  label: string;
  taskType: TaskType;
  user: number | null;
  asset: number | null;
  meter: number | null;
  options: string[];
};

export const draftFrom = (base?: TaskBase): TaskDraft => ({
  key: crypto.randomUUID(),
  label: base?.label ?? "",
  taskType: base?.taskType ?? "SUBTASK",
  user: base?.user?.id ?? null,
  asset: base?.asset?.id ?? null,
  meter: base?.meter?.id ?? null,
  options: base?.options?.map((o) => o.label) ?? [],
});

/** The tasks as the API takes them. Order is kept. */
export const taskBodies = (drafts: TaskDraft[]) =>
  drafts.map((d) => ({
    label: d.label.trim(),
    taskType: d.taskType,
    user: ref(d.user),
    asset: ref(d.asset),
    meter: d.taskType === "METER" ? ref(d.meter) : null,
    options: d.taskType === "MULTIPLE" ? d.options : [],
  }));

export function TaskEditor({ value, onChange }: { value: TaskDraft[]; onChange: (value: TaskDraft[]) => void }) {
  const { t } = useTranslation("work-orders");
  const checklists = useGet<Checklist[]>("checklists");
  const set = (key: string, patch: Partial<TaskDraft>) =>
    onChange(value.map((d) => (d.key === key ? { ...d, ...patch } : d)));
  const move = (from: number, to: number) => {
    const next = [...value];
    next.splice(to, 0, ...next.splice(from, 1));
    onChange(next);
  };

  return (
    <Stack gap="sm">
      {value.map((d, i) => {
        const name = d.label || t("tasks.number", { number: i + 1 });
        return (
          <Paper key={d.key} withBorder p="sm">
            <Stack gap="xs">
              <SimpleGrid cols={{ base: 1, sm: 2 }}>
                <TextInput
                  label={t("tasks.label")}
                  required
                  value={d.label}
                  onChange={(e) => set(d.key, { label: e.currentTarget.value })}
                />
                <Select
                  label={t("tasks.type")}
                  allowDeselect={false}
                  data={TaskType.map((v) => ({ value: v, label: t(`tasks.types.${v}`) }))}
                  value={d.taskType}
                  onChange={(v) => v && set(d.key, { taskType: v as TaskType })}
                />
                {d.taskType === "MULTIPLE" && (
                  <TagsInput
                    label={t("tasks.options")}
                    description={t("tasks.optionsHelp")}
                    value={d.options}
                    onChange={(options) => set(d.key, { options })}
                  />
                )}
                {d.taskType === "METER" && (
                  <EntitySelect
                    kind="meter"
                    label={t("tasks.meter")}
                    required
                    value={d.meter}
                    onChange={(meter) => set(d.key, { meter })}
                  />
                )}
                <EntitySelect
                  kind="user"
                  label={t("tasks.user")}
                  value={d.user}
                  onChange={(user) => set(d.key, { user })}
                />
                <EntitySelect
                  kind="asset"
                  label={t("tasks.asset")}
                  value={d.asset}
                  onChange={(asset) => set(d.key, { asset })}
                />
              </SimpleGrid>
              <Group justify="flex-end" gap="xs">
                <ActionIcon
                  variant="default"
                  size={44}
                  disabled={i === 0}
                  aria-label={t("tasks.moveUp", { name })}
                  onClick={() => move(i, i - 1)}
                >
                  <ArrowUp aria-hidden size={18} />
                </ActionIcon>
                <ActionIcon
                  variant="default"
                  size={44}
                  disabled={i === value.length - 1}
                  aria-label={t("tasks.moveDown", { name })}
                  onClick={() => move(i, i + 1)}
                >
                  <ArrowDown aria-hidden size={18} />
                </ActionIcon>
                <ActionIcon
                  variant="default"
                  color="red"
                  size={44}
                  aria-label={t("tasks.removeNamed", { name })}
                  onClick={() => onChange(value.filter((x) => x.key !== d.key))}
                >
                  <Trash2 aria-hidden size={18} />
                </ActionIcon>
              </Group>
            </Stack>
          </Paper>
        );
      })}
      {value.length === 0 && <Text c="dimmed">{t("tasks.none")}</Text>}
      <Group align="flex-end" wrap="wrap">
        <Button variant="light" leftSection={<Plus aria-hidden size={16} />} onClick={() => onChange([...value, draftFrom()])}>
          {t("tasks.add")}
        </Button>
        {!!checklists.data?.length && (
          <Select
            aria-label={t("tasks.applyChecklist")}
            placeholder={t("tasks.applyChecklist")}
            searchable
            value={null}
            data={checklists.data.map((c) => ({ value: String(c.id), label: c.name }))}
            onChange={(id) => {
              const list = checklists.data?.find((c) => String(c.id) === id);
              if (list) onChange([...value, ...list.taskBases.map(draftFrom)]);
            }}
          />
        )}
      </Group>
    </Stack>
  );
}

/** Loads the tasks at `path`, edits them, and writes the whole list back. */
export function TaskEditModal({ path, onClose }: { path: string; onClose: () => void }) {
  const { t } = useTranslation("work-orders");
  const tasks = useGet<{ taskBase: TaskBase }[]>(path);
  const save = useWrite((drafts: TaskDraft[]) => api.patch(path, taskBodies(drafts)), "tasks");
  const [edited, setEdited] = useState<TaskDraft[] | null>(null);
  const [initial, setInitial] = useState<TaskDraft[] | null>(null);
  if (tasks.data && !initial) setInitial(tasks.data.map((x) => draftFrom(x.taskBase)));
  const drafts = edited ?? initial;

  return (
    <FormModal
      opened
      onClose={onClose}
      title={t("tasks.edit")}
      onSubmit={async () => {
        // Without the current list, saving would delete every task.
        if (!drafts) throw new Error(t("common:state.error"));
        await save.mutateAsync(drafts);
      }}
    >
      {drafts ? (
        <TaskEditor value={drafts} onChange={setEdited} />
      ) : tasks.isError ? (
        <Failed error={tasks.error} onRetry={() => void tasks.refetch()} />
      ) : (
        <Loading />
      )}
    </FormModal>
  );
}
