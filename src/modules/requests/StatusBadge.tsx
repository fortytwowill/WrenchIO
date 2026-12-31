import { Badge } from "@mantine/core";
import { useTranslation } from "react-i18next";
import type { Request } from "./types";
import { statusKey } from "./lib";

/** Status as text and colour, never colour alone. */
export function RequestStatusBadge({ status }: { status: "PENDING" | "APPROVED" | "REJECTED" }) {
  const { t } = useTranslation("requests");
  const color = status === "REJECTED" ? "red" : status === "APPROVED" ? "green" : "yellow";
  return (
    <Badge color={color} variant="light">
      {t(`status.${status}`)}
    </Badge>
  );
}

export function StatusBadge({ request }: { request: Request }) {
  return <RequestStatusBadge status={statusKey(request)} />;
}
