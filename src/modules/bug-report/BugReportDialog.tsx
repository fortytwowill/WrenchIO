import { ActionIcon, FileButton, Button, Group, Image, SimpleGrid, Stack, Text, TextInput, Textarea, Box } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { useQuery } from "@tanstack/react-query";
import { ImagePlus, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation } from "react-router";
import { api } from "../../api/client";
import { FormModal } from "../../components/FormModal";
import { formatFileSize } from "../../lib/format";
import { collectMetadata } from "./metadata";

interface Limits {
  maxAttachments: number;
  maxAttachmentBytes: number;
  appVersion: string;
}

const TYPES = ["image/png", "image/jpeg", "image/webp"];
const EMPTY = { title: "", description: "", steps: "", expected: "", actual: "" };

export default function BugReportDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation("bug-report");
  const { pathname } = useLocation();
  const [fields, setFields] = useState(EMPTY);
  const [files, setFiles] = useState<File[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const limits = useQuery({ queryKey: ["bug-reports", "limits"], queryFn: () => api.get<Limits>("bug-reports/limits") });
  const max = limits.data ?? { maxAttachments: 5, maxAttachmentBytes: 5 * 1024 * 1024, appVersion: "" };

  const previews = useMemo(() => files.map((file) => ({ file, url: URL.createObjectURL(file) })), [files]);
  useEffect(() => () => previews.forEach((p) => URL.revokeObjectURL(p.url)), [previews]);

  const add = (picked: File[]) => {
    const size = formatFileSize(max.maxAttachmentBytes);
    const wrong = picked.find((f) => !TYPES.includes(f.type));
    const big = picked.find((f) => f.size > max.maxAttachmentBytes);
    if (wrong) return setProblem(t("wrongType", { name: wrong.name }));
    if (big) return setProblem(t("tooLarge", { name: big.name, size }));
    if (files.length + picked.length > max.maxAttachments) return setProblem(t("tooMany", { count: max.maxAttachments }));
    setProblem(null);
    setFiles([...files, ...picked]);
  };

  const field = (name: keyof typeof EMPTY) => ({
    value: fields[name],
    onChange: (e: { currentTarget: { value: string } }) => {
      const { value } = e.currentTarget;
      setFields((current) => ({ ...current, [name]: value }));
    },
  });

  const submit = async () => {
    const form = new FormData();
    const metadata = collectMetadata(pathname, navigator.userAgent, { width: window.innerWidth, height: window.innerHeight });
    for (const [key, value] of Object.entries({ ...fields, ...metadata, appVersion: max.appVersion })) form.set(key, value);
    for (const file of files) form.append("screenshots", file);
    const { id } = await api.post<{ id: string }>("bug-reports", form);
    notifications.show({ message: t("sent", { reference: id.slice(0, 8) }), color: "green", autoClose: 8000 });
  };

  return (
    <FormModal opened onClose={onClose} title={t("title")} onSubmit={submit} submitLabel={t("send")} silent>
      <TextInput label={t("subject")} description={t("subjectHelp")} required maxLength={200} data-autofocus {...field("title")} />
      <Textarea label={t("description")} required autosize minRows={3} maxLength={5000} {...field("description")} />
      <Textarea label={t("steps")} description={t("stepsHelp")} autosize minRows={2} maxLength={5000} {...field("steps")} />
      <Textarea label={t("expected")} autosize minRows={2} maxLength={2000} {...field("expected")} />
      <Textarea label={t("actual")} autosize minRows={2} maxLength={2000} {...field("actual")} />
      <Stack gap="xs">
        <Text size="sm" fw={500}>
          {t("screenshots")}
        </Text>
        <Text size="xs" c="dimmed">
          {t("screenshotsHelp", { count: max.maxAttachments, size: formatFileSize(max.maxAttachmentBytes) })}
        </Text>
        {previews.length > 0 && (
          <SimpleGrid cols={{ base: 2, sm: 3 }}>
            {previews.map(({ file, url }, index) => (
              <Box key={url} pos="relative">
                <Image src={url} alt={t("preview", { name: file.name })} h={110} fit="cover" radius="md" />
                <ActionIcon
                  pos="absolute"
                  top={4}
                  right={4}
                  color="red"
                  size="sm"
                  aria-label={t("removeScreenshot", { name: file.name })}
                  onClick={() => setFiles(files.filter((_, i) => i !== index))}
                >
                  <X size={14} />
                </ActionIcon>
              </Box>
            ))}
          </SimpleGrid>
        )}
        <Group>
          <FileButton multiple accept={TYPES.join(",")} onChange={add} resetRef={undefined}>
            {(props) => (
              <Button {...props} variant="default" leftSection={<ImagePlus size={16} aria-hidden />}>
                {t("addScreenshots")}
              </Button>
            )}
          </FileButton>
        </Group>
        {problem && (
          <Text size="sm" c="red" role="alert">
            {problem}
          </Text>
        )}
      </Stack>
      <Text size="xs" c="dimmed">
        {t("metadata")}
      </Text>
    </FormModal>
  );
}
