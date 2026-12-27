// Workload for a week: who has how many hours each day, and what still has to be scheduled.
import { ActionIcon, Anchor, Badge, Button, Card, Group, NumberInput, Paper, Progress, SimpleGrid, Stack, Text, TextInput, Title } from "@mantine/core";
import { useQuery } from "@tanstack/react-query";
import dayjs from "dayjs";
import { CalendarPlus, ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { api } from "../../api/client";
import { useWrite } from "../../api/hooks";
import type { ListParams } from "../../components/DataList";
import { EntityMultiSelect, EntitySelect } from "../../components/EntitySelect";
import { FormModal } from "../../components/FormModal";
import { Empty, QueryState } from "../../components/States";
import { formatDate, formatDay, formatHours } from "../../lib/format";
import type { StatusStatus } from "../../../server/lib/enums";
import { notifyError } from "../../lib/notify";

type WorkOrderRow = {
  id: number;
  title: string;
  status: StatusStatus;
  estimatedDuration: number;
  dueDate: string | null;
};
type Overview = {
  teamCapacityMinutes: number;
  teamAllocatedMinutes: number;
  days: {
    date: string;
    teamCapacityMinutes: number;
    teamAllocatedMinutes: number;
    users: { userId: number; fullName: string; capacityMinutes: number; allocatedMinutes: number; workOrders: WorkOrderRow[] }[];
  }[];
};

type Target = { wo: WorkOrderRow; date: string; userId: number | null };

export default function Workload({ params }: { params: ListParams }) {
  const { t } = useTranslation("work-orders");
  const start = dayjs(params.get("date") ?? undefined).startOf("week");
  const startDate = start.format("YYYY-MM-DD");
  const users = params.get("users")?.split(",").map(Number) ?? [];
  const query = `startDate=${startDate}&endDate=${start.add(6, "day").format("YYYY-MM-DD")}${users.length ? `&userIds=${users.join(",")}` : ""}`;
  // Keys start with "work-orders", so scheduling and status changes refresh both.
  const overview = useQuery({
    queryKey: ["work-orders", "workload", query],
    queryFn: () => api.get<Overview>(`workload/overview?${query}`),
  });
  const unscheduled = useQuery({
    queryKey: ["work-orders", "workload", "unscheduled"],
    queryFn: () => api.get<{ workOrders: WorkOrderRow[] }>("workload/unscheduled"),
  });
  const [target, setTarget] = useState<Target | null>(null);
  const go = (weeks: number) => params.set({ date: start.add(weeks, "week").format("YYYY-MM-DD") });

  const card = (wo: WorkOrderRow, date: string, userId: number | null) => (
    <Card key={wo.id} withBorder p={6}>
      <Group justify="space-between" wrap="nowrap" gap={4} align="flex-start">
        <Stack gap={0} style={{ minWidth: 0 }}>
          <Anchor component={Link} to={`/work-orders/${wo.id}`} size="sm" style={{ overflowWrap: "anywhere" }}>
            {wo.title}
          </Anchor>
          <Text size="xs" c="dimmed">
            {t(`common:statuses.${wo.status}`)} · {formatHours(wo.estimatedDuration)}
            {wo.dueDate && ` · ${formatDate(wo.dueDate)}`}
          </Text>
        </Stack>
        <ActionIcon
          variant="subtle"
          size={44}
          aria-label={t("workload.schedule", { name: wo.title })}
          onClick={() => setTarget({ wo, date, userId })}
        >
          <CalendarPlus aria-hidden size={18} />
        </ActionIcon>
      </Group>
    </Card>
  );
  const load = (allocated: number, capacity: number) => (
    <Stack gap={2}>
      <Text size="xs">
        {t("workload.load", { allocated: formatHours(allocated / 60), capacity: formatHours(capacity / 60) })}
      </Text>
      <Progress
        aria-hidden
        value={capacity ? Math.min(100, (allocated / capacity) * 100) : allocated ? 100 : 0}
        color={allocated > capacity ? "red" : undefined}
      />
      {allocated > capacity && (
        <Badge color="red" variant="light">
          {t("workload.over")}
        </Badge>
      )}
    </Stack>
  );

  return (
    <Stack>
      <Group justify="space-between" wrap="wrap">
        <Group gap="xs" wrap="nowrap">
          <ActionIcon variant="default" size={44} aria-label={t("calendar.previous")} onClick={() => go(-1)}>
            <ChevronLeft aria-hidden size={18} />
          </ActionIcon>
          <ActionIcon variant="default" size={44} aria-label={t("calendar.next")} onClick={() => go(1)}>
            <ChevronRight aria-hidden size={18} />
          </ActionIcon>
          <Text fw={600} aria-live="polite">
            {t("calendar.weekOf", { date: formatDate(start.toDate()) })}
          </Text>
        </Group>
        <EntityMultiSelect
          kind="user"
          aria-label={t("workload.people")}
          placeholder={t("workload.people")}
          value={users}
          onChange={(ids) => params.set({ users: ids.join(",") })}
          style={{ minWidth: 200 }}
        />
      </Group>

      <QueryState query={overview} rows={6}>
        {(data) => (
          <>
            {load(data.teamAllocatedMinutes, data.teamCapacityMinutes)}
            <SimpleGrid cols={{ base: 1, md: 2, xl: 4 }}>
              {data.days.map((day) => (
                <Paper key={day.date} withBorder p="xs" component="section" style={{ minWidth: 0 }}>
                  <Stack gap="xs">
                    <Title order={2} size="h5">
                      {formatDay(day.date)}
                    </Title>
                    {load(day.teamAllocatedMinutes, day.teamCapacityMinutes)}
                    {day.users
                      .filter((u) => u.workOrders.length || users.includes(u.userId))
                      .map((u) => (
                        <Stack key={u.userId} gap={4}>
                          <Text size="sm" fw={600}>
                            {u.fullName}
                          </Text>
                          {load(u.allocatedMinutes, u.capacityMinutes)}
                          {u.workOrders.map((wo) => card(wo, day.date, u.userId))}
                        </Stack>
                      ))}
                  </Stack>
                </Paper>
              ))}
            </SimpleGrid>
          </>
        )}
      </QueryState>

      <Title order={2} size="h4">
        {t("workload.unscheduled")}
      </Title>
      <QueryState query={unscheduled} rows={2}>
        {({ workOrders }) =>
          workOrders.length === 0 ? (
            <Empty message={t("workload.noneUnscheduled")} />
          ) : (
            <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }}>{workOrders.map((wo) => card(wo, startDate, null))}</SimpleGrid>
          )
        }
      </QueryState>
      {target && <ScheduleForm target={target} onClose={() => setTarget(null)} />}
    </Stack>
  );
}

function ScheduleForm({ target, onClose }: { target: Target; onClose: () => void }) {
  const { t } = useTranslation("work-orders");
  const [date, setDate] = useState(target.date);
  const [userId, setUserId] = useState(target.userId);
  const [hours, setHours] = useState(target.wo.estimatedDuration || 1);
  const schedule = useWrite(
    (body: { localDate: string | null; primaryUserId: number | null; estimatedDuration?: number }) =>
      api.patch(`workload/work-orders/${target.wo.id}/schedule`, body),
    "work-orders",
  );
  return (
    <FormModal
      opened
      onClose={onClose}
      title={t("workload.schedule", { name: target.wo.title })}
      onSubmit={async () => {
        if (!userId) throw new Error(t("workload.pickPerson"));
        await schedule.mutateAsync({ localDate: date, primaryUserId: userId, estimatedDuration: hours });
      }}
    >
      <TextInput type="date" label={t("workload.date")} required value={date} onChange={(e) => setDate(e.currentTarget.value)} />
      <EntitySelect kind="user" label={t("workload.person")} required value={userId} onChange={setUserId} />
      <NumberInput
        label={t("fields.estimatedDuration")}
        description={t("fields.hours")}
        min={0}
        step={0.5}
        value={hours}
        onChange={(v) => setHours(Number(v) || 0)}
      />
      {target.userId !== null && (
        <Button
          variant="default"
          onClick={() =>
            void schedule
              .mutateAsync({ localDate: null, primaryUserId: null })
              .then(onClose)
              .catch(notifyError)
          }
        >
          {t("workload.unschedule")}
        </Button>
      )}
    </FormModal>
  );
}
