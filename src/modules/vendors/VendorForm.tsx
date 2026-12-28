// Create or edit a vendor. Mounted only while open, so its state starts fresh each time.
import { NumberInput, SimpleGrid, Textarea, TextInput } from "@mantine/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSave } from "../../api/hooks";
import { CustomFieldInputs, toCustomFieldInputs } from "../../components/CustomFields";
import { FormModal } from "../../components/FormModal";
import { vendorBody, type VendorBody, type VendorDraft } from "./body";
import { num } from "../../lib/refs";
import type { VendorRow } from "./types";

const draftOf = (v: VendorRow | undefined): VendorDraft => ({
  name: v?.name ?? "",
  companyName: v?.companyName ?? "",
  address: v?.address ?? "",
  phone: v?.phone ?? "",
  website: v?.website ?? "",
  email: v?.email ?? "",
  vendorType: v?.vendorType ?? "",
  description: v?.description ?? "",
  rate: v?.rate ?? 0,
  customFields: toCustomFieldInputs(v?.customFieldValues),
});

export default function VendorForm({
  vendor,
  onClose,
  onSaved,
}: {
  vendor?: VendorRow;
  onClose: () => void;
  onSaved?: (saved: VendorRow) => void;
}) {
  const { t } = useTranslation("vendors");
  const [d, setD] = useState<VendorDraft>(() => draftOf(vendor));
  const set = <K extends keyof VendorDraft>(key: K, value: VendorDraft[K]) =>
    setD((prev) => ({ ...prev, [key]: value }));
  const save = useSave<VendorBody, VendorRow>("vendors");

  return (
    <FormModal
      opened
      onClose={onClose}
      title={vendor ? t("editVendorTitle") : t("addVendorTitle")}
      onSubmit={async () => {
        const saved = await save.mutateAsync({ id: vendor?.id, values: vendorBody(d) });
        onSaved?.(saved);
      }}
    >
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <TextInput
          label={t("companyName")}
          required
          value={d.companyName}
          onChange={(e) => set("companyName", e.currentTarget.value)}
        />
        <TextInput label={t("name")} required value={d.name} onChange={(e) => set("name", e.currentTarget.value)} />
        <TextInput label={t("email")} type="email" value={d.email} onChange={(e) => set("email", e.currentTarget.value)} />
        <TextInput label={t("phone")} type="tel" value={d.phone} onChange={(e) => set("phone", e.currentTarget.value)} />
        <TextInput label={t("address")} value={d.address} onChange={(e) => set("address", e.currentTarget.value)} />
        <TextInput label={t("website")} value={d.website} onChange={(e) => set("website", e.currentTarget.value)} />
        <TextInput
          label={t("vendorType")}
          value={d.vendorType}
          onChange={(e) => set("vendorType", e.currentTarget.value)}
        />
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
      <CustomFieldInputs entity="VENDOR" value={d.customFields} onChange={(v) => set("customFields", v)} />
    </FormModal>
  );
}
