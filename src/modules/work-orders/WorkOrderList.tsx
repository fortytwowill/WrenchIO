import { Badge, Button, Checkbox, Group, Menu, SegmentedControl, Stack, Text } from "@mantine/core";
import { useLocalStorage } from "@mantine/hooks";
import { Columns3, Plus } from "lucide-react";
import { lazy, Suspense } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { useAuth } from "../../app/auth";
import { useSearch } from "../../api/hooks";
import { DataList, useListParams, type Column } from "../../components/DataList";
import { ExportButton } from "../../components/ExportButton";
import { Forbidden } from "../../components/StateScreen";
import { Loading } from "../../components/States";
import { PageHeader } from "../../components/PageHeader";
import { formatDate } from "../../lib/format";
import { PermissionEntity } from "../../models/owns/role";
import { labelOf, type Status, type WorkOrder } from "./api";
import { FilterBar, workOrderFilters } from "./filters";
import { WorkOrderForm } from "./WorkOrderForm";

const Board = lazy(() => import("./Board"));
const Calendar = lazy(() => import("./Calendar"));
const Workload = lazy(() => import("./Workload"));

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
const DEFAULT_COLUMNS = ["status", "priority", "dueDate", "asset", "primaryUser"];

export default function WorkOrderList() {
  const { t } = useTranslation("work-orders");
  const { canView, canCreate } = useAuth();
  const navigate = useNavigate();
  const params = useListParams({ sort: "createdAt", dir: "DESC" });
  const allowed = canView(PermissionEntity.WORK_ORDERS);
  const planner = canView(PermissionEntity.PEOPLE_AND_TEAMS);
  const views = ["list", "board", "calendar", ...(planner ? ["workload"] : [])];
  const view = views.find((v) => v === params.get("view")) ?? "list";
  const [chosen, setChosen] = useLocalStorage<string[]>({
    key: "wrenchio-work-order-columns",
    defaultValue: DEFAULT_COLUMNS,
    getInitialValueInEffect: false,
  });
  const query = useSearch<WorkOrder>(
    "work-orders",
    { filterFields: workOrderFilters(params), pageNum: params.page, pageSize: 20, sortField: params.sort, direction: params.dir },
    allowed && view === "list",
  );

  if (!allowed) return <Forbidden />;

  const title: Column<WorkOrder> = {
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
  };
  const optional: Column<WorkOrder>[] = [
    { key: "status", label: t("fields.status"), render: (w) => <StatusBadge status={w.status} /> },
    { key: "priority", label: t("fields.priority"), sort: "priority", render: (w) => t(`priorities.${w.priority}`) },
    { key: "dueDate", label: t("fields.dueDate"), sort: "dueDate", render: (w) => formatDate(w.dueDate) },
    { key: "asset", label: t("fields.asset"), render: (w) => labelOf(w.asset) },
    { key: "location", label: t("fields.location"), render: (w) => labelOf(w.location) },
    { key: "primaryUser", label: t("fields.primaryUser"), render: (w) => labelOf(w.primaryUser) },
    { key: "assignedTo", label: t("fields.assignees"), render: (w) => w.assignedTo.map(labelOf).join(", ") },
    { key: "team", label: t("fields.team"), render: (w) => labelOf(w.team) },
    { key: "category", label: t("fields.category"), render: (w) => labelOf(w.category) },
    { key: "customers", label: t("fields.customers"), render: (w) => w.customers.map(labelOf).join(", ") },
    { key: "completedBy", label: t("fields.completedBy"), render: (w) => labelOf(w.completedBy) || "—" },
    { key: "createdAt", label: t("fields.createdAt"), sort: "createdAt", render: (w) => formatDate(w.createdAt) },
  ];

  const creating = canCreate(PermissionEntity.WORK_ORDERS) && params.get("new") === "1";

  return (
    <Stack>
      <PageHeader
        title={t("nav")}
        actions={
          <>
            <ExportButton entity="work-orders" />
            {canCreate(PermissionEntity.WORK_ORDERS) && (
              <Button leftSection={<Plus aria-hidden size={16} />} onClick={() => params.set({ new: "1" })}>
                {t("actions.new")}
              </Button>
            )}
          </>
        }
      />
      <Group justify="space-between" wrap="wrap">
        <SegmentedControl
          aria-label={t("views.label")}
          data={views.map((v) => ({ value: v, label: t(`views.${v}`) }))}
          value={view}
          onChange={(v) => params.set({ view: v === "list" ? null : v })}
        />
        {view === "list" && (
          <Menu closeOnItemClick={false} position="bottom-end">
            <Menu.Target>
              <Button variant="default" leftSection={<Columns3 aria-hidden size={16} />}>
                {t("views.columns")}
              </Button>
            </Menu.Target>
            <Menu.Dropdown>
              <Checkbox.Group value={chosen} onChange={setChosen}>
                <Stack gap="sm" p="xs">
                  {optional.map((c) => (
                    <Checkbox key={c.key} value={c.key} label={c.label} />
                  ))}
                </Stack>
              </Checkbox.Group>
            </Menu.Dropdown>
          </Menu>
        )}
      </Group>
      {view !== "workload" && <FilterBar params={params} />}
      <Suspense fallback={<Loading />}>
        {view === "list" && (
          <DataList
            columns={[title, ...optional.filter((c) => chosen.includes(c.key))]}
            query={query}
            params={params}
            onOpen={(w) => navigate(`/work-orders/${w.id}`)}
          />
        )}
        {view === "board" && <Board params={params} />}
        {view === "calendar" && <Calendar params={params} />}
        {view === "workload" && <Workload params={params} />}
      </Suspense>
      {creating && (
        <WorkOrderForm
          prefill={{ asset: num(params.get("asset")), location: num(params.get("location")), dueDate: params.get("due") }}
          onClose={() => params.set({ new: null, asset: null, location: null, due: null })}
        />
      )}
    </Stack>
  );
}
