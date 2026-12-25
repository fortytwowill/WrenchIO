// Cards under a work order: checklist tasks, labor, extra costs, parts and comments.
import { Badge, Button, Card, Group, NumberInput, Select, Stack, Text, TextInput, Textarea, Title } from "@mantine/core";
import { DateTimePicker } from "@mantine/dates";
import { notifications } from "@mantine/notifications";
import { useQuery } from "@tanstack/react-query";
import { Plus, Play, Square } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../app/auth";
import { api } from "../../api/client";
import { useGet, useWrite } from "../../api/hooks";
import { useSendOrQueue } from "../../api/offline";
import { ConfirmButton } from "../../components/ConfirmButton";
import { EntitySelect, ref } from "../../components/EntitySelect";
import { FormModal } from "../../components/FormModal";
import { formatDateTime, formatHours, formatMoney } from "../../lib/format";
import { explain, labelOf, STATUSES, toIso } from "./api";

type Named = { id: number; name?: string; firstName?: string; lastName?: string };
type Task = {
  id: number;
  version: number;
  value: string | null;
  notes: string | null;
  taskBase: { label: string; taskType: "SUBTASK" | "NUMBER" | "TEXT" | "INSPECTION" | "MULTIPLE" | "METER"; options: { id: number; label: string }[] };
};
type Labor = {
  id: number;
  version: number;
  timerRunId: string | null;
  duration: number;
  startedAt: string;
  status: "STOPPED" | "RUNNING";
  assignedTo: Named | null;
  timeCategory: Named | null;
};
type Cost = { id: number; description: string; cost: number; date: string | null; category: Named | null };
type PartQuantity = { id: number; quantity: number; part: Named | null };
type Comment = { id: number; content: string; createdAt: string; system: boolean; user: Named | null; authorDeleted: boolean };

/** Shows a server refusal in a toast. Used for actions that do not sit inside a form. */
function useReport() {
  const { t } = useTranslation("work-orders");
  return (e: unknown) => notifications.show({ color: "red", autoClose: false, message: explain(e, t) });
}

function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <Card>
      <Stack>
        <Group justify="space-between" wrap="wrap" gap="xs">
          <Title order={2} size="h4">
            {title}
          </Title>
          {action}
        </Group>
        {children}
      </Stack>
    </Card>
  );
}

const hm = (seconds: number) => formatHours(seconds / 3600);

export function TasksCard({ woId, canEdit, action }: { woId: number; canEdit: boolean; action?: ReactNode }) {
  const { t } = useTranslation("work-orders");
  const tasks = useGet<Task[]>(`tasks/work-order/${woId}`);
  return (
    <Section title={t("tasks.title")} action={action}>
      {tasks.data?.length === 0 && <Text c="dimmed">{t("tasks.empty")}</Text>}
      {tasks.data?.map((task) => <TaskRow key={task.id} task={task} canEdit={canEdit} />)}
    </Section>
  );
}

function TaskRow({ task, canEdit }: { task: Task; canEdit: boolean }) {
  const { t } = useTranslation("work-orders");
  const report = useReport();
  const save = useWrite((value: string) => api.patch(`tasks/${task.id}`, { value, version: task.version }), "tasks");
  const [draft, setDraft] = useState(task.value ?? "");
  const commit = (value: string) => {
    if (value !== (task.value ?? "")) void save.mutateAsync(value).catch(report);
  };
  const { taskType, label, options } = task.taskBase;
  const choices =
    taskType === "SUBTASK"
      ? STATUSES.map((s) => ({ value: s, label: t(`status.${s}`) }))
      : taskType === "INSPECTION"
        ? ["PASS", "FLAG", "FAIL"].map((v) => ({ value: v, label: t(`inspection.${v}`) }))
        : taskType === "MULTIPLE"
          ? options.map((o) => ({ value: o.label, label: o.label }))
          : null;

  if (choices)
    return (
      <Select
        label={label}
        data={choices}
        value={task.value || null}
        disabled={!canEdit}
        allowDeselect={false}
        onChange={(v) => v && commit(v)}
      />
    );
  if (taskType === "METER")
    return (
      <Text>
        {label}: {task.value ?? "—"}
      </Text>
    );
  return (
    <TextInput
      label={label}
      disabled={!canEdit}
      value={draft}
      inputMode={taskType === "NUMBER" ? "decimal" : undefined}
      onChange={(e) => setDraft(e.currentTarget.value)}
      onBlur={() => commit(draft)}
    />
  );
}


export function TimeCard({ woId, canEdit }: { woId: number; canEdit: boolean }) {
  const { t } = useTranslation("work-orders");
  const { user } = useAuth();
  const report = useReport();
  const labors = useGet<Labor[]>(`labors/work-order/${woId}`);
  const start = useWrite(() => api.post(`labors/work-order/${woId}?start=true`), "labors", "work-orders");
  const stop = useWrite(
    (l: Labor) =>
      api.post(
        `labors/work-order/${woId}?start=false&laborId=${l.id}&timerRunId=${encodeURIComponent(l.timerRunId ?? "")}&version=${l.version}`,
      ),
    "labors",
    "work-orders",
  );
  const remove = useWrite((l: Labor) => api.del(`labors/${l.id}?version=${l.version}`), "labors");
  const running = labors.data?.find((l) => l.status === "RUNNING");
  const total = labors.data?.reduce((sum, l) => sum + l.duration, 0) ?? 0;

  return (
    <Section
      title={`${t("time.title")} · ${hm(total)}`}
      action={
        canEdit && (
          <Group gap="xs">
            {running ? (
              <Button color="orange" leftSection={<Square aria-hidden size={14} />} onClick={() => void stop.mutateAsync(running).catch(report)}>
                {t("time.stop")}
              </Button>
            ) : (
              <Button variant="light" leftSection={<Play aria-hidden size={14} />} onClick={() => void start.mutateAsync(undefined).catch(report)}>
                {t("time.start")}
              </Button>
            )}
            <AddTime woId={woId} userId={user?.id} rate={user?.rate ?? 0} />
          </Group>
        )
      }
    >
      {labors.data?.length === 0 && <Text c="dimmed">{t("time.empty")}</Text>}
      {labors.data?.map((l) => (
        <Group key={l.id} justify="space-between" wrap="nowrap" gap="xs">
          <Stack gap={0}>
            <Text size="sm" fw={600}>
              {hm(l.duration)} · {labelOf(l.assignedTo)}
            </Text>
            <Text size="xs" c="dimmed">
              {formatDateTime(l.startedAt)} {labelOf(l.timeCategory)}
            </Text>
          </Stack>
          <Group gap="xs" wrap="nowrap">
            {l.status === "RUNNING" && <Badge color="orange">{t("time.running")}</Badge>}
            {canEdit && l.status !== "RUNNING" && (
              <ConfirmButton size="compact-sm" onConfirm={() => remove.mutateAsync(l)} />
            )}
          </Group>
        </Group>
      ))}
    </Section>
  );
}

function AddTime({ woId, userId, rate }: { woId: number; userId?: number; rate: number }) {
  const { t } = useTranslation("work-orders");
  const [open, setOpen] = useState(false);
  const [startedAt, setStartedAt] = useState(() => new Date().toISOString());
  const [minutes, setMinutes] = useState(30);
  const [category, setCategory] = useState<number | null>(null);
  const add = useWrite(
    (body: object) => api.post("labors", body),
    "labors",
    "work-orders",
  );
  return (
    <>
      <Button variant="light" leftSection={<Plus aria-hidden size={14} />} onClick={() => setOpen(true)}>
        {t("time.add")}
      </Button>
      {open && (
        <FormModal
          opened
          onClose={() => setOpen(false)}
          title={t("time.add")}
          onSubmit={() =>
            add.mutateAsync({
              startedAt: toIso(startedAt),
              duration: Math.round(minutes * 60),
              hourlyRate: Math.round(rate),
              includeToTotalTime: true,
              assignedTo: userId ? { id: userId } : null,
              timeCategory: ref(category),
              workOrder: { id: woId },
            })
          }
        >
          <DateTimePicker
            label={t("time.startedAt")}
            required
            value={new Date(startedAt)}
            onChange={(v) => v && setStartedAt(toIso(v) ?? startedAt)}
          />
          <NumberInput label={t("time.minutes")} min={1} value={minutes} onChange={(v) => setMinutes(Number(v) || 0)} />
          <EntitySelect kind="timeCategory" label={t("time.category")} value={category} onChange={setCategory} />
        </FormModal>
      )}
    </>
  );
}

export function CostsCard({ woId, canEdit }: { woId: number; canEdit: boolean }) {
  const { t } = useTranslation("work-orders");
  const costs = useGet<Cost[]>(`additional-costs/work-order/${woId}`);
  const remove = useWrite((id: number) => api.del(`additional-costs/${id}`), "additional-costs", "work-orders");
  const total = costs.data?.reduce((sum, c) => sum + c.cost, 0) ?? 0;
  return (
    <Section
      title={`${t("costs.title")} · ${formatMoney(total)}`}
      action={canEdit && <AddCost woId={woId} />}
    >
      {costs.data?.length === 0 && <Text c="dimmed">{t("costs.empty")}</Text>}
      {costs.data?.map((c) => (
        <Group key={c.id} justify="space-between" wrap="nowrap" gap="xs">
          <Stack gap={0}>
            <Text size="sm" fw={600}>
              {c.description} · {formatMoney(c.cost)}
            </Text>
            <Text size="xs" c="dimmed">
              {formatDateTime(c.date)} {labelOf(c.category)}
            </Text>
          </Stack>
          {canEdit && (
            <ConfirmButton size="compact-sm" onConfirm={() => remove.mutateAsync(c.id)} />
          )}
        </Group>
      ))}
    </Section>
  );
}

function AddCost({ woId }: { woId: number }) {
  const { t } = useTranslation("work-orders");
  const [open, setOpen] = useState(false);
  const [description, setDescription] = useState("");
  const [cost, setCost] = useState(0);
  const [date, setDate] = useState(() => new Date().toISOString());
  const [category, setCategory] = useState<number | null>(null);
  const add = useWrite(
    (body: object) => api.post("additional-costs", body),
    "additional-costs",
    "work-orders",
  );
  return (
    <>
      <Button variant="light" leftSection={<Plus aria-hidden size={14} />} onClick={() => setOpen(true)}>
        {t("costs.add")}
      </Button>
      {open && (
        <FormModal
          opened
          onClose={() => setOpen(false)}
          title={t("costs.add")}
          onSubmit={() =>
            add.mutateAsync({
              description,
              cost,
              date: toIso(date),
              includeToTotalCost: true,
              category: ref(category),
              workOrder: { id: woId },
            })
          }
        >
          <TextInput label={t("costs.description")} required value={description} onChange={(e) => setDescription(e.currentTarget.value)} />
          <NumberInput label={t("costs.amount")} min={0} decimalScale={2} value={cost} onChange={(v) => setCost(Number(v) || 0)} />
          <DateTimePicker label={t("costs.date")} value={new Date(date)} onChange={(v) => v && setDate(toIso(v) ?? date)} />
          <EntitySelect kind="costCategory" label={t("costs.category")} value={category} onChange={setCategory} />
        </FormModal>
      )}
    </>
  );
}

export function PartsCard({ woId, canEdit }: { woId: number; canEdit: boolean }) {
  const { t } = useTranslation("work-orders");
  const report = useReport();
  const parts = useGet<PartQuantity[]>(`part-quantities/work-order/${woId}`);
  const ids = (parts.data ?? []).flatMap((p) => (p.part ? [p.part.id] : []));
  // The API replaces the whole set of part ids; quantities are patched one row at a time.
  const setIds = useWrite((next: number[]) => api.patch(`part-quantities/work-order/${woId}`, next), "part-quantities", "parts", "work-orders");
  const setQty = useWrite((p: PartQuantity) => api.patch(`part-quantities/${p.id}`, { quantity: p.quantity }), "part-quantities");
  return (
    <Section title={t("parts.title")}>
      {canEdit && (
        <EntitySelect
          kind="part"
          placeholder={t("parts.add")}
          aria-label={t("parts.add")}
          value={null}
          onChange={(id) => id && void setIds.mutateAsync([...ids, id]).catch(report)}
        />
      )}
      {parts.data?.length === 0 && <Text c="dimmed">{t("parts.empty")}</Text>}
      {parts.data?.map((p) => (
        <Group key={p.id} justify="space-between" wrap="nowrap" gap="xs">
          <Text size="sm" style={{ overflowWrap: "anywhere", minWidth: 0 }}>
            {labelOf(p.part)}
          </Text>
          <Group gap="xs" wrap="nowrap">
            <NumberInput
              aria-label={t("parts.quantity")}
              w={96}
              min={0}
              disabled={!canEdit}
              defaultValue={p.quantity}
              onBlur={(e) => {
                const quantity = Number(e.currentTarget.value);
                if (quantity !== p.quantity) void setQty.mutateAsync({ ...p, quantity }).catch(report);
              }}
            />
            {canEdit && (
              <Button
                variant="subtle"
                color="gray"
                size="compact-sm"
                onClick={() => void setIds.mutateAsync(ids.filter((x) => x !== p.part?.id)).catch(report)}
              >
                {t("actions.remove")}
              </Button>
            )}
          </Group>
        </Group>
      ))}
    </Section>
  );
}

export function CommentsCard({ woId, canComment }: { woId: number; canComment: boolean }) {
  const { t } = useTranslation("work-orders");
  const { user } = useAuth();
  const report = useReport();
  const comments = useQuery({
    queryKey: ["comments", woId],
    queryFn: () => api.post<Comment[]>(`comments/search/${woId}`),
  });
  const sendOrQueue = useSendOrQueue();
  const [sending, setSending] = useState(false);
  const remove = useWrite((id: number) => api.del(`comments/${id}`), "comments");
  const [draft, setDraft] = useState("");
  const send = () => {
    const content = draft.trim();
    if (!content) return;
    setSending(true);
    sendOrQueue({ method: "post", path: "comments", body: { workOrder: { id: woId }, content }, refresh: ["comments"] })
      .then(() => setDraft(""))
      .catch(report)
      .finally(() => setSending(false));
  };
  return (
    <Section title={t("comments.title")}>
      <Stack gap="xs">
        {comments.data?.length === 0 && <Text c="dimmed">{t("comments.empty")}</Text>}
        {comments.data?.map((c) => (
          <Stack key={c.id} gap={2}>
            <Group justify="space-between" wrap="nowrap" gap="xs">
              <Text size="xs" c="dimmed">
                {c.authorDeleted ? t("comments.deletedUser") : labelOf(c.user)} · {formatDateTime(c.createdAt)}
              </Text>
              {canComment && c.user?.id === user?.id && (
                <ConfirmButton size="compact-xs" onConfirm={() => remove.mutateAsync(c.id)} />
              )}
            </Group>
            <Text fs={c.system ? "italic" : undefined} c={c.system ? "dimmed" : undefined} style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
              {c.content}
            </Text>
          </Stack>
        ))}
      </Stack>
      {canComment && (
        <>
          <Textarea
            label={t("comments.placeholder")}
            autosize
            minRows={2}
            value={draft}
            onChange={(e) => setDraft(e.currentTarget.value)}
          />
          <Button style={{ alignSelf: "flex-end" }} disabled={!draft.trim()} loading={sending} onClick={send}>
            {t("comments.send")}
          </Button>
        </>
      )}
    </Section>
  );
}
