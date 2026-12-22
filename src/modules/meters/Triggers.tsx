// Rules that open a work order when a reading crosses a threshold.
import { ActionIcon, Button, Card, Group, Stack, Text } from "@mantine/core";
import { Pencil } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../api/client";
import { useGet, useWrite } from "../../api/hooks";
import { ConfirmButton } from "../../components/ConfirmButton";
import { Empty, Failed, Loading } from "../../components/States";
import { formatNumber } from "../../lib/format";
import { TriggerFormModal } from "./TriggerForm";
import type { MeterShowDTO, TriggerShowDTO } from "./types";

export function Triggers({ meter, canEdit }: { meter: MeterShowDTO; canEdit: boolean }) {
  const { t } = useTranslation(["meters", "common"]);
  const query = useGet<TriggerShowDTO[]>(`work-order-meter-triggers/meter/${meter.id}`);
  const remove = useWrite((id: number) => api.del(`work-order-meter-triggers/${id}`), "work-order-meter-triggers");
  // null: closed; "new": adding; a trigger: editing it.
  const [open, setOpen] = useState<TriggerShowDTO | "new" | null>(null);

  return (
    <Stack>
      <Text fw={600}>{t("triggers.title")}</Text>
      {canEdit && (
        <Group>
          <Button variant="default" onClick={() => setOpen("new")}>
            {t("triggers.add")}
          </Button>
        </Group>
      )}
      {query.isError && !query.data ? (
        <Failed error={query.error} onRetry={() => void query.refetch()} />
      ) : !query.data ? (
        <Loading rows={2} />
      ) : query.data.length === 0 ? (
        <Empty message={t("triggers.empty")} />
      ) : (
        query.data.map((trigger) => (
          <Card key={trigger.id} padding="sm">
            <Group justify="space-between">
              <Stack gap={2}>
                <Text fw={600} style={{ overflowWrap: "anywhere" }}>
                  {trigger.name}
                </Text>
                <Text size="sm">
                  {t(`triggers.when.${trigger.triggerCondition}`, { value: formatNumber(trigger.value), unit: meter.unit })}
                </Text>
                <Text size="sm" c="dimmed">
                  {t("triggers.opens", { title: trigger.title })}
                </Text>
              </Stack>
              {canEdit && (
                <Group gap="xs">
                  <ActionIcon
                    variant="default"
                    size={44}
                    aria-label={t("triggers.editNamed", { name: trigger.name })}
                    onClick={() => setOpen(trigger)}
                  >
                    <Pencil aria-hidden size={16} />
                  </ActionIcon>
                  <ConfirmButton onConfirm={() => remove.mutateAsync(trigger.id)} />
                </Group>
              )}
            </Group>
          </Card>
        ))
      )}
      {open && <TriggerFormModal meter={meter} record={open === "new" ? undefined : open} onClose={() => setOpen(null)} />}
    </Stack>
  );
}
