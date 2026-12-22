import { NumberInput, Stack, Text, TextInput } from "@mantine/core";
import { lazy, Suspense, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSave } from "../../api/hooks";
import { CustomFieldInputs, toCustomFieldInputs, type CustomFieldValueInput } from "../../components/CustomFields";
import { EntityMultiSelect, EntitySelect, ref, refs } from "../../components/EntitySelect";
import { FilePicker, type UploadedFile } from "../../components/Files";
import { FormModal } from "../../components/FormModal";
import { Loading } from "../../components/States";
import type { LocationShowDTO } from "./types";

const MapView = lazy(() => import("./MapView"));

export type LocationBody = Record<string, unknown>;

type Form = {
  name: string;
  address: string;
  parentLocation: number | null;
  workers: number[];
  teams: number[];
  vendors: number[];
  customers: number[];
  image: UploadedFile[];
  files: UploadedFile[];
  customFields: CustomFieldValueInput[];
  latitude: number | string;
  longitude: number | string;
};

const toForm = (l?: LocationShowDTO): Form => ({
  name: l?.name ?? "",
  address: l?.address ?? "",
  parentLocation: l?.parentLocation?.id ?? null,
  workers: l?.workers.map((w) => w.id) ?? [],
  teams: l?.teams.map((t) => t.id) ?? [],
  vendors: l?.vendors.map((v) => v.id) ?? [],
  customers: l?.customers.map((c) => c.id) ?? [],
  image: l?.image ? [l.image] : [],
  files: l?.files ?? [],
  customFields: toCustomFieldInputs(l?.customFieldValues),
  latitude: l?.latitude ?? "",
  longitude: l?.longitude ?? "",
});

function locationBody(form: Form): LocationBody {
  const num = (v: number | string) => (v === "" ? null : Number(v));
  return {
    name: form.name,
    address: form.address || null,
    parentLocation: ref(form.parentLocation),
    workers: refs(form.workers),
    teams: refs(form.teams),
    vendors: refs(form.vendors),
    customers: refs(form.customers),
    image: form.image[0] ? { id: form.image[0].id } : null,
    files: refs(form.files.map((f) => f.id)),
    customFields: form.customFields,
    latitude: num(form.latitude),
    longitude: num(form.longitude),
  };
}

export const toLocationForm = toForm;

export function LocationFormModal({
  record,
  source,
  defaults,
  title,
  onClose,
}: {
  record?: LocationShowDTO;
  /** The location being duplicated, for the names it links to. */
  source?: LocationShowDTO;
  defaults?: Partial<Form>;
  title?: string;
  onClose: () => void;
}) {
  const { t } = useTranslation(["locations", "common"]);
  const save = useSave<LocationBody, LocationShowDTO>("locations");
  const [form, setForm] = useState<Form>(() => ({ ...toForm(record), ...defaults }));
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((p) => ({ ...p, [key]: value }));

  return (
    <FormModal
      opened
      onClose={onClose}
      title={title ?? (record ? t("editLocation") : t("newLocation"))}
      onSubmit={() => save.mutateAsync({ id: record?.id, values: locationBody(form) })}
    >
      <TextInput label={t("fields.name")} required value={form.name} onChange={(e) => set("name", e.currentTarget.value)} />
      <TextInput label={t("fields.address")} value={form.address} onChange={(e) => set("address", e.currentTarget.value)} />
      <EntitySelect
        kind="location"
        label={t("fields.parentLocation")}
        value={form.parentLocation}
        onChange={(id) => set("parentLocation", id)}
      />
      <EntityMultiSelect kind="user" label={t("fields.workers")} value={form.workers} onChange={(ids) => set("workers", ids)} />
      <EntityMultiSelect kind="team" label={t("fields.teams")} value={form.teams} onChange={(ids) => set("teams", ids)} />
      <EntityMultiSelect kind="vendor" known={(record ?? source)?.vendors} label={t("fields.vendors")} value={form.vendors} onChange={(ids) => set("vendors", ids)} />
      <EntityMultiSelect
        kind="customer"
        label={t("fields.customers")}
        known={(record ?? source)?.customers}
        value={form.customers}
        onChange={(ids) => set("customers", ids)}
      />
      <Stack gap="xs">
        <Text size="sm" c="dimmed">
          {t("map.pickHelp")}
        </Text>
        <Suspense fallback={<Loading rows={3} />}>
          <MapView
            label={t("map.pick")}
            height={260}
            points={
              form.latitude === "" || form.longitude === ""
                ? []
                : [{ id: 0, name: form.name || t("map.chosen"), latitude: Number(form.latitude), longitude: Number(form.longitude) }]
            }
            onPick={(latitude, longitude) => setForm((p) => ({ ...p, latitude, longitude }))}
          />
        </Suspense>
        <NumberInput label={t("fields.latitude")} value={form.latitude} onChange={(v) => set("latitude", v)} decimalScale={6} />
        <NumberInput label={t("fields.longitude")} value={form.longitude} onChange={(v) => set("longitude", v)} decimalScale={6} />
      </Stack>
      <CustomFieldInputs entity="LOCATION" value={form.customFields} onChange={(v) => set("customFields", v)} />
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
