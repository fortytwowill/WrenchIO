import { Button, Stack } from "@mantine/core";
import { Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { useAuth } from "../../app/auth";
import { useGet } from "../../api/hooks";
import { type Column, DataList, SearchBox, useListParams } from "../../components/DataList";
import { PageHeader } from "../../components/PageHeader";
import { PermissionEntity } from "../../models/owns/role";
import SetForm from "./SetForm";
import { type SetRow } from "./types";
import { formatMoney } from "../../lib/format";

export default function SetsPage() {
  const { t } = useTranslation("parts");
  const navigate = useNavigate();
  const { canCreate } = useAuth();
  const params = useListParams();
  const [adding, setAdding] = useState(false);
  // The API has no paged search for sets, so the name filter runs on the full list.
  const sets = useGet<SetRow[]>("multi-parts");

  const page = useMemo(() => {
    const q = params.q.trim().toLowerCase();
    const rows = (sets.data ?? [])
      .filter((s) => s.name.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    return { content: rows, totalElements: rows.length, totalPages: 1, number: 0, size: rows.length };
  }, [sets.data, params.q]);

  const columns: Column<SetRow>[] = [
    { key: "name", label: t("setName"), render: (s) => s.name },
    { key: "count", label: t("setParts"), render: (s) => t("partCount", { count: s.parts.length }) },
    {
      key: "cost",
      label: t("totalCost"),
      render: (s) => formatMoney(s.parts.reduce((sum, p) => sum + p.cost, 0)),
    },
  ];

  return (
    <Stack>
      <PageHeader
        title={t("setsTitle")}
        back="/parts"
        actions={
          canCreate(PermissionEntity.PARTS_AND_MULTIPARTS) && (
            <Button leftSection={<Plus aria-hidden size={16} />} onClick={() => setAdding(true)}>
              {t("addSet")}
            </Button>
          )
        }
      />
      <SearchBox params={params} />
      <DataList
        columns={columns}
        query={{
          data: sets.data && page,
          fetchStatus: sets.fetchStatus,
          isError: sets.isError,
          error: sets.error,
          refetch: sets.refetch,
        }}
        params={params}
        onOpen={(s) => navigate(`/part-sets/${s.id}`)}
      />
      {adding && <SetForm onClose={() => setAdding(false)} onSaved={(s) => navigate(`/part-sets/${s.id}`)} />}
    </Stack>
  );
}
