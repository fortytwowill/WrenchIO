import { Stack, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { formatMoney, formatNumber } from "../../lib/format";
import { BarList, TrendChart } from "./charts";
import { createdIn, equals, Section, Stats, useAnalytics, useStat } from "./shared";

type Cost = { id: number; name: string; cost: number };

const PARETO_LIMIT = 20;
const byCost = (rows: Cost[]) => rows.filter((r) => r.cost > 0).sort((a, b) => b.cost - a.cost);
const bars = (rows: Cost[], onClick?: (row: Cost) => () => void) =>
  rows.map((r) => ({ key: r.id, label: r.name, value: r.cost, detail: formatMoney(r.cost), onClick: onClick?.(r) }));

export function PartTab() {
  const { t } = useTranslation("analytics");
  const { period, drill } = useAnalytics();
  const overview = useStat<{ totalConsumptionCost: number; consumedCount: number }>("parts/consumptions/overview", period);
  const pareto = useStat<Cost[]>("parts/consumptions/pareto", period);
  const assets = useStat<Cost[]>("parts/consumptions/assets", period);
  const partCategories = useStat<Cost[]>("parts/consumptions/parts-category", period);
  const orderCategories = useStat<Cost[]>("parts/consumptions/work-order-category", period);
  const byDate = useStat<{ cost: number; date: string }[]>("parts/consumptions/date", period);

  return (
    <Stack>
      <Section title={t("sections.consumption")} query={overview}>
        {(d) => (
          <Stats
            items={[
              { label: t("stats.consumptionCost"), value: formatMoney(d.totalConsumptionCost) },
              { label: t("stats.consumedCount"), value: formatNumber(d.consumedCount) },
            ]}
          />
        )}
      </Section>
      <Section title={t("sections.pareto")} query={pareto}>
        {(rows) => {
          // The server sends parts from the most to the least expensive.
          const total = rows.reduce((sum, r) => sum + r.cost, 0);
          let running = 0;
          return (
            <Stack gap="xs">
              <BarList
                items={rows.slice(0, PARETO_LIMIT).map((r) => {
                  running += r.cost;
                  const share = t("unit.percent", { value: formatNumber(total ? (running / total) * 100 : 0, 1) });
                  return { key: r.id, label: r.name, value: r.cost, detail: t("chart.paretoDetail", { cost: formatMoney(r.cost), share }) };
                })}
              />
              {rows.length > PARETO_LIMIT && (
                <Text size="sm" c="dimmed">
                  {t("chart.topOf", { shown: formatNumber(PARETO_LIMIT), total: formatNumber(rows.length) })}
                </Text>
              )}
            </Stack>
          );
        }}
      </Section>
      <Section title={t("sections.consumptionByAsset")} query={assets}>
        {(d) => <BarList items={bars(byCost(d), (a) => () => drill(a.name, [...createdIn(period), equals("asset.id", a.id)]))} />}
      </Section>
      <Section title={t("sections.consumptionByPartCategory")} query={partCategories}>
        {(d) => <BarList items={bars(byCost(d))} />}
      </Section>
      <Section title={t("sections.consumptionByOrderCategory")} query={orderCategories}>
        {(d) => <BarList items={bars(byCost(d))} />}
      </Section>
      <Section title={t("sections.consumptionByDate")} query={byDate}>
        {(d) => (
          <TrendChart label={t("sections.consumptionByDate")} data={d} format={(n) => formatMoney(n)} series={[{ key: "cost", label: t("stats.consumptionCost") }]} />
        )}
      </Section>
    </Stack>
  );
}
