import { Badge, Button, Group, MultiSelect, Stack, Text } from "@mantine/core";
import { Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { useAuth } from "../../app/auth";
import { useSearch, type FilterField } from "../../api/hooks";
import { DataList, SearchBox, useListParams, type Column } from "../../components/DataList";
import { EntitySelect } from "../../components/EntitySelect";
import { Empty } from "../../components/States";
import { PageHeader } from "../../components/PageHeader";
import { formatDate } from "../../lib/format";
import { PermissionEntity } from "../../models/owns/role";
import { labelOf, PRIORITIES, STATUSES, type Status, type WorkOrder } from "./api";
import { WorkOrderForm } from "./WorkOrderForm";

const STATUS_COLOR: Record<Status, string> = { OPEN: "blue", IN_PROGRESS: "orange", ON_HOLD: "grape", COMPLETE: "green" };

/** Colour plus text, so the status never relies on colour alone. */
export function StatusBadge({ status }: { status: Status }) {
  const { t } = useTranslation("work-orders");
  return (
    <Badge color={STATUS_COLOR[status]} variant="light">
      {t(`status.${status}`)}
    </Badge>
  );
}

const num = (v: string | null) => (v ? Number(v) : null);

export default function WorkOrderList() {
  const { t } = useTranslation("work-orders");
  const { canView, canCreate } = useAuth();
  const navigate = useNavigate();
  const params = useListParams({ sort: "createdAt", dir: "DESC" });
  const statuses = params.get("status")?.split(",") ?? [];
  const priorities = params.get("priority")?.split(",") ?? [];
  const assignee = num(params.get("assignee"));

  const filterFields: FilterField[] = [
    { field: "archived", operation: "eq", value: false },
    ...(statuses.length ? [{ field: "status", operation: "in", values: statuses, value: "", enumName: "STATUS" }] : []),
    ...(priorities.length
      ? [{ field: "priority", operation: "in", values: priorities, value: "", enumName: "PRIORITY" }]
      : []),
    ...(assignee ? [{ field: "assignedTo.id", operation: "eq", value: assignee }] : []),
    ...(params.q ? [{ field: "title", operation: "cn", value: params.q }] : []),
  ];
  const query = useSearch<WorkOrder>(
    "work-orders",
    { filterFields, pageNum: params.page, pageSize: 20, sortField: params.sort, direction: params.dir },
    canView(PermissionEntity.WORK_ORDERS),
  );

  if (!canView(PermissionEntity.WORK_ORDERS)) return <Empty message={t("common:notAllowed")} />;

  const columns: Column<WorkOrder>[] = [
    {
      key: "title",
      label: t("fields.title"),
      sort: "title",
      render: (w) => (
        <Stack gap={0}>
          <Text fw={600}>{w.title}</Text>
          {w.customId && (
            <Text size="xs" c="dimmed">
              {w.customId}
            </Text>
          )}
        </Stack>
      ),
    },
    { key: "status", label: t("fields.status"), render: (w) => <StatusBadge status={w.status} /> },
    { key: "priority", label: t("fields.priority"), sort: "priority", render: (w) => t(`priorities.${w.priority}`) },
    { key: "dueDate", label: t("fields.dueDate"), sort: "dueDate", render: (w) => formatDate(w.dueDate) },
    { key: "asset", label: t("fields.asset"), render: (w) => labelOf(w.asset) },
    { key: "primaryUser", label: t("fields.primaryUser"), render: (w) => labelOf(w.primaryUser) },
  ];

  const creating = canCreate(PermissionEntity.WORK_ORDERS) && params.get("new") === "1";

  return (
    <Stack>
      <PageHeader
        title={t("nav")}
        actions={
          canCreate(PermissionEntity.WORK_ORDERS) && (
            <Button leftSection={<Plus aria-hidden size={16} />} onClick={() => params.set({ new: "1" })}>
              {t("actions.new")}
            </Button>
          )
        }
      />
      <Group align="flex-end" wrap="wrap">
        <SearchBox params={params} />
        <MultiSelect
          aria-label={t("filters.status")}
          placeholder={t("filters.status")}
          clearable
          data={STATUSES.map((s) => ({ value: s, label: t(`status.${s}`) }))}
          value={statuses}
          onChange={(v) => params.set({ status: v.join(",") })}
          style={{ minWidth: 160 }}
        />
        <MultiSelect
          aria-label={t("filters.priority")}
          placeholder={t("filters.priority")}
          clearable
          data={PRIORITIES.map((p) => ({ value: p, label: t(`priorities.${p}`) }))}
          value={priorities}
          onChange={(v) => params.set({ priority: v.join(",") })}
          style={{ minWidth: 160 }}
        />
        <EntitySelect
          kind="user"
          aria-label={t("filters.assignee")}
          placeholder={t("filters.assignee")}
          value={assignee}
          onChange={(id) => params.set({ assignee: id ? String(id) : null })}
          style={{ minWidth: 180 }}
        />
      </Group>
      <DataList
        columns={columns}
        query={query}
        params={params}
        onOpen={(w) => navigate(`/work-orders/${w.id}`)}
      />
      {creating && (
        <WorkOrderForm
          prefill={{ asset: num(params.get("asset")), location: num(params.get("location")) }}
          onClose={() => params.set({ new: null, asset: null, location: null })}
        />
      )}
    </Stack>
  );
}
