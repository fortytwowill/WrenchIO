import { Button, Card, Group, Stack, Text } from "@mantine/core";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useGet, useRemove } from "../../api/hooks";
import { ConfirmButton } from "../../components/ConfirmButton";
import { Empty, Failed, Loading } from "../../components/States";
import { family } from "./model";
import { WorkflowDialog, type Workflow } from "./WorkflowDialog";

export default function Workflows() {
  const { t } = useTranslation("workflows");
  const query = useGet<Workflow[]>("workflows");
  const remove = useRemove("workflows");
  const [editing, setEditing] = useState<Workflow | "new" | null>(null);

  if (query.isError) return <Failed error={query.error} onRetry={() => void query.refetch()} />;
  if (!query.data) return <Loading />;

  return (
    <Stack>
      <Group justify="flex-end">
        <Button leftSection={<Plus aria-hidden size={16} />} onClick={() => setEditing("new")}>
          {t("add")}
        </Button>
      </Group>
      {query.data.length === 0 && <Empty message={t("empty")} />}
      {query.data.map((workflow) => (
        <Card key={workflow.id} withBorder padding="sm">
          <Group justify="space-between" gap="xs">
            <Stack gap={2} style={{ minWidth: 0 }}>
              <Text fw={600} style={{ overflowWrap: "anywhere" }}>
                {workflow.title}
              </Text>
              <Text size="sm" c="dimmed">
                {t(`triggers.${workflow.mainCondition}`)} → {t(`actions.${String(workflow.action[`${family(workflow.mainCondition)}Action`])}`)}
              </Text>
            </Stack>
            <Group gap="xs">
              <Button variant="default" onClick={() => setEditing(workflow)}>
                {t("common:actions.edit")}
              </Button>
              <ConfirmButton onConfirm={() => remove.mutateAsync(workflow.id)} />
            </Group>
          </Group>
        </Card>
      ))}
      {editing && <WorkflowDialog workflow={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </Stack>
  );
}
