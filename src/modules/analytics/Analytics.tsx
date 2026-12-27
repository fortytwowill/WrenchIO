import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import { useAuth } from "../../app/auth";
import type { FilterField } from "../../api/hooks";
import { TabbedPage } from "../../components/TabbedPage";
import { Forbidden } from "../../components/StateScreen";
import { PermissionEntity } from "../../app/permissions";
import { AssetTab } from "./AssetTab";
import { PartTab } from "./PartTab";
import { RangeControl, usePeriod, type RangeValue } from "./period";
import { RequestTab } from "./RequestTab";
import { AnalyticsContext } from "./shared";
import { WorkOrderTab } from "./WorkOrderTab";
import { WorkOrdersModal } from "./WorkOrdersModal";

const TABS = { workOrders: WorkOrderTab, assets: AssetTab, parts: PartTab, requests: RequestTab };

export default function Analytics() {
  const { t } = useTranslation("analytics");
  const { canView } = useAuth();
  const [params, setParams] = useSearchParams();
  const [drilled, setDrilled] = useState<{ title: string; filters: FilterField[] } | null>(null);
  const range: RangeValue = { key: params.get("range") ?? "30", from: params.get("from") ?? "", to: params.get("to") ?? "" };
  const period = usePeriod(range);

  if (!canView(PermissionEntity.ANALYTICS)) return <Forbidden />;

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
      <TabbedPage
        title={t("title")}
        tabs={Object.keys(TABS) as (keyof typeof TABS)[]}
        keep={["range", "from", "to"]}
        label={(tab) => t(`tabs.${tab}`)}
        render={(tab) => {
          const Content = TABS[tab];
          return <Content />;
        }}
      >
        <RangeControl value={range} onChange={({ key, from, to }) => update({ range: key, from, to })} />
      </TabbedPage>
      {drilled && <WorkOrdersModal key={JSON.stringify(drilled)} {...drilled} onClose={() => setDrilled(null)} />}
    </AnalyticsContext>
  );
}
