// CSV actions for a list page: "Import CSV" opens the wizard; "Export CSV" asks the
// server to build the file, which answers with a signed link.
import { Button } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { useMutation } from "@tanstack/react-query";
import { Download, Upload } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { api } from "../api/client";
import { useAuth } from "../app/auth";
import { PermissionEntity } from "../models/owns/role";

export type ExportEntity = "work-orders" | "assets" | "locations" | "parts" | "meters" | "preventive-maintenances";

const PERMISSION: Record<ExportEntity, PermissionEntity> = {
  "work-orders": PermissionEntity.WORK_ORDERS,
  assets: PermissionEntity.ASSETS,
  locations: PermissionEntity.LOCATIONS,
  parts: PermissionEntity.PARTS_AND_MULTIPARTS,
  meters: PermissionEntity.METERS,
  "preventive-maintenances": PermissionEntity.PREVENTIVE_MAINTENANCES,
};

export function ExportButton({ entity }: { entity: ExportEntity }) {
  const { t } = useTranslation("imports");
  const { t: tc } = useTranslation("common");
  const { canCreate } = useAuth();
  const run = useMutation({
    mutationFn: () => api.get<{ success: boolean; message: string }>(`export/${entity}`),
    // The link is served as an attachment, so following it downloads and keeps the page.
    onSuccess: ({ message }) => window.location.assign(message),
    onError: (e) =>
      notifications.show({ color: "red", autoClose: false, message: (e instanceof Error && e.message) || tc("state.error") }),
  });
  return (
    <>
      {canCreate(PERMISSION[entity]) && (
        <Button variant="default" component={Link} to={`/imports/${entity}`} leftSection={<Upload aria-hidden size={16} />}>
          {t("importCsv")}
        </Button>
      )}
      <Button variant="default" leftSection={<Download aria-hidden size={16} />} loading={run.isPending} onClick={() => run.mutate()}>
        {t("exportCsv")}
      </Button>
    </>
  );
}
