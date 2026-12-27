import { Alert, Anchor, Badge, Button, Group, SimpleGrid, Stack, Text } from "@mantine/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router";
import { useAuth } from "../../app/auth";
import { api } from "../../api/client";
import { useGet, useRemove, useSave, useWrite } from "../../api/hooks";
import { CustomFieldList } from "../../components/CustomFields";
import { ConfirmButton } from "../../components/ConfirmButton";
import { Field } from "../../components/Field";
import { FileList } from "../../components/Files";
import { PageHeader } from "../../components/PageHeader";
import { Failed, Loading, QueryState } from "../../components/States";
import { formatDate, formatDay, personName } from "../../lib/format";
import { PermissionEntity } from "../../app/permissions";
import { TaskEditModal } from "../../components/TaskEditor";
import PMForm from "./PMForm";
import { pmToValues, scheduleFields, weekdayName } from "./lib";
import type { PreventiveMaintenance } from "./types";
import { notifyError } from "../../lib/notify";

export default function PMPage() {
  const { id } = useParams();
  const pmId = Number(id);
  const { t, i18n } = useTranslation("preventive-maintenances");
  const { canCreate, canEdit, canDelete } = useAuth();
  const navigate = useNavigate();
  const query = useGet<PreventiveMaintenance>(`preventive-maintenances/${pmId}`, Number.isFinite(pmId));
  const recent = useGet<{ id: number; title: string; createdAt: string }[]>(`preventive-maintenances/${pmId}/recent-work-orders`, Number.isFinite(pmId));
  const remove = useRemove("preventive-maintenances");
  const save = useSave<{ schedule: ReturnType<typeof scheduleFields> }>("preventive-maintenances");
  const trigger = useWrite(
    (_: void) => api.post<{ id: number }>(`preventive-maintenances/${pmId}/trigger-work-order`, {}),
    "preventive-maintenances",
    "work-orders",
  );
  const tasks = useGet<{ id: number; taskBase: { label: string } }[]>(
    `tasks/preventive-maintenance/${pmId}`,
    Number.isFinite(pmId),
  );
  const [editing, setEditing] = useState(false);
  const [duplicating, setDuplicating] = useState(false);
  const [editingTasks, setEditingTasks] = useState(false);

  if (query.isPending) return <Loading />;
  if (query.isError) return <Failed error={query.error} onRetry={() => void query.refetch()} />;
  const pm = query.data;
  const editable = canEdit(PermissionEntity.PREVENTIVE_MAINTENANCES, pm);
  const paused = pm.schedule.disabled;
  const { schedule } = pm;

  return (
    <>
      <PageHeader
        title={pm.name}
        back="/preventive-maintenances"
        actions={
          <>
            {editable && (
              <Button variant="default" onClick={() => setEditing(true)}>
                {t("actions.edit")}
              </Button>
            )}
            {editable && (
              <Button
                loading={trigger.isPending}
                onClick={() =>
                  void trigger.mutateAsync().then(({ id }) => navigate(`/work-orders/${id}`)).catch(notifyError)
                }
              >
                {t("actions.trigger")}
              </Button>
            )}
            {editable && paused && (
              <Button
                variant="light"
                loading={save.isPending}
                onClick={() =>
                  void save.mutateAsync({ id: pm.id, values: { schedule: scheduleFields(pmToValues(pm)) } }).catch(notifyError)
                }
              >
                {t("actions.resume")}
              </Button>
            )}
            {canCreate(PermissionEntity.PREVENTIVE_MAINTENANCES) && (
              <Button variant="default" onClick={() => setDuplicating(true)}>
                {t("common:actions.duplicate")}
              </Button>
            )}
            {canDelete(PermissionEntity.PREVENTIVE_MAINTENANCES, pm) && (
              <ConfirmButton
                message={t("messages.confirmDelete")}
                onConfirm={async () => {
                  await remove.mutateAsync(pmId);
                  navigate("/preventive-maintenances");
                }}
              >
                {t("actions.deletePM")}
              </ConfirmButton>
            )}
          </>
        }
      />
      <Stack>
        <Group>
          <Badge color={paused ? "yellow" : "green"} variant="light">
            {t(`status.${paused ? "PAUSED" : "ACTIVE"}`)}
          </Badge>
        </Group>
        {paused && <Alert color="yellow">{t("messages.paused")}</Alert>}
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <Field label={t("fields.customId")}>{pm.customId}</Field>
          <Field label={t("fields.nextWorkOrderDate")}>{formatDate(pm.nextWorkOrderDate)}</Field>
          <Field label={t("fields.every")}>
            {t("everyUnit", { count: schedule.frequency, unit: t(`unit.${schedule.recurrenceType}`) })}
          </Field>
          <Field label={t("fields.basedOn")}>{t(`basedOn.${schedule.recurrenceBasedOn}`)}</Field>
          <Field label={t("fields.startsOn")}>{formatDay(schedule.startsOn)}</Field>
          <Field label={t("fields.endsOn")}>{formatDay(schedule.endsOn)}</Field>
          <Field label={t("fields.dueDateDelay")}>{schedule.dueDateDelay ?? null}</Field>
          <Field label={t("fields.days")}>
            {schedule.daysOfWeek?.length
              ? schedule.daysOfWeek.map((d) => weekdayName(i18n.language, d)).join(", ")
              : null}
          </Field>
        </SimpleGrid>
        <Text fw={600} mt="xs">
          {t("fields.workOrder")}
        </Text>
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <Field label={t("fields.title")}>{pm.title}</Field>
          <Field label={t("fields.priority")}>{t(`common:priorities.${pm.priority}`)}</Field>
          <Field label={t("fields.asset")}>
            {pm.asset && (
              <Anchor component={Link} to={`/assets/${pm.asset.id}`}>
                {pm.asset.name}
              </Anchor>
            )}
          </Field>
          <Field label={t("fields.location")}>
            {pm.location && (
              <Anchor component={Link} to={`/locations/${pm.location.id}`}>
                {pm.location.name}
              </Anchor>
            )}
          </Field>
          <Field label={t("fields.primaryUser")}>{pm.primaryUser ? personName(pm.primaryUser) : null}</Field>
          <Field label={t("fields.team")}>{pm.team?.name}</Field>
          <Field label={t("fields.category")}>{pm.category?.name}</Field>
          <Field label={t("fields.estimatedDuration")}>{pm.estimatedDuration || null}</Field>
        </SimpleGrid>
        <Field label={t("fields.description")}>{pm.description}</Field>
        <CustomFieldList values={pm.customFieldValues} />
        <Group justify="space-between" mt="xs">
          <Text fw={600}>{t("fields.checklist")}</Text>
          {editable && (
            <Button variant="light" onClick={() => setEditingTasks(true)}>
              {t("actions.editChecklist")}
            </Button>
          )}
        </Group>
        <QueryState query={tasks} rows={2}>
          {(data) =>
            data.length ? (
              <Stack gap={4}>
                {data.map((task) => (
                  <Text key={task.id} size="sm">
                    • {task.taskBase.label}
                  </Text>
                ))}
              </Stack>
            ) : (
              <Text c="dimmed">{t("messages.noTasks")}</Text>
            )
          }
        </QueryState>
        {pm.files.length > 0 && (
          <Field label={t("fields.files")}>
            <FileList files={pm.files} />
          </Field>
        )}
        <Text fw={600} mt="xs">
          {t("recent.title")}
        </Text>
        {recent.isPending ? (
          <Loading rows={2} />
        ) : recent.data?.length ? (
          <Stack gap="xs">
            {recent.data.map((wo) => (
              <Anchor key={wo.id} component={Link} to={`/work-orders/${wo.id}`}>
                {wo.title} · {formatDate(wo.createdAt)}
              </Anchor>
            ))}
          </Stack>
        ) : (
          <Text c="dimmed">{t("recent.none")}</Text>
        )}
      </Stack>
      {editing && <PMForm pm={pm} onClose={() => setEditing(false)} />}
      {duplicating && <PMForm template={pm} onClose={() => setDuplicating(false)} />}
      {editingTasks && <TaskEditModal path={`tasks/preventive-maintenance/${pm.id}`} onClose={() => setEditingTasks(false)} />}
    </>
  );
}
