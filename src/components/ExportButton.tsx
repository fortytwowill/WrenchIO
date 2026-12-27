// CSV actions for a list page: "Import CSV" opens the wizard; "Export CSV" asks the
// server to build the file, which answers with a signed link.
import { Button } from "@mantine/core";
import { useMutation } from "@tanstack/react-query";
import { Download, Upload } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { api } from "../api/client";
import { useAuth } from "../app/auth";
import { CSV_PERMISSION, type CsvEntity } from "../app/permissions";
import { notifyError } from "../lib/notify";

export function ExportButton({ entity }: { entity: CsvEntity }) {
  const { t } = useTranslation("imports");
  const { canCreate } = useAuth();
  const run = useMutation({
    mutationFn: () => api.get<{ success: boolean; message: string }>(`export/${entity}`),
    // The link is served as an attachment, so following it downloads and keeps the page.
    onSuccess: ({ message }) => window.location.assign(message),
    onError: notifyError,
  });
  return (
    <>
      {canCreate(CSV_PERMISSION[entity]) && (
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
