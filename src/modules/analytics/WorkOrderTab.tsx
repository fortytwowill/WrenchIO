import { Stack } from "@mantine/core";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "../../api/client";
import { formatHours, formatMoney, formatNumber, personName } from "../../lib/format";
import { BarList, TrendChart } from "./charts";
import { createdIn, equals, INCOMPLETE, priorityIs, Section, statusIn, Stats, useAnalytics, useStat } from "./shared";

type Complete = { total: number; complete: number; compliant: number; avgCycleTime: number; mtta: number };
type Incomplete = { total: number; averageAge: number };
type Statuses = { open: number; onHold: number; inProgress: number; complete: number };
type ByPriority = Record<"none" | "low" | "medium" | "high", { count: number; estimatedHours: number }>;
type Person = { id: number; firstName: string; lastName: string; count: number };
type Category = { id: number; name: string; count: number };
type AssetAge = { id: number; name: string; count: number; averageAge: number };
type Costs = { total: number; average: number; additionalCost: number; laborCost: number; partCost: number; laborTime: number };

const PRIORITIES = ["HIGH", "MEDIUM", "LOW", "NONE"] as const;
const priorityKey = { HIGH: "high", MEDIUM: "medium", LOW: "low", NONE: "none" } as const;
const byCount = <T extends { count: number }>(rows: T[]) => rows.filter((r) => r.count > 0).sort((a, b) => b.count - a.count);

export function WorkOrderTab() {
  return (
    <Stack>
      <Status />
      <Analysis />
      <Aging />
      <TimeAndCost />
    </Stack>
  );
}

function Status() {
  const { t } = useTranslation("analytics");
  const { period, drill } = useAnalytics();
  const statuses = useStat<Statuses>("work-orders/incomplete/statuses", period);
  const priorities = useStat<ByPriority>("work-orders/incomplete/priority", period);
  const hours = useStat<{ estimated: number; actual: number }>("work-orders/hours", period);
  const history = useStat<(Statuses & { date: string })[]>("work-orders/statuses", period);
  // Overdue is a current count, not limited to the selected range.
  const overdue = useQuery({
    queryKey: ["analytics", "overdue", period.end],
    queryFn: () =>
      api.post<{ totalElements: number }>("work-orders/search", { filterFields: overdueFilters(), pageNum: 0, pageSize: 1 }),
  });
  const count = (key: keyof Statuses, status: string) => ({
    label: t(`status.${status}`),
    value: formatNumber(statuses.data?.[key]),
    onClick: () => drill(t(`status.${status}`), [...createdIn(period), statusIn(status)]),
  });

  return (
    <>
      <Section title={t("sections.byStatus")} query={statuses}>
        {() => (
          <Stats
            items={[
              count("open", "OPEN"),
              count("inProgress", "IN_PROGRESS"),
              count("onHold", "ON_HOLD"),
              { label: t("stats.overdue"), value: formatNumber(overdue.data?.totalElements), onClick: () => drill(t("stats.overdue"), overdueFilters()) },
            ]}
          />
        )}
      </Section>
      <Section title={t("sections.byPriority")} query={priorities}>
        {(data) => (
          <BarList
            items={PRIORITIES.map((p) => {
              const row = data[priorityKey[p]];
              return {
                key: p,
                label: t(`priority.${p}`),
                value: row.count,
                detail: `${formatNumber(row.count)} · ${formatHours(row.estimatedHours)}`,
                onClick: () => drill(t(`priority.${p}`), [...createdIn(period), statusIn(...INCOMPLETE), priorityIs(p)]),
              };
            })}
          />
        )}
      </Section>
      <Section title={t("sections.hours")} query={hours}>
        {({ estimated, actual }) => (
          <Stats
            items={[
              { label: t("stats.estimatedHours"), value: formatHours(estimated) },
              { label: t("stats.actualHours"), value: formatHours(actual) },
              { label: t("stats.accuracy"), value: actual ? formatNumber(estimated / actual) : "—" },
            ]}
          />
        )}
      </Section>
      <Section title={t("sections.statusHistory")} query={history}>
        {(data) => (
          <TrendChart
            label={t("sections.statusHistory")}
            data={data}
            stacked
            format={formatNumber}
            series={[
              { key: "open", label: t("status.OPEN") },
              { key: "inProgress", label: t("status.IN_PROGRESS") },
              { key: "onHold", label: t("status.ON_HOLD") },
              { key: "complete", label: t("status.COMPLETE") },
            ]}
          />
        )}
      </Section>
    </>
  );
}

const overdueFilters = () => [
  statusIn(...INCOMPLETE),
  { field: "dueDate", operation: "le", value: new Date().toISOString(), enumName: "JS_DATE" },
];

function Analysis() {
  const { t } = useTranslation("analytics");
  const { period, drill } = useAnalytics();
  const overview = useStat<Complete>("work-orders/complete/overview", period);
  const byPrimary = useStat<Person[]>("work-orders/complete/counts/primaryUser", period);
  const byCompleter = useStat<Person[]>("work-orders/complete/counts/completedBy", period);
  const byPriority = useStat<Record<(typeof PRIORITIES)[number], number>>("work-orders/complete/counts/priority", period);
  const byCategory = useStat<Category[]>("work-orders/complete/counts/category", period);
  const weekly = useQuery({
    queryKey: ["analytics", "week"],
    queryFn: () => api.get<{ count: number; compliant: number; reactive: number; date: string }[]>("analytics/work-orders/complete/counts/week"),
  });
  const weeklyTime = useQuery({
    queryKey: ["analytics", "time-week"],
    queryFn: () => api.get<{ total: number; reactive: number; date: string }[]>("analytics/work-orders/complete/time/week"),
  });
  const done = () => [...createdIn(period), statusIn("COMPLETE")];

  return (
    <>
      <Section title={t("sections.completion")} query={overview}>
        {(d) => (
          <Stats
            items={[
              { label: t("stats.total"), value: formatNumber(d.total), onClick: () => drill(t("stats.total"), createdIn(period)) },
              { label: t("stats.completed"), value: formatNumber(d.complete), onClick: () => drill(t("stats.completed"), done()) },
              { label: t("stats.compliance"), value: d.complete ? t("unit.percent", { value: formatNumber((d.compliant / d.complete) * 100, 0) }) : "—" },
              { label: t("stats.avgCycleTime"), value: t("unit.days", { value: formatNumber(d.avgCycleTime) }) },
              { label: t("stats.mtta"), value: formatHours(d.mtta) },
            ]}
          />
        )}
      </Section>
      <Section title={t("sections.byCompleter")} query={byCompleter}>
        {(d) => (
          <BarList
            items={byCount(d).map((u) => ({
              key: u.id,
              label: personName(u),
              value: u.count,
              detail: formatNumber(u.count),
              onClick: () => drill(personName(u), [...done(), equals("completedBy.id", u.id)]),
            }))}
          />
        )}
      </Section>
      <Section title={t("sections.byPrimary")} query={byPrimary}>
        {(d) => <BarList items={byCount(d).map((u) => ({ key: u.id, label: personName(u), value: u.count, detail: formatNumber(u.count) }))} />}
      </Section>
      <Section title={t("sections.completedByPriority")} query={byPriority}>
        {(d) => (
          <BarList
            items={PRIORITIES.map((p) => ({
              key: p,
              label: t(`priority.${p}`),
              value: d[p],
              detail: formatNumber(d[p]),
              onClick: () => drill(t(`priority.${p}`), [...done(), priorityIs(p)]),
            }))}
          />
        )}
      </Section>
      <Section title={t("sections.completedByCategory")} query={byCategory}>
        {(d) => (
          <BarList
            items={byCount(d).map((c) => ({
              key: c.id,
              label: c.name,
              value: c.count,
              detail: formatNumber(c.count),
              onClick: () => drill(c.name, [...done(), equals("category.id", c.id)]),
            }))}
          />
        )}
      </Section>
      <Section title={t("sections.byWeek")} query={weekly}>
        {(d) => (
          <TrendChart
            label={t("sections.byWeek")}
            data={d}
            format={formatNumber}
            series={[
              { key: "count", label: t("stats.completed") },
              { key: "compliant", label: t("stats.compliant") },
              { key: "reactive", label: t("stats.reactive") },
            ]}
          />
        )}
      </Section>
      <Section title={t("sections.timeByWeek")} query={weeklyTime}>
        {(d) => (
          <TrendChart
            label={t("sections.timeByWeek")}
            data={d}
            format={(seconds) => formatHours(seconds / 3600)}
            series={[
              { key: "total", label: t("stats.total") },
              { key: "reactive", label: t("stats.reactive") },
            ]}
          />
        )}
      </Section>
    </>
  );
}

function Aging() {
  const { t } = useTranslation("analytics");
  const { period, drill } = useAnalytics();
  const overview = useStat<Incomplete>("work-orders/incomplete/overview", period);
  const assets = useStat<AssetAge[]>("work-orders/incomplete/age/assets", period);
  const users = useStat<(Person & { averageAge: number })[]>("work-orders/incomplete/age/users", period);
  const open = () => [...createdIn(period), statusIn(...INCOMPLETE)];
  const detail = (r: { count: number; averageAge: number }) =>
    t("chart.ageDetail", { count: formatNumber(r.count), age: formatNumber(r.averageAge) });

  return (
    <>
      <Section title={t("sections.age")} query={overview}>
        {(d) => (
          <Stats
            items={[
              { label: t("stats.openCount"), value: formatNumber(d.total), onClick: () => drill(t("stats.openCount"), open()) },
              { label: t("stats.avgAge"), value: t("unit.days", { value: formatNumber(d.averageAge) }) },
            ]}
          />
        )}
      </Section>
      <Section title={t("sections.ageByAsset")} query={assets}>
        {(d) => (
          <BarList
            items={d.map((a) => ({
              key: a.id,
              label: a.name,
              value: a.count,
              detail: detail(a),
              onClick: () => drill(a.name, [...open(), equals("asset.id", a.id)]),
            }))}
          />
        )}
      </Section>
      <Section title={t("sections.ageByUser")} query={users}>
        {(d) => <BarList items={byCount(d).map((u) => ({ key: u.id, label: personName(u), value: u.count, detail: detail(u) }))} />}
      </Section>
    </>
  );
}

function TimeAndCost() {
  const { t } = useTranslation("analytics");
  const { period, drill } = useAnalytics();
  const costs = useStat<Costs>("work-orders/complete/costs-time", period);
  const byDate = useStat<{ partCost: number; additionalCost: number; laborCost: number; date: string }[]>("work-orders/complete/costs/date", period);
  const byAsset = useStat<{ id: number; name: string; time: number; cost: number }[]>("assets/time-cost", period);

  return (
    <>
      <Section title={t("sections.timeAndCost")} query={costs}>
        {(d) => (
          <Stats
            items={[
              { label: t("stats.totalCost"), value: formatMoney(d.total) },
              { label: t("stats.averageCost"), value: formatMoney(d.average) },
              { label: t("stats.partCost"), value: formatMoney(d.partCost) },
              { label: t("stats.laborCost"), value: formatMoney(d.laborCost) },
              { label: t("stats.additionalCost"), value: formatMoney(d.additionalCost) },
              { label: t("stats.actualHours"), value: formatHours(d.laborTime / 3600) },
            ]}
          />
        )}
      </Section>
      <Section title={t("sections.costsByDate")} query={byDate}>
        {(d) => (
          <TrendChart
            label={t("sections.costsByDate")}
            data={d}
            stacked
            format={(n) => formatMoney(n)}
            series={[
              { key: "partCost", label: t("stats.partCost") },
              { key: "laborCost", label: t("stats.laborCost") },
              { key: "additionalCost", label: t("stats.additionalCost") },
            ]}
          />
        )}
      </Section>
      <Section title={t("sections.timeCostByAsset")} query={byAsset}>
        {(d) => (
          <BarList
            items={d.map((a) => ({
              key: a.id,
              label: a.name,
              value: a.cost,
              detail: `${formatMoney(a.cost)} · ${formatHours(a.time / 3600)}`,
              onClick: () => drill(a.name, [...createdIn(period), statusIn("COMPLETE"), equals("asset.id", a.id)]),
            }))}
          />
        )}
      </Section>
    </>
  );
}
