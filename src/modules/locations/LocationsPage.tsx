import { Button, Group, SegmentedControl, Stack } from "@mantine/core";
import { Plus } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { useSearch } from "../../api/hooks";
import { useAuth } from "../../app/auth";
import { DataList, SearchBox, useListParams } from "../../components/DataList";
import { ExportButton } from "../../components/ExportButton";
import { PageHeader } from "../../components/PageHeader";
import { Forbidden } from "../../components/StateScreen";
import { Empty, Loading } from "../../components/States";
import { PermissionEntity } from "../../models/owns/role";
import { LocationFormModal } from "./LocationForm";
import type { LocationShowDTO } from "./types";

const LocationMap = lazy(() => import("./LocationMap"));

export default function LocationsPage() {
  const { t } = useTranslation(["locations", "common"]);
  const { canView, canCreate } = useAuth();
  const navigate = useNavigate();
  const params = useListParams({ sort: "name", dir: "ASC" });
  const [creating, setCreating] = useState(false);
  const allowed = canView(PermissionEntity.LOCATIONS);

  const map = params.get("view") === "map";
  const query = useSearch<LocationShowDTO>(
    "locations",
    {
      filterFields: params.q ? [{ field: "name", operation: "cn", value: params.q }] : [],
      pageNum: params.page,
      pageSize: 20,
      sortField: params.sort,
      direction: params.dir,
    },
    allowed && !map,
  );

  if (!allowed) return <Forbidden />;

  return (
    <Stack>
      <PageHeader
        title={t("title")}
        actions={
          <>
            <ExportButton entity="locations" />
            {canCreate(PermissionEntity.LOCATIONS) && (
              <Button leftSection={<Plus aria-hidden size={16} />} onClick={() => setCreating(true)}>
                {t("newLocation")}
              </Button>
            )}
          </>
        }
      />
      <Group justify="space-between">
        {!map && <SearchBox params={params} />}
        <SegmentedControl
          aria-label={t("view.label")}
          data={[
            { value: "list", label: t("view.list") },
            { value: "map", label: t("view.map") },
          ]}
          value={map ? "map" : "list"}
          onChange={(v) => params.set({ view: v === "map" ? "map" : null })}
        />
      </Group>
      {map ? (
        <Suspense fallback={<Loading />}>
          <LocationMap />
        </Suspense>
      ) : (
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
      )}
      {creating && <LocationFormModal onClose={() => setCreating(false)} />}
    </Stack>
  );
}
