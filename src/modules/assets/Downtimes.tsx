import { ActionIcon, Button, Group, Stack, Text, TextInput } from "@mantine/core";
import { Pencil } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../api/client";
import { useGet, useWrite } from "../../api/hooks";
import { useAuth } from "../../app/auth";
import { ConfirmButton } from "../../components/ConfirmButton";
import { fromDateInput, toDateInput } from "../../components/CustomFields";
import { FormModal } from "../../components/FormModal";
import { Empty, Failed, Loading } from "../../components/States";
import { formatDateTime, formatHours } from "../../lib/format";
import { PermissionEntity } from "../../models/owns/role";

type Downtime = { id: number; startsOn: string; duration: number; createdBy?: number | null };

const P = PermissionEntity.ASSETS;

export function Downtimes({ assetId }: { assetId: number }) {
  const { t } = useTranslation(["assets", "common"]);
  const { canCreate, canEdit, canDelete } = useAuth();
  const query = useGet<Downtime[]>(`asset-downtimes/asset/${assetId}`);
  const remove = useWrite((id: number) => api.del(`asset-downtimes/${id}`), "asset-downtimes", "assets", "analytics");
  // null: closed; {}: adding; a row: editing it.
  const [open, setOpen] = useState<Partial<Downtime> | null>(null);

  return (
    <Stack>
      {canCreate(P) && (
        <Group>
          <Button variant="default" onClick={() => setOpen({})}>
            {t("downtime.add")}
          </Button>
        </Group>
      )}
      {query.isError && !query.data ? (
        <Failed error={query.error} onRetry={() => void query.refetch()} />
      ) : !query.data ? (
        <Loading rows={2} />
      ) : query.data.length === 0 ? (
        <Empty message={t("downtime.empty")} />
      ) : (
        query.data.map((d) => (
          <Group key={d.id} justify="space-between">
            <Text size="sm">
              {formatDateTime(d.startsOn)} · {t("downtime.duration")}: {formatHours(d.duration / 3600)}
            </Text>
            <Group gap="xs">
              {canEdit(P, d) && (
                <ActionIcon variant="default" size={44} aria-label={t("downtime.edit")} onClick={() => setOpen(d)}>
                  <Pencil aria-hidden size={16} />
                </ActionIcon>
              )}
              {canDelete(P, d) && <ConfirmButton onConfirm={() => remove.mutateAsync(d.id)} />}
            </Group>
          </Group>
        ))
      )}
      {open && <DowntimeModal assetId={assetId} record={open} onClose={() => setOpen(null)} />}
    </Stack>
  );
}

function DowntimeModal({ assetId, record, onClose }: { assetId: number; record: Partial<Downtime>; onClose: () => void }) {
  const { t } = useTranslation(["assets", "common"]);
  const seconds = record.duration ?? 0;
  const [startsOn, setStartsOn] = useState(toDateInput(record.startsOn, true));
  const [hours, setHours] = useState(String(Math.floor(seconds / 3600)));
  const [minutes, setMinutes] = useState(String(Math.floor((seconds % 3600) / 60)));
  const save = useWrite(
    (body: object) =>
      record.id
        ? api.patch(`asset-downtimes/${record.id}`, body)
        : api.post("asset-downtimes", { ...body, asset: { id: assetId } }),
    "asset-downtimes",
    "assets",
    "analytics",
  );
  return (
    <FormModal
      opened
      onClose={onClose}
      title={t(record.id ? "downtime.edit" : "downtime.add")}
      onSubmit={() =>
        save.mutateAsync({ startsOn: fromDateInput(startsOn), duration: Number(hours) * 3600 + Number(minutes) * 60 })
      }
    >
      <TextInput
        type="datetime-local"
        label={t("downtime.startsOn")}
        required
        value={startsOn}
        onChange={(e) => setStartsOn(e.currentTarget.value)}
      />
      <Group grow>
        <TextInput type="number" min={0} label={t("downtime.hours")} value={hours} onChange={(e) => setHours(e.currentTarget.value)} />
        <TextInput
          type="number"
          min={0}
          max={59}
          label={t("downtime.minutes")}
          value={minutes}
          onChange={(e) => setMinutes(e.currentTarget.value)}
        />
      </Group>
    </FormModal>
  );
}
