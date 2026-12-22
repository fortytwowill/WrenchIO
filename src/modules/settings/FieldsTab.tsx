import { Card, Group, SegmentedControl, Stack, Text, Title } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../app/auth";
import { api } from "../../api/client";
import { useGet, useWrite } from "../../api/hooks";
import { Empty, Failed, Loading } from "../../components/States";

type FieldType = "OPTIONAL" | "HIDDEN" | "REQUIRED";
type FieldConfiguration = { id: number; fieldName: string; fieldType: FieldType };
type CompanyWithSettings = {
  companySettings: {
    workOrderConfiguration: { workOrderFieldConfigurations: FieldConfiguration[] };
    workOrderRequestConfiguration: { fieldConfigurations: FieldConfiguration[] };
  };
};

const TYPES: FieldType[] = ["OPTIONAL", "REQUIRED", "HIDDEN"];
/** Fields the forms let an administrator hide or require, in form order. */
const WORK_ORDER_FIELDS = [
  "description",
  "priority",
  "images",
  "asset",
  "primaryUser",
  "assignedTo",
  "team",
  "location",
  "dueDate",
  "category",
  "purchaseOrder",
  "files",
  "signature",
  "completeFiles",
  "completeTasks",
  "completeTime",
  "completeParts",
  "completeCost",
];
const REQUEST_FIELDS = ["asset", "location", "primaryUser", "dueDate", "category", "team"];

export default function FieldsTab() {
  const { user } = useAuth();
  const company = useGet<CompanyWithSettings>(`companies/${user?.companyId}`, !!user);
  const { t } = useTranslation("settings");
  if (company.isError) return <Failed error={company.error} onRetry={() => void company.refetch()} />;
  if (!company.data) return <Loading />;
  const settings = company.data.companySettings;

  return (
    <Stack>
      <FieldGroup
        title={t("features.workOrders")}
        names={WORK_ORDER_FIELDS}
        configurations={settings.workOrderConfiguration.workOrderFieldConfigurations}
      />
      <FieldGroup
        title={t("features.requests")}
        names={REQUEST_FIELDS}
        configurations={settings.workOrderRequestConfiguration.fieldConfigurations}
      />
    </Stack>
  );
}

function FieldGroup({ title, names, configurations }: { title: string; names: string[]; configurations: FieldConfiguration[] }) {
  const { t } = useTranslation("settings");
  const save = useWrite(
    ({ id, fieldType }: { id: number; fieldType: FieldType }) => api.patch(`field-configurations/${id}`, { fieldType }),
    "companies",
  );
  const rows = names.flatMap((name) => configurations.find((c) => c.fieldName === name) ?? []);

  return (
    <Card withBorder>
      <Stack>
        <Title order={2} size="h4">
          {title}
        </Title>
        {rows.length === 0 && <Empty />}
        {rows.map((row) => (
          <Group key={row.id} justify="space-between" gap="xs">
            <Text>{t(`fields.${row.fieldName}`)}</Text>
            <SegmentedControl
              aria-label={t(`fields.${row.fieldName}`)}
              value={save.isPending && save.variables.id === row.id ? save.variables.fieldType : row.fieldType}
              disabled={save.isPending}
              data={TYPES.map((value) => ({ value, label: t(`fieldTypes.${value}`) }))}
              onChange={(v) =>
                save.mutate(
                  { id: row.id, fieldType: v as FieldType },
                  { onError: (error) => notifications.show({ color: "red", message: error.message || t("common:state.error") }) },
                )
              }
            />
          </Group>
        ))}
      </Stack>
    </Card>
  );
}
