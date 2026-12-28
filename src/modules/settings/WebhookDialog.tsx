import { Checkbox, MultiSelect, Select, TextInput } from "@mantine/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSave } from "../../api/hooks";
import { EntityMultiSelect } from "../../components/EntitySelect";
import { FormModal } from "../../components/FormModal";
import { AssetStatus, PartField, StatusStatus, WebhookEvent, WOField } from "../../../server/lib/enums";
import type { Webhook } from "./webhooks";

export function WebhookDialog({
  hook,
  onClose,
  onCreated,
}: {
  hook: Webhook | null;
  onClose: () => void;
  /** Gets the new webhook's signing secret, which the server shows only this once. */
  onCreated: (secret: string) => void;
}) {
  const { t, i18n } = useTranslation("settings");
  const save = useSave<Record<string, unknown>, Webhook>("webhook-endpoints");
  const [url, setUrl] = useState(hook?.url ?? "");
  const [event, setEvent] = useState<WebhookEvent>(hook?.event ?? "NEW_WORK_ORDER");
  const [assetStatuses, setAssetStatuses] = useState(hook?.assetStatuses ?? []);
  const [statuses, setStatuses] = useState(hook?.workOrderStatuses ?? []);
  const [categories, setCategories] = useState(hook?.workOrderCategories.map((c) => c.id) ?? []);
  const [woFields, setWoFields] = useState(hook?.woFields ?? []);
  const [partFields, setPartFields] = useState(hook?.partFields ?? []);
  const [approved, setApproved] = useState(hook?.approved === null || !hook ? "any" : hook.approved ? "yes" : "no");
  const [serialize, setSerialize] = useState(hook?.serialize ?? false);
  // Change events always carry the record; the others can ask for it.
  const canSerialize = !event.includes("CHANGE") && event !== "PART_QUANTITY_CHANGED" && event !== "WORK_ORDER_OVERDUE";

  const filter = (label: string, values: readonly string[], key: string, value: string[], onChange: (v: string[]) => void) => (
    <MultiSelect
      label={label}
      description={t("webhooks.emptyMeansAll")}
      data={values.map((v) => ({ value: v, label: t(`${key}.${v}`) }))}
      value={value}
      onChange={onChange}
    />
  );

  return (
    <FormModal
      opened
      onClose={onClose}
      title={t(hook ? "webhooks.edit" : "webhooks.add")}
      onSubmit={async () => {
        const saved = await save.mutateAsync({
          id: hook?.id,
          values: {
            url: url.trim(),
            event,
            assetStatuses: event === "ASSET_STATUS_CHANGE" ? assetStatuses : [],
            workOrderStatuses: event === "WORK_ORDER_STATUS_CHANGE" ? statuses : [],
            workOrderCategories: event === "NEW_CATEGORY_ON_WORK_ORDER" ? categories.map((id) => ({ id })) : [],
            woFields: event === "WORK_ORDER_CHANGE" ? woFields : [],
            partFields: event === "PART_CHANGE" ? partFields : [],
            approved: event === "WORK_REQUEST_STATUS_CHANGE" && approved !== "any" ? approved === "yes" : null,
            serialize: canSerialize && serialize,
          },
        });
        if (!hook) onCreated(saved.secret);
      }}
    >
      <TextInput type="url" label={t("webhooks.url")} required maxLength={255} value={url} onChange={(e) => setUrl(e.currentTarget.value)} />
      <Select
        label={t("webhooks.event")}
        allowDeselect={false}
        searchable
        data={WebhookEvent.map((value) => ({ value, label: t(`webhooks.events.${value}`) })).sort((a, b) => a.label.localeCompare(b.label, i18n.language))}
        value={event}
        onChange={(v) => setEvent(v as WebhookEvent)}
      />
      {event === "ASSET_STATUS_CHANGE" &&
        filter(t("webhooks.assetStatuses"), AssetStatus, "common:assetStatuses", assetStatuses, setAssetStatuses)}
      {event === "WORK_ORDER_STATUS_CHANGE" &&
        filter(t("webhooks.statuses"), StatusStatus, "common:statuses", statuses, setStatuses)}
      {event === "NEW_CATEGORY_ON_WORK_ORDER" && (
        <EntityMultiSelect kind="workOrderCategory" label={t("webhooks.categories")} value={categories} onChange={setCategories} />
      )}
      {event === "WORK_ORDER_CHANGE" && filter(t("webhooks.fields"), WOField, "webhooks.woFields", woFields, setWoFields)}
      {event === "PART_CHANGE" && filter(t("webhooks.fields"), PartField, "webhooks.partFields", partFields, setPartFields)}
      {event === "WORK_REQUEST_STATUS_CHANGE" && (
        <Select
          label={t("webhooks.approval")}
          allowDeselect={false}
          data={["any", "yes", "no"].map((value) => ({ value, label: t(`webhooks.approvals.${value}`) }))}
          value={approved}
          onChange={(v) => setApproved(v ?? "any")}
        />
      )}
      {canSerialize && (
        <Checkbox label={t("webhooks.serialize")} checked={serialize} onChange={(e) => setSerialize(e.currentTarget.checked)} />
      )}
    </FormModal>
  );
}
