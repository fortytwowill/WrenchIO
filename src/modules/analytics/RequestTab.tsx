import { Stack } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { formatNumber } from "../../lib/format";
import { BarList, TrendChart } from "./charts";
import { PRIORITIES, Section, Stats, useAnalytics, useStat } from "./shared";
import type { Priority } from "../../../server/lib/enums";

type Overview = { approved: number; pending: number; cancelled: number; cycleTime: number };
type ByPriority = Record<Lowercase<Priority>, { count: number }>;

export function RequestTab() {
  const { t } = useTranslation("analytics");
  const { period } = useAnalytics();
  const overview = useStat<Overview>("requests/overview", period);
  const priority = useStat<ByPriority>("requests/priority", period);
  const categories = useStat<{ id: number; name: string; count: number }[]>("requests/counts/category", period);
  const resolved = useStat<{ received: number; resolved: number; date: string }[]>("requests/received-and-resolved", period);
  const cycle = useStat<{ cycleTime: number; date: string }[]>("requests/cycle-time/date", period);
  const days = (value: number) => t("unit.days", { value: formatNumber(value) });

  return (
    <Stack>
      <Section title={t("sections.requests")} query={overview}>
        {(d) => (
          <Stats
            items={[
              { label: t("stats.approved"), value: formatNumber(d.approved) },
              { label: t("stats.pending"), value: formatNumber(d.pending) },
              { label: t("stats.cancelled"), value: formatNumber(d.cancelled) },
              { label: t("stats.avgCycleTime"), value: days(d.cycleTime) },
            ]}
          />
        )}
      </Section>
      <Section title={t("sections.requestsByPriority")} query={priority}>
        {(d) => (
          <BarList
            items={PRIORITIES.map((p) => {
              const { count } = d[p.toLowerCase() as Lowercase<Priority>];
              return { key: p, label: t(`common:priorities.${p}`), value: count, detail: formatNumber(count) };
            })}
          />
        )}
      </Section>
      <Section title={t("sections.requestsByCategory")} query={categories}>
        {(d) => (
          <BarList
            items={d
              .filter((c) => c.count > 0)
              .sort((a, b) => b.count - a.count)
              .map((c) => ({ key: c.id, label: c.name, value: c.count, detail: formatNumber(c.count) }))}
          />
        )}
      </Section>
      <Section title={t("sections.receivedResolved")} query={resolved}>
        {(d) => (
          <TrendChart
            label={t("sections.receivedResolved")}
            data={d}
            format={formatNumber}
            series={[
              { key: "received", label: t("stats.received") },
              { key: "resolved", label: t("stats.resolved") },
            ]}
          />
        )}
      </Section>
      <Section title={t("sections.cycleTrend")} query={cycle}>
        {(d) => <TrendChart label={t("sections.cycleTrend")} data={d} format={days} series={[{ key: "cycleTime", label: t("stats.avgCycleTime") }]} />}
      </Section>
    </Stack>
  );
}
