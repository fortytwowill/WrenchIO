import { Button, Card, PasswordInput, Stack, Switch, Text, TextInput } from "@mantine/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../api/client";
import { useGet, useWrite } from "../../api/hooks";
import { Failed, Loading } from "../../components/States";

type Settings = { enabled: boolean; endpoint: string; model: string; apiKeyConfigured: boolean };
type Values = { enabled: boolean; endpoint: string; model: string; apiKey: string };

export default function AiAssistantTab() {
  const { t } = useTranslation("settings");
  const query = useGet<Settings>("ai-assistant/settings");
  const save = useWrite((values: Values) => api.put<Settings>("ai-assistant/settings", values), "ai-assistant");
  // What the person changed; everything else comes from the saved settings.
  const [edits, setEdits] = useState<Partial<Values>>({});
  const [saved, setSaved] = useState(false);

  if (query.isError) return <Failed error={query.error} onRetry={() => void query.refetch()} />;
  if (!query.data) return <Loading />;

  const values: Values = {
    enabled: query.data.enabled,
    endpoint: query.data.endpoint,
    model: query.data.model,
    apiKey: "",
    ...edits,
  };

  const change = (update: Partial<Values>) => {
    save.reset();
    setSaved(false);
    setEdits((current) => ({ ...current, ...update }));
  };

  return (
    <Card withBorder>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate(values, {
            onSuccess: () => {
              setEdits((current) => ({ ...current, apiKey: "" }));
              setSaved(true);
            },
          });
        }}
      >
        <Stack>
          <Text fw={600}>{t("aiAssistant.title")}</Text>
          <Text size="sm" c="dimmed">{t("aiAssistant.explanation")}</Text>
          <Text size="sm" c="dimmed">{t("aiAssistant.privacy")}</Text>
          <Switch
            label={t("aiAssistant.enabled")}
            checked={values.enabled}
            onChange={(event) => change({ enabled: event.currentTarget.checked })}
          />
          <TextInput label={t("aiAssistant.endpoint")} value={values.endpoint} onChange={(event) => change({ endpoint: event.currentTarget.value })} required={values.enabled} />
          <TextInput label={t("aiAssistant.model")} value={values.model} onChange={(event) => change({ model: event.currentTarget.value })} required={values.enabled} />
          <PasswordInput
            label={t("aiAssistant.apiKey")}
            placeholder={query.data.apiKeyConfigured ? t("aiAssistant.apiKeyPlaceholder") : undefined}
            value={values.apiKey}
            onChange={(event) => change({ apiKey: event.currentTarget.value })}
            autoComplete="new-password"
          />
          {save.isError && <Failed error={save.error} onRetry={() => save.reset()} />}
          {saved && <Text size="sm" c="green">{t("aiAssistant.saved")}</Text>}
          <Button type="submit" loading={save.isPending}>{t("aiAssistant.save")}</Button>
        </Stack>
      </form>
    </Card>
  );
}
