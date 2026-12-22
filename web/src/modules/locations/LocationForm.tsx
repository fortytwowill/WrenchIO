import { NumberInput, Stack, TextInput } from "@mantine/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSave } from "../../api/hooks";
import { EntityMultiSelect, EntitySelect, ref, refs } from "../../components/EntitySelect";
import { FormModal } from "../../components/FormModal";
import type { LocationShowDTO } from "./types";

export type LocationBody = Record<string, unknown>;

type Form = {
  name: string;
  address: string;
  parentLocation: number | null;
  workers: number[];
  teams: number[];
  vendors: number[];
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
  latitude: l?.latitude ?? "",
  longitude: l?.longitude ?? "",
});

/** PATCH replaces every field it receives: keep the ones this form does not edit. */
function locationBody(form: Form, record?: LocationShowDTO): LocationBody {
  const carried: LocationBody = record
    ? { image: record.image ? { id: record.image.id } : null, customers: refs(record.customers.map((c) => c.id)) }
    : {};
  const num = (v: number | string) => (v === "" ? null : Number(v));
  return {
    ...carried,
    name: form.name,
    address: form.address || null,
    parentLocation: ref(form.parentLocation),
    workers: refs(form.workers),
    teams: refs(form.teams),
    vendors: refs(form.vendors),
    latitude: num(form.latitude),
    longitude: num(form.longitude),
  };
}

export function LocationFormModal({ record, defaults, onClose }: { record?: LocationShowDTO; defaults?: Partial<Form>; onClose: () => void }) {
  const { t } = useTranslation(["locations", "common"]);
  const save = useSave<LocationBody, LocationShowDTO>("locations");
  const [form, setForm] = useState<Form>(() => ({ ...toForm(record), ...defaults }));
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((p) => ({ ...p, [key]: value }));

  return (
    <FormModal
      opened
      onClose={onClose}
      title={record ? t("editLocation") : t("newLocation")}
      onSubmit={() => save.mutateAsync({ id: record?.id, values: locationBody(form, record) })}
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
      <EntityMultiSelect kind="vendor" label={t("fields.vendors")} value={form.vendors} onChange={(ids) => set("vendors", ids)} />
      <Stack gap="xs">
        <NumberInput label={t("fields.latitude")} value={form.latitude} onChange={(v) => set("latitude", v)} decimalScale={6} />
        <NumberInput label={t("fields.longitude")} value={form.longitude} onChange={(v) => set("longitude", v)} decimalScale={6} />
      </Stack>
    </FormModal>
  );
}
