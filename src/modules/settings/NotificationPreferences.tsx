import { Stack, Switch } from "@mantine/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../api/client";
import { useGet, useWrite } from "../../api/hooks";
import { Failed, Loading } from "../../components/States";
import { SaveForm } from "../../components/SaveForm";

const KEYS = [
  "emailNotified",
  "emailUpdatesForWorkOrders",
  "emailUpdatesForRequests",
  "emailUpdatesForPurchaseOrders",
] as const;
type UserSettings = Record<(typeof KEYS)[number], boolean> & { id: number };

export function NotificationPreferences({ id }: { id: number }) {
  const settings = useGet<UserSettings>(`user-settings/${id}`);
  if (settings.isError) return <Failed error={settings.error} onRetry={() => void settings.refetch()} />;
  if (!settings.data) return <Loading />;
  return <PreferencesForm settings={settings.data} />;
}

function PreferencesForm({ settings }: { settings: UserSettings }) {
  const { t } = useTranslation("settings");
  const save = useWrite((body: Partial<UserSettings>) => api.patch(`user-settings/${settings.id}`, body), "user-settings");
  const [values, setValues] = useState(settings);

  return (
    <SaveForm onSave={() => save.mutateAsync(Object.fromEntries(KEYS.map((key) => [key, values[key]])))}>
      <Stack>
        {KEYS.map((key) => (
          <Switch
            key={key}
            size="md"
            label={t(`emails.${key}`)}
            checked={values[key]}
            onChange={(e) => {
              const checked = e.currentTarget.checked;
              setValues((v) => ({ ...v, [key]: checked }));
            }}
          />
        ))}
      </Stack>
    </SaveForm>
  );
}
