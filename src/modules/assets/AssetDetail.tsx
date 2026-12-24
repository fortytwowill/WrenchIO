import { Anchor, Button, Group, Image, Select, Stack, Tabs, Text } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { Archive, ArchiveRestore, Copy, Pencil, QrCode } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router";
import { useGet, useRemove, useSave } from "../../api/hooks";
import { useAuth } from "../../app/auth";
import { ConfirmButton } from "../../components/ConfirmButton";
import { CustomFieldList } from "../../components/CustomFields";
import { Field } from "../../components/Field";
import { useCopiedFiles } from "../../components/Files";
import { PageHeader } from "../../components/PageHeader";
import { Forbidden } from "../../components/StateScreen";
import { Empty, Failed, Loading } from "../../components/States";
import { formatDate, formatMoney, personName } from "../../lib/format";
import type { AssetStatus } from "../../models/owns/asset";
import { PermissionEntity } from "../../models/owns/role";
import { AssetFormModal, assetBody, toAssetForm, type AssetBody } from "./AssetForm";
import { StatusBadge, statusOptions } from "./AssetStatus";
import { AssetLabelModal } from "./AssetLabel";
import { Downtimes } from "./Downtimes";
import { AssetAnalytics } from "../analytics/AssetAnalytics";
import type { AssetShowDTO } from "./types";

type WorkOrderRow = { id: number; title: string; status: string; priority: string; dueDate: string | null };
type MeterRow = { id: number; name: string; unit: string };

const P = PermissionEntity.ASSETS;

export default function AssetDetail() {
  const { id } = useParams();
  const assetId = Number(id);
  const { t } = useTranslation(["assets", "common"]);
  const { canView, canCreate, canEdit, canDelete } = useAuth();
  const navigate = useNavigate();
  const copied = useCopiedFiles();
  const [editing, setEditing] = useState(false);
  const [subAdding, setSubAdding] = useState(false);
  const [labelOpen, setLabelOpen] = useState(false);
  const [duplicating, setDuplicating] = useState(false);

  const allowed = canView(P);
  const seesMeters = canView(PermissionEntity.METERS);
  const asset = useGet<AssetShowDTO>(`assets/${assetId}`, allowed);
  const workOrders = useGet<WorkOrderRow[]>(`work-orders/asset/${assetId}`, allowed);
  const subAssets = useGet<AssetShowDTO[]>(`assets/children/${assetId}`, allowed);
  const meters = useGet<MeterRow[]>(`meters/asset/${assetId}`, allowed && seesMeters);
  const save = useSave<AssetBody, AssetShowDTO>("assets");
  const remove = useRemove("assets");

  if (!allowed) return <Forbidden />;
  if (asset.isPending) return <Loading />;
  if (asset.isError || !asset.data) return <Failed error={asset.error} onRetry={() => void asset.refetch()} />;
  const a = asset.data;

  const copyOf = (source: AssetShowDTO) => {
    const form = toAssetForm(source);
    return { ...form, image: copied(form.image), files: copied(form.files), name: t("copyName", { name: source.name }), barCode: "" };
  };

  const changeStatus = async (status: AssetStatus) => {
    try {
      await save.mutateAsync({ id: a.id, values: assetBody({ ...toAssetForm(a), status }, a) });
      notifications.show({ color: "green", message: t("statusChanged") });
    } catch (e) {
      notifications.show({ color: "red", autoClose: false, message: (e instanceof Error && e.message) || t("statusFailed") });
    }
  };

  const toggleArchive = async () => {
    try {
      await save.mutateAsync({ id: a.id, values: { ...assetBody(toAssetForm(a), a), archived: !a.archived } });
    } catch (e) {
      notifications.show({ color: "red", autoClose: false, message: (e instanceof Error && e.message) || t("archiveFailed") });
    }
  };

  return (
    <Stack>
      <PageHeader
        back="/assets"
        title={a.name}
        actions={
          <>
            <Button variant="default" leftSection={<QrCode aria-hidden size={16} />} onClick={() => setLabelOpen(true)}>
              {t("qrLabel")}
            </Button>
            {canEdit(P, a) && (
              <Button variant="default" leftSection={<Pencil aria-hidden size={16} />} onClick={() => setEditing(true)}>
                {t("common:actions.edit")}
              </Button>
            )}
            {canEdit(P, a) && (
              <Button
                variant="default"
                leftSection={a.archived ? <ArchiveRestore aria-hidden size={16} /> : <Archive aria-hidden size={16} />}
                disabled={save.isPending}
                onClick={() => void toggleArchive()}
              >
                {t(a.archived ? "unarchive" : "archive")}
              </Button>
            )}
            {canCreate(P) && (
              <Button variant="default" leftSection={<Copy aria-hidden size={16} />} onClick={() => setDuplicating(true)}>
                {t("duplicate")}
              </Button>
            )}
            {canDelete(P, a) && (
              <ConfirmButton
                onConfirm={async () => {
                  await remove.mutateAsync(a.id);
                  navigate("/assets");
                }}
              />
            )}
          </>
        }
      />

      <Group align="flex-end" wrap="wrap">
        <Stack gap={4}>
          <Text size="sm" c="dimmed">
            {t("fields.status")}
          </Text>
          <Group gap="xs">
            <StatusBadge status={a.status} />
            {a.archived && <Text size="sm" c="dimmed">{t("archived")}</Text>}
          </Group>
        </Stack>
        {canEdit(P, a) && (
          <Select
            aria-label={t("fields.status")}
            allowDeselect={false}
            data={statusOptions(t)}
            value={a.status}
            disabled={save.isPending}
            onChange={(v) => v && v !== a.status && void changeStatus(v as AssetStatus)}
            w={240}
          />
        )}
      </Group>

      <Tabs defaultValue="details" keepMounted={false}>
        <Tabs.List style={{ flexWrap: "wrap" }}>
          <Tabs.Tab value="details">{t("tabs.details")}</Tabs.Tab>
          <Tabs.Tab value="workOrders">{t("tabs.workOrders")}</Tabs.Tab>
          <Tabs.Tab value="subAssets">{t("tabs.subAssets")}</Tabs.Tab>
          <Tabs.Tab value="downtime">{t("tabs.downtime")}</Tabs.Tab>
          {seesMeters && <Tabs.Tab value="meters">{t("tabs.meters")}</Tabs.Tab>}
          <Tabs.Tab value="parts">{t("tabs.parts")}</Tabs.Tab>
          <Tabs.Tab value="analytics">{t("tabs.analytics")}</Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="details" pt="md">
          <Stack>
            {a.image && <Image src={a.image.url} alt={a.name} mah={240} maw={360} fit="contain" radius="md" />}
            <Field label={t("fields.customId")}>{a.customId}</Field>
            <Field label={t("fields.description")}>{a.description}</Field>
            <Field label={t("fields.location")}>
              {a.location && <Anchor component={Link} to={`/locations/${a.location.id}`}>{a.location.name}</Anchor>}
            </Field>
            <Field label={t("fields.parentAsset")}>
              {a.parentAsset && <Anchor component={Link} to={`/assets/${a.parentAsset.id}`}>{a.parentAsset.name}</Anchor>}
            </Field>
            <Field label={t("fields.category")}>{a.category?.name}</Field>
            <Field label={t("fields.primaryUser")}>
              {a.primaryUser && personName(a.primaryUser)}
            </Field>
            <Field label={t("fields.teams")}>{a.teams.map((x) => x.name).join(", ")}</Field>
            <Field label={t("fields.vendors")}>{a.vendors.map((x) => x.name).join(", ")}</Field>
            <Field label={t("fields.assignedTo")}>{a.assignedTo.map(personName).join(", ")}</Field>
            <Field label={t("fields.customers")}>{a.customers.map((x) => x.name).join(", ")}</Field>
            <Field label={t("fields.area")}>{a.area}</Field>
            <Field label={t("fields.power")}>{a.power}</Field>
            <Field label={t("fields.acquisitionCost")}>{a.acquisitionCost != null && formatMoney(a.acquisitionCost)}</Field>
            <Field label={t("fields.inServiceDate")}>{a.inServiceDate && formatDate(a.inServiceDate)}</Field>
            <Field label={t("fields.warrantyExpirationDate")}>
              {a.warrantyExpirationDate && formatDate(a.warrantyExpirationDate)}
            </Field>
            <Field label={t("fields.additionalInfos")}>{a.additionalInfos}</Field>
            <Field label={t("fields.serialNumber")}>{a.serialNumber}</Field>
            <Field label={t("fields.model")}>{a.model}</Field>
            <Field label={t("fields.manufacturer")}>{a.manufacturer}</Field>
            <Field label={t("fields.barCode")}>{a.barCode}</Field>
            <CustomFieldList values={a.customFieldValues} />
            <Field label={t("fields.files")}>
              {a.files.map((f) => (
                <Anchor key={f.id} href={f.url} target="_blank" rel="noreferrer" display="block">
                  {f.name}
                </Anchor>
              ))}
            </Field>
          </Stack>
        </Tabs.Panel>

        <Tabs.Panel value="workOrders" pt="md">
          <Stack>
            {canCreate(PermissionEntity.WORK_ORDERS) && (
              <Group>
                <Button component={Link} to={`/work-orders?new=1&asset=${a.id}`} variant="default">
                  {t("newWorkOrder")}
                </Button>
              </Group>
            )}
            <WorkOrderList rows={workOrders} />
          </Stack>
        </Tabs.Panel>

        <Tabs.Panel value="subAssets" pt="md">
          <Stack>
            {canCreate(P) && (
              <Group>
                <Button variant="default" onClick={() => setSubAdding(true)}>
                  {t("addSubAsset")}
                </Button>
              </Group>
            )}
            <DataRows
              query={subAssets}
              empty={t("noSubAssets")}
              render={(s) => (
                <Anchor component={Link} to={`/assets/${s.id}`}>
                  {s.name}
                </Anchor>
              )}
            />
          </Stack>
        </Tabs.Panel>

        <Tabs.Panel value="downtime" pt="md">
          <Downtimes assetId={a.id} />
        </Tabs.Panel>

        <Tabs.Panel value="meters" pt="md">
          <DataRows
            query={meters}
            empty={t("noMeters")}
            render={(m) => (
              <Anchor component={Link} to={`/meters/${m.id}`}>
                {m.name} ({m.unit})
              </Anchor>
            )}
          />
        </Tabs.Panel>

        <Tabs.Panel value="parts" pt="md">
          {a.parts.length === 0 ? (
            <Empty message={t("noParts")} />
          ) : (
            <Stack gap="sm">
              {a.parts.map((p) => (
                <Anchor key={p.id} component={Link} to={`/parts/${p.id}`}>
                  {p.name}
                </Anchor>
              ))}
            </Stack>
          )}
        </Tabs.Panel>

        <Tabs.Panel value="analytics" pt="md">
          <AssetAnalytics assetId={a.id} />
        </Tabs.Panel>
      </Tabs>

      {editing && <AssetFormModal record={a} onClose={() => setEditing(false)} />}
      {subAdding && (
        <AssetFormModal
          defaults={{ parentAsset: a.id, location: a.location?.id ?? null }}
          onClose={() => setSubAdding(false)}
        />
      )}
      {labelOpen && <AssetLabelModal id={a.id} name={a.name} customId={a.customId} onClose={() => setLabelOpen(false)} />}
      {duplicating && (
        <AssetFormModal
          title={t("duplicateAsset")}
          // Barcodes are unique, so the copy starts without one.
          source={a}
          defaults={copyOf(a)}
          onClose={() => setDuplicating(false)}
        />
      )}
    </Stack>
  );
}

type Query<T> = { data?: T[]; isPending: boolean; isError: boolean; error: unknown; refetch: () => unknown };

function WorkOrderList({ rows }: { rows: Query<WorkOrderRow> }) {
  const { t } = useTranslation("assets");
  return (
    <DataRows
      query={rows}
      empty={t("noWorkOrders")}
      render={(w) => (
        <Stack gap={2}>
          <Anchor component={Link} to={`/work-orders/${w.id}`}>
            {w.title}
          </Anchor>
          <Text size="sm" c="dimmed">
            {t(`woStatus.${w.status}`)} · {t(`priority.${w.priority}`)}
            {w.dueDate ? ` · ${formatDate(w.dueDate)}` : ""}
          </Text>
        </Stack>
      )}
    />
  );
}

function DataRows<T extends { id: number }>({
  query,
  render,
  empty,
}: {
  query: Query<T>;
  render: (row: T) => ReactNode;
  empty: string;
}) {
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
