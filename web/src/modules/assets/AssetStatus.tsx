import { Badge } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { assetStatuses, type AssetStatus as Status } from "../../models/owns/asset";

export const statusOptions = (t: (key: string) => string) =>
  assetStatuses.map((s) => ({ value: s.status, label: t(`status.${s.status}`) }));

/** Colour plus label: the text always carries the meaning. */
export function StatusBadge({ status }: { status: Status }) {
  const { t } = useTranslation("assets");
  const entry = assetStatuses.find((s) => s.status === status);
  return (
    <Badge color={entry?.color ?? "gray"} variant="light">
      {t(`status.${status}`)}
    </Badge>
  );
}
