import { ActionIcon, Button, Card, Fieldset, Group, Select, Stack, TagsInput, Text, TextInput } from "@mantine/core";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useGet, useRemove, useSave } from "../../api/hooks";
import { ConfirmButton } from "../../components/ConfirmButton";
import { EntitySelect, ref } from "../../components/EntitySelect";
import { FormModal } from "../../components/FormModal";
import { Empty, Failed, Loading } from "../../components/States";

const TASK_TYPES = ["SUBTASK", "NUMBER", "TEXT", "INSPECTION", "MULTIPLE", "METER"] as const;
type TaskType = (typeof TASK_TYPES)[number];
type Checklist = {
  id: number;
  name: string;
  category?: string | null;
  description?: string | null;
  taskBases: {
    id: number;
    label: string;
    taskType: TaskType;
    options?: { label: string }[] | null;
    user?: { id: number } | null;
    asset?: { id: number } | null;
    meter?: { id: number } | null;
  }[];
};
type TaskDraft = {
  key: number;
  label: string;
  taskType: TaskType;
  options: string[];
  user: number | null;
  asset: number | null;
  meter: number | null;
};

export default function ChecklistsTab() {
  const { t } = useTranslation("settings");
  const query = useGet<Checklist[]>("checklists");
  const remove = useRemove("checklists");
  const [editing, setEditing] = useState<Checklist | "new" | null>(null);

  if (query.isError) return <Failed error={query.error} onRetry={() => void query.refetch()} />;
  if (!query.data) return <Loading />;

  return (
    <Stack>
      <Group justify="flex-end">
        <Button leftSection={<Plus aria-hidden size={16} />} onClick={() => setEditing("new")}>
          {t("checklists.add")}
        </Button>
      </Group>
      {query.data.length === 0 && <Empty message={t("checklists.empty")} />}
      {query.data.map((list) => (
        <Card key={list.id} withBorder padding="sm">
          <Group justify="space-between" gap="xs">
            <Stack gap={2} style={{ minWidth: 0 }}>
              <Text fw={600} style={{ overflowWrap: "anywhere" }}>
                {list.name}
              </Text>
              <Text size="sm" c="dimmed">
                {[list.category, t("checklists.count", { count: list.taskBases.length })].filter(Boolean).join(" · ")}
              </Text>
              {list.description && <Text size="sm">{list.description}</Text>}
            </Stack>
            <Group gap="xs">
              <Button variant="default" onClick={() => setEditing(list)}>
                {t("common:actions.edit")}
              </Button>
              <ConfirmButton onConfirm={() => remove.mutateAsync(list.id)} />
            </Group>
          </Group>
        </Card>
      ))}
      {editing && <ChecklistDialog list={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </Stack>
  );
}

function ChecklistDialog({ list, onClose }: { list: Checklist | null; onClose: () => void }) {
  const { t } = useTranslation("settings");
  const save = useSave<Record<string, unknown>>("checklists");
  const [name, setName] = useState(list?.name ?? "");
  const [category, setCategory] = useState(list?.category ?? "");
  const [description, setDescription] = useState(list?.description ?? "");
  const [tasks, setTasks] = useState<TaskDraft[]>(() =>
    (list?.taskBases ?? []).map((task, key) => ({
      key,
      label: task.label,
      taskType: task.taskType,
      options: task.options?.map((o) => o.label) ?? [],
      user: task.user?.id ?? null,
      asset: task.asset?.id ?? null,
      meter: task.meter?.id ?? null,
    })),
  );
  const nextKey = useRef(tasks.length);

  const patch = (key: number, values: Partial<TaskDraft>) =>
    setTasks((all) => all.map((task) => (task.key === key ? { ...task, ...values } : task)));
  const move = (index: number, by: number) =>
    setTasks((all) => {
      const next = [...all];
      [next[index], next[index + by]] = [next[index + by]!, next[index]!];
      return next;
    });

  return (
    <FormModal
      opened
      onClose={onClose}
      title={t(list ? "checklists.edit" : "checklists.add")}
      onSubmit={() =>
        save.mutateAsync({
          id: list?.id,
          values: {
            name: name.trim(),
            category: category.trim(),
            description: description.trim(),
            taskBases: tasks.map((task) => ({
              label: task.label.trim(),
              taskType: task.taskType,
              options: task.taskType === "MULTIPLE" ? task.options : [],
              user: ref(task.user),
              asset: ref(task.asset),
              meter: task.taskType === "METER" ? ref(task.meter) : null,
            })),
          },
        })
      }
    >
      <TextInput label={t("checklists.name")} required value={name} onChange={(e) => setName(e.currentTarget.value)} />
      <TextInput label={t("checklists.category")} value={category} onChange={(e) => setCategory(e.currentTarget.value)} />
      <TextInput label={t("description")} value={description} onChange={(e) => setDescription(e.currentTarget.value)} />
      {tasks.map((task, index) => (
        <Fieldset key={task.key} legend={t("checklists.task", { number: index + 1 })}>
          <Stack gap="xs">
            <TextInput
              label={t("checklists.taskLabel")}
              required
              value={task.label}
              onChange={(e) => patch(task.key, { label: e.currentTarget.value })}
            />
            <Select
              label={t("checklists.taskType")}
              allowDeselect={false}
              data={TASK_TYPES.map((value) => ({ value, label: t(`checklists.types.${value}`) }))}
              value={task.taskType}
              onChange={(v) => patch(task.key, { taskType: v as TaskType })}
            />
            {task.taskType === "MULTIPLE" && (
              <TagsInput
                label={t("customFields.options")}
                description={t("optionsHelp")}
                value={task.options}
                onChange={(options) => patch(task.key, { options })}
              />
            )}
            {task.taskType === "METER" && (
              <EntitySelect
                kind="meter"
                label={t("checklists.meter")}
                required
                value={task.meter}
                onChange={(meter) => patch(task.key, { meter })}
              />
            )}
            <EntitySelect kind="user" label={t("checklists.user")} value={task.user} onChange={(user) => patch(task.key, { user })} />
            <EntitySelect kind="asset" label={t("checklists.asset")} value={task.asset} onChange={(asset) => patch(task.key, { asset })} />
            <Group justify="flex-end" gap={4}>
              <ActionIcon variant="default" size={44} disabled={index === 0} aria-label={t("moveUp", { name: task.label })} onClick={() => move(index, -1)}>
                <ArrowUp aria-hidden size={18} />
              </ActionIcon>
              <ActionIcon variant="default" size={44} disabled={index === tasks.length - 1} aria-label={t("moveDown", { name: task.label })} onClick={() => move(index, 1)}>
                <ArrowDown aria-hidden size={18} />
              </ActionIcon>
              <ActionIcon variant="light" color="red" size={44} aria-label={t("common:actions.remove")} onClick={() => setTasks((all) => all.filter((x) => x.key !== task.key))}>
                <Trash2 aria-hidden size={18} />
              </ActionIcon>
            </Group>
          </Stack>
        </Fieldset>
      ))}
      <Button
        type="button"
        variant="default"
        leftSection={<Plus aria-hidden size={16} />}
        onClick={() =>
          setTasks((all) => [
            ...all,
            { key: nextKey.current++, label: "", taskType: "SUBTASK", options: [], user: null, asset: null, meter: null },
          ])
        }
      >
        {t("checklists.addTask")}
      </Button>
    </FormModal>
  );
}
