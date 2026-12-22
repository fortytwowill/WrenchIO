// The company's file library: list, upload, rename, delete.
import { Anchor, Button, FileButton, Group, Stack, TextInput } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { Pencil, Upload } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../app/auth";
import { api } from "../../api/client";
import { useRemove, useSearch, useWrite } from "../../api/hooks";
import { ConfirmButton } from "../../components/ConfirmButton";
import { type Column, DataList, SearchBox, useListParams } from "../../components/DataList";
import { uploadFiles } from "../../components/Files";
import { FormModal } from "../../components/FormModal";
import { PageHeader } from "../../components/PageHeader";
import { Empty } from "../../components/States";
import { formatDateTime } from "../../lib/format";
import { PermissionEntity } from "../../models/owns/role";

type FileRow = { id: number; name: string; url: string; type: "IMAGE" | "OTHER"; createdBy: number | null; createdAt: string };

export default function FilesPage() {
  const { t } = useTranslation("files");
  const { t: tc } = useTranslation("common");
  const { canView, canCreate, canEdit, canDelete } = useAuth();
  const params = useListParams({ sort: "createdAt", dir: "DESC" });
  const [renaming, setRenaming] = useState<FileRow | null>(null);
  const query = useSearch<FileRow>(
    "files",
    {
      filterFields: params.q ? [{ field: "name", operation: "cn", value: params.q }] : [],
      pageNum: params.page,
      pageSize: 20,
      sortField: params.sort,
      direction: params.dir,
    },
    canView(PermissionEntity.FILES),
  );
  const failed = (e: unknown) =>
    notifications.show({ color: "red", autoClose: false, message: (e instanceof Error && e.message) || tc("state.error") });
  // One request per type: the server records the type per upload.
  const upload = useWrite(async (files: File[]) => {
    const images = files.filter((f) => f.type.startsWith("image/"));
    const others = files.filter((f) => !f.type.startsWith("image/"));
    if (images.length) await uploadFiles(images, "IMAGE");
    if (others.length) await uploadFiles(others);
  }, "files");
  const remove = useRemove("files");

  if (!canView(PermissionEntity.FILES)) return <Empty message={t("common:notAllowed")} />;

  const columns: Column<FileRow>[] = [
    {
      key: "name",
      label: t("name"),
      sort: "name",
      render: (f) => (
        <Anchor href={f.url} target="_blank" rel="noreferrer" style={{ overflowWrap: "anywhere" }}>
          {f.name}
        </Anchor>
      ),
    },
    { key: "type", label: t("type"), render: (f) => t(`types.${f.type}`) },
    { key: "createdAt", label: t("added"), sort: "createdAt", render: (f) => formatDateTime(f.createdAt) },
    {
      key: "actions",
      label: t("actions"),
      render: (f) => (
        <Group gap="xs" justify="flex-end">
          {canEdit(PermissionEntity.FILES, f) && (
            <Button variant="default" leftSection={<Pencil aria-hidden size={16} />} onClick={() => setRenaming(f)}>
              {t("rename")}
            </Button>
          )}
          {canDelete(PermissionEntity.FILES, f) && <ConfirmButton onConfirm={() => remove.mutateAsync(f.id)} />}
        </Group>
      ),
    },
  ];

  return (
    <Stack>
      <PageHeader
        title={t("title")}
        actions={
          canCreate(PermissionEntity.FILES) && (
            <FileButton
              multiple
              onChange={(files) =>
                files.length &&
                upload.mutate(files, {
                  onSuccess: () => notifications.show({ color: "green", message: t("uploaded") }),
                  onError: failed,
                })
              }
            >
              {(props) => (
                <Button {...props} loading={upload.isPending} leftSection={<Upload aria-hidden size={16} />}>
                  {tc("actions.upload")}
                </Button>
              )}
            </FileButton>
          )
        }
      />
      <SearchBox params={params} />
      <DataList columns={columns} query={query} params={params} />
      {renaming && <Rename file={renaming} onClose={() => setRenaming(null)} />}
    </Stack>
  );
}

function Rename({ file, onClose }: { file: FileRow; onClose: () => void }) {
  const { t } = useTranslation("files");
  const [name, setName] = useState(file.name);
  const save = useWrite((next: string) => api.patch(`files/${file.id}`, { name: next }), "files");
  return (
    <FormModal opened onClose={onClose} title={t("renameTitle")} onSubmit={() => save.mutateAsync(name.trim())}>
      <TextInput label={t("name")} required maxLength={255} value={name} onChange={(e) => setName(e.currentTarget.value)} />
    </FormModal>
  );
}
