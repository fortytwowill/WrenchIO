import { ActionIcon, Badge, Button, Card, Checkbox, Group, Select, Stack, TagsInput, Text, TextInput } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { ArrowDown, ArrowUp, Plus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../api/client";
import { useGet, useRemove, useSave, useWrite } from "../../api/hooks";
import { ConfirmButton } from "../../components/ConfirmButton";
import { FormModal } from "../../components/FormModal";
import { Empty, Failed, Loading } from "../../components/States";

const ENTITIES = ["WORK_ORDER", "ASSET", "LOCATION", "PART", "METER", "VENDOR", "CUSTOMER"] as const;
type Entity = (typeof ENTITIES)[number];
const TYPES = ["SHORT_TEXT", "LONG_TEXT", "NUMBER", "SINGLE_CHOICE", "DATE", "DATE_TIME", "LINK"] as const;
type FieldType = (typeof TYPES)[number];
type CustomField = {
  id: number;
  label: string;
  fieldType: FieldType;
  entityType: string;
  required: boolean;
  copyOnRepeat: boolean;
  options?: string[] | null;
  order: number;
};

export default function CustomFieldsTab() {
  const { t } = useTranslation("settings");
  const [entity, setEntity] = useState<Entity>("WORK_ORDER");
  const [editing, setEditing] = useState<CustomField | "new" | null>(null);
  const query = useGet<CustomField[]>("custom-fields");
  const remove = useRemove("custom-fields");
  const reorder = useWrite((ids: number[]) => api.patch("custom-fields/reorder", ids), "custom-fields");

  if (query.isError) return <Failed error={query.error} onRetry={() => void query.refetch()} />;
  if (!query.data) return <Loading />;
  const rows = query.data.filter((f) => f.entityType === entity).sort((a, b) => a.order - b.order);

  const move = (index: number, by: number) => {
    const ids = rows.map((r) => r.id);
    [ids[index], ids[index + by]] = [ids[index + by]!, ids[index]!];
    reorder.mutate(ids, {
      onError: (error) => notifications.show({ color: "red", message: error.message || t("common:state.error") }),
    });
  };

  return (
    <Stack>
      <Group justify="space-between" align="flex-end">
        <Select
          label={t("customFields.entity")}
          allowDeselect={false}
          data={ENTITIES.map((value) => ({ value, label: t(`customFields.entities.${value}`) }))}
          value={entity}
          onChange={(v) => setEntity(v as Entity)}
        />
        <Button leftSection={<Plus aria-hidden size={16} />} onClick={() => setEditing("new")}>
          {t("customFields.add")}
        </Button>
      </Group>
      {rows.length === 0 && <Empty message={t("customFields.empty")} />}
      {rows.map((field, index) => (
        <Card key={field.id} withBorder padding="sm">
          <Group justify="space-between" gap="xs">
            <Stack gap={4} style={{ minWidth: 0 }}>
              <Text fw={600} style={{ overflowWrap: "anywhere" }}>
                {field.label}
              </Text>
              <Group gap={4}>
                <Badge variant="light">{t(`customFields.types.${field.fieldType}`)}</Badge>
                {field.required && (
                  <Badge variant="light" color="orange">
                    {t("common:required")}
                  </Badge>
                )}
              </Group>
            </Stack>
            <Group gap={4}>
              <ActionIcon
                variant="default"
                size={44}
                disabled={index === 0 || reorder.isPending}
                aria-label={t("moveUp", { name: field.label })}
                onClick={() => move(index, -1)}
              >
                <ArrowUp aria-hidden size={18} />
              </ActionIcon>
              <ActionIcon
                variant="default"
                size={44}
                disabled={index === rows.length - 1 || reorder.isPending}
                aria-label={t("moveDown", { name: field.label })}
                onClick={() => move(index, 1)}
              >
                <ArrowDown aria-hidden size={18} />
              </ActionIcon>
              <Button variant="default" onClick={() => setEditing(field)}>
                {t("common:actions.edit")}
              </Button>
              <ConfirmButton message={t("customFields.deleteConfirm")} onConfirm={() => remove.mutateAsync(field.id)} />
            </Group>
          </Group>
        </Card>
      ))}
      {editing && (
        <FieldDialog entity={entity} field={editing === "new" ? null : editing} onClose={() => setEditing(null)} />
      )}
    </Stack>
  );
}

function FieldDialog({ entity, field, onClose }: { entity: Entity; field: CustomField | null; onClose: () => void }) {
  const { t } = useTranslation("settings");
  const save = useSave<Record<string, unknown>>("custom-fields");
  const [label, setLabel] = useState(field?.label ?? "");
  const [fieldType, setFieldType] = useState<FieldType>(field?.fieldType ?? "SHORT_TEXT");
  const [required, setRequired] = useState(field?.required ?? false);
  const [copyOnRepeat, setCopyOnRepeat] = useState(field?.copyOnRepeat ?? false);
  const [options, setOptions] = useState<string[]>(field?.options ?? []);

  return (
    <FormModal
      opened
      onClose={onClose}
      title={t(field ? "customFields.edit" : "customFields.add")}
      onSubmit={async () => {
        const choice = fieldType === "SINGLE_CHOICE";
        if (choice && options.length === 0) throw new Error(t("customFields.optionsRequired"));
        await save.mutateAsync({
          id: field?.id,
          values: {
            label: label.trim(),
            fieldType,
            required,
            copyOnRepeat,
            options: choice ? options : [],
            ...(field ? {} : { entityType: entity }),
          },
        });
      }}
    >
      <TextInput label={t("customFields.label")} required value={label} onChange={(e) => setLabel(e.currentTarget.value)} />
      <Select
        label={t("customFields.type")}
        allowDeselect={false}
        data={TYPES.map((value) => ({ value, label: t(`customFields.types.${value}`) }))}
        value={fieldType}
        onChange={(v) => setFieldType(v as FieldType)}
      />
      {fieldType === "SINGLE_CHOICE" && (
        <TagsInput label={t("customFields.options")} description={t("optionsHelp")} value={options} onChange={setOptions} />
      )}
      <Checkbox label={t("common:required")} checked={required} onChange={(e) => setRequired(e.currentTarget.checked)} />
      {entity === "WORK_ORDER" && (
        <Checkbox
          label={t("customFields.copyOnRepeat")}
          checked={copyOnRepeat}
          onChange={(e) => setCopyOnRepeat(e.currentTarget.checked)}
        />
      )}
    </FormModal>
  );
}
