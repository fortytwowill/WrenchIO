// Attachments. Upload first, then send the returned ids with the record.
import { Anchor, FileButton, Group, Button, Stack } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { Paperclip, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../api/client";
import { useAuth } from "../app/auth";
import { PermissionEntity } from "../models/owns/role";

export type UploadedFile = { id: number; name: string; url: string; type?: string };

export async function uploadFiles(files: File[], type: "IMAGE" | "OTHER" = "OTHER"): Promise<UploadedFile[]> {
  const body = new FormData();
  for (const file of files) body.append("files", file);
  return api.post<UploadedFile[]>(`files/upload?hidden=false&type=${type}`, body);
}

/** Attaching a file again needs the right to see everyone's, so a copy made without it starts empty. */
export function useCopiedFiles() {
  const { canView, canViewOther } = useAuth();
  const allowed = canView(PermissionEntity.FILES) && canViewOther(PermissionEntity.FILES);
  return <T,>(files: T[]): T[] => (allowed ? files : []);
}

export function FileList({ files }: { files: UploadedFile[] }) {
  return (
    <Stack gap={4}>
      {files.map((f) => (
        <Anchor key={f.id} href={f.url} target="_blank" rel="noreferrer" style={{ overflowWrap: "anywhere" }}>
          {f.name}
        </Anchor>
      ))}
    </Stack>
  );
}

export function FilePicker({
  value,
  onChange,
  type = "OTHER",
}: {
  value: UploadedFile[];
  onChange: (files: UploadedFile[]) => void;
  type?: "IMAGE" | "OTHER";
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);

  const add = async (files: File[]) => {
    if (files.length === 0) return;
    setBusy(true);
    try {
      onChange([...value, ...(await uploadFiles(files, type))]);
    } catch (e) {
      notifications.show({ color: "red", autoClose: false, message: (e instanceof Error && e.message) || t("state.error") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack gap="xs">
      {value.map((f) => (
        <Group key={f.id} justify="space-between" wrap="nowrap">
          <Anchor href={f.url} target="_blank" rel="noreferrer" style={{ overflowWrap: "anywhere" }}>
            {f.name}
          </Anchor>
          <Button
            variant="subtle"
            color="gray"
            size="compact-sm"
            leftSection={<X aria-hidden size={14} />}
            onClick={() => onChange(value.filter((x) => x.id !== f.id))}
          >
            {t("actions.remove")}
          </Button>
        </Group>
      ))}
      <FileButton multiple onChange={(files) => void add(files)} accept={type === "IMAGE" ? "image/*" : undefined}>
        {(props) => (
          <Button {...props} variant="default" loading={busy} leftSection={<Paperclip aria-hidden size={16} />}>
            {t("actions.upload")}
          </Button>
        )}
      </FileButton>
    </Stack>
  );
}
