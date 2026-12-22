import { Card, Group, Progress, SegmentedControl, SimpleGrid, Stack, Text, Title } from "@mantine/core";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import { useAuth } from "../../app/auth";
import { api } from "../../api/client";
import { PageHeader } from "../../components/PageHeader";
import { Empty, Failed } from "../../components/States";
import { PermissionEntity } from "../../models/owns/role";

type WOStats = { total: number; complete: number; compliant: number; avgCycleTime: number; mtta: number };
type WOIncompleteStats = { total: number; averageAge: number };
type WOStatuses = { open: number; onHold: number; inProgress: number; complete: number };
type PriorityKey = "none" | "low" | "medium" | "high";
type WOStatsByPriority = Record<PriorityKey, { count: number; estimatedHours: number }>;
type AssetStats = { downtime: number; availability: number; downtimeEvents: number };

const PRIORITIES: PriorityKey[] = ["high", "medium", "low", "none"];
const RANGES = [
  { key: "30", days: 30 },
  { key: "90", days: 90 },
  { key: "365", days: 365 },
] as const;

/** The server caches these results per date range, so a new work order can take a while to show. */
function useStat<T>(path: string, body: object, enabled: boolean) {
  return useQuery({
    queryKey: ["analytics", path, body],
    queryFn: () => api.post<T>(`analytics/${path}`, body),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export default function Analytics() {
  const { t, i18n } = useTranslation("analytics");
  const { canView } = useAuth();
  const [params, setParams] = useSearchParams();
  const allowed = canView(PermissionEntity.ANALYTICS);
  const range = RANGES.find((r) => r.key === params.get("range")) ?? RANGES[0];
  const period = useMemo(() => {
    const end = new Date();
    return { start: new Date(end.getTime() - range.days * 86_400_000).toISOString(), end: end.toISOString() };
  }, [range.days]);

  const complete = useStat<WOStats>("work-orders/complete/overview", period, allowed);
  const incomplete = useStat<WOIncompleteStats>("work-orders/incomplete/overview", period, allowed);
  const statuses = useStat<WOStatuses>("work-orders/incomplete/statuses", period, allowed);
  const priorities = useStat<WOStatsByPriority>("work-orders/incomplete/priority", period, allowed);
  const assets = useStat<AssetStats>("assets/overview", period, allowed);
  // Overdue is a current count, not limited to the selected range.
  const overdue = useQuery({
    queryKey: ["analytics", "overdue", period.end],
    queryFn: () =>
      api.post<{ totalElements: number }>("work-orders/search", {
        filterFields: [
          { field: "status", operation: "in", values: ["OPEN", "ON_HOLD", "IN_PROGRESS"], enumName: "STATUS" },
          { field: "dueDate", operation: "le", value: period.end, enumName: "JS_DATE" },
        ],
        pageNum: 0,
        pageSize: 1,
      }),
    enabled: allowed,
  });

  if (!allowed) return <Empty message={t("common:notAllowed")} />;

  const fmt = (n: number, digits = 0) => new Intl.NumberFormat(i18n.language, { maximumFractionDigits: digits }).format(n);
  const count = (n: number | undefined) => (n === undefined ? "—" : fmt(n));
  const days = (n: number | undefined) => (n === undefined ? "—" : t("unit.days", { value: fmt(n) }));
  const hours = (n: number | undefined, digits = 0) => (n === undefined ? "—" : t("unit.hours", { value: fmt(n, digits) }));
  const percent = (n: number | undefined) => (n === undefined ? "—" : t("unit.percent", { value: fmt(n) }));

  const openTotal = (statuses.data?.open ?? 0) + (statuses.data?.inProgress ?? 0) + (statuses.data?.onHold ?? 0);
  const priorityMax = Math.max(1, ...PRIORITIES.map((p) => priorities.data?.[p].count ?? 0));
  const compliance = complete.data && complete.data.complete > 0 ? (complete.data.compliant / complete.data.complete) * 100 : undefined;
  const error = complete.error ?? statuses.error;

  return (
    <Stack>
      <PageHeader
        title={t("title")}
        actions={
          <SegmentedControl
            value={range.key}
            onChange={(v) =>
              setParams(
                (prev) => {
                  const next = new URLSearchParams(prev);
                  next.set("range", v);
                  return next;
                },
                { replace: true },
              )
            }
            data={RANGES.map((r) => ({ value: r.key, label: t(`range.d${r.key}`) }))}
          />
        }
      />
      {error && <Failed error={error} onRetry={() => void complete.refetch()} />}

      <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }}>
        <Card withBorder>
          <Title order={2} size="h4" mb="sm">
            {t("sections.workOrders")}
          </Title>
          <Stack gap="xs">
            <Stat label={t("stats.open")} value={count(statuses.data?.open)} />
            <Stat label={t("stats.inProgress")} value={count(statuses.data?.inProgress)} />
            <Stat label={t("stats.onHold")} value={count(statuses.data?.onHold)} />
            <Stat label={t("stats.overdue")} value={count(overdue.data?.totalElements)} />
            <Stat label={t("stats.completed")} value={count(complete.data?.complete)} />
          </Stack>
        </Card>

        <Card withBorder>
          <Title order={2} size="h4" mb="sm">
            {t("sections.byStatus")}
          </Title>
          <Stack gap="sm">
            <Bar label={t("stats.open")} value={statuses.data?.open ?? 0} max={openTotal} detail={count(statuses.data?.open)} />
            <Bar label={t("stats.inProgress")} value={statuses.data?.inProgress ?? 0} max={openTotal} detail={count(statuses.data?.inProgress)} />
            <Bar label={t("stats.onHold")} value={statuses.data?.onHold ?? 0} max={openTotal} detail={count(statuses.data?.onHold)} />
          </Stack>
        </Card>

        <Card withBorder>
          <Title order={2} size="h4" mb="sm">
            {t("sections.byPriority")}
          </Title>
          <Stack gap="sm">
            {PRIORITIES.map((p) => (
              <Bar
                key={p}
                label={t(`priority.${p}`)}
                value={priorities.data?.[p].count ?? 0}
                max={priorityMax}
                detail={`${count(priorities.data?.[p].count)} · ${hours(priorities.data?.[p].estimatedHours, 1)}`}
              />
            ))}
          </Stack>
        </Card>

        <Card withBorder>
          <Title order={2} size="h4" mb="sm">
            {t("sections.completion")}
          </Title>
          <Stack gap="xs">
            <Stat label={t("stats.avgCycleTime")} value={days(complete.data?.avgCycleTime)} />
            <Stat label={t("stats.mtta")} value={hours(complete.data?.mtta, 1)} />
            <Stat label={t("stats.compliance")} value={percent(compliance)} />
          </Stack>
        </Card>

        <Card withBorder>
          <Title order={2} size="h4" mb="sm">
            {t("sections.downtime")}
          </Title>
          <Stack gap="xs">
            <Stat label={t("stats.downtime")} value={hours(assets.data && assets.data.downtime / 3600, 1)} />
            <Stat label={t("stats.availability")} value={percent(assets.data?.availability)} />
            <Stat label={t("stats.downtimeEvents")} value={count(assets.data?.downtimeEvents)} />
          </Stack>
        </Card>

        <Card withBorder>
          <Title order={2} size="h4" mb="sm">
            {t("sections.age")}
          </Title>
          <Stack gap="xs">
            <Stat label={t("stats.openCount")} value={count(incomplete.data?.total)} />
            <Stat label={t("stats.avgAge")} value={days(incomplete.data?.averageAge)} />
          </Stack>
        </Card>
      </SimpleGrid>
    </Stack>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Group justify="space-between" wrap="nowrap" gap="xs">
      <Text size="sm" c="dimmed">
        {label}
      </Text>
      <Text fw={700}>{value}</Text>
    </Group>
  );
}

/** A count drawn as a bar. The text beside it carries the number, so the bar is decorative. */
function Bar({ label, value, max, detail }: { label: string; value: number; max: number; detail: string }) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0;
  return (
    <Stack gap={4}>
      <Group justify="space-between" wrap="nowrap" gap="xs">
        <Text size="sm">{label}</Text>
        <Text size="sm" fw={600}>
          {detail}
        </Text>
      </Group>
      <Progress value={pct} size="sm" radius="xl" />
    </Stack>
  );
}
