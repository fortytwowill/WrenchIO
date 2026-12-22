import { Alert, Button, Group, Stack } from "@mantine/core";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { useSearch } from "../../api/hooks";
import { useAuth } from "../../app/auth";
import { DataList, SearchBox, useListParams } from "../../components/DataList";
import { PageHeader } from "../../components/PageHeader";
import { Empty } from "../../components/States";
import { PermissionEntity } from "../../models/owns/role";
import { StatusBadge } from "./AssetStatus";
import { AssetFormModal } from "./AssetForm";
import type { AssetShowDTO } from "./types";

export default function AssetsPage() {
  const { t } = useTranslation(["assets", "common"]);
  const { canView, canCreate } = useAuth();
  const navigate = useNavigate();
  const params = useListParams({ sort: "name", dir: "ASC" });
  const [creating, setCreating] = useState(false);
  const query = useSearch<AssetShowDTO>(
    "assets",
    {
      filterFields: params.q ? [{ field: "name", operation: "cn", value: params.q }] : [],
      pageNum: params.page,
      pageSize: 20,
      sortField: params.sort,
      direction: params.dir,
    },
    canView(PermissionEntity.ASSETS),
  );

  if (!canView(PermissionEntity.ASSETS)) return <Alert color="red">{t("common:notAllowed")}</Alert>;

  return (
    <Stack>
      <PageHeader
        title={t("title")}
        actions={
          canCreate(PermissionEntity.ASSETS) && (
            <Button leftSection={<Plus aria-hidden size={16} />} onClick={() => setCreating(true)}>
              {t("newAsset")}
            </Button>
          )
        }
      />
      <Group>
        <SearchBox params={params} />
      </Group>
      <DataList<AssetShowDTO>
        params={params}
        query={query}
        onOpen={(row) => navigate(`/assets/${row.id}`)}
        empty={<Empty message={t("noAssets")} />}
        columns={[
          { key: "name", label: t("fields.name"), render: (a) => a.name, sort: "name" },
          { key: "status", label: t("fields.status"), render: (a) => <StatusBadge status={a.status} /> },
          { key: "location", label: t("fields.location"), render: (a) => a.location?.name ?? "—" },
          { key: "customId", label: t("fields.customId"), render: (a) => a.customId, sort: "customId" },
        ]}
      />
      {creating && <AssetFormModal onClose={() => setCreating(false)} />}
    </Stack>
  );
}
