import { Button, Group, SegmentedControl, Stack } from "@mantine/core";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { useSearch, type FilterField } from "../../api/hooks";
import { useAuth } from "../../app/auth";
import { DataList, SearchBox, useListParams } from "../../components/DataList";
import { ExportButton } from "../../components/ExportButton";
import { PageHeader } from "../../components/PageHeader";
import { Forbidden } from "../../components/StateScreen";
import { Empty } from "../../components/States";
import { PermissionEntity } from "../../models/owns/role";
import { StatusBadge } from "./AssetStatus";
import { AssetFilters } from "./AssetFilters";
import { AssetFormModal } from "./AssetForm";
import { AssetTree } from "./AssetTree";
import type { AssetShowDTO } from "./types";

export default function AssetsPage() {
  const { t } = useTranslation(["assets", "common"]);
  const { canView, canCreate } = useAuth();
  const navigate = useNavigate();
  const params = useListParams({ sort: "name", dir: "ASC" });
  const [creating, setCreating] = useState(false);
  const tree = params.get("view") === "tree";
  const filterFields: FilterField[] = [];
  if (params.q) filterFields.push({ field: "name", operation: "cn", value: params.q });
  const statuses = params.get("status")?.split(",") ?? [];
  if (statuses.length) filterFields.push({ field: "status", operation: "in", value: "", values: statuses });
  for (const field of ["location", "category", "primaryUser"]) {
    const id = Number(params.get(field));
    if (id) filterFields.push({ field, operation: "eq", value: id });
  }
  filterFields.push({ field: "archived", operation: "eq", value: params.get("archived") === "1" });
  const query = useSearch<AssetShowDTO>(
    "assets",
    {
      filterFields,
      pageNum: params.page,
      pageSize: 20,
      sortField: params.sort,
      direction: params.dir,
    },
    canView(PermissionEntity.ASSETS) && !tree,
  );

  if (!canView(PermissionEntity.ASSETS)) return <Forbidden />;

  return (
    <Stack>
      <PageHeader
        title={t("title")}
        actions={
          <>
            <ExportButton entity="assets" />
            {canCreate(PermissionEntity.ASSETS) && (
              <Button leftSection={<Plus aria-hidden size={16} />} onClick={() => setCreating(true)}>
                {t("newAsset")}
              </Button>
            )}
          </>
        }
      />
      <Group justify="space-between">
        {!tree && <SearchBox params={params} />}
        <SegmentedControl
          aria-label={t("view.label")}
          data={[
            { value: "list", label: t("view.list") },
            { value: "tree", label: t("view.tree") },
          ]}
          value={tree ? "tree" : "list"}
          onChange={(v) => params.set({ view: v === "tree" ? "tree" : null })}
        />
      </Group>
      {tree ? (
        <AssetTree />
      ) : (
        <>
          <AssetFilters params={params} />
          <DataList<AssetShowDTO>
            params={params}
            query={query}
            onOpen={(row) => navigate(`/assets/${row.id}`)}
            empty={<Empty message={filterFields.length > 1 ? t("common:state.noResults") : t("noAssets")} />}
            columns={[
              { key: "name", label: t("fields.name"), render: (a) => a.name, sort: "name" },
              { key: "status", label: t("fields.status"), render: (a) => <StatusBadge status={a.status} /> },
              { key: "location", label: t("fields.location"), render: (a) => a.location?.name ?? "—" },
              { key: "customId", label: t("fields.customId"), render: (a) => a.customId, sort: "customId" },
            ]}
          />
        </>
      )}
      {creating && <AssetFormModal onClose={() => setCreating(false)} />}
    </Stack>
  );
}
