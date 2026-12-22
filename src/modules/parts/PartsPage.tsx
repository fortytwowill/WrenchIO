import { Badge, Button, Group, SegmentedControl, Stack } from "@mantine/core";
import { Layers, Plus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router";
import { useAuth } from "../../app/auth";
import { useSearch } from "../../api/hooks";
import { type Column, DataList, SearchBox, useListParams } from "../../components/DataList";
import { ExportButton } from "../../components/ExportButton";
import { PageHeader } from "../../components/PageHeader";
import { PermissionEntity } from "../../models/owns/role";
import PartForm from "./PartForm";
import { isLowStock, textFilter, withUnit, type PartRow } from "./types";
import { formatMoney } from "../../lib/format";

export default function PartsPage() {
  const { t } = useTranslation("parts");
  const navigate = useNavigate();
  const { canCreate } = useAuth();
  const params = useListParams({ sort: "name", dir: "ASC" });
  const [adding, setAdding] = useState(false);
  const cards = params.get("view") === "cards";

  const query = useSearch<PartRow>("parts", {
    filterFields: textFilter(params.q, ["name", "description", "barcode", "area", "additionalInfos"]),
    pageNum: params.page,
    pageSize: 20,
    sortField: params.sort,
    direction: params.dir,
  });

  const columns: Column<PartRow>[] = [
    { key: "name", label: t("name"), sort: "name", render: (p) => p.name },
    {
      key: "quantity",
      label: t("quantity"),
      sort: "quantity",
      render: (p) => (
        <Group gap={6} wrap="nowrap">
          <span>{withUnit(p.quantity, p.unit)}</span>
          {isLowStock(p) && (
            <Badge color="red" variant="light" size="sm">
              {t("lowStock")}
            </Badge>
          )}
        </Group>
      ),
    },
    { key: "cost", label: t("cost"), sort: "cost", render: (p) => formatMoney(p.cost) },
    { key: "barcode", label: t("barcode"), render: (p) => p.barcode || "—" },
    { key: "area", label: t("area"), render: (p) => p.area || "—" },
    { key: "category", label: t("category"), render: (p) => p.category?.name ?? "—" },
  ];

  return (
    <Stack>
      <PageHeader
        title={t("title")}
        actions={
          <>
            <Button variant="default" component={Link} to="/part-sets" leftSection={<Layers aria-hidden size={16} />}>
              {t("sets")}
            </Button>
            <ExportButton entity="parts" />
            {canCreate(PermissionEntity.PARTS_AND_MULTIPARTS) && (
              <Button leftSection={<Plus aria-hidden size={16} />} onClick={() => setAdding(true)}>
                {t("add")}
              </Button>
            )}
          </>
        }
      />
      <Group gap="xs">
        <SearchBox params={params} />
        <SegmentedControl
          visibleFrom="sm"
          aria-label={t("view")}
          value={cards ? "cards" : "table"}
          onChange={(view) => params.set({ view: view === "cards" ? view : null })}
          data={[
            { value: "table", label: t("viewTable") },
            { value: "cards", label: t("viewCards") },
          ]}
        />
      </Group>
      <DataList
        cards={cards}
        columns={columns}
        query={query}
        params={params}
        onOpen={(p) => navigate(`/parts/${p.id}`)}
      />
      {adding && (
        <PartForm onClose={() => setAdding(false)} onSaved={(p) => navigate(`/parts/${p.id}`)} />
      )}
    </Stack>
  );
}
