// Create, edit or duplicate a part. Mounted only while open, so its state starts fresh each time.
import { Checkbox, NumberInput, SimpleGrid, Stack, Text, Textarea, TextInput } from "@mantine/core";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "../../api/client";
import { useSave } from "../../api/hooks";
import { CustomFieldInputs, toCustomFieldInputs } from "../../components/CustomFields";
import { EntityMultiSelect, EntitySelect } from "../../components/EntitySelect";
import { FilePicker, useCopiedFiles } from "../../components/Files";
import { FormModal } from "../../components/FormModal";
import { partBody, type PartBody, type PartDraft } from "./body";
import { num } from "../../lib/refs";
import type { PartRow } from "./types";

const draftOf = (p: PartRow | undefined): PartDraft => ({
  name: p?.name ?? "",
  description: p?.description ?? "",
  category: p?.category?.id ?? null,
  cost: p?.cost ?? 0,
  quantity: p?.quantity ?? 0,
  minQuantity: p?.minQuantity ?? 0,
  unit: p?.unit ?? "",
  nonStock: p?.nonStock ?? false,
  barcode: p?.barcode ?? "",
  area: p?.area ?? "",
  additionalInfos: p?.additionalInfos ?? "",
  assignedTo: p?.assignedTo.map((u) => u.id) ?? [],
  teams: p?.teams.map((t) => t.id) ?? [],
  vendors: p?.vendors.map((v) => v.id) ?? [],
  customers: p?.customers.map((c) => c.id) ?? [],
  image: p?.image ? { id: p.image.id, name: p.image.name, url: p.image.url } : null,
  files: p?.files ?? [],
  customFields: toCustomFieldInputs(p?.customFieldValues),
});

export default function PartForm({
  part,
  copyOf,
  onClose,
  onSaved,
}: {
  part?: PartRow;
  /** Starts a new part from this one. */
  copyOf?: PartRow;
  onClose: () => void;
  onSaved?: (saved: PartRow) => void;
}) {
  const { t } = useTranslation("parts");
  const copied = useCopiedFiles();
  const copyDraft = (draft: PartDraft): PartDraft => ({
    ...draft,
    image: copied(draft.image ? [draft.image] : [])[0] ?? null,
    files: copied(draft.files),
  });
  const [d, setD] = useState<PartDraft>(() =>
    // A barcode is unique, so a copy starts without one.
    copyOf ? { ...copyDraft(draftOf(copyOf)), name: t("copyName", { name: copyOf.name }), barcode: "" } : draftOf(part),
  );
  const set = <K extends keyof PartDraft>(key: K, value: PartDraft[K]) => setD((prev) => ({ ...prev, [key]: value }));
  // As it was when the form opened: `part` follows the server while the form is open.
  const [loaded] = useState(part?.quantity);
  const client = useQueryClient();
  const save = useSave<PartBody, PartRow>("parts");

  return (
    <FormModal
      opened
      onClose={onClose}
      title={part ? t("editTitle") : copyOf ? t("duplicateTitle") : t("addTitle")}
      onSubmit={async () => {
        const saved = await save.mutateAsync({ id: part?.id, values: partBody(d, loaded) }).catch((error: unknown) => {
          // The stock moved meanwhile: opening the form again must show the new count.
          if (error instanceof ApiError && error.status === 409) void client.invalidateQueries({ queryKey: ["parts"] });
          throw error;
        });
        onSaved?.(saved);
      }}
    >
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <TextInput label={t("name")} required value={d.name} onChange={(e) => set("name", e.currentTarget.value)} />
        <EntitySelect kind="partCategory" label={t("category")} value={d.category} onChange={(v) => set("category", v)} />
        <NumberInput label={t("cost")} min={0} decimalScale={2} value={d.cost} onChange={(v) => set("cost", num(v))} />
        <TextInput label={t("unit")} value={d.unit} onChange={(e) => set("unit", e.currentTarget.value)} />
        <NumberInput label={t("quantity")} min={0} value={d.quantity} onChange={(v) => set("quantity", num(v))} />
        <NumberInput
          label={t("minQuantity")}
          min={0}
          value={d.minQuantity}
          onChange={(v) => set("minQuantity", num(v))}
        />
        <TextInput label={t("barcode")} value={d.barcode} onChange={(e) => set("barcode", e.currentTarget.value)} />
        <TextInput label={t("area")} value={d.area} onChange={(e) => set("area", e.currentTarget.value)} />
      </SimpleGrid>
      <Checkbox
        label={t("nonStock")}
        checked={d.nonStock}
        onChange={(e) => set("nonStock", e.currentTarget.checked)}
      />
      <Textarea
        label={t("description")}
        autosize
        minRows={2}
        value={d.description}
        onChange={(e) => set("description", e.currentTarget.value)}
      />
      <Textarea
        label={t("additionalInfos")}
        autosize
        minRows={2}
        value={d.additionalInfos}
        onChange={(e) => set("additionalInfos", e.currentTarget.value)}
      />
      <EntityMultiSelect kind="user" label={t("assignedTo")} value={d.assignedTo} onChange={(v) => set("assignedTo", v)} />
      <EntityMultiSelect kind="team" label={t("teams")} value={d.teams} onChange={(v) => set("teams", v)} />
      <EntityMultiSelect kind="vendor" known={(part ?? copyOf)?.vendors} label={t("vendors")} value={d.vendors} onChange={(v) => set("vendors", v)} />
      <EntityMultiSelect kind="customer" known={(part ?? copyOf)?.customers} label={t("customers")} value={d.customers} onChange={(v) => set("customers", v)} />
      <CustomFieldInputs entity="PART" value={d.customFields} onChange={(v) => set("customFields", v)} />
      <Stack gap={4}>
        <Text component="span" fz="sm" fw={500}>
          {t("image")}
        </Text>
        <FilePicker
          type="IMAGE"
          value={d.image ? [d.image] : []}
          onChange={(files) => set("image", files.at(-1) ?? null)}
        />
      </Stack>
      <Stack gap={4}>
        <Text component="span" fz="sm" fw={500}>
          {t("files")}
        </Text>
        <FilePicker value={d.files} onChange={(files) => set("files", files)} />
      </Stack>
    </FormModal>
  );
}
