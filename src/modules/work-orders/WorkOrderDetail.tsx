import { Anchor, Button, Card, Group, Image, Paper, SimpleGrid, Stack, Text, Title } from "@mantine/core";
import { usePhone } from "../../lib/use-phone";
import { Archive, ArchiveRestore, Copy, FileText, ListChecks, Pencil, Send } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router";
import { useAuth } from "../../app/auth";
import { api } from "../../api/client";
import { useRemove, useSave, useWrite } from "../../api/hooks";
import { CustomFieldList } from "../../components/CustomFields";
import { ConfirmButton } from "../../components/ConfirmButton";
import { Field } from "../../components/Field";
import { FileList, FilePicker, type UploadedFile } from "../../components/Files";
import { PageHeader } from "../../components/PageHeader";
import { Forbidden } from "../../components/StateScreen";
import { Failed, Loading } from "../../components/States";
import { formatDateTime, nameOf } from "../../lib/format";
import { PermissionEntity } from "../../app/permissions";
import { isOnWorkOrder, useWorkOrder, type WorkOrder } from "./api";
import type { StatusStatus } from "../../../server/lib/enums";
import { WorkOrderStatusBadge } from "../../components/status";
import { notifyError } from "../../lib/notify";
import { LinksCard } from "./Links";
import { LinkedPurchaseOrders } from "../../components/RelatedOrders";
import { DownloadReport, SendReport } from "./Report";
import { TaskEditModal } from "../../components/TaskEditor";
import { CompleteForm, useStatusChange } from "./status";
import { WorkOrderForm } from "./WorkOrderForm";
import { CommentsCard, CostsCard, PartsCard, TasksCard, TimeCard } from "./Sections";

/** One main action per status, plus the other allowed moves. Completing opens the completion dialog. */
const MAIN: Record<StatusStatus, StatusStatus> = { OPEN: "IN_PROGRESS", ON_HOLD: "IN_PROGRESS", IN_PROGRESS: "COMPLETE", COMPLETE: "OPEN" };
const OTHERS: Record<StatusStatus, StatusStatus[]> = { OPEN: ["ON_HOLD"], ON_HOLD: ["COMPLETE"], IN_PROGRESS: ["ON_HOLD"], COMPLETE: [] };

export default function WorkOrderDetail() {
  const { id } = useParams();
  const woId = Number(id);
  const { t } = useTranslation("work-orders");
  const { canView, canCreate, canEdit, canDelete, user } = useAuth();
  const navigate = useNavigate();
  const phone = usePhone();
  const wo = useWorkOrder(woId);
  const save = useSave<{ archived: boolean }>("work-orders");
  const remove = useRemove("work-orders");
  const [editing, setEditing] = useState(false);
  const [dialog, setDialog] = useState<"duplicate" | "report" | "send" | "tasks" | null>(null);
  const close = () => setDialog(null);

  if (!canView(PermissionEntity.WORK_ORDERS)) return <Forbidden />;
  if (wo.isError && !wo.data) return <Failed error={wo.error} onRetry={() => void wo.refetch()} />;
  if (!wo.data) return <Loading />;
  const w = wo.data;
  const editable = canEdit(PermissionEntity.WORK_ORDERS, w) || isOnWorkOrder(w, user?.id);
  // A requester may talk on the work order raised from their request.
  const canComment = editable || (!!user && w.parentRequest?.createdBy === user.id);

  const toggleArchive = () =>
    save.mutateAsync({ id: w.id, values: { archived: !w.archived } }).catch(notifyError);

  return (
    <Stack>
      <PageHeader
        back="/work-orders"
        title={`${w.customId ? `${w.customId} · ` : ""}${w.title}`}
        actions={
          <>
            {editable && (
              <Button variant="default" leftSection={<Pencil aria-hidden size={16} />} onClick={() => setEditing(true)}>
                {t("actions.edit")}
              </Button>
            )}
            {editable && (
              <Button
                variant="default"
                leftSection={w.archived ? <ArchiveRestore aria-hidden size={16} /> : <Archive aria-hidden size={16} />}
                onClick={() => void toggleArchive()}
              >
                {w.archived ? t("actions.unarchive") : t("actions.archive")}
              </Button>
            )}
            {canCreate(PermissionEntity.WORK_ORDERS) && (
              <Button variant="default" leftSection={<Copy aria-hidden size={16} />} onClick={() => setDialog("duplicate")}>
                {t("actions.duplicate")}
              </Button>
            )}
            <Button variant="default" leftSection={<FileText aria-hidden size={16} />} onClick={() => setDialog("report")}>
              {t("report.open")}
            </Button>
            {editable && (
              <Button variant="default" leftSection={<Send aria-hidden size={16} />} onClick={() => setDialog("send")}>
                {t("report.send")}
              </Button>
            )}
            {canDelete(PermissionEntity.WORK_ORDERS, w) && (
              <ConfirmButton
                message={t("confirmDeleteWorkOrder")}
                onConfirm={async () => {
                  await remove.mutateAsync(w.id);
                  navigate("/work-orders");
                }}
              />
            )}
          </>
        }
      />

      <Group gap="xs">
        <WorkOrderStatusBadge status={w.status} />
        <Text size="sm" c="dimmed">
          {t(`common:priorities.${w.priority}`)}
        </Text>
        {w.archived && <Text size="sm" c="dimmed">{t("fields.archived")}</Text>}
      </Group>

      <Card>
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <Field label={t("fields.description")}>{w.description}</Field>
          <Stack gap="sm">
            <Field label={t("fields.dueDate")}>{formatDateTime(w.dueDate)}</Field>
            <Field label={t("fields.estimatedStart")}>{formatDateTime(w.estimatedStartDate)}</Field>
            <Field label={t("fields.estimatedDuration")}>
              {w.estimatedDuration ? `${w.estimatedDuration} ${t("fields.hours")}` : null}
            </Field>
          </Stack>
          <Field label={t("fields.asset")}>
            {w.asset && (
              <Anchor component={Link} to={`/assets/${w.asset.id}`}>
                {nameOf(w.asset)}
              </Anchor>
            )}
          </Field>
          <Field label={t("fields.location")}>
            {w.location && (
              <Anchor component={Link} to={`/locations/${w.location.id}`}>
                {nameOf(w.location)}
              </Anchor>
            )}
          </Field>
          <Field label={t("fields.team")}>{nameOf(w.team)}</Field>
          <Field label={t("fields.primaryUser")}>{nameOf(w.primaryUser)}</Field>
          <Field label={t("fields.assignees")}>{w.assignedTo.map(nameOf).join(", ")}</Field>
          <Field label={t("fields.category")}>{nameOf(w.category)}</Field>
          <Field label={t("fields.customers")}>
            {w.customers.map((c) => (
              <Anchor key={c.id} component={Link} to={`/customers/${c.id}`} mr="xs">
                {nameOf(c)}
              </Anchor>
            ))}
          </Field>
          <Field label={t("fields.createdAt")}>{formatDateTime(w.createdAt)}</Field>
        </SimpleGrid>
        <CustomFieldList values={w.customFieldValues} />
      </Card>

      {(w.image || w.files.length > 0 || editable) && <FilesCard wo={w} editable={editable} />}

      {w.status === "COMPLETE" && (
        <Card>
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <Field label={t("fields.completedBy")}>{nameOf(w.completedBy)}</Field>
            <Field label={t("fields.completedOn")}>{formatDateTime(w.completedOn)}</Field>
            <Field label={t("fields.feedback")}>{w.feedback}</Field>
            <Field label={t("fields.signature")}>
              {w.signature && <Image src={w.signature} alt={t("fields.signature")} mah={120} fit="contain" />}
            </Field>
          </SimpleGrid>
        </Card>
      )}

      <TasksCard
        woId={w.id}
        canEdit={editable}
        action={
          editable && (
            <Button variant="light" leftSection={<ListChecks aria-hidden size={14} />} onClick={() => setDialog("tasks")}>
              {t("tasks.edit")}
            </Button>
          )
        }
      />
      <TimeCard woId={w.id} canEdit={editable} />
      <CostsCard woId={w.id} canEdit={editable} />
      <PartsCard woId={w.id} canEdit={editable} />
      <LinksCard woId={w.id} canEdit={editable} />
      {canView(PermissionEntity.PURCHASE_ORDERS) && <LinkedPurchaseOrders woId={w.id} canAdd={editable} />}
      <CommentsCard woId={w.id} canComment={canComment} />

      {editable && !w.archived && <StatusBar wo={w} phone={!!phone} />}
      {editing && <WorkOrderForm record={w} onClose={() => setEditing(false)} />}
      {dialog === "duplicate" && <WorkOrderForm template={w} onClose={close} />}
      {dialog === "tasks" && <TaskEditModal path={`tasks/work-order/${w.id}`} onClose={close} />}
      {dialog === "report" && <DownloadReport woId={w.id} fileName={`${w.customId || w.id}.pdf`} onClose={close} />}
      {dialog === "send" && <SendReport woId={w.id} linked={w.customers} onClose={close} />}
    </Stack>
  );
}

/** Attachments can be added and removed without opening the whole form. */
function FilesCard({ wo, editable }: { wo: WorkOrder; editable: boolean }) {
  const { t } = useTranslation("work-orders");
  // The picker hands back the whole list; send only what changed.
  const save = useWrite(async (next: UploadedFile[]) => {
    const added = next.filter((f) => !wo.files.some((x) => x.id === f.id));
    if (added.length) await api.patch(`work-orders/files/${wo.id}/add`, added.map((f) => ({ id: f.id })));
    for (const f of wo.files.filter((x) => !next.some((n) => n.id === x.id)))
      await api.del(`work-orders/files/${wo.id}/${f.id}/remove`);
  }, "work-orders");
  return (
    <Card>
      <Stack>
        <Title order={2} size="h4">
          {t("fields.files")}
        </Title>
        {wo.image?.url && <Image src={wo.image.url} alt={wo.image.name} radius="md" mah={240} fit="contain" />}
        {editable ? (
          <FilePicker
            value={wo.files}
            onChange={(files) =>
              void save
                .mutateAsync(files).catch(notifyError)
            }
          />
        ) : (
          <FileList files={wo.files} />
        )}
      </Stack>
    </Card>
  );
}

function StatusBar({ wo, phone }: { wo: WorkOrder; phone: boolean }) {
  const { t } = useTranslation("work-orders");
  const [completing, setCompleting] = useState(false);
  const change = useStatusChange(wo);
  const move = (status: StatusStatus) =>
    status === "COMPLETE"
      ? setCompleting(true)
      : change({ status }).catch(notifyError);

  const main = MAIN[wo.status];
  const mainLabel: Record<StatusStatus, string> = {
    OPEN: t("actions.start"),
    ON_HOLD: t("actions.resume"),
    IN_PROGRESS: t("actions.complete"),
    COMPLETE: t("actions.reopen"),
  };

  return (
    <>
      <Paper
        withBorder
        shadow="md"
        p="xs"
        style={phone ? { position: "fixed", left: 0, right: 0, bottom: "calc(var(--tabbar-height) + 12px)", zIndex: 100 } : undefined}
      >
        <Group gap="xs" wrap="nowrap">
          {OTHERS[wo.status].map((to) => (
            <Button key={to} variant="default" style={{ flex: 1 }} onClick={() => void move(to)}>
              {t(`actions.to.${to}`)}
            </Button>
          ))}
          <Button size="lg" style={{ flex: 2 }} onClick={() => void move(main)}>
            {mainLabel[wo.status]}
          </Button>
        </Group>
      </Paper>
      {completing && (
        <CompleteForm
          wo={wo}
          onSubmit={(body) => change({ status: "COMPLETE", ...body })}
          onClose={() => setCompleting(false)}
        />
      )}
    </>
  );
}
