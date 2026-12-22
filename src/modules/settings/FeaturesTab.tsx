import { Card, Stack, Switch, Title } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { useTranslation } from "react-i18next";
import { Empty, Failed, Loading } from "../../components/States";
import { usePreferences, useSavePreferences, type Preferences } from "./preferences";

const GROUPS = {
  workOrders: [
    "autoAssignWorkOrders",
    "disableClosedWorkOrdersNotif",
    "askFeedBackOnWOClosed",
    "laborCostInTotalCost",
    "simplifiedWorkOrder",
  ],
  requests: ["autoAssignRequests", "woUpdateForRequesters"],
  assets: ["autoGenerateAssetBarcode"],
} as const;

export default function FeaturesTab() {
  const prefs = usePreferences();
  if (prefs.isError) return <Failed error={prefs.error} onRetry={() => void prefs.refetch()} />;
  if (!prefs.data) return <Loading />;
  if (!prefs.data[0]) return <Empty />;
  return <Toggles prefs={prefs.data[0]} />;
}

/** Each switch saves as soon as it is turned. */
function Toggles({ prefs }: { prefs: Preferences }) {
  const { t } = useTranslation("settings");
  const save = useSavePreferences(prefs.id);

  return (
    <Stack>
      {(Object.keys(GROUPS) as (keyof typeof GROUPS)[]).map((group) => (
        <Card key={group} withBorder>
          <Stack>
            <Title order={2} size="h4">
              {t(`features.${group}`)}
            </Title>
            {GROUPS[group].map((key) => (
              <Switch
                key={key}
                size="md"
                label={t(`features.${key}`)}
                checked={save.isPending && save.variables?.[key] !== undefined ? !!save.variables[key] : prefs[key]}
                disabled={save.isPending}
                onChange={(e) =>
                  save.mutate(
                    { [key]: e.currentTarget.checked },
                    { onError: (error) => notifications.show({ color: "red", message: error.message || t("common:state.error") }) },
                  )
                }
              />
            ))}
          </Stack>
        </Card>
      ))}
    </Stack>
  );
}
