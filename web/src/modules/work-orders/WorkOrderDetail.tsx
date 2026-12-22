import { Anchor, Button, Card, Group, Image, Input, Paper, SimpleGrid, Stack, Text, Textarea, Title } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import { Archive, ArchiveRestore, Pencil } from "lucide-react";
import { useRef, useState, type PointerEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router";
import { useAuth } from "../../app/auth";
import { api } from "../../api/client";
import { useRemove, useSave } from "../../api/hooks";
import { useSendOrQueue } from "../../api/offline";
import { useQueryClient } from "@tanstack/react-query";
import { ConfirmButton } from "../../components/ConfirmButton";
import { Field } from "../../components/Field";
import { FormModal } from "../../components/FormModal";
import { FileList } from "../../components/Files";
import { PageHeader } from "../../components/PageHeader";
import { Empty, Failed, Loading } from "../../components/States";
import { formatDateTime } from "../../lib/format";
import { PermissionEntity } from "../../models/owns/role";
import {
  explain,
  formBody,
  formFrom,
  labelOf,
  useWorkOrder,
  type Status,
  type WOBody,
  type WorkOrder,
} from "./api";
import { StatusBadge } from "./WorkOrderList";
import { WorkOrderForm } from "./WorkOrderForm";
import { CommentsCard, CostsCard, PartsCard, TasksCard, TimeCard } from "./Sections";

/** One main action per status, plus the other allowed moves. Completing opens the completion dialog. */
const MAIN: Record<Status, Status> = { OPEN: "IN_PROGRESS", ON_HOLD: "IN_PROGRESS", IN_PROGRESS: "COMPLETE", COMPLETE: "OPEN" };
const OTHERS: Record<Status, Status[]> = { OPEN: ["ON_HOLD"], ON_HOLD: ["COMPLETE"], IN_PROGRESS: ["ON_HOLD"], COMPLETE: [] };

export default function WorkOrderDetail() {
  const { id } = useParams();
  const woId = Number(id);
  const { t } = useTranslation("work-orders");
  const { canView, canEdit, canDelete } = useAuth();
  const navigate = useNavigate();
  const phone = useMediaQuery("(max-width: 48em)");
  const wo = useWorkOrder(woId);
  const save = useSave<WOBody>("work-orders");
  const remove = useRemove("work-orders");
  const [editing, setEditing] = useState(false);

  if (!canView(PermissionEntity.WORK_ORDERS)) return <Empty message={t("common:notAllowed")} />;
  if (wo.isError && !wo.data) return <Failed error={wo.error} onRetry={() => void wo.refetch()} />;
  if (!wo.data) return <Loading />;
  const w = wo.data;
  const editable = canEdit(PermissionEntity.WORK_ORDERS, w);

  const toggleArchive = () =>
    save
      .mutateAsync({ id: w.id, values: formBody({ ...formFrom(w), archived: !w.archived }) })
      .catch((e: unknown) => notifications.show({ color: "red", autoClose: false, message: explain(e, t) }));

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
        <StatusBadge status={w.status} />
        <Text size="sm" c="dimmed">
          {t(`priorities.${w.priority}`)}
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
                {labelOf(w.asset)}
              </Anchor>
            )}
          </Field>
          <Field label={t("fields.location")}>
            {w.location && (
              <Anchor component={Link} to={`/locations/${w.location.id}`}>
                {labelOf(w.location)}
              </Anchor>
            )}
          </Field>
          <Field label={t("fields.team")}>{labelOf(w.team)}</Field>
          <Field label={t("fields.primaryUser")}>{labelOf(w.primaryUser)}</Field>
          <Field label={t("fields.assignees")}>{w.assignedTo.map(labelOf).join(", ")}</Field>
          <Field label={t("fields.category")}>{labelOf(w.category)}</Field>
          <Field label={t("fields.customers")}>
            {w.customers.map((c) => (
              <Anchor key={c.id} component={Link} to={`/customers/${c.id}`} mr="xs">
                {labelOf(c)}
              </Anchor>
            ))}
          </Field>
          <Field label={t("fields.createdAt")}>{formatDateTime(w.createdAt)}</Field>
        </SimpleGrid>
      </Card>

      {(w.image || w.files.length > 0) && (
        <Card>
          <Stack>
            <Title order={2} size="h4">
              {t("fields.files")}
            </Title>
            {w.image?.url && <Image src={w.image.url} alt={w.image.name} radius="md" mah={240} fit="contain" />}
            <FileList files={w.files} />
          </Stack>
        </Card>
      )}

      {w.status === "COMPLETE" && (
        <Card>
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <Field label={t("fields.completedBy")}>{labelOf(w.completedBy)}</Field>
            <Field label={t("fields.completedOn")}>{formatDateTime(w.completedOn)}</Field>
            <Field label={t("fields.feedback")}>{w.feedback}</Field>
            <Field label={t("fields.signature")}>
              {w.signature && <Image src={w.signature} alt={t("fields.signature")} mah={120} fit="contain" />}
            </Field>
          </SimpleGrid>
        </Card>
      )}

      <TasksCard woId={w.id} canEdit={editable} />
      <TimeCard woId={w.id} canEdit={editable} />
      <CostsCard woId={w.id} canEdit={editable} />
      <PartsCard woId={w.id} canEdit={editable} />
      <CommentsCard woId={w.id} />

      {editable && !w.archived && <StatusBar wo={w} phone={!!phone} />}
      {editing && <WorkOrderForm record={w} onClose={() => setEditing(false)} />}
    </Stack>
  );
}

function StatusBar({ wo, phone }: { wo: WorkOrder; phone: boolean }) {
  const { t } = useTranslation("work-orders");
  const [completing, setCompleting] = useState(false);
  const sendOrQueue = useSendOrQueue();
  const client = useQueryClient();
  // Works with no signal: the new status shows at once and is sent later.
  const change = async (body: { status: Status; feedback?: string; signature?: string }) => {
    const path = `work-orders/${wo.id}`;
    const result = await sendOrQueue({
      method: "patch",
      path: `${path}/change-status`,
      body,
      refresh: ["work-orders", "labors"],
    });
    if (result === "queued")
      client.setQueryData<WorkOrder>(["work-orders", "get", path], (old) => old && { ...old, status: body.status });
  };
  const move = (status: Status) =>
    status === "COMPLETE"
      ? setCompleting(true)
      : change({ status }).catch((e: unknown) =>
          notifications.show({ color: "red", autoClose: false, message: explain(e, t) }),
        );

  const main = MAIN[wo.status];
  const mainLabel: Record<Status, string> = {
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
        style={phone ? { position: "fixed", left: 0, right: 0, bottom: 72, zIndex: 100 } : undefined}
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

function CompleteForm({
  wo,
  onSubmit,
  onClose,
}: {
  wo: WorkOrder;
  onSubmit: (body: { feedback?: string; signature?: string }) => Promise<unknown>;
  onClose: () => void;
}) {
  const { t } = useTranslation("work-orders");
  const [feedback, setFeedback] = useState("");
  const [signature, setSignature] = useState<string | null>(null);
  return (
    <FormModal
      opened
      onClose={onClose}
      title={t("complete.title")}
      submitLabel={t("actions.complete")}
      onSubmit={() => onSubmit({ feedback: feedback.trim() || undefined, signature: signature ?? undefined })}
    >
      <Textarea
        label={t("complete.feedback")}
        autosize
        minRows={2}
        value={feedback}
        onChange={(e) => setFeedback(e.currentTarget.value)}
      />
      <Input.Wrapper label={t("complete.signature")} description={wo.requiredSignature ? t("complete.signatureRequired") : undefined}>
        <SignaturePad onChange={setSignature} />
      </Input.Wrapper>
    </FormModal>
  );
}

/** Finger or mouse drawing. Emits a PNG data URL, or null after clearing. */
function SignaturePad({ onChange }: { onChange: (dataUrl: string | null) => void }) {
  const { t } = useTranslation("work-orders");
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);

  const at = (e: PointerEvent<HTMLCanvasElement>) => {
    const el = canvas.current!;
    const box = el.getBoundingClientRect();
    return [((e.clientX - box.left) * el.width) / box.width, ((e.clientY - box.top) * el.height) / box.height] as const;
  };
  const ctx = () => canvas.current!.getContext("2d")!;

  return (
    <Stack gap={4}>
      <canvas
        ref={canvas}
        width={600}
        height={180}
        aria-label={t("complete.signature")}
        style={{ width: "100%", height: 180, border: "1px solid var(--mantine-color-default-border)", borderRadius: 8, touchAction: "none", background: "white" }}
        onPointerDown={(e) => {
          drawing.current = true;
          const [x, y] = at(e);
          const c = ctx();
          c.lineWidth = 2.5;
          c.lineCap = "round";
          c.strokeStyle = "#111";
          c.beginPath();
          c.moveTo(x, y);
        }}
        onPointerMove={(e) => {
          if (!drawing.current) return;
          const [x, y] = at(e);
          ctx().lineTo(x, y);
          ctx().stroke();
        }}
        onPointerUp={() => {
          if (!drawing.current) return;
          drawing.current = false;
          onChange(canvas.current!.toDataURL("image/png"));
        }}
      />
      <Button
        variant="subtle"
        size="compact-sm"
        style={{ alignSelf: "flex-start" }}
        onClick={() => {
          const el = canvas.current!;
          ctx().clearRect(0, 0, el.width, el.height);
          onChange(null);
        }}
      >
        {t("complete.clearSignature")}
      </Button>
    </Stack>
  );
}
