import { Stack } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { formatHours, formatMoney, formatNumber } from "../../lib/format";
import { BarList, TrendChart } from "./charts";
import { createdIn, equals, Section, Stats, useAnalytics, useStat } from "./shared";

type Named = { id: number; name: string };
type Overview = { downtime: number; availability: number; downtimeEvents: number };

export function AssetTab() {
  return (
    <Stack>
      <Reliability />
      <Cost />
    </Stack>
  );
}

/** Drill-down to the work orders of one asset created in the period. */
function useAssetDrill() {
  const { period, drill } = useAnalytics();
  return ({ id, name }: Named) => () => drill(name, [...createdIn(period), equals("asset.id", id)]);
}

function Reliability() {
  const { t } = useTranslation("analytics");
  const { period } = useAnalytics();
  const open = useAssetDrill();
  const overview = useStat<Overview>("assets/overview", period);
  const meantimes = useStat<{ betweenDowntimes: number; betweenMaintenances: number }>("assets/meantimes", period);
  const trend = useStat<{ meantime: number; date: string }[]>("assets/downtimes/meantime/date", period);
  const downtimes = useStat<(Named & { count: number; percent: number })[]>("assets/downtimes", period);
  const mtbf = useStat<(Named & { mtbf: number })[]>("assets/mtbf", period);
  const repairs = useStat<(Named & { duration: number })[]>("assets/repair-times", period);
  const days = (value: number) => t("unit.days", { value: formatNumber(value) });
  const percent = (value: number) => t("unit.percent", { value: formatNumber(value) });

  return (
    <>
      <Section title={t("sections.downtime")} query={overview}>
        {(d) => (
          <Stats
            items={[
              { label: t("stats.downtime"), value: formatHours(d.downtime / 3600) },
              { label: t("stats.availability"), value: percent(d.availability) },
              { label: t("stats.downtimeEvents"), value: formatNumber(d.downtimeEvents) },
            ]}
          />
        )}
      </Section>
      <Section title={t("sections.meantimes")} query={meantimes}>
        {(d) => (
          <Stats
            items={[
              { label: t("stats.betweenDowntimes"), value: formatHours(d.betweenDowntimes) },
              { label: t("stats.betweenMaintenances"), value: formatHours(d.betweenMaintenances) },
            ]}
          />
        )}
      </Section>
      <Section title={t("sections.meantimeTrend")} query={trend}>
        {(d) => (
          <TrendChart label={t("sections.meantimeTrend")} data={d} format={formatHours} series={[{ key: "meantime", label: t("stats.betweenDowntimes") }]} />
        )}
      </Section>
      <Section title={t("sections.downtimeByAsset")} query={downtimes}>
        {(d) => (
          <BarList
            items={d.map((a) => ({
              key: a.id,
              label: a.name,
              value: a.count,
              detail: t("chart.downtimeDetail", { count: formatNumber(a.count), percent: percent(a.percent) }),
              onClick: open(a),
            }))}
          />
        )}
      </Section>
      <Section title={t("sections.mtbfByAsset")} query={mtbf}>
        {(d) => <BarList items={d.map((a) => ({ key: a.id, label: a.name, value: a.mtbf, detail: days(a.mtbf), onClick: open(a) }))} />}
      </Section>
      <Section title={t("sections.repairByAsset")} query={repairs}>
        {(d) => <BarList items={d.map((a) => ({ key: a.id, label: a.name, value: a.duration, detail: days(a.duration), onClick: open(a) }))} />}
      </Section>
    </>
  );
}

function Cost() {
  const { t } = useTranslation("analytics");
  const { period } = useAnalytics();
  const open = useAssetDrill();
  const overview = useStat<{ rav: number; totalWOCosts: number; totalAcquisitionCost: number }>("assets/costs/overview", period);
  const byAsset = useStat<(Named & { duration: number; workOrdersCosts: number })[]>("assets/downtimes/costs", period);
  const byDate = useStat<{ duration: number; workOrdersCosts: number; date: string }[]>("assets/downtimes/costs/date", period);

  return (
    <>
      <Section title={t("sections.assetCost")} query={overview}>
        {(d) => (
          <Stats
            items={[
              { label: t("stats.rav"), value: t("unit.percent", { value: formatNumber(d.rav) }) },
              { label: t("stats.maintenanceCost"), value: formatMoney(d.totalWOCosts) },
              { label: t("stats.acquisitionCost"), value: formatMoney(d.totalAcquisitionCost) },
            ]}
          />
        )}
      </Section>
      <Section title={t("sections.downtimeCostByAsset")} query={byAsset}>
        {(d) => (
          <BarList
            items={d.map((a) => ({
              key: a.id,
              label: a.name,
              value: a.workOrdersCosts,
              detail: `${formatMoney(a.workOrdersCosts)} · ${t("chart.down", { value: formatHours(a.duration / 3600) })}`,
              onClick: open(a),
            }))}
          />
        )}
      </Section>
      <Section title={t("sections.costByDate")} query={byDate}>
        {(d) => (
          <TrendChart label={t("sections.costByDate")} data={d} format={(n) => formatMoney(n)} series={[{ key: "workOrdersCosts", label: t("stats.maintenanceCost") }]} />
        )}
      </Section>
      <Section title={t("sections.downtimeByDate")} query={byDate}>
        {(d) => (
          <TrendChart label={t("sections.downtimeByDate")} data={d} format={(n) => formatHours(n / 3600)} series={[{ key: "duration", label: t("stats.downtime") }]} />
        )}
      </Section>
    </>
  );
}
