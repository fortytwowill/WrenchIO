// Reliability and cost of one asset; rendered by the asset detail page.
import { Stack } from "@mantine/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../api/client";
import { formatHours, formatMoney, formatNumber } from "../../lib/format";
import { RangeControl, usePeriod, type RangeValue } from "./period";
import { Section, Stats } from "./shared";

type Overview = { mtbf: number; mttr: number; downtime: number; uptime: number; totalCost: number };

export function AssetAnalytics({ assetId }: { assetId: number }) {
  const { t } = useTranslation("analytics");
  const [range, setRange] = useState<RangeValue>({ key: "30", from: "", to: "" });
  const period = usePeriod(range);
  const query = useQuery({
    queryKey: ["analytics", "asset", assetId, period],
    queryFn: () => api.post<Overview>(`analytics/assets/${assetId}/overview`, period),
  });

  return (
    <Stack>
      <RangeControl value={range} onChange={setRange} />
      <Section title={t("title")} query={query}>
        {(d) => (
          <Stats
            items={[
              { label: t("stats.mtbf"), value: t("unit.days", { value: formatNumber(d.mtbf) }) },
              // The server sends minutes worked per work order, and seconds for downtime and uptime.
              { label: t("stats.mttr"), value: formatHours(d.mttr / 60) },
              { label: t("stats.downtime"), value: formatHours(d.downtime / 3600) },
              { label: t("stats.uptime"), value: formatHours(d.uptime / 3600) },
              { label: t("stats.totalCost"), value: formatMoney(d.totalCost) },
            ]}
          />
        )}
      </Section>
    </Stack>
  );
}
