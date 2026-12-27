import { Badge } from "@mantine/core";
import { useTranslation } from "react-i18next";
import type { ApprovalStatus } from "../../../server/lib/enums";

const colors: Record<ApprovalStatus, string> = { PENDING: "yellow", APPROVED: "green", REJECTED: "red" };

/** Status as text and colour, never colour alone. */
export default function StatusBadge({ status }: { status: ApprovalStatus }) {
  const { t } = useTranslation("purchase-orders");
  return (
    <Badge color={colors[status]} variant="light">
      {t(`status.${status}`)}
    </Badge>
  );
}
