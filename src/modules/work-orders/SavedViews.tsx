// Personal saved views of the work order list: apply one, rename it, delete it, or save the current one.
import { ActionIcon, Button, Group, Modal, Stack, Text, TextInput } from "@mantine/core";
import { Bookmark, Check, Pencil, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../api/client";
import { useGet, useWrite } from "../../api/hooks";
import { ConfirmButton } from "../../components/ConfirmButton";
import { type ListParams } from "../../components/DataList";
import { notifyError } from "../../lib/notify";
import { Empty, Failed, Loading } from "../../components/States";
import { VIEW_KEYS } from "./filters";

type SavedView = { id: number; name: string; configuration: { version: 1; params: Record<string, string> } };

/** The keys the list's address holds now, as a view keeps them. */
const currentParams = (params: ListParams): Record<string, string> =>
  Object.fromEntries(VIEW_KEYS.flatMap((k) => (params.get(k) ? [[k, params.get(k)!]] : [])));

export function SavedViews({ params }: { params: ListParams }) {
  const { t } = useTranslation("work-orders");
  const { t: tc } = useTranslation("common");
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [editing, setEditing] = useState<{ id: number; name: string } | null>(null);
  const views = useGet<SavedView[]>("work-orders/saved-views", open);
  const create = useWrite((body: object) => api.post("work-orders/saved-views", body), "work-orders");
  const rename = useWrite((v: { id: number; name: string }) => api.patch(`work-orders/saved-views/${v.id}`, { name: v.name }), "work-orders");
  const remove = useWrite((id: number) => api.del(`work-orders/saved-views/${id}`), "work-orders");

  // A stored key outside VIEW_KEYS is ignored, so a view can never open a form.
  const apply = (view: SavedView) => {
    params.set(Object.fromEntries(VIEW_KEYS.map((k) => [k, view.configuration.params[k] ?? null])));
    setOpen(false);
  };

  return (
    <>
      <Button variant="default" leftSection={<Bookmark aria-hidden size={16} />} onClick={() => setOpen(true)}>
        {t("savedViews.open")}
      </Button>
      <Modal opened={open} onClose={() => setOpen(false)} title={t("savedViews.title")} size="md">
        <Stack>
          {views.isError && !views.data && <Failed error={views.error} onRetry={() => void views.refetch()} />}
          {views.isPending && <Loading rows={2} />}
          {views.data?.length === 0 && <Empty message={t("savedViews.empty")} />}
          {views.data?.map((view) =>
            editing?.id === view.id ? (
              <Group key={view.id} wrap="nowrap" gap="xs">
                <TextInput
                  aria-label={t("savedViews.name")}
                  value={editing.name}
                  onChange={(e) => setEditing({ id: view.id, name: e.currentTarget.value })}
                  style={{ flex: 1 }}
                />
                <ActionIcon
                  aria-label={tc("actions.save")}
                  onClick={() => void rename.mutateAsync({ id: view.id, name: editing.name }).then(() => setEditing(null)).catch(notifyError)}
                >
                  <Check aria-hidden size={16} />
                </ActionIcon>
                <ActionIcon aria-label={tc("actions.cancel")} variant="subtle" onClick={() => setEditing(null)}>
                  <X aria-hidden size={16} />
                </ActionIcon>
              </Group>
            ) : (
              <Group key={view.id} justify="space-between" wrap="nowrap" gap="xs">
                <Button variant="subtle" justify="flex-start" onClick={() => apply(view)} style={{ minWidth: 0 }}>
                  <Text truncate="end">{view.name}</Text>
                </Button>
                <Group gap={4} wrap="nowrap">
                  <ActionIcon aria-label={t("savedViews.rename")} variant="subtle" onClick={() => setEditing({ id: view.id, name: view.name })}>
                    <Pencil aria-hidden size={16} />
                  </ActionIcon>
                  <ConfirmButton message={t("savedViews.confirmDelete")} onConfirm={() => remove.mutateAsync(view.id)} />
                </Group>
              </Group>
            ),
          )}
          <Group wrap="nowrap" align="flex-end">
            <TextInput
              label={t("savedViews.name")}
              value={name}
              maxLength={80}
              onChange={(e) => setName(e.currentTarget.value)}
              style={{ flex: 1 }}
            />
            <Button
              disabled={!name.trim()}
              loading={create.isPending}
              onClick={() =>
                void create
                  .mutateAsync({ name: name.trim(), configuration: { version: 1, params: currentParams(params) } })
                  .then(() => setName(""))
                  .catch(notifyError)
              }
            >
              {t("savedViews.save")}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}
