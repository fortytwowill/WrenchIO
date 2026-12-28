// PDF report: pick what goes in it, then download it or e-mail it to customers / contractors.
import { Button, Checkbox, Fieldset, Modal, SimpleGrid, Stack, Textarea } from "@mantine/core";
import { usePhone } from "../../lib/use-phone";
import { notifications } from "@mantine/notifications";
import { Download, Send } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api, send } from "../../api/client";
import { EntityMultiSelect } from "../../components/EntitySelect";
import { refs } from "../../lib/refs";
import { FormModal } from "../../components/FormModal";
import { notifyError } from "../../lib/notify";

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

async function download(woId: number, config: ReportConfig, fileName: string) {
  const res = await send("POST", `work-orders/report/${woId}/stream`, config);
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
  const { t } = useTranslation("work-orders");
  const phone = usePhone();
  const [config, setConfig] = useState(allFields);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      await download(woId, config, fileName);
      onClose();
    } catch (e) {
      notifyError(e);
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
      <EntityMultiSelect kind="customer" known={linked} label={t("report.recipients")} value={customers} onChange={setCustomers} maxValues={50} />
      <Textarea
        label={t("report.message")}
        autosize
        minRows={3}
        maxLength={5000}
        value={message}
        onChange={(e) => setMessage(e.currentTarget.value)}
      />
      <ReportFields value={config} onChange={setConfig} />
    </FormModal>
  );
}
