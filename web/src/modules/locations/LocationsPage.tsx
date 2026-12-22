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
import { LocationFormModal } from "./LocationForm";
import type { LocationShowDTO } from "./types";

export default function LocationsPage() {
  const { t } = useTranslation(["locations", "common"]);
  const { canView, canCreate } = useAuth();
  const navigate = useNavigate();
  const params = useListParams({ sort: "name", dir: "ASC" });
  const [creating, setCreating] = useState(false);
  const allowed = canView(PermissionEntity.LOCATIONS);

  const query = useSearch<LocationShowDTO>(
    "locations",
    {
      filterFields: params.q ? [{ field: "name", operation: "cn", value: params.q }] : [],
      pageNum: params.page,
      pageSize: 20,
      sortField: params.sort,
      direction: params.dir,
    },
    allowed,
  );

  if (!allowed) return <Alert color="red">{t("common:notAllowed")}</Alert>;

  return (
    <Stack>
      <PageHeader
        title={t("title")}
        actions={
          canCreate(PermissionEntity.LOCATIONS) && (
            <Button leftSection={<Plus aria-hidden size={16} />} onClick={() => setCreating(true)}>
              {t("newLocation")}
            </Button>
          )
        }
      />
      <Group>
        <SearchBox params={params} />
      </Group>
      <DataList<LocationShowDTO>
        params={params}
        query={query}
        onOpen={(row) => navigate(`/locations/${row.id}`)}
        empty={<Empty message={t("noLocations")} />}
        columns={[
          { key: "name", label: t("fields.name"), render: (l) => l.name, sort: "name" },
          { key: "address", label: t("fields.address"), render: (l) => l.address ?? "—" },
          { key: "customId", label: t("fields.customId"), render: (l) => l.customId, sort: "customId" },
        ]}
      />
      {creating && <LocationFormModal onClose={() => setCreating(false)} />}
    </Stack>
  );
}
