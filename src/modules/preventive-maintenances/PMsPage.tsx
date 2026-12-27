import { Badge, Button } from "@mantine/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { useAuth } from "../../app/auth";
import { textFilter } from "../../api/hooks";
import { DataList, SearchBox, useListParams, useListSearch, type Column } from "../../components/DataList";
import { ExportButton } from "../../components/ExportButton";
import { PageHeader } from "../../components/PageHeader";
import { Forbidden } from "../../components/StateScreen";
import { formatDate } from "../../lib/format";
import { PermissionEntity } from "../../app/permissions";
import type { PreventiveMaintenance } from "./types";
import PMForm from "./PMForm";

export default function PMsPage() {
  const { t } = useTranslation("preventive-maintenances");
  const { canView, canCreate } = useAuth();
  const navigate = useNavigate();
  const params = useListParams({ sort: "name", dir: "ASC" });
  const [creating, setCreating] = useState(false);
  const allowed = canView(PermissionEntity.PREVENTIVE_MAINTENANCES);

  const query = useListSearch<PreventiveMaintenance>(
    "preventive-maintenances",
    params,
    textFilter(params.q, ["name", "title", "customId"]),
    { enabled: allowed },
  );

  if (!allowed) return <Forbidden />;

  const columns: Column<PreventiveMaintenance>[] = [
    { key: "name", label: t("fields.name"), render: (p) => p.name, sort: "name" },
    { key: "customId", label: t("fields.customId"), render: (p) => p.customId, sort: "customId" },
    {
      key: "status",
      label: t("fields.status"),
      render: (p) => (
        <Badge color={p.schedule.disabled ? "yellow" : "green"} variant="light">
          {t(`status.${p.schedule.disabled ? "PAUSED" : "ACTIVE"}`)}
        </Badge>
      ),
    },
    { key: "asset", label: t("fields.asset"), render: (p) => p.asset?.name ?? "—" },
    { key: "next", label: t("fields.nextWorkOrderDate"), render: (p) => formatDate(p.nextWorkOrderDate) },
  ];

  return (
    <>
      <PageHeader
        title={t("title")}
        actions={
          <>
            <ExportButton entity="preventive-maintenances" />
            {canCreate(PermissionEntity.PREVENTIVE_MAINTENANCES) && (
              <Button onClick={() => setCreating(true)}>{t("newPM")}</Button>
            )}
          </>
        }
      />
      <SearchBox params={params} />
      <DataList
        columns={columns}
        query={query}
        params={params}
        onOpen={(p) => navigate(`/preventive-maintenances/${p.id}`)}
      />
      {creating && <PMForm onClose={() => setCreating(false)} />}
    </>
  );
}
