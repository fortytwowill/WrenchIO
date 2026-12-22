// Create or edit a customer. Mounted only while open, so its state starts fresh each time.
import { NumberInput, SimpleGrid, Text, Textarea, TextInput } from "@mantine/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSave } from "../../api/hooks";
import { EntitySelect } from "../../components/EntitySelect";
import { CustomFieldInputs, toCustomFieldInputs } from "../../components/CustomFields";
import { FormModal } from "../../components/FormModal";
import { customerBody, type CustomerBody, type CustomerDraft } from "./body";
import { num, type CustomerRow } from "./types";

const draftOf = (c: CustomerRow | undefined): CustomerDraft => ({
  name: c?.name ?? "",
  address: c?.address ?? "",
  phone: c?.phone ?? "",
  website: c?.website ?? "",
  email: c?.email ?? "",
  customerType: c?.customerType ?? "",
  description: c?.description ?? "",
  rate: c?.rate ?? 0,
  customFields: toCustomFieldInputs(c?.customFieldValues),
  billingName: c?.billingName ?? "",
  billingAddress: c?.billingAddress ?? "",
  billingAddress2: c?.billingAddress2 ?? "",
  // The API never returns the billing currency, so an edit starts empty.
  billingCurrency: null,
});

export default function CustomerForm({
  customer,
  onClose,
  onSaved,
}: {
  customer?: CustomerRow;
  onClose: () => void;
  onSaved?: (saved: CustomerRow) => void;
}) {
  const { t } = useTranslation("vendors");
  const [d, setD] = useState<CustomerDraft>(() => draftOf(customer));
  const set = <K extends keyof CustomerDraft>(key: K, value: CustomerDraft[K]) =>
    setD((prev) => ({ ...prev, [key]: value }));
  const save = useSave<CustomerBody, CustomerRow>("customers");
  const create = !customer;

  return (
    <FormModal
      opened
      onClose={onClose}
      title={create ? t("addCustomerTitle") : t("editCustomerTitle")}
      onSubmit={async () => {
        const saved = await save.mutateAsync({ id: customer?.id, values: customerBody(d, customer?.id) });
        onSaved?.(saved);
      }}
    >
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <TextInput label={t("name")} required value={d.name} onChange={(e) => set("name", e.currentTarget.value)} />
        <TextInput label={t("phone")} type="tel" required value={d.phone} onChange={(e) => set("phone", e.currentTarget.value)} />
        <TextInput label={t("email")} type="email" value={d.email} onChange={(e) => set("email", e.currentTarget.value)} />
        <TextInput label={t("address")} value={d.address} onChange={(e) => set("address", e.currentTarget.value)} />
        <TextInput label={t("website")} value={d.website} onChange={(e) => set("website", e.currentTarget.value)} />
        {customer ? (
          <Text size="sm" c="dimmed">
            {t("customerType")}: {customer.customerType || "—"}
          </Text>
        ) : (
          <TextInput
            label={t("customerType")}
            value={d.customerType}
            onChange={(e) => set("customerType", e.currentTarget.value)}
          />
        )}
        <NumberInput
          label={t("hourlyRate")}
          min={0}
          allowDecimal={false}
          value={d.rate}
          onChange={(v) => set("rate", num(v))}
        />
      </SimpleGrid>
      <Textarea
        label={t("description")}
        autosize
        minRows={2}
        value={d.description}
        onChange={(e) => set("description", e.currentTarget.value)}
      />
      <Text fw={600}>{t("billingInfo")}</Text>
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <TextInput
          label={t("billingName")}
          value={d.billingName}
          onChange={(e) => set("billingName", e.currentTarget.value)}
        />
        <EntitySelect
          kind="currency"
          label={t("billingCurrency")}
          value={d.billingCurrency}
          onChange={(v) => set("billingCurrency", v)}
          description={create ? undefined : t("currencyNotReturned")}
        />
        <TextInput
          label={t("billingAddress")}
          value={d.billingAddress}
          onChange={(e) => set("billingAddress", e.currentTarget.value)}
        />
        <TextInput
          label={t("billingAddress2")}
          value={d.billingAddress2}
          onChange={(e) => set("billingAddress2", e.currentTarget.value)}
        />
      </SimpleGrid>
      <CustomFieldInputs entity="CUSTOMER" value={d.customFields} onChange={(v) => set("customFields", v)} />
    </FormModal>
  );
}
