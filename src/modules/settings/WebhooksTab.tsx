import { Button, Card, Group, PasswordInput, Stack, Text } from "@mantine/core";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../api/client";
import { useGet, useRemove, useWrite } from "../../api/hooks";
import { ConfirmButton } from "../../components/ConfirmButton";
import { Empty, Failed, Loading } from "../../components/States";
import { formatDateTime } from "../../lib/format";
import { WebhookDialog } from "./WebhookDialog";
import type { Webhook } from "./webhooks";

export default function WebhooksTab() {
  const { t } = useTranslation("settings");
  const query = useGet<Webhook[]>("webhook-endpoints");
  const remove = useRemove("webhook-endpoints");
  const rotate = useWrite((id: number) => api.patch(`webhook-endpoints/${id}/rotate-secret`), "webhook-endpoints");
  const [editing, setEditing] = useState<Webhook | "new" | null>(null);

  if (query.isError) return <Failed error={query.error} onRetry={() => void query.refetch()} />;
  if (!query.data) return <Loading />;

  return (
    <Stack>
      <Group justify="flex-end">
        <Button leftSection={<Plus aria-hidden size={16} />} onClick={() => setEditing("new")}>
          {t("webhooks.add")}
        </Button>
      </Group>
      {query.data.length === 0 && <Empty message={t("webhooks.empty")} />}
      {query.data.map((hook) => (
        <Card key={hook.id} withBorder padding="sm">
          <Stack gap="xs">
            <Text fw={600} style={{ overflowWrap: "anywhere" }}>
              {hook.url}
            </Text>
            <Text size="sm">{t(`webhooks.events.${hook.event}`)}</Text>
            <Text size="sm" c="dimmed">
              {t("webhooks.lastTriggered", { date: formatDateTime(hook.lastTriggeredAt) })}
            </Text>
            <PasswordInput
              label={t("webhooks.secret")}
              value={hook.secret}
              readOnly
              visibilityToggleButtonProps={{ "aria-label": t("webhooks.showSecret"), tabIndex: 0 }}
            />
            <Group gap="xs">
              <Button variant="default" onClick={() => setEditing(hook)}>
                {t("common:actions.edit")}
              </Button>
              <ConfirmButton color="orange" message={t("webhooks.rotateConfirm")} onConfirm={() => rotate.mutateAsync(hook.id)}>
                {t("webhooks.rotate")}
              </ConfirmButton>
              <ConfirmButton onConfirm={() => remove.mutateAsync(hook.id)} />
            </Group>
          </Stack>
        </Card>
      ))}
      {editing && <WebhookDialog hook={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </Stack>
  );
}
