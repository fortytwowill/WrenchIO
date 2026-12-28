// Rules that open a work order when a reading crosses a threshold.
import { ActionIcon, Button, Card, Group, Stack, Text } from "@mantine/core";
import { Pencil } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../api/client";
import { useGet, useWrite } from "../../api/hooks";
import { useAuth } from "../../app/auth";
import { PermissionEntity } from "../../app/permissions";
import { ConfirmButton } from "../../components/ConfirmButton";
import { QueryState } from "../../components/States";
import { formatNumber } from "../../lib/format";
import { TriggerFormModal } from "./TriggerForm";
import type { MeterShowDTO, TriggerShowDTO } from "./types";

export function Triggers({ meter, canEdit }: { meter: MeterShowDTO; canEdit: boolean }) {
  const { t } = useTranslation(["meters", "common"]);
  const { canCreate } = useAuth();
  const canWrite = canEdit && canCreate(PermissionEntity.WORK_ORDERS);
  const query = useGet<TriggerShowDTO[]>(`work-order-meter-triggers/meter/${meter.id}`);
  const remove = useWrite((id: number) => api.del(`work-order-meter-triggers/${id}`), "work-order-meter-triggers");
  // null: closed; "new": adding; a trigger: editing it.
  const [open, setOpen] = useState<TriggerShowDTO | "new" | null>(null);

  return (
    <Stack>
      <Text fw={600}>{t("triggers.title")}</Text>
      {canWrite && (
        <Group>
          <Button variant="default" onClick={() => setOpen("new")}>
            {t("triggers.add")}
          </Button>
        </Group>
      )}
      <QueryState query={query} rows={2} empty={t("triggers.empty")}>
        {(data) =>
          data.map((trigger) => (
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
                    {canWrite && (
                      <ActionIcon
                        variant="default"
                        size={44}
                        aria-label={t("triggers.editNamed", { name: trigger.name })}
                        onClick={() => setOpen(trigger)}
                      >
                        <Pencil aria-hidden size={16} />
                      </ActionIcon>
                    )}
                    <ConfirmButton onConfirm={() => remove.mutateAsync(trigger.id)} />
                  </Group>
                )}
              </Group>
            </Card>
          ))
        }
      </QueryState>
      {open && <TriggerFormModal meter={meter} record={open === "new" ? undefined : open} onClose={() => setOpen(null)} />}
    </Stack>
  );
}
