import { Button, Card, Group, Stack, Text, TextInput } from "@mantine/core";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useGet, useRemove, useSave } from "../../api/hooks";
import { ConfirmButton } from "../../components/ConfirmButton";
import { FormModal } from "../../components/FormModal";
import { Empty, Failed, Loading } from "../../components/States";
import { draftFrom, taskBodies, TaskEditor, type Checklist, type TaskDraft } from "../../components/TaskEditor";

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
  const [tasks, setTasks] = useState<TaskDraft[]>(() => (list?.taskBases ?? []).map(draftFrom));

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
            taskBases: taskBodies(tasks),
          },
        })
      }
    >
      <TextInput label={t("checklists.name")} required value={name} onChange={(e) => setName(e.currentTarget.value)} />
      <TextInput label={t("checklists.category")} value={category} onChange={(e) => setCategory(e.currentTarget.value)} />
      <TextInput label={t("description")} value={description} onChange={(e) => setDescription(e.currentTarget.value)} />
      <TaskEditor value={tasks} onChange={setTasks} />
    </FormModal>
  );
}
