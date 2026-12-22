import { Anchor, Button, SimpleGrid, Stack, Text } from "@mantine/core";
import { Pencil } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router";
import { useAuth } from "../../app/auth";
import { useGet, useRemove, useSearch } from "../../api/hooks";
import { ConfirmButton } from "../../components/ConfirmButton";
import { CustomFieldList } from "../../components/CustomFields";
import { Field } from "../../components/Field";
import { PageHeader } from "../../components/PageHeader";
import { Failed, Loading } from "../../components/States";
import { formatMoney } from "../../lib/format";
import { PermissionEntity } from "../../models/owns/role";
import VendorForm from "./VendorForm";
import type { PurchaseOrderMini, VendorRow } from "./types";

export default function VendorPage() {
  const { t } = useTranslation("vendors");
  const { t: tc } = useTranslation("common");
  const { id } = useParams();
  const vendorId = Number(id);
  const navigate = useNavigate();
  const { canEdit, canDelete } = useAuth();
  const [editing, setEditing] = useState(false);

  const vendor = useGet<VendorRow>(`vendors/${vendorId}`);
  const remove = useRemove("vendors");
  const orders = useSearch<PurchaseOrderMini>("purchase-orders", {
    filterFields: [{ field: "vendor.id", operation: "eq", value: vendorId }],
    pageNum: 0,
    pageSize: 50,
  });

  if (vendor.isError && !vendor.data) return <Failed error={vendor.error} onRetry={() => void vendor.refetch()} />;
  if (!vendor.data) return <Loading />;
  const v = vendor.data;
  const record = { createdBy: v.createdBy };

  return (
    <Stack>
      <PageHeader
        title={v.companyName}
        back="/vendors"
        actions={
          <>
            {canEdit(PermissionEntity.VENDORS_AND_CUSTOMERS, record) && (
              <Button leftSection={<Pencil aria-hidden size={16} />} onClick={() => setEditing(true)}>
                {tc("actions.edit")}
              </Button>
            )}
            {canDelete(PermissionEntity.VENDORS_AND_CUSTOMERS, record) && (
              <ConfirmButton onConfirm={() => remove.mutateAsync(v.id).then(() => navigate("/vendors"))} />
            )}
          </>
        }
      />
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <Field label={t("name")}>{v.name}</Field>
        <Field label={t("vendorType")}>{v.vendorType}</Field>
        <Field label={t("email")}>{v.email}</Field>
        <Field label={t("phone")}>{v.phone}</Field>
        <Field label={t("website")}>{v.website}</Field>
        <Field label={t("address")}>{v.address}</Field>
        <Field label={t("hourlyRate")}>{formatMoney(v.rate)}</Field>
        <Field label={t("description")}>{v.description}</Field>
        <CustomFieldList values={v.customFieldValues} />
      </SimpleGrid>

      <Stack gap={4}>
        <Text fw={600}>{t("purchaseOrders")}</Text>
        {orders.data?.content.length ? (
          orders.data.content.map((o) => (
            <Anchor key={o.id} component={Link} to={`/purchase-orders/${o.id}`}>
              {o.name}
            </Anchor>
          ))
        ) : (
          <Text c="dimmed">{t("noPurchaseOrders")}</Text>
        )}
      </Stack>

      {editing && <VendorForm vendor={v} onClose={() => setEditing(false)} />}
    </Stack>
  );
}
