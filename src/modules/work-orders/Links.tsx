// Links between work orders: blocks, duplicates, split from, related.
import { Anchor, Button, Card, Group, Select, Stack, Text, Title } from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { api } from "../../api/client";
import { useGet, useSearch, useWrite } from "../../api/hooks";
import { ConfirmButton } from "../../components/ConfirmButton";
import { FormModal } from "../../components/FormModal";
import { Failed } from "../../components/States";

const TYPES = ["BLOCKS", "BLOCKED_BY", "DUPLICATE_OF", "DUPLICATED_BY", "SPLIT_FROM", "SPLIT_TO", "RELATED_TO"] as const;
type RelationType = (typeof TYPES)[number];
type StoredType = "BLOCKS" | "DUPLICATE_OF" | "SPLIT_FROM" | "RELATED_TO";
type Mini = { id: number; title: string };
type Relation = { id: number; relationType: StoredType; parent: Mini; child: Mini };

/** A link is stored once, from the parent; the child reads it the other way round. */
const INVERSE: Record<StoredType, RelationType> = {
  BLOCKS: "BLOCKED_BY",
  DUPLICATE_OF: "DUPLICATED_BY",
  SPLIT_FROM: "SPLIT_TO",
  RELATED_TO: "RELATED_TO",
};

export function LinksCard({ woId, canEdit }: { woId: number; canEdit: boolean }) {
  const { t } = useTranslation("work-orders");
  const relations = useGet<Relation[]>(`relations/work-order/${woId}`);
  const remove = useWrite((id: number) => api.del(`relations/${id}`), "relations");
  const [adding, setAdding] = useState(false);
  return (
    <Card>
      <Stack>
        <Group justify="space-between" wrap="wrap" gap="xs">
          <Title order={2} size="h4">
            {t("links.title")}
          </Title>
          {canEdit && (
            <Button variant="light" leftSection={<Plus aria-hidden size={14} />} onClick={() => setAdding(true)}>
              {t("links.add")}
            </Button>
          )}
        </Group>
        {relations.isError && !relations.data && (
          <Failed error={relations.error} onRetry={() => void relations.refetch()} />
        )}
        {relations.data?.length === 0 && <Text c="dimmed">{t("links.empty")}</Text>}
        {relations.data?.map((r) => {
          const isParent = r.parent.id === woId;
          const other = isParent ? r.child : r.parent;
          return (
            <Group key={r.id} justify="space-between" wrap="nowrap" gap="xs">
              <Text size="sm" style={{ overflowWrap: "anywhere", minWidth: 0 }}>
                {t(`links.types.${isParent ? r.relationType : INVERSE[r.relationType]}`)}{" "}
                <Anchor component={Link} to={`/work-orders/${other.id}`}>
                  {other.title}
                </Anchor>
              </Text>
              {canEdit && (
                <ConfirmButton size="compact-sm" message={t("links.confirmDelete")} onConfirm={() => remove.mutateAsync(r.id)} />
              )}
            </Group>
          );
        })}
      </Stack>
      {adding && <LinkForm woId={woId} onClose={() => setAdding(false)} />}
    </Card>
  );
}

function LinkForm({ woId, onClose }: { woId: number; onClose: () => void }) {
  const { t } = useTranslation("work-orders");
  const [type, setType] = useState<RelationType>("BLOCKED_BY");
  const [other, setOther] = useState<{ value: string; label: string } | null>(null);
  const [text, setText] = useState("");
  const [query] = useDebouncedValue(other?.label === text ? "" : text, 300);
  const found = useSearch<Mini>("work-orders", {
    filterFields: query ? [{ field: "title", operation: "cn", value: query }] : [],
    pageNum: 0,
    pageSize: 20,
  });
  const create = useWrite((body: object) => api.post("relations", body), "relations");
  const options = (found.data?.content ?? [])
    .filter((w) => w.id !== woId)
    .map((w) => ({ value: String(w.id), label: w.title }));
  // The picked one stays listed while the search moves on.
  if (other && !options.some((o) => o.value === other.value)) options.push(other);

  return (
    <FormModal
      opened
      onClose={onClose}
      title={t("links.add")}
      onSubmit={async () => {
        if (!other) throw new Error(t("links.pick"));
        await create.mutateAsync({ parent: { id: woId }, child: { id: Number(other.value) }, relationType: type });
      }}
    >
      <Select
        label={t("links.type")}
        allowDeselect={false}
        data={TYPES.map((v) => ({ value: v, label: t(`links.types.${v}`) }))}
        value={type}
        onChange={(v) => v && setType(v as RelationType)}
      />
      <Select
        label={t("links.workOrder")}
        required
        searchable
        data={options}
        filter={({ options: all }) => all}
        searchValue={text}
        onSearchChange={setText}
        value={other?.value ?? null}
        onChange={(_, option) => setOther(option ?? null)}
        nothingFoundMessage={t("common:state.noResults")}
      />
    </FormModal>
  );
}
