import { Button, Stack } from "@mantine/core";
import { Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router";
import { useAuth } from "../../app/auth";
import { useSearch } from "../../api/hooks";
import { type Column, DataList, SearchBox, useListParams } from "../../components/DataList";
import { PageHeader } from "../../components/PageHeader";
import { formatDate } from "../../lib/format";
import { PermissionEntity } from "../../models/owns/role";
import StatusBadge from "./StatusBadge";
import { textFilter, type PORow } from "./types";

export default function PurchaseOrdersPage() {
  const { t } = useTranslation("purchase-orders");
  const navigate = useNavigate();
  const { canCreate } = useAuth();
  const params = useListParams({ sort: "createdAt", dir: "DESC" });

  // No status filter: the API cannot filter on ApprovalStatus (eq and in return 500).
  const query = useSearch<PORow>("purchase-orders", {
    filterFields: textFilter(params.q, ["name", "shippingCompanyName", "shippingShipToName", "shippingAddress"]),
    pageNum: params.page,
    pageSize: 20,
    sortField: params.sort,
    direction: params.dir,
  });

  const columns: Column<PORow>[] = [
    { key: "name", label: t("name"), sort: "name", render: (po) => po.name },
    { key: "status", label: t("statusLabel"), render: (po) => <StatusBadge status={po.status} /> },
    { key: "vendor", label: t("vendor"), render: (po) => po.vendor?.companyName ?? "—" },
    { key: "dueDate", label: t("dueDate"), render: (po) => formatDate(po.shippingDueDate) },
    { key: "createdAt", label: t("createdAt"), sort: "createdAt", render: (po) => formatDate(po.createdAt) },
  ];

  return (
    <Stack>
      <PageHeader
        title={t("title")}
        actions={
          canCreate(PermissionEntity.PURCHASE_ORDERS) && (
            <Button component={Link} to="/purchase-orders/new" leftSection={<Plus aria-hidden size={16} />}>
              {t("add")}
            </Button>
          )
        }
      />
      <SearchBox params={params} />
      <DataList
        columns={columns}
        query={query}
        params={params}
        onOpen={(po) => navigate(`/purchase-orders/${po.id}`)}
      />
    </Stack>
  );
}
