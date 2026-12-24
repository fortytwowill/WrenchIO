import { Anchor, Badge, Button, Group, Image, NumberInput, SimpleGrid, Stack, Text, TextInput } from "@mantine/core";
import { Boxes, Copy, Pencil } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router";
import { useQueries } from "@tanstack/react-query";
import { useAuth } from "../../app/auth";
import { CustomFieldList } from "../../components/CustomFields";
import { api } from "../../api/client";
import { useGet, useRemove, useWrite } from "../../api/hooks";
import { ConfirmButton } from "../../components/ConfirmButton";
import { Field } from "../../components/Field";
import { FileList } from "../../components/Files";
import { FormModal } from "../../components/FormModal";
import { PageHeader } from "../../components/PageHeader";
import { Failed, Loading } from "../../components/States";
import { formatDate, formatMoney, personName } from "../../lib/format";
import { PermissionEntity } from "../../models/owns/role";
import PartForm from "./PartForm";
import { restockBody, type RestockBody } from "./body";
import {
  isLowStock,
  withUnit,
  type AssetMini,
  type PartQuantityRow,
  type PartRow,
  type WorkOrderRow,
} from "./types";

export default function PartPage() {
  const { t } = useTranslation("parts");
  const { t: tc } = useTranslation("common");
  const { id } = useParams();
  const partId = Number(id);
  const navigate = useNavigate();
  const { canView, canCreate, canEdit, canDelete } = useAuth();
  const seesAssets = canView(PermissionEntity.ASSETS);
  const [editing, setEditing] = useState(false);
  const [restocking, setRestocking] = useState(false);
  const [copying, setCopying] = useState(false);

  const part = useGet<PartRow>(`parts/${partId}`);
  const assets = useGet<AssetMini[]>(`assets/part/${partId}`, seesAssets);
  const workOrders = useGet<WorkOrderRow[]>(`work-orders/part/${partId}`);
  // The work-order list has no quantities, so read each order's part lines.
  const usage = useQueries({
    queries: (workOrders.data ?? []).map((wo) => ({
      queryKey: ["part-quantities", "work-order", wo.id],
      queryFn: () => api.get<PartQuantityRow[]>(`part-quantities/work-order/${wo.id}`),
    })),
  });
  const remove = useRemove("parts");

  if (part.isError && !part.data) return <Failed error={part.error} onRetry={() => void part.refetch()} />;
  if (!part.data) return <Loading />;
  const p = part.data;
  const record = { createdBy: p.createdBy };

  return (
    <Stack>
      <PageHeader
        title={p.name}
        back="/parts"
        actions={
          <>
            {canEdit(PermissionEntity.PARTS_AND_MULTIPARTS, record) && (
              <>
                <Button variant="default" leftSection={<Boxes aria-hidden size={16} />} onClick={() => setRestocking(true)}>
                  {t("restock")}
                </Button>
                <Button leftSection={<Pencil aria-hidden size={16} />} onClick={() => setEditing(true)}>
                  {tc("actions.edit")}
                </Button>
              </>
            )}
            {canCreate(PermissionEntity.PARTS_AND_MULTIPARTS) && (
              <Button variant="default" leftSection={<Copy aria-hidden size={16} />} onClick={() => setCopying(true)}>
                {t("duplicate")}
              </Button>
            )}
            {canDelete(PermissionEntity.PARTS_AND_MULTIPARTS, record) && (
              <ConfirmButton onConfirm={() => remove.mutateAsync(p.id).then(() => navigate("/parts"))} />
            )}
          </>
        }
      />
      {isLowStock(p) && (
        <Group>
          <Badge color="red" variant="light">
            {t("lowStock")}
          </Badge>
        </Group>
      )}

      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <Field label={t("quantity")}>{withUnit(p.quantity, p.unit)}</Field>
        <Field label={t("minQuantity")}>{withUnit(p.minQuantity, p.unit)}</Field>
        <Field label={t("cost")}>{formatMoney(p.cost)}</Field>
        <Field label={t("category")}>{p.category?.name}</Field>
        <Field label={t("barcode")}>{p.barcode}</Field>
        <Field label={t("area")}>{p.area}</Field>
        <Field label={t("nonStock")}>{p.nonStock ? tc("yes") : tc("no")}</Field>
        <Field label={t("description")}>{p.description}</Field>
        <Field label={t("additionalInfos")}>{p.additionalInfos}</Field>
        <Field label={t("assignedTo")}>
          {p.assignedTo.map((u) => personName(u)).join(", ")}
        </Field>
        <Field label={t("teams")}>{p.teams.map((tm) => tm.name).join(", ")}</Field>
        <CustomFieldList values={p.customFieldValues} />
      </SimpleGrid>

      {p.vendors.length > 0 && (
        <Stack gap={4}>
          <Text fw={600}>{t("vendors")}</Text>
          {p.vendors.map((v) => (
            <Anchor key={v.id} component={Link} to={`/vendors/${v.id}`}>
              {v.companyName}
            </Anchor>
          ))}
        </Stack>
      )}
      {p.customers.length > 0 && (
        <Stack gap={4}>
          <Text fw={600}>{t("customers")}</Text>
          {p.customers.map((c) => (
            <Anchor key={c.id} component={Link} to={`/customers/${c.id}`}>
              {c.name}
            </Anchor>
          ))}
        </Stack>
      )}
      {p.image && <Image src={p.image.url} alt={p.name} maw={240} radius="md" />}
      {p.files.length > 0 && (
        <Stack gap={4}>
          <Text fw={600}>{t("files")}</Text>
          <FileList files={p.files} />
        </Stack>
      )}

      {seesAssets && (
        <Stack gap={4}>
          <Text fw={600}>{t("assets")}</Text>
          {assets.data?.length ? (
            assets.data.map((a) => (
              <Anchor key={a.id} component={Link} to={`/assets/${a.id}`}>
                {a.name}
              </Anchor>
            ))
          ) : (
            <Text c="dimmed">{t("noAssets")}</Text>
          )}
        </Stack>
      )}

      <Stack gap={4}>
        <Text fw={600}>{t("usage")}</Text>
        {workOrders.data?.length ? (
          workOrders.data.map((wo, i) => {
            const qty = usage[i]?.data?.find((pq) => pq.part.id === p.id)?.quantity;
            return (
              <Group key={wo.id} justify="space-between" wrap="nowrap" gap="xs">
                <Anchor component={Link} to={`/work-orders/${wo.id}`} style={{ overflowWrap: "anywhere" }}>
                  {wo.title}
                </Anchor>
                <Text size="sm" c="dimmed" style={{ whiteSpace: "nowrap" }}>
                  {qty === undefined ? "—" : t("usageQty", { qty })} · {formatDate(wo.completedOn ?? wo.createdAt)}
                </Text>
              </Group>
            );
          })
        ) : (
          <Text c="dimmed">{t("noUsage")}</Text>
        )}
      </Stack>

      {editing && <PartForm part={p} onClose={() => setEditing(false)} />}
      {copying && <PartForm copyOf={p} onClose={() => setCopying(false)} onSaved={(saved) => navigate(`/parts/${saved.id}`)} />}
      {restocking && <RestockForm partId={p.id} onClose={() => setRestocking(false)} />}
    </Stack>
  );
}

function RestockForm({ partId, onClose }: { partId: number; onClose: () => void }) {
  const { t } = useTranslation("parts");
  const [quantity, setQuantity] = useState(0);
  const [description, setDescription] = useState("");
  const restock = useWrite(
    (body: RestockBody) => api.post(`parts/${partId}/restock`, body),
    "parts",
  );

  return (
    <FormModal
      opened
      onClose={onClose}
      title={t("restockTitle")}
      submitLabel={t("restock")}
      onSubmit={async () => {
        if (!(quantity > 0)) throw new Error(t("quantityPositive"));
        await restock.mutateAsync(restockBody(quantity, description));
      }}
    >
      <NumberInput
        label={t("restockQty")}
        required
        min={0}
        value={quantity}
        onChange={(v) => setQuantity(typeof v === "number" ? v : Number(v) || 0)}
      />
      <TextInput label={t("description")} value={description} onChange={(e) => setDescription(e.currentTarget.value)} />
    </FormModal>
  );
}
