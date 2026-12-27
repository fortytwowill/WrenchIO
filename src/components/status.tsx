// Status and priority as people see them, for every module.
import { Badge } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { AssetStatus, type Priority, type StatusStatus } from "../../server/lib/enums";

const WORK_ORDER_COLOR: Record<StatusStatus, string> = {
  OPEN: "blue",
  IN_PROGRESS: "orange",
  ON_HOLD: "grape",
  COMPLETE: "green",
};
const ASSET_COLOR: Record<AssetStatus, string> = {
  OPERATIONAL: "green",
  MODERNIZATION: "grape",
  DOWN: "red",
  STANDBY: "blue",
  INSPECTION_SCHEDULED: "orange",
  COMMISSIONING: "gray",
  EMERGENCY_SHUTDOWN: "red",
};

/** Colour plus text, so the status never relies on colour alone. */
export function WorkOrderStatusBadge({ status }: { status: StatusStatus }) {
  const { t } = useTranslation();
  return (
    <Badge color={WORK_ORDER_COLOR[status]} variant="light">
      {t(`statuses.${status}`)}
    </Badge>
  );
}

export function AssetStatusBadge({ status }: { status: AssetStatus }) {
  const { t } = useTranslation();
  return (
    <Badge color={ASSET_COLOR[status]} variant="light">
      {t(`assetStatuses.${status}`)}
    </Badge>
  );
}

export function useAssetStatusOptions() {
  const { t } = useTranslation();
  return AssetStatus.map((value) => ({ value, label: t(`assetStatuses.${value}`) }));
}

/** "Open · High", as lists of work orders show it. */
export function useWorkOrderSummary() {
  const { t } = useTranslation();
  return (w: { status: StatusStatus; priority: Priority }) => `${t(`statuses.${w.status}`)} · ${t(`priorities.${w.priority}`)}`;
}
