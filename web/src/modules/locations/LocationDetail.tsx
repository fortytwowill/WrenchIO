import { Alert, Anchor, Button, Group, Stack, Tabs } from "@mantine/core";
import { Pencil } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router";
import { useGet, useRemove } from "../../api/hooks";
import { useAuth } from "../../app/auth";
import { ConfirmButton } from "../../components/ConfirmButton";
import { Field } from "../../components/Field";
import { PageHeader } from "../../components/PageHeader";
import { Empty, Failed, Loading } from "../../components/States";
import { formatDate } from "../../lib/format";
import { PermissionEntity } from "../../models/owns/role";
import { LocationFormModal } from "./LocationForm";
import type { LocationShowDTO } from "./types";

type Query<T> = { data?: T[]; isPending: boolean; isError: boolean; error: unknown; refetch: () => unknown };
type AssetRow = { id: number; name: string; customId: string };
type WorkOrderRow = { id: number; title: string; status: string; priority: string; dueDate: string | null };

const P = PermissionEntity.LOCATIONS;

export default function LocationDetail() {
  const { id } = useParams();
  const locationId = Number(id);
  const { t } = useTranslation(["locations", "common"]);
  const { canView, canCreate, canEdit, canDelete } = useAuth();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const allowed = canView(P);
  const location = useGet<LocationShowDTO>(`locations/${locationId}`, allowed);
  const assets = useGet<AssetRow[]>(`assets/location/${locationId}`, allowed);
  const workOrders = useGet<WorkOrderRow[]>(`work-orders/location/${locationId}`, allowed);
  const children = useGet<LocationShowDTO[]>(`locations/children/${locationId}`, allowed);
  const remove = useRemove("locations");

  if (!allowed) return <Alert color="red">{t("common:notAllowed")}</Alert>;
  if (location.isPending) return <Loading />;
  if (location.isError || !location.data) return <Failed error={location.error} onRetry={() => void location.refetch()} />;
  const l = location.data;

  return (
    <Stack>
      <PageHeader
        back="/locations"
        title={l.name}
        actions={
          <>
            {canEdit(P, l) && (
              <Button variant="default" leftSection={<Pencil aria-hidden size={16} />} onClick={() => setEditing(true)}>
                {t("common:actions.edit")}
              </Button>
            )}
            {canDelete(P, l) && (
              <ConfirmButton
                onConfirm={async () => {
                  await remove.mutateAsync(l.id);
                  navigate("/locations");
                }}
              />
            )}
          </>
        }
      />
      <Tabs defaultValue="details">
        <Tabs.List style={{ flexWrap: "wrap" }}>
          <Tabs.Tab value="details">{t("tabs.details")}</Tabs.Tab>
          <Tabs.Tab value="assets">{t("tabs.assets")}</Tabs.Tab>
          <Tabs.Tab value="workOrders">{t("tabs.workOrders")}</Tabs.Tab>
          <Tabs.Tab value="children">{t("tabs.children")}</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="details" pt="md">
          <Stack>
            <Field label={t("fields.customId")}>{l.customId}</Field>
            <Field label={t("fields.address")}>{l.address}</Field>
            <Field label={t("fields.parentLocation")}>
              {l.parentLocation && (
                <Anchor component={Link} to={`/locations/${l.parentLocation.id}`}>
                  {l.parentLocation.name}
                </Anchor>
              )}
            </Field>
            <Field label={t("fields.workers")}>{l.workers.map((w) => `${w.firstName} ${w.lastName}`).join(", ")}</Field>
            <Field label={t("fields.teams")}>{l.teams.map((x) => x.name).join(", ")}</Field>
            <Field label={t("fields.vendors")}>{l.vendors.map((x) => x.name).join(", ")}</Field>
            <Field label={t("fields.latitude")}>{l.latitude}</Field>
            <Field label={t("fields.longitude")}>{l.longitude}</Field>
          </Stack>
        </Tabs.Panel>
        <Tabs.Panel value="assets" pt="md">
          <Rows
            query={assets}
            empty={t("noAssets")}
            render={(a) => (
              <Anchor component={Link} to={`/assets/${a.id}`}>
                {a.name} ({a.customId})
              </Anchor>
            )}
          />
        </Tabs.Panel>
        <Tabs.Panel value="workOrders" pt="md">
          <Stack>
            {canCreate(PermissionEntity.WORK_ORDERS) && (
              <Group>
                <Button component={Link} to={`/work-orders?new=1&location=${l.id}`} variant="default">
                  {t("newWorkOrder")}
                </Button>
              </Group>
            )}
            <Rows
              query={workOrders}
              empty={t("noWorkOrders")}
              render={(w) => (
                <Stack gap={2}>
                  <Anchor component={Link} to={`/work-orders/${w.id}`}>
                    {w.title}
                  </Anchor>
                  <span>
                    {t(`woStatus.${w.status}`)} · {t(`priority.${w.priority}`)}
                    {w.dueDate ? ` · ${formatDate(w.dueDate)}` : ""}
                  </span>
                </Stack>
              )}
            />
          </Stack>
        </Tabs.Panel>
        <Tabs.Panel value="children" pt="md">
          <Rows
            query={children}
            empty={t("noChildren")}
            render={(c) => (
              <Anchor component={Link} to={`/locations/${c.id}`}>
                {c.name}
              </Anchor>
            )}
          />
        </Tabs.Panel>
      </Tabs>
      {editing && <LocationFormModal record={l} onClose={() => setEditing(false)} />}
    </Stack>
  );
}

function Rows<T extends { id: number }>({ query, render, empty }: { query: Query<T>; render: (row: T) => ReactNode; empty: string }) {
  if (query.isError && !query.data) return <Failed error={query.error} onRetry={() => void query.refetch()} />;
  if (!query.data) return <Loading rows={2} />;
  if (query.data.length === 0) return <Empty message={empty} />;
  return (
    <Stack gap="sm">
      {query.data.map((row) => (
        <div key={row.id}>{render(row)}</div>
      ))}
    </Stack>
  );
}
