import { Alert, Button, Card, Container, FileButton, Group, Select, Stack, Text, TextInput, Textarea, Title } from "@mantine/core";
import { useQuery } from "@tanstack/react-query";
import { Paperclip, X } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { api, ApiError, failureText } from "../../api/client";
import { ref } from "../../lib/refs";
import { Loading } from "../../components/States";
import { StateScreen } from "../../components/StateScreen";
import type { UploadedFile } from "../../components/Files";
import type { PortalFieldType } from "../../../server/lib/enums";
import type { PublicRequestPortal } from "./types";
import { useRecaptcha } from "./recaptcha";

/** The API takes an upload back only with the `claim` its reply gave. */
const uploadPublic = async (uuid: string, files: File[], type: "IMAGE" | "OTHER") => {
  const body = new FormData();
  for (const file of files) body.append("files", file);
  body.append("type", type);
  const stored = await api.post<(UploadedFile & { claim: string })[]>(`files/upload/request-portal/${uuid}`, body);
  return stored.map(({ id, claim }) => ({ id, claim }));
};

export default function PublicPortal() {
  // The router decodes it: a "../" in the address would otherwise lead its requests to other parts of the API.
  const uuid = encodeURIComponent(useParams().uuid ?? "");
  const { t } = useTranslation("requests");
  const portal = useQuery({
    queryKey: ["public-portal", uuid],
    queryFn: () => api.get<PublicRequestPortal>(`request-portals/public/${uuid}`),
    retry: false,
  });
  const fields = portal.data?.fields ?? [];
  const field = (type: PortalFieldType) => fields.find((f) => f.type === type);
  const assetField = field("ASSET");
  const locationField = field("LOCATION");
  // Choices are offered only when the portal does not fix one target.
  const assets = useQuery({
    queryKey: ["public-portal", uuid, "assets"],
    queryFn: () => api.get<{ id: number; name: string }[]>(`assets/public/mini/${uuid}`),
    enabled: !!assetField && !assetField.asset,
    retry: false,
  });
  const locations = useQuery({
    queryKey: ["public-portal", uuid, "locations"],
    queryFn: () => api.get<{ id: number; name: string }[]>(`locations/public/mini/${uuid}`),
    enabled: !!locationField && !locationField.location,
    retry: false,
  });

  // Only installations with keys set ask for a token; the script is not loaded otherwise.
  const instance = useQuery({
    queryKey: ["public-portal", "instance"],
    queryFn: () => api.get<{ recaptchaSiteKey?: string | null }>("instance-config"),
  });
  const captchaBox = useRef<HTMLDivElement>(null);
  const captcha = useRecaptcha(instance.data?.recaptchaSiteKey, captchaBox);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [contact, setContact] = useState("");
  const [assetId, setAssetId] = useState<number | null>(null);
  const [locationId, setLocationId] = useState<number | null>(null);
  const [photos, setPhotos] = useState<File[]>([]);
  const [attachments, setAttachments] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  if (portal.isPending) return <Container py="xl"><Loading /></Container>;
  if (portal.isError || !portal.data) {
    const missing = portal.error instanceof ApiError && portal.error.status === 404;
    return missing ? (
      <StateScreen title={t("public.notFound")} />
    ) : (
      <StateScreen title={t("common:state.error")} message={failureText(portal.error)}>
        <Button onClick={() => void portal.refetch()}>{t("common:actions.retry")}</Button>
      </StateScreen>
    );
  }
  const p = portal.data;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (field("IMAGE")?.required && photos.length === 0) return setError(t("public.needPhoto"));
    if (field("FILES")?.required && attachments.length === 0) return setError(t("public.needFile"));
    setBusy(true);
    setError(null);
    try {
      let token: string | null = null;
      try {
        token = await captcha();
      } catch {
        throw new Error(t("public.captchaFailed"));
      }
      const uploadedPhotos = photos.length ? await uploadPublic(uuid, photos, "IMAGE") : [];
      const uploadedFiles = attachments.length ? await uploadPublic(uuid, attachments, "OTHER") : [];
      const query = token ? `?recaptchaToken=${encodeURIComponent(token)}` : "";
      await api.post(`requests/portal/${uuid}${query}`, {
        title: title.trim(),
        description,
        contact,
        location: ref(locationId),
        asset: ref(assetId),
        image: uploadedPhotos[0] ?? null,
        files: uploadedFiles,
      });
      setSent(true);
    } catch (e) {
      setError(failureText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Container size="sm" py="lg">
      <Stack>
        <Group gap="sm">
          {p.companyLogo && <img src={p.companyLogo} alt="" height={40} />}
          <Text c="dimmed">{p.companyName}</Text>
        </Group>
        <Title order={1} size="h2">{p.title}</Title>
        {p.welcomeMessage && <Text style={{ whiteSpace: "pre-wrap" }}>{p.welcomeMessage}</Text>}
        {sent ? (
          <Alert color="green">{t("public.sent")}</Alert>
        ) : (
          <Card withBorder padding="lg">
            <form onSubmit={(e) => void submit(e)}>
              <Stack>
                <TextInput label={t("fields.title")} required value={title} onChange={(e) => setTitle(e.currentTarget.value)} />
                {field("DESCRIPTION") && (
                  <Textarea
                    label={t("fields.description")}
                    required={field("DESCRIPTION")?.required}
                    autosize
                    minRows={3}
                    value={description}
                    onChange={(e) => setDescription(e.currentTarget.value)}
                  />
                )}
                {field("CONTACT") && (
                  <TextInput
                    label={t("fields.contact")}
                    required={field("CONTACT")?.required}
                    value={contact}
                    onChange={(e) => setContact(e.currentTarget.value)}
                  />
                )}
                {assetField &&
                  (assetField.asset ? (
                    <Text size="sm">{t("public.fixedAsset", { name: assetField.asset.name })}</Text>
                  ) : (
                    <Select
                      label={t("fields.asset")}
                      placeholder={t("public.pickAsset")}
                      required={assetField.required}
                      searchable
                      data={(assets.data ?? []).map((a) => ({ value: String(a.id), label: a.name }))}
                      value={assetId === null ? null : String(assetId)}
                      onChange={(v) => setAssetId(v === null ? null : Number(v))}
                    />
                  ))}
                {locationField &&
                  (locationField.location ? (
                    <Text size="sm">{t("public.fixedLocation", { name: locationField.location.name })}</Text>
                  ) : (
                    <Select
                      label={t("fields.location")}
                      placeholder={t("public.pickLocation")}
                      required={locationField.required}
                      searchable
                      data={(locations.data ?? []).map((l) => ({ value: String(l.id), label: l.name }))}
                      value={locationId === null ? null : String(locationId)}
                      onChange={(v) => setLocationId(v === null ? null : Number(v))}
                    />
                  ))}
                {field("IMAGE") && (
                  <PublicFilePicker label={t("public.addPhoto")} accept="image/*" files={photos} onChange={setPhotos} />
                )}
                {field("FILES") && (
                  <PublicFilePicker label={t("public.addFiles")} files={attachments} onChange={setAttachments} />
                )}
                <div ref={captchaBox} />
                {error && <Alert color="red">{error}</Alert>}
                <Button type="submit" loading={busy} fullWidth>
                  {t("public.send")}
                </Button>
              </Stack>
            </form>
          </Card>
        )}
      </Stack>
    </Container>
  );
}

function PublicFilePicker({
  label,
  accept,
  files,
  onChange,
}: {
  label: string;
  accept?: string;
  files: File[];
  onChange: (files: File[]) => void;
}) {
  const { t } = useTranslation("requests");
  return (
    <Stack gap="xs">
      {files.map((file, i) => (
        <Group key={`${file.name}-${i}`} justify="space-between" wrap="nowrap">
          <Text size="sm" style={{ overflowWrap: "anywhere" }}>
            {file.name}
          </Text>
          <Button
            variant="subtle"
            color="gray"
            size="compact-sm"
            leftSection={<X aria-hidden size={14} />}
            onClick={() => onChange(files.filter((_, j) => j !== i))}
          >
            {t("public.remove")}
          </Button>
        </Group>
      ))}
      <FileButton multiple accept={accept} onChange={(picked) => onChange([...files, ...picked])}>
        {(props) => (
          <Button {...props} variant="default" leftSection={<Paperclip aria-hidden size={16} />}>
            {label}
          </Button>
        )}
      </FileButton>
    </Stack>
  );
}
