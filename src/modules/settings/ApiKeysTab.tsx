import { Button, Group, Stack, TextInput } from "@mantine/core";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../api/client";
import { useRemove, useWrite, type Page } from "../../api/hooks";
import { ConfirmButton } from "../../components/ConfirmButton";
import { DataList, useListParams, type Column } from "../../components/DataList";
import { FormModal } from "../../components/FormModal";
import { formatDate, personName } from "../../lib/format";
import { API_DOCS_URL } from "../../lib/links";
import { SecretModal } from "../../components/SecretModal";
import { dayEnd } from "../../lib/dates";

type ApiKey = {
  id: number;
  label: string;
  code?: string;
  user?: { firstName: string; lastName: string } | null;
  lastUsed?: string | null;
  expiresAt?: string | null;
  createdAt: string;
};

export default function ApiKeysTab() {
  const { t } = useTranslation("settings");
  const params = useListParams({ sort: "createdAt", dir: "DESC" });
  const query = useQuery({
    queryKey: ["api-keys", "search", params.page, params.sort, params.dir],
    queryFn: () =>
      api.post<Page<ApiKey>>(`api-keys/search?page=${params.page}&size=20&sort=${params.sort},${params.dir}`, {}),
    placeholderData: keepPreviousData,
  });
  const remove = useRemove("api-keys");
  const rotate = useWrite((id: number) => api.post<ApiKey>(`api-keys/${id}/rotate`), "api-keys");
  const create = useWrite((body: { label: string; expiresAt?: string }) => api.post<ApiKey>("api-keys", body), "api-keys");
  const [adding, setAdding] = useState(false);
  const [label, setLabel] = useState("");
  const [expires, setExpires] = useState("");
  const [secret, setSecret] = useState<string | null>(null);

  const columns: Column<ApiKey>[] = [
    { key: "label", label: t("apiKeys.label"), sort: "label", render: (k) => k.label },
    { key: "user", label: t("apiKeys.owner"), render: (k) => personName(k.user) },
    { key: "created", label: t("apiKeys.created"), sort: "createdAt", render: (k) => formatDate(k.createdAt) },
    { key: "used", label: t("apiKeys.lastUsed"), render: (k) => formatDate(k.lastUsed) },
    { key: "expires", label: t("apiKeys.expires"), render: (k) => formatDate(k.expiresAt) },
    {
      key: "actions",
      label: t("actions"),
      render: (k) => (
        <Group gap="xs" wrap="nowrap" justify="flex-end">
          <ConfirmButton
            color="orange"
            message={t("apiKeys.rotateConfirm")}
            onConfirm={async () => setSecret((await rotate.mutateAsync(k.id)).code ?? null)}
          >
            {t("apiKeys.rotate")}
          </ConfirmButton>
          <ConfirmButton message={t("apiKeys.deleteConfirm")} onConfirm={() => remove.mutateAsync(k.id)} />
        </Group>
      ),
    },
  ];

  return (
    <Stack>
      <Group justify="flex-end">
        <Button component="a" variant="default" href={API_DOCS_URL} target="_blank" rel="noreferrer">
          {t("apiKeys.docs")}
        </Button>
        <Button leftSection={<Plus aria-hidden size={16} />} onClick={() => setAdding(true)}>
          {t("apiKeys.add")}
        </Button>
      </Group>
      <DataList columns={columns} query={query} params={params} />
      <FormModal
        opened={adding}
        onClose={() => setAdding(false)}
        title={t("apiKeys.add")}
        submitLabel={t("common:actions.create")}
        silent
        onSubmit={async () => {
          const key = await create.mutateAsync({
            label: label.trim(),
            // The end of the chosen day, where the user is.
            expiresAt: expires ? dayEnd(expires) : undefined,
          });
          setSecret(key.code ?? null);
          setLabel("");
          setExpires("");
        }}
      >
        <TextInput label={t("apiKeys.label")} required value={label} onChange={(e) => setLabel(e.currentTarget.value)} />
        <TextInput type="date" label={t("apiKeys.expiresOptional")} value={expires} onChange={(e) => setExpires(e.currentTarget.value)} />
      </FormModal>
      <SecretModal title={t("apiKeys.secretTitle")} help={t("apiKeys.secretHelp")} values={secret ? [{ value: secret }] : []} onClose={() => setSecret(null)} />
    </Stack>
  );
}
