import { NumberInput, Select, Stack, Text, Textarea, TextInput } from "@mantine/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSave } from "../../api/hooks";
import {
  CustomFieldInputs,
  fromDateInput,
  toCustomFieldInputs,
  toDateInput,
  type CustomFieldValueInput,
} from "../../components/CustomFields";
import { EntityMultiSelect, EntitySelect, ref, refs } from "../../components/EntitySelect";
import { FilePicker, type UploadedFile } from "../../components/Files";
import { FormModal } from "../../components/FormModal";
import type { AssetStatus } from "../../models/owns/asset";
import { statusOptions } from "./AssetStatus";
import type { AssetShowDTO } from "./types";

export type AssetFormValues = {
  name: string;
  description: string;
  location: number | null;
  parentAsset: number | null;
  category: number | null;
  primaryUser: number | null;
  teams: number[];
  vendors: number[];
  serialNumber: string;
  model: string;
  manufacturer: string;
  barCode: string;
  status: AssetStatus;
  area: string;
  power: string;
  acquisitionCost: number | string;
  inServiceDate: string;
  warrantyExpirationDate: string;
  additionalInfos: string;
  assignedTo: number[];
  customers: number[];
  parts: number[];
  customFields: CustomFieldValueInput[];
  image: UploadedFile[];
  files: UploadedFile[];
};

export const emptyAssetForm: AssetFormValues = {
  name: "",
  description: "",
  location: null,
  parentAsset: null,
  category: null,
  primaryUser: null,
  teams: [],
  vendors: [],
  serialNumber: "",
  model: "",
  manufacturer: "",
  barCode: "",
  status: "OPERATIONAL",
  area: "",
  power: "",
  acquisitionCost: "",
  inServiceDate: "",
  warrantyExpirationDate: "",
  additionalInfos: "",
  assignedTo: [],
  customers: [],
  parts: [],
  customFields: [],
  image: [],
  files: [],
};

export const toAssetForm = (a: AssetShowDTO): AssetFormValues => ({
  name: a.name,
  description: a.description ?? "",
  location: a.location?.id ?? null,
  parentAsset: a.parentAsset?.id ?? null,
  category: a.category?.id ?? null,
  primaryUser: a.primaryUser?.id ?? null,
  teams: a.teams.map((t) => t.id),
  vendors: a.vendors.map((v) => v.id),
  serialNumber: a.serialNumber ?? "",
  model: a.model ?? "",
  manufacturer: a.manufacturer ?? "",
  barCode: a.barCode ?? "",
  status: a.status,
  area: a.area ?? "",
  power: a.power ?? "",
  acquisitionCost: a.acquisitionCost ?? "",
  inServiceDate: toDateInput(a.inServiceDate),
  warrantyExpirationDate: toDateInput(a.warrantyExpirationDate),
  additionalInfos: a.additionalInfos ?? "",
  assignedTo: a.assignedTo.map((u) => u.id),
  customers: a.customers.map((c) => c.id),
  parts: a.parts.map((p) => p.id),
  customFields: toCustomFieldInputs(a.customFieldValues),
  image: a.image ? [{ id: a.image.id, name: a.image.name, url: a.image.url }] : [],
  files: a.files.map((f) => ({ id: f.id, name: f.name, url: f.url })),
});

export type AssetBody = Record<string, unknown>;

/** An unchanged day keeps the stored instant. */
const day = (value: string, stored: string | null | undefined) =>
  value === toDateInput(stored) ? (stored ?? null) : fromDateInput(value) || null;

/**
 * Body for POST (no record) or PATCH (record). The server copies every field it
 * receives, so PATCH carries the fields this form does not edit back from the record.
 */
export function assetBody(form: AssetFormValues, record?: AssetShowDTO): AssetBody {
  const carried: AssetBody = record
    ? { archived: record.archived, nfcId: record.nfcId, deprecation: ref(record.deprecation?.id ?? null) }
    : {};
  return {
    ...carried,
    name: form.name,
    description: form.description || null,
    status: form.status,
    location: ref(form.location),
    parentAsset: ref(form.parentAsset),
    category: ref(form.category),
    primaryUser: ref(form.primaryUser),
    teams: refs(form.teams),
    vendors: refs(form.vendors),
    serialNumber: form.serialNumber || null,
    model: form.model || null,
    manufacturer: form.manufacturer || null,
    barCode: form.barCode || null,
    area: form.area || null,
    power: form.power || null,
    acquisitionCost: form.acquisitionCost === "" ? null : Number(form.acquisitionCost),
    inServiceDate: day(form.inServiceDate, record?.inServiceDate),
    warrantyExpirationDate: day(form.warrantyExpirationDate, record?.warrantyExpirationDate),
    additionalInfos: form.additionalInfos || null,
    assignedTo: refs(form.assignedTo),
    customers: refs(form.customers),
    parts: refs(form.parts),
    image: form.image[0] ? { id: form.image[0].id } : null,
    files: refs(form.files.map((f) => f.id)),
    customFields: form.customFields,
  };
}

export function AssetFormModal({
  record,
  source,
  defaults,
  title,
  onClose,
}: {
  record?: AssetShowDTO;
  /** The asset being duplicated, for the names it links to. */
  source?: AssetShowDTO;
  defaults?: Partial<AssetFormValues>;
  title?: string;
  onClose: () => void;
}) {
  const { t } = useTranslation(["assets", "common"]);
  const save = useSave<AssetBody, AssetShowDTO>("assets");
  // Mounted only while open, so the state starts from the record each time.
  const [form, setForm] = useState<AssetFormValues>(() =>
    record ? toAssetForm(record) : { ...emptyAssetForm, ...defaults },
  );
  const set = <K extends keyof AssetFormValues>(key: K, value: AssetFormValues[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  return (
    <FormModal
      opened
      onClose={onClose}
      title={title ?? (record ? t("editAsset") : t("newAsset"))}
      onSubmit={() => save.mutateAsync({ id: record?.id, values: assetBody(form, record) })}
    >
      <TextInput
        label={t("fields.name")}
        required
        value={form.name}
        onChange={(e) => set("name", e.currentTarget.value)}
      />
      <Textarea
        label={t("fields.description")}
        value={form.description}
        onChange={(e) => set("description", e.currentTarget.value)}
        autosize
        minRows={2}
      />
      <EntitySelect kind="location" label={t("fields.location")} value={form.location} onChange={(id) => set("location", id)} />
      <EntitySelect
        kind="asset"
        label={t("fields.parentAsset")}
        value={form.parentAsset}
        onChange={(id) => set("parentAsset", id)}
      />
      <EntitySelect
        kind="assetCategory"
        label={t("fields.category")}
        value={form.category}
        onChange={(id) => set("category", id)}
      />
      <EntitySelect
        kind="user"
        label={t("fields.primaryUser")}
        value={form.primaryUser}
        onChange={(id) => set("primaryUser", id)}
      />
      <EntityMultiSelect kind="team" label={t("fields.teams")} value={form.teams} onChange={(ids) => set("teams", ids)} />
      <EntityMultiSelect
        kind="vendor"
        label={t("fields.vendors")}
        known={(record ?? source)?.vendors}
        value={form.vendors}
        onChange={(ids) => set("vendors", ids)}
      />
      <EntityMultiSelect
        kind="user"
        label={t("fields.assignedTo")}
        value={form.assignedTo}
        onChange={(ids) => set("assignedTo", ids)}
      />
      <EntityMultiSelect
        kind="customer"
        label={t("fields.customers")}
        known={(record ?? source)?.customers}
        value={form.customers}
        onChange={(ids) => set("customers", ids)}
      />
      <EntityMultiSelect kind="part" known={(record ?? source)?.parts} label={t("fields.parts")} value={form.parts} onChange={(ids) => set("parts", ids)} />
      <TextInput label={t("fields.area")} value={form.area} onChange={(e) => set("area", e.currentTarget.value)} />
      <TextInput label={t("fields.power")} value={form.power} onChange={(e) => set("power", e.currentTarget.value)} />
      <NumberInput
        label={t("fields.acquisitionCost")}
        min={0}
        decimalScale={2}
        value={form.acquisitionCost}
        onChange={(v) => set("acquisitionCost", v)}
      />
      <TextInput
        type="date"
        label={t("fields.inServiceDate")}
        value={form.inServiceDate}
        onChange={(e) => set("inServiceDate", e.currentTarget.value)}
      />
      <TextInput
        type="date"
        label={t("fields.warrantyExpirationDate")}
        value={form.warrantyExpirationDate}
        onChange={(e) => set("warrantyExpirationDate", e.currentTarget.value)}
      />
      <Textarea
        label={t("fields.additionalInfos")}
        value={form.additionalInfos}
        onChange={(e) => set("additionalInfos", e.currentTarget.value)}
        autosize
        minRows={2}
      />
      <TextInput
        label={t("fields.serialNumber")}
        value={form.serialNumber}
        onChange={(e) => set("serialNumber", e.currentTarget.value)}
      />
      <TextInput label={t("fields.model")} value={form.model} onChange={(e) => set("model", e.currentTarget.value)} />
      <TextInput
        label={t("fields.manufacturer")}
        value={form.manufacturer}
        onChange={(e) => set("manufacturer", e.currentTarget.value)}
      />
      <TextInput label={t("fields.barCode")} value={form.barCode} onChange={(e) => set("barCode", e.currentTarget.value)} />
      <Select
        label={t("fields.status")}
        required
        allowDeselect={false}
        data={statusOptions(t)}
        value={form.status}
        onChange={(v) => v && set("status", v as AssetStatus)}
      />
      <CustomFieldInputs entity="ASSET" value={form.customFields} onChange={(v) => set("customFields", v)} />
      <Stack gap={4}>
        <Text size="sm" fw={500}>
          {t("fields.image")}
        </Text>
        <FilePicker type="IMAGE" value={form.image} onChange={(images) => set("image", images.slice(-1))} />
      </Stack>
      <Stack gap={4}>
        <Text size="sm" fw={500}>
          {t("fields.files")}
        </Text>
        <FilePicker value={form.files} onChange={(files) => set("files", files)} />
      </Stack>
    </FormModal>
  );
}
