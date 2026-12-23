import { Anchor, Button, Group, Image, NumberInput, Stack, Table, Text } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router";
import { api } from "../../api/client";
import { useGet, useRemove, useWrite } from "../../api/hooks";
import { useAuth } from "../../app/auth";
import { ConfirmButton } from "../../components/ConfirmButton";
import { CustomFieldList } from "../../components/CustomFields";
import { Field } from "../../components/Field";
import { PageHeader } from "../../components/PageHeader";
import { Forbidden } from "../../components/StateScreen";
import { Empty, Failed, Loading } from "../../components/States";
import { formatDateTime, formatNumber, personName } from "../../lib/format";
import { PermissionEntity } from "../../models/owns/role";
import { MeterFormModal } from "./MeterForm";
import { ReadingChart } from "./ReadingChart";
import { Triggers } from "./Triggers";
import type { MeterShowDTO, ReadingRow } from "./types";

const P = PermissionEntity.METERS;

export default function MeterDetail() {
  const { id } = useParams();
  const meterId = Number(id);
  const { t } = useTranslation(["meters", "common"]);
  const { canView, canEdit, canDelete, user } = useAuth();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const allowed = canView(P);
  const meter = useGet<MeterShowDTO>(`meters/${meterId}`, allowed);
  const readings = useGet<ReadingRow[]>(`readings/meter/${meterId}`, allowed);
  const remove = useRemove("meters");

  if (!allowed) return <Forbidden />;
  if (meter.isPending) return <Loading />;
  if (meter.isError || !meter.data) return <Failed error={meter.error} onRetry={() => void meter.refetch()} />;
  const m = meter.data;
  // Same rule as the server: creator, assigned, or edit-other.
  const editReadings = canEdit(P, m) || m.users.some((u) => u.id === user?.id);

  return (
    <Stack>
      <PageHeader
        back="/meters"
        title={m.name}
        actions={
          <>
            {canEdit(P, m) && (
              <Button variant="default" leftSection={<Pencil aria-hidden size={16} />} onClick={() => setEditing(true)}>
                {t("common:actions.edit")}
              </Button>
            )}
            {canDelete(P, m) && (
              <ConfirmButton
                onConfirm={async () => {
                  await remove.mutateAsync(m.id);
                  navigate("/meters");
                }}
              />
            )}
          </>
        }
      />
      {m.image && <Image src={m.image.url} alt={m.name} mah={240} maw={360} fit="contain" radius="md" />}
      <Field label={t("fields.unit")}>{m.unit}</Field>
      <Field label={t("fields.updateFrequency")}>{m.updateFrequency}</Field>
      <Field label={t("fields.asset")}>
        {m.asset && (
          <Anchor component={Link} to={`/assets/${m.asset.id}`}>
            {m.asset.name}
          </Anchor>
        )}
      </Field>
      <Field label={t("fields.location")}>
        {m.location && (
          <Anchor component={Link} to={`/locations/${m.location.id}`}>
            {m.location.name}
          </Anchor>
        )}
      </Field>
      <Field label={t("fields.users")}>{m.users.map(personName).join(", ")}</Field>
      <Field label={t("fields.meterCategory")}>{m.meterCategory?.name}</Field>
      <CustomFieldList values={m.customFieldValues} />

      <ReadingsSection meterId={meterId} unit={m.unit} readings={readings} editable={editReadings} />

      <Triggers meter={m} canEdit={canEdit(P, m)} />

      {editing && <MeterFormModal record={m} onClose={() => setEditing(false)} />}
    </Stack>
  );
}

function ReadingsSection({
  meterId,
  unit,
  readings,
  editable,
}: {
  meterId: number;
  unit: string;
  readings: { data?: ReadingRow[]; isPending: boolean; isError: boolean; error: unknown; refetch: () => unknown };
  editable: boolean;
}) {
  const { t } = useTranslation(["meters", "common"]);
  const [value, setValue] = useState<number | string>("");
  // A reading can fire a trigger, which opens a work order.
  const add = useWrite(
    (v: number) => api.post("readings", { value: v, meter: { id: meterId } }),
    "readings",
    "meters",
    "work-orders",
  );
  const removeReading = useWrite((id: number) => api.del(`readings/${id}`), "readings", "meters");

  const submit = async () => {
    if (value === "") return;
    try {
      await add.mutateAsync(Number(value));
      setValue("");
    } catch (e) {
      notifications.show({ color: "red", autoClose: false, message: (e instanceof Error && e.message) || t("common:state.error") });
    }
  };

  return (
    <Stack>
      <Text fw={600}>{t("readings.title")}</Text>
      {editable && (
        <Group align="flex-end">
          <NumberInput
            label={t("fields.value")}
            value={value}
            onChange={setValue}
            required
            w={200}
          />
          <Button leftSection={<Plus aria-hidden size={16} />} loading={add.isPending} onClick={() => void submit()}>
            {t("readings.add")}
          </Button>
        </Group>
      )}
      {readings.isError && !readings.data ? (
        <Failed error={readings.error} onRetry={() => void readings.refetch()} />
      ) : !readings.data ? (
        <Loading rows={2} />
      ) : readings.data.length === 0 ? (
        <Empty message={t("readings.empty")} />
      ) : (
        <>
        <ReadingChart readings={readings.data} unit={unit} />
        <Table.ScrollContainer minWidth={320}>
          <Table verticalSpacing="sm">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t("fields.createdAt")}</Table.Th>
                <Table.Th>{t("fields.value")}</Table.Th>
                <Table.Th aria-label={t("common:actions.delete")} />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {[...readings.data]
                .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
                .map((r) => (
                  <Table.Tr key={r.id}>
                    <Table.Td>{formatDateTime(r.createdAt)}</Table.Td>
                    <Table.Td>{formatNumber(r.value, 6)}</Table.Td>
                    <Table.Td>
                      {editable && (
                        <ConfirmButton size="compact-sm" message={t("readings.delete")} onConfirm={() => removeReading.mutateAsync(r.id)} />
                      )}
                    </Table.Td>
                  </Table.Tr>
                ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
        </>
      )}
    </Stack>
  );
}
