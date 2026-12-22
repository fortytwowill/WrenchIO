// PDF report: pick what goes in it, then download it or e-mail it to customers / contractors.
import { Button, Checkbox, Fieldset, Modal, SimpleGrid, Stack, Textarea } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import { Download, Send } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api, ApiError } from "../../api/client";
import { EntityMultiSelect, refs } from "../../components/EntitySelect";
import { FormModal } from "../../components/FormModal";

const FIELDS = [
  "workOrderInformation",
  "priority",
  "estimatedTime",
  "locationAddress",
  "tasks",
  "cost",
  "comments",
  "workOrderHistory",
  "relations",
  "files",
  "signature",
] as const;
type ReportConfig = Record<(typeof FIELDS)[number], boolean>;

const allFields = () => Object.fromEntries(FIELDS.map((f) => [f, true])) as ReportConfig;

/** The API client only reads JSON; the report is a PDF. */
async function download(woId: number, config: ReportConfig, language: string, fileName: string) {
  const res = await fetch(`/api/work-orders/report/${woId}/stream`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-locale": language },
    credentials: "same-origin",
    body: JSON.stringify(config),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new ApiError(res.status, typeof data?.message === "string" ? data.message : "");
  }
  const url = URL.createObjectURL(await res.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  // Some browsers start the download after click() returns.
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

function ReportFields({ value, onChange }: { value: ReportConfig; onChange: (value: ReportConfig) => void }) {
  const { t } = useTranslation("work-orders");
  return (
    <Fieldset legend={t("report.include")}>
      <SimpleGrid cols={{ base: 1, xs: 2 }}>
        {FIELDS.map((f) => (
          <Checkbox
            key={f}
            label={t(`report.fields.${f}`)}
            checked={value[f]}
            onChange={(e) => onChange({ ...value, [f]: e.currentTarget.checked })}
          />
        ))}
      </SimpleGrid>
    </Fieldset>
  );
}

export function DownloadReport({ woId, fileName, onClose }: { woId: number; fileName: string; onClose: () => void }) {
  const { t, i18n } = useTranslation("work-orders");
  const phone = useMediaQuery("(max-width: 48em)");
  const [config, setConfig] = useState(allFields);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      await download(woId, config, i18n.language, fileName);
      onClose();
    } catch (e) {
      notifications.show({ color: "red", autoClose: false, message: (e as Error).message || t("common:state.error") });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal opened onClose={onClose} title={t("report.download")} fullScreen={phone}>
      <Stack>
        <ReportFields value={config} onChange={setConfig} />
        <Button leftSection={<Download aria-hidden size={16} />} loading={busy} onClick={() => void run()}>
          {t("report.download")}
        </Button>
      </Stack>
    </Modal>
  );
}

export function SendReport({ woId, linked, onClose }: { woId: number; linked: { id: number; name?: string }[]; onClose: () => void }) {
  const { t } = useTranslation("work-orders");
  const [config, setConfig] = useState(allFields);
  const [customers, setCustomers] = useState(() => linked.map((c) => c.id));
  const [message, setMessage] = useState("");
  return (
    <FormModal
      opened
      onClose={onClose}
      title={t("report.send")}
      submitLabel={t("report.sendAction")}
      silent
      onSubmit={async () => {
        if (!customers.length) throw new Error(t("report.noRecipient"));
        await api.post(`work-orders/${woId}/report/send`, { config, message, customers: refs(customers) });
        notifications.show({ color: "green", icon: <Send aria-hidden size={16} />, message: t("report.sent") });
      }}
    >
      <EntityMultiSelect kind="customer" known={linked} label={t("report.recipients")} value={customers} onChange={setCustomers} />
      <Textarea
        label={t("report.message")}
        autosize
        minRows={3}
        value={message}
        onChange={(e) => setMessage(e.currentTarget.value)}
      />
      <ReportFields value={config} onChange={setConfig} />
    </FormModal>
  );
}
