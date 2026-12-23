import { Anchor, Box, Button, Group, Modal, Paper, Select, Stack, Switch, Text, Textarea, TextInput } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { Copy, Download, Printer } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../app/auth";
import { useRemove, useSave, useSearch } from "../../api/hooks";
import { ConfirmButton } from "../../components/ConfirmButton";
import { EntitySelect } from "../../components/EntitySelect";
import { FormModal } from "../../components/FormModal";
import { DataList, SearchBox, useListParams, type Column } from "../../components/DataList";
import { PageHeader } from "../../components/PageHeader";
import { Forbidden } from "../../components/StateScreen";
import { formatDate } from "../../lib/format";
import { PermissionEntity } from "../../models/owns/role";
import type { PortalFieldType, RequestPortal } from "../../models/owns/requestPortal";
import { downloadQr, printQr } from "./qr";

const FIELD_ORDER: PortalFieldType[] = ["DESCRIPTION", "CONTACT", "IMAGE", "FILES", "LOCATION", "ASSET"];
const ON_BY_DEFAULT: PortalFieldType[] = ["DESCRIPTION", "CONTACT", "IMAGE", "FILES"];

type FieldRow = {
  type: PortalFieldType;
  enabled: boolean;
  required: boolean;
  /** Only for LOCATION and ASSET: the form offers one fixed target instead of all of them. */
  pickOne: boolean;
  targetId: number | null;
};

const rowsOf = (portal?: RequestPortal): FieldRow[] =>
  FIELD_ORDER.map((type) => {
    const existing = portal?.fields.find((f) => f.type === type);
    const targetId = type === "ASSET" ? (existing?.asset?.id ?? null) : type === "LOCATION" ? (existing?.location?.id ?? null) : null;
    return {
      type,
      enabled: existing ? true : !portal && ON_BY_DEFAULT.includes(type),
      required: existing?.required ?? false,
      pickOne: targetId !== null,
      targetId,
    };
  });

export default function PortalsPage() {
  const { t } = useTranslation("requests");
  const { canView } = useAuth();
  const params = useListParams({ sort: "title", dir: "ASC" });
  const [editing, setEditing] = useState<RequestPortal | "new" | null>(null);
  const [sharing, setSharing] = useState<RequestPortal | null>(null);
  const remove = useRemove("request-portals");
  const allowed = canView(PermissionEntity.SETTINGS);

  const query = useSearch<RequestPortal>(
    "request-portals",
    {
      filterFields: params.q ? [{ field: "title", operation: "cn", value: params.q }] : [],
      pageNum: params.page,
      pageSize: 20,
      sortField: params.sort,
      direction: params.dir,
    },
    allowed,
  );

  if (!allowed) return <Forbidden />;

  const columns: Column<RequestPortal>[] = [
    { key: "title", label: t("portal.portalTitle"), render: (p) => p.title, sort: "title" },
    { key: "createdAt", label: t("fields.createdAt"), render: (p) => formatDate(p.createdAt), sort: "createdAt" },
  ];

  return (
    <>
      <PageHeader
        title={t("portal.title")}
        back="/requests"
        actions={<Button onClick={() => setEditing("new")}>{t("portal.new")}</Button>}
      />
      <Box mb="sm">
        <SearchBox params={params} />
      </Box>
      <DataList columns={columns} query={query} params={params} onOpen={(p) => setSharing(p)} />
      {editing && (
        <PortalForm
          portal={editing === "new" ? undefined : editing}
          onSaved={(p) => setSharing(p)}
          onClose={() => setEditing(null)}
        />
      )}
      {sharing && (
        <ShareDialog
          portal={sharing}
          onClose={() => setSharing(null)}
          onEdit={() => {
            setEditing(sharing);
            setSharing(null);
          }}
          onDelete={async () => {
            await remove.mutateAsync(sharing.id);
            setSharing(null);
          }}
        />
      )}
    </>
  );
}

function PortalForm({
  portal,
  onSaved,
  onClose,
}: {
  portal?: RequestPortal;
  onSaved: (portal: RequestPortal) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("requests");
  const save = useSave<Record<string, unknown>, RequestPortal>("request-portals");
  const [title, setTitle] = useState(portal?.title ?? "");
  const [welcome, setWelcome] = useState(portal?.welcomeMessage ?? "");
  const [rows, setRows] = useState<FieldRow[]>(() => rowsOf(portal));
  const update = (type: PortalFieldType, patch: Partial<FieldRow>) =>
    setRows((prev) => prev.map((row) => (row.type === type ? { ...row, ...patch } : row)));

  return (
    <FormModal
      opened
      onClose={onClose}
      title={portal ? t("portal.edit") : t("portal.new")}
      onSubmit={async () => {
        const saved = await save.mutateAsync({
          id: portal?.id,
          values: {
            title: title.trim(),
            welcomeMessage: welcome,
            fields: rows
              .filter((row) => row.enabled)
              .map((row) => ({
                type: row.type,
                required: row.required,
                asset: row.type === "ASSET" && row.pickOne && row.targetId ? { id: row.targetId } : null,
                location: row.type === "LOCATION" && row.pickOne && row.targetId ? { id: row.targetId } : null,
              })),
          },
        });
        onSaved(saved);
      }}
    >
      <TextInput label={t("portal.portalTitle")} required value={title} onChange={(e) => setTitle(e.currentTarget.value)} />
      <Textarea
        label={t("portal.welcome")}
        autosize
        minRows={2}
        value={welcome}
        onChange={(e) => setWelcome(e.currentTarget.value)}
      />
      <Text fw={600}>{t("portal.fields")}</Text>
      <Stack gap="xs">
        {rows.map((row) => (
          <Paper key={row.type} withBorder p="sm">
            <Stack gap="xs">
              <Group justify="space-between" wrap="wrap">
                <Text fw={600}>{t(`portal.fieldType.${row.type}`)}</Text>
                <Group gap="md">
                  <Switch
                    label={t("portal.show")}
                    checked={row.enabled}
                    onChange={(e) => update(row.type, { enabled: e.currentTarget.checked })}
                  />
                  <Switch
                    label={t("portal.required")}
                    disabled={!row.enabled}
                    checked={row.enabled && row.required}
                    onChange={(e) => update(row.type, { required: e.currentTarget.checked })}
                  />
                </Group>
              </Group>
              {row.enabled && (row.type === "ASSET" || row.type === "LOCATION") && (
                <Stack gap="xs">
                  <Select
                    label={t("portal.choice")}
                    allowDeselect={false}
                    data={[
                      { value: "any", label: t("portal.anyone") },
                      { value: "one", label: t("portal.restrict") },
                    ]}
                    value={row.pickOne ? "one" : "any"}
                    onChange={(v) => update(row.type, { pickOne: v === "one", targetId: v === "one" ? row.targetId : null })}
                  />
                  {row.pickOne && (
                    <EntitySelect
                      kind={row.type === "ASSET" ? "asset" : "location"}
                      label={t(`portal.fieldType.${row.type}`)}
                      value={row.targetId}
                      onChange={(id) => update(row.type, { targetId: id })}
                    />
                  )}
                </Stack>
              )}
            </Stack>
          </Paper>
        ))}
      </Stack>
    </FormModal>
  );
}

function ShareDialog({
  portal,
  onClose,
  onEdit,
  onDelete,
}: {
  portal: RequestPortal;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => Promise<unknown>;
}) {
  const { t } = useTranslation("requests");
  const url = `${window.location.origin}/request-portal/${portal.uuid}`;
  const [copied, setCopied] = useState(false);
  const qr = useRef<HTMLDivElement>(null);
  return (
    <Modal opened onClose={onClose} title={portal.title} centered>
      <Stack>
        <Anchor href={url} target="_blank" rel="noreferrer" style={{ overflowWrap: "anywhere" }}>
          {url}
        </Anchor>
        <Button
          variant="default"
          leftSection={<Copy aria-hidden size={16} />}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(url);
              setCopied(true);
            } catch {
              notifications.show({ color: "red", autoClose: false, message: t("common:state.error") });
            }
          }}
        >
          {copied ? t("actions.copied") : t("actions.copy")}
        </Button>
        <Text size="sm" c="dimmed">
          {t("portal.qrHelp")}
        </Text>
        <Box ref={qr} bg="white" p="md" style={{ alignSelf: "center", borderRadius: 8 }} role="img" aria-label={t("portal.qr")}>
          <QRCodeSVG value={url} size={200} />
        </Box>
        <Group grow>
          <Button
            variant="default"
            leftSection={<Download aria-hidden size={16} />}
            onClick={() => downloadQr(qr.current?.querySelector("svg"), `portal-qr-${portal.uuid}.png`)}
          >
            {t("portal.downloadQr")}
          </Button>
          <Button
            variant="default"
            leftSection={<Printer aria-hidden size={16} />}
            onClick={() => printQr(qr.current?.querySelector("svg"), portal.title, url)}
          >
            {t("portal.printQr")}
          </Button>
        </Group>
        <Group justify="space-between">
          <Button variant="default" onClick={onEdit}>
            {t("portal.edit")}
          </Button>
          <ConfirmButton message={t("portal.confirmDelete")} onConfirm={onDelete}>
            {t("portal.delete")}
          </ConfirmButton>
        </Group>
      </Stack>
    </Modal>
  );
}
