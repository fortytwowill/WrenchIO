import { Badge } from "@mantine/core";
import { useTranslation } from "react-i18next";
import type { Request } from "./types";
import { statusKey } from "./lib";

/** Status as text and colour, never colour alone. */
export function StatusBadge({ request }: { request: Request }) {
  const { t } = useTranslation("requests");
  const key = statusKey(request);
  const color = key === "REJECTED" ? "red" : key === "APPROVED" ? "green" : "yellow";
  return (
    <Badge color={color} variant="light">
      {t(`status.${key}`)}
    </Badge>
  );
}
