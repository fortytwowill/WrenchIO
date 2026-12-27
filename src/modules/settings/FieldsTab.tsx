import { Card, Group, SegmentedControl, Stack, Text, Title } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { api } from "../../api/client";
import { useWrite } from "../../api/hooks";
import { Empty, Failed, Loading } from "../../components/States";
import { FieldType } from "../../../server/lib/enums";
import { REQUEST_FORM_FIELDS, WORK_ORDER_FORM_FIELDS } from "../../../server/lib/form-fields";
import { useCompany, type FieldConfiguration } from "../../api/company";
import { notifyError } from "../../lib/notify";

export default function FieldsTab() {
  const company = useCompany();
  const { t } = useTranslation("settings");
  if (company.isError) return <Failed error={company.error} onRetry={() => void company.refetch()} />;
  if (!company.data) return <Loading />;
  const settings = company.data.companySettings;

  return (
    <Stack>
      <FieldGroup
        title={t("features.workOrders")}
        names={WORK_ORDER_FORM_FIELDS}
        configurations={settings.workOrderConfiguration.workOrderFieldConfigurations}
      />
      <FieldGroup
        title={t("features.requests")}
        names={REQUEST_FORM_FIELDS}
        configurations={settings.workOrderRequestConfiguration.fieldConfigurations}
      />
    </Stack>
  );
}

function FieldGroup({ title, names, configurations }: { title: string; names: readonly string[]; configurations: FieldConfiguration[] }) {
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
              data={FieldType.map((value) => ({ value, label: t(`fieldTypes.${value}`) }))}
              onChange={(v) =>
                save.mutate(
                  { id: row.id, fieldType: v as FieldType },
                  { onError: notifyError },
                )
              }
            />
          </Group>
        ))}
      </Stack>
    </Card>
  );
}
