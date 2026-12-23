import { Button, Group, Stack } from "@mantine/core";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { useSearch } from "../../api/hooks";
import { useAuth } from "../../app/auth";
import { DataList, SearchBox, useListParams } from "../../components/DataList";
import { ExportButton } from "../../components/ExportButton";
import { PageHeader } from "../../components/PageHeader";
import { Forbidden } from "../../components/StateScreen";
import { Empty } from "../../components/States";
import { formatDate } from "../../lib/format";
import { PermissionEntity } from "../../models/owns/role";
import { MeterFormModal } from "./MeterForm";
import type { MeterShowDTO } from "./types";

export default function MetersPage() {
  const { t } = useTranslation(["meters", "common"]);
  const { canView, canCreate } = useAuth();
  const navigate = useNavigate();
  const params = useListParams({ sort: "name", dir: "ASC" });
  const [creating, setCreating] = useState(false);
  const allowed = canView(PermissionEntity.METERS);

  const query = useSearch<MeterShowDTO>(
    "meters",
    {
      filterFields: params.q ? [{ field: "name", operation: "cn", value: params.q }] : [],
      pageNum: params.page,
      pageSize: 20,
      sortField: params.sort,
      direction: params.dir,
    },
    allowed,
  );

  if (!allowed) return <Forbidden />;

  return (
    <Stack>
      <PageHeader
        title={t("title")}
        actions={
          <>
            <ExportButton entity="meters" />
            {canCreate(PermissionEntity.METERS) && (
              <Button leftSection={<Plus aria-hidden size={16} />} onClick={() => setCreating(true)}>
                {t("newMeter")}
              </Button>
            )}
          </>
        }
      />
      <Group>
        <SearchBox params={params} />
      </Group>
      <DataList<MeterShowDTO>
        params={params}
        query={query}
        onOpen={(row) => navigate(`/meters/${row.id}`)}
        empty={<Empty message={t("noMeters")} />}
        columns={[
          { key: "name", label: t("fields.name"), render: (m) => m.name, sort: "name" },
          { key: "unit", label: t("fields.unit"), render: (m) => m.unit },
          { key: "asset", label: t("fields.asset"), render: (m) => m.asset?.name ?? "—" },
          { key: "lastReading", label: t("fields.lastReading"), render: (m) => formatDate(m.lastReading) },
        ]}
      />
      {creating && <MeterFormModal onClose={() => setCreating(false)} />}
    </Stack>
  );
}
