import { Anchor, Button, Group, Image, Stack, Tabs } from "@mantine/core";
import { Copy, Pencil } from "lucide-react";
import { lazy, Suspense, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router";
import { useGet, useRemove } from "../../api/hooks";
import { useAuth } from "../../app/auth";
import { ConfirmButton } from "../../components/ConfirmButton";
import { CustomFieldList } from "../../components/CustomFields";
import { Field } from "../../components/Field";
import { FileList, useCopiedFiles } from "../../components/Files";
import { PageHeader } from "../../components/PageHeader";
import { Forbidden } from "../../components/StateScreen";
import { Empty, Failed, Loading } from "../../components/States";
import { formatDate, personName } from "../../lib/format";
import { PermissionEntity } from "../../models/owns/role";
import { FloorPlans } from "./FloorPlans";
import { LocationFormModal, toLocationForm } from "./LocationForm";
import type { LocationShowDTO } from "./types";

const MapView = lazy(() => import("./MapView"));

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
  const copied = useCopiedFiles();
  const [editing, setEditing] = useState(false);
  const [duplicating, setDuplicating] = useState(false);
  const allowed = canView(P);
  const seesAssets = canView(PermissionEntity.ASSETS);
  const location = useGet<LocationShowDTO>(`locations/${locationId}`, allowed);
  const assets = useGet<AssetRow[]>(`assets/location/${locationId}`, allowed && seesAssets);
  const workOrders = useGet<WorkOrderRow[]>(`work-orders/location/${locationId}`, allowed);
  const children = useGet<LocationShowDTO[]>(`locations/children/${locationId}`, allowed);
  const remove = useRemove("locations");

  if (!allowed) return <Forbidden />;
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
            {canCreate(P) && (
              <Button variant="default" leftSection={<Copy aria-hidden size={16} />} onClick={() => setDuplicating(true)}>
                {t("duplicate")}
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
      <Tabs defaultValue="details" keepMounted={false}>
        <Tabs.List style={{ flexWrap: "wrap" }}>
          <Tabs.Tab value="details">{t("tabs.details")}</Tabs.Tab>
          {seesAssets && <Tabs.Tab value="assets">{t("tabs.assets")}</Tabs.Tab>}
          <Tabs.Tab value="workOrders">{t("tabs.workOrders")}</Tabs.Tab>
          <Tabs.Tab value="children">{t("tabs.children")}</Tabs.Tab>
          <Tabs.Tab value="floorPlans">{t("tabs.floorPlans")}</Tabs.Tab>
          <Tabs.Tab value="files">{t("tabs.files")}</Tabs.Tab>
          <Tabs.Tab value="people">{t("tabs.people")}</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="details" pt="md">
          <Stack>
            {l.image && <Image src={l.image.url} alt={l.name} mah={240} maw={360} fit="contain" radius="md" />}
            <Field label={t("fields.customId")}>{l.customId}</Field>
            <Field label={t("fields.address")}>{l.address}</Field>
            <Field label={t("fields.parentLocation")}>
              {l.parentLocation && (
                <Anchor component={Link} to={`/locations/${l.parentLocation.id}`}>
                  {l.parentLocation.name}
                </Anchor>
              )}
            </Field>
            <Field label={t("fields.latitude")}>{l.latitude}</Field>
            <Field label={t("fields.longitude")}>{l.longitude}</Field>
            <CustomFieldList values={l.customFieldValues} />
            {l.latitude != null && l.longitude != null && (
              <Suspense fallback={<Loading rows={3} />}>
                <MapView
                  label={t("map.of", { name: l.name })}
                  height={280}
                  points={[{ id: l.id, name: l.name, latitude: l.latitude, longitude: l.longitude }]}
                />
              </Suspense>
            )}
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
        <Tabs.Panel value="floorPlans" pt="md">
          <FloorPlans locationId={l.id} canCreate={canCreate(P)} canEdit={canEdit(P, l)} />
        </Tabs.Panel>
        <Tabs.Panel value="files" pt="md">
          {l.files.length === 0 ? <Empty message={t("noFiles")} /> : <FileList files={l.files} />}
        </Tabs.Panel>
        <Tabs.Panel value="people" pt="md">
          <Stack>
            <Field label={t("fields.workers")}>{l.workers.map(personName).join(", ")}</Field>
            <Field label={t("fields.teams")}>{l.teams.map((x) => x.name).join(", ")}</Field>
            <Field label={t("fields.vendors")}>{l.vendors.map((x) => x.name).join(", ")}</Field>
            <Field label={t("fields.customers")}>{l.customers.map((x) => x.name).join(", ")}</Field>
          </Stack>
        </Tabs.Panel>
      </Tabs>
      {editing && <LocationFormModal record={l} onClose={() => setEditing(false)} />}
      {duplicating && (
        <LocationFormModal
          title={t("duplicateLocation")}
          source={l}
          defaults={{ ...toLocationForm(l), image: copied(l.image ? [l.image] : []), files: copied(l.files), name: t("copyName", { name: l.name }) }}
          onClose={() => setDuplicating(false)}
        />
      )}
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
