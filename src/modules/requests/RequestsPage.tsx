import { Button, Group, Select } from "@mantine/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router";
import { useAuth } from "../../app/auth";
import { useSearch, type FilterField } from "../../api/hooks";
import { DataList, SearchBox, useListParams, type Column } from "../../components/DataList";
import { PageHeader } from "../../components/PageHeader";
import { Forbidden } from "../../components/StateScreen";
import { formatDate } from "../../lib/format";
import { PermissionEntity } from "../../models/owns/role";
import type Request from "../../models/owns/request";
import RequestForm from "./RequestForm";
import { StatusBadge } from "./StatusBadge";

const STATUSES = ["PENDING", "APPROVED", "REJECTED"] as const;

export default function RequestsPage() {
  const { t } = useTranslation("requests");
  const { canView, canCreate } = useAuth();
  const navigate = useNavigate();
  const params = useListParams({ sort: "createdAt", dir: "DESC" });
  const [creating, setCreating] = useState(false);
  const status = params.get("status") ?? "";

  // The server names the rejected state CANCELLED.
  const serverStatus = status === "REJECTED" ? "CANCELLED" : status;
  const filterFields: FilterField[] = [
    ...(params.q
      ? [
          {
            field: "title",
            operation: "cn",
            value: params.q,
            alternatives: [
              { field: "description", operation: "cn", value: params.q },
              { field: "customId", operation: "cn", value: params.q },
            ],
          },
        ]
      : []),
    ...(status ? [{ field: "status", operation: "in", value: "", values: [serverStatus] }] : []),
  ];

  const query = useSearch<Request>(
    "requests",
    { filterFields, pageNum: params.page, pageSize: 20, sortField: params.sort, direction: params.dir },
    canView(PermissionEntity.REQUESTS),
  );

  const columns: Column<Request>[] = [
    { key: "title", label: t("fields.title"), render: (r) => r.title, sort: "title" },
    { key: "status", label: t("fields.status"), render: (r) => <StatusBadge request={r} /> },
    { key: "priority", label: t("fields.priority"), render: (r) => t(`priority.${r.priority}`), sort: "priority" },
    { key: "asset", label: t("fields.asset"), render: (r) => r.asset?.name ?? "—" },
    { key: "dueDate", label: t("fields.dueDate"), render: (r) => formatDate(r.dueDate), sort: "dueDate" },
    { key: "createdAt", label: t("fields.createdAt"), render: (r) => formatDate(r.createdAt), sort: "createdAt" },
  ];

  if (!canView(PermissionEntity.REQUESTS)) return <Forbidden />;

  return (
    <>
      <PageHeader
        title={t("title")}
        actions={
          <>
            {canView(PermissionEntity.SETTINGS) && (
              <Button variant="default" component={Link} to="/requests/portals">
                {t("portal.title")}
              </Button>
            )}
            {canCreate(PermissionEntity.REQUESTS) && <Button onClick={() => setCreating(true)}>{t("newRequest")}</Button>}
          </>
        }
      />
      <Group mb="sm" wrap="wrap">
        <SearchBox params={params} />
        <Select
          aria-label={t("fields.status")}
          allowDeselect={false}
          w={{ base: "100%", sm: 200 }}
          data={[{ value: "", label: t("allStatuses") }, ...STATUSES.map((s) => ({ value: s, label: t(`status.${s}`) }))]}
          value={status}
          onChange={(v) => params.set({ status: v ?? "" })}
        />
      </Group>
      <DataList
        columns={columns}
        query={query}
        params={params}
        onOpen={(r) => navigate(`/requests/${r.id}`)}
      />
      {creating && <RequestForm onClose={() => setCreating(false)} />}
    </>
  );
}
