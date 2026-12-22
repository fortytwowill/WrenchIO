import { Stack, Tabs } from "@mantine/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import { useAuth } from "../../app/auth";
import type { FilterField } from "../../api/hooks";
import { PageHeader } from "../../components/PageHeader";
import { Empty } from "../../components/States";
import { PermissionEntity } from "../../models/owns/role";
import { AssetTab } from "./AssetTab";
import { PartTab } from "./PartTab";
import { RangeControl, usePeriod, type RangeValue } from "./period";
import { RequestTab } from "./RequestTab";
import { AnalyticsContext } from "./shared";
import { WorkOrderTab } from "./WorkOrderTab";
import { WorkOrdersModal } from "./WorkOrdersModal";

const TABS = { workOrders: WorkOrderTab, assets: AssetTab, parts: PartTab, requests: RequestTab };
type TabKey = keyof typeof TABS;

export default function Analytics() {
  const { t } = useTranslation("analytics");
  const { canView } = useAuth();
  const [params, setParams] = useSearchParams();
  const [drilled, setDrilled] = useState<{ title: string; filters: FilterField[] } | null>(null);
  const range: RangeValue = { key: params.get("range") ?? "30", from: params.get("from") ?? "", to: params.get("to") ?? "" };
  const period = usePeriod(range);
  const tab = (Object.keys(TABS) as TabKey[]).find((k) => k === params.get("tab")) ?? "workOrders";

  if (!canView(PermissionEntity.ANALYTICS)) return <Empty message={t("common:notAllowed")} />;

  const update = (values: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(values)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next, { replace: true });
  };
  const drill = (title: string, filters: FilterField[]) => setDrilled({ title, filters });

  return (
    <AnalyticsContext value={{ period, drill }}>
      <Stack>
        <PageHeader title={t("title")} />
        <RangeControl value={range} onChange={({ key, from, to }) => update({ range: key, from, to })} />
        <Tabs value={tab} onChange={(value) => update({ tab: value ?? "" })} keepMounted={false}>
          <Tabs.List mb="md">
            {(Object.keys(TABS) as TabKey[]).map((key) => (
              <Tabs.Tab key={key} value={key} mih={44}>
                {t(`tabs.${key}`)}
              </Tabs.Tab>
            ))}
          </Tabs.List>
          {(Object.keys(TABS) as TabKey[]).map((key) => {
            const Content = TABS[key];
            return (
              <Tabs.Panel key={key} value={key}>
                <Content />
              </Tabs.Panel>
            );
          })}
        </Tabs>
      </Stack>
      {drilled && <WorkOrdersModal key={JSON.stringify(drilled)} {...drilled} onClose={() => setDrilled(null)} />}
    </AnalyticsContext>
  );
}
