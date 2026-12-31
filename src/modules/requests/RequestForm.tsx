import { Select, SimpleGrid, Stack, Textarea, TextInput } from "@mantine/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSave } from "../../api/hooks";
import { CustomFieldInputs, toCustomFieldInputs } from "../../components/CustomFields";
import { EntitySelect } from "../../components/EntitySelect";
import { FormModal } from "../../components/FormModal";
import { FilePicker } from "../../components/Files";
import type { Request } from "./types";
import { Priority } from "../../../server/lib/enums";
import { useFieldConfig } from "../../components/field-config";
import { dayInput } from "../../lib/dates";
import { toRequestBody, type RequestFormValues } from "./lib";

/** Mount it only while open: its state starts from `request` on each mount. */
export default function RequestForm({
  request,
  prefill,
  onSaved,
  onClose,
}: {
  request?: Request;
  prefill?: Partial<Pick<RequestFormValues, "title" | "description" | "priority" | "dueDate" | "asset" | "location">>;
  onSaved?: (saved: Request) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("requests");
  const save = useSave<Record<string, unknown>, Request>("requests");
  const config = useFieldConfig("request");
  const [v, setV] = useState<RequestFormValues>(() => ({
    title: request?.title ?? prefill?.title ?? "",
    description: request?.description ?? prefill?.description ?? "",
    priority: request?.priority ?? prefill?.priority ?? "NONE",
    asset: request?.asset?.id ?? prefill?.asset ?? null,
    location: request?.location?.id ?? prefill?.location ?? null,
    primaryUser: request?.primaryUser?.id ?? null,
    team: request?.team?.id ?? null,
    category: request?.category?.id ?? null,
    dueDate: dayInput(request?.dueDate) || prefill?.dueDate || "",
    files: request?.files ?? [],
    image: request?.image ? [request.image] : [],
    customFields: toCustomFieldInputs(request?.customFieldValues),
  }));
  const set = <K extends keyof RequestFormValues>(key: K, value: RequestFormValues[K]) =>
    setV((prev) => ({ ...prev, [key]: value }));

  const body = toRequestBody(v);

  return (
    <FormModal
      opened
      onClose={onClose}
      title={request ? t("dialogs.editTitle") : t("dialogs.newTitle")}
      onSubmit={async () => {
        const missing = config.missing([
          ["asset", t("fields.asset"), v.asset],
          ["location", t("fields.location"), v.location],
          ["primaryUser", t("fields.primaryUser"), v.primaryUser],
          ["team", t("fields.team"), v.team],
          ["category", t("fields.category"), v.category],
          ["dueDate", t("fields.dueDate"), v.dueDate],
        ]);
        if (missing.length) throw new Error(t("messages.missing", { fields: missing.join(", ") }));
        const saved = await save.mutateAsync({ id: request?.id, values: body });
        onSaved?.(saved);
      }}
    >
      <TextInput label={t("fields.title")} required value={v.title} onChange={(e) => set("title", e.currentTarget.value)} />
      <Textarea
        label={t("fields.description")}
        autosize
        minRows={2}
        value={v.description}
        onChange={(e) => set("description", e.currentTarget.value)}
      />
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <Select
          label={t("fields.priority")}

          data={Priority.map((p) => ({ value: p, label: t(`common:priorities.${p}`) }))}
          value={v.priority}
          onChange={(p) => set("priority", (p ?? "NONE") as Priority)}
        />
        {config.shown("dueDate") && (
          <TextInput
            label={t("fields.dueDate")}
            type="date"
            required={config.required("dueDate")}
            value={v.dueDate}
            onChange={(e) => set("dueDate", e.currentTarget.value)}
          />
        )}
        {config.shown("asset") && (
          <EntitySelect
            kind="asset"
            label={t("fields.asset")}
            withAsterisk={config.required("asset")}
            value={v.asset}
            onChange={(id) => set("asset", id)}
          />
        )}
        {config.shown("location") && (
          <EntitySelect
            kind="location"
            label={t("fields.location")}
            withAsterisk={config.required("location")}
            value={v.location}
            onChange={(id) => set("location", id)}
          />
        )}
        {config.shown("primaryUser") && (
          <EntitySelect
            kind="user"
            label={t("fields.primaryUser")}
            withAsterisk={config.required("primaryUser")}
            value={v.primaryUser}
            onChange={(id) => set("primaryUser", id)}
          />
        )}
        {config.shown("team") && (
          <EntitySelect
            kind="team"
            label={t("fields.team")}
            withAsterisk={config.required("team")}
            value={v.team}
            onChange={(id) => set("team", id)}
          />
        )}
        {config.shown("category") && (
          <EntitySelect
            kind="workOrderCategory"
            label={t("fields.category")}
            withAsterisk={config.required("category")}
            value={v.category}
            onChange={(id) => set("category", id)}
          />
        )}
        <CustomFieldInputs entity="WORK_ORDER" value={v.customFields} onChange={(x) => set("customFields", x)} />
      </SimpleGrid>
      <Stack gap="xs">
        <FilePicker type="IMAGE" value={v.image} onChange={(files) => set("image", files.slice(-1))} />
        <FilePicker value={v.files} onChange={(files) => set("files", files)} />
      </Stack>
    </FormModal>
  );
}
