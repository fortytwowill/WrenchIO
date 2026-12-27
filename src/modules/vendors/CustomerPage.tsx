import { Button, SimpleGrid, Stack, Text } from "@mantine/core";
import { Pencil } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router";
import { useAuth } from "../../app/auth";
import { useGet, useRemove } from "../../api/hooks";
import { ConfirmButton } from "../../components/ConfirmButton";
import { CustomFieldList } from "../../components/CustomFields";
import { Field } from "../../components/Field";
import { PageHeader } from "../../components/PageHeader";
import { Failed, Loading } from "../../components/States";
import { formatMoney } from "../../lib/format";
import { PermissionEntity } from "../../app/permissions";
import CustomerForm from "./CustomerForm";
import type { CustomerRow } from "./types";

export default function CustomerPage() {
  const { t } = useTranslation("vendors");
  const { t: tc } = useTranslation("common");
  const { id } = useParams();
  const customerId = Number(id);
  const navigate = useNavigate();
  const { canEdit, canDelete } = useAuth();
  const [editing, setEditing] = useState(false);

  const customer = useGet<CustomerRow>(`customers/${customerId}`);
  const remove = useRemove("customers");

  if (customer.isError && !customer.data) {
    return <Failed error={customer.error} onRetry={() => void customer.refetch()} />;
  }
  if (!customer.data) return <Loading />;
  const c = customer.data;
  const record = { createdBy: c.createdBy };

  return (
    <Stack>
      <PageHeader
        title={c.name}
        back="/customers"
        actions={
          <>
            {canEdit(PermissionEntity.VENDORS_AND_CUSTOMERS, record) && (
              <Button leftSection={<Pencil aria-hidden size={16} />} onClick={() => setEditing(true)}>
                {tc("actions.edit")}
              </Button>
            )}
            {canDelete(PermissionEntity.VENDORS_AND_CUSTOMERS, record) && (
              <ConfirmButton onConfirm={() => remove.mutateAsync(c.id).then(() => navigate("/customers"))} />
            )}
          </>
        }
      />
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <Field label={t("customerType")}>{c.customerType}</Field>
        <Field label={t("email")}>{c.email}</Field>
        <Field label={t("phone")}>{c.phone}</Field>
        <Field label={t("website")}>{c.website}</Field>
        <Field label={t("address")}>{c.address}</Field>
        <Field label={t("hourlyRate")}>{formatMoney(c.rate)}</Field>
        <Field label={t("description")}>{c.description}</Field>
        <CustomFieldList values={c.customFieldValues} />
      </SimpleGrid>
      <Text fw={600}>{t("billingInfo")}</Text>
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <Field label={t("billingName")}>{c.billingName}</Field>
        <Field label={t("billingCurrency")}>{c.billingCurrency?.name}</Field>
        <Field label={t("billingAddress")}>{c.billingAddress}</Field>
        <Field label={t("billingAddress2")}>{c.billingAddress2}</Field>
      </SimpleGrid>
      {editing && <CustomerForm customer={c} onClose={() => setEditing(false)} />}
    </Stack>
  );
}
