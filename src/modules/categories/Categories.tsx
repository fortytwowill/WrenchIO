import { Button, Card, Group, Stack, Text, TextInput, Textarea } from "@mantine/core";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../app/auth";
import { useGet, useRemove, useSave } from "../../api/hooks";
import { ConfirmButton } from "../../components/ConfirmButton";
import { FormModal } from "../../components/FormModal";
import { TabbedPage } from "../../components/TabbedPage";
import { Forbidden } from "../../components/StateScreen";
import { Empty, Failed, Loading } from "../../components/States";
import { PermissionEntity } from "../../app/permissions";
import { byName } from "../../lib/format";

/** One list per category type. Each maps to an API resource with the same CRUD shape. */
const TYPES = {
  asset: "asset-categories",
  cost: "cost-categories",
  meter: "meter-categories",
  part: "part-categories",
  purchaseOrder: "purchase-order-categories",
  time: "time-categories",
  workOrder: "work-order-categories",
} as const;

type Category = {
  id: number;
  name: string;
  description?: string | null;
  /** Optional: the permission check reads it when the API sends it. */
  createdBy?: number | null;
};
type CategoryValues = { name: string; description: string };

export default function Categories() {
  const { t } = useTranslation("categories");
  const { canView } = useAuth();
  if (!canView(PermissionEntity.CATEGORIES)) return <Forbidden />;

  return (
    <TabbedPage
      title={t("title")}
      param="type"
      tabs={Object.keys(TYPES) as (keyof typeof TYPES)[]}
      label={(type) => t(`tabs.${type}`)}
      render={(type) => <CategoryList key={type} path={TYPES[type]} />}
    />
  );
}

function CategoryList({ path }: { path: string }) {
  const { t } = useTranslation("categories");
  const { canCreate, canEdit, canDelete } = useAuth();
  const list = useGet<Category[]>(path);
  const remove = useRemove(path);
  const [editing, setEditing] = useState<Category | "new" | null>(null);
  const perm = PermissionEntity.CATEGORIES;

  if (list.isError) return <Failed error={list.error} onRetry={() => void list.refetch()} />;
  if (!list.data) return <Loading />;
  const rows = [...list.data].sort(byName);

  return (
    <Stack>
      {canCreate(perm) && (
        <Group justify="flex-end">
          <Button leftSection={<Plus aria-hidden size={16} />} onClick={() => setEditing("new")}>
            {t("add")}
          </Button>
        </Group>
      )}
      {rows.length === 0 && <Empty message={t("empty")} />}
      {rows.map((row) => (
        <Card key={row.id} withBorder padding="sm">
          <Group justify="space-between" wrap="nowrap" align="flex-start">
            <Stack gap={2} style={{ minWidth: 0 }}>
              <Text fw={600} style={{ overflowWrap: "anywhere" }}>
                {row.name}
              </Text>
              {row.description && <Text size="sm">{row.description}</Text>}
            </Stack>
            <Group gap="xs" wrap="nowrap">
              {canEdit(perm, row) && (
                <Button variant="default" size="compact-sm" onClick={() => setEditing(row)}>
                  {t("common:actions.edit")}
                </Button>
              )}
              {canDelete(perm, row) && (
                <ConfirmButton size="compact-sm" onConfirm={() => remove.mutateAsync(row.id)}>
                  {t("common:actions.delete")}
                </ConfirmButton>
              )}
            </Group>
          </Group>
        </Card>
      ))}
      {editing && (
        <CategoryForm
          key={editing === "new" ? "new" : editing.id}
          path={path}
          category={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </Stack>
  );
}

function CategoryForm({ path, category, onClose }: { path: string; category: Category | null; onClose: () => void }) {
  const { t } = useTranslation("categories");
  const save = useSave<CategoryValues>(path);
  const [name, setName] = useState(category?.name ?? "");
  const [description, setDescription] = useState(category?.description ?? "");

  return (
    <FormModal
      opened
      onClose={onClose}
      title={category ? t("editCategory") : t("newCategory")}
      onSubmit={() => save.mutateAsync({ id: category?.id, values: { name, description } })}
    >
      <TextInput label={t("name")} required value={name} onChange={(e) => setName(e.currentTarget.value)} />
      <Textarea
        label={t("description")}
        autosize
        minRows={2}
        value={description}
        onChange={(e) => setDescription(e.currentTarget.value)}
      />
    </FormModal>
  );
}
