// Purchase orders and work orders linked to each other: the list on each record, and the picker that links one.
import { Anchor, Button, Card, Group, Select, Stack, Text, Title } from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import { Plus } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { api } from "../api/client";
import { type FilterField, useGet, useSearch, useWrite } from "../api/hooks";
import { ConfirmButton } from "./ConfirmButton";
import { FormModal } from "./FormModal";
import { Failed } from "./States";

type Related = { id: number; title?: string; name?: string; canUnlink: boolean };
type Item = { id: number; label: string; canUnlink: boolean };

/** On a purchase order: its work orders. A link can be added or removed only while the order is pending. */
export function LinkedWorkOrders({ orderId, canAdd }: { orderId: number; canAdd: boolean }) {
  const { t } = useTranslation("common");
  const linked = useGet<Related[]>(`purchase-orders/${orderId}/work-orders`);
  const add = useWrite((id: number) => api.put(`purchase-orders/${orderId}/work-orders/${id}`), "purchase-orders", "work-orders");
  const remove = useWrite((id: number) => api.del(`purchase-orders/${orderId}/work-orders/${id}`), "purchase-orders", "work-orders");
  const [adding, setAdding] = useState(false);
  return (
    <LinkCard
      title={t("related.workOrders")}
      query={linked}
      items={linked.data?.map((r) => ({ id: r.id, label: r.title ?? "", canUnlink: r.canUnlink }))}
      canAdd={canAdd}
      onAdd={() => setAdding(true)}
      to={(id) => `/work-orders/${id}`}
      onRemove={(id) => remove.mutateAsync(id)}
    >
      {adding && (
        <LinkPicker
          title={t("related.workOrders")}
          resource="work-orders"
          searchField="title"
          onPick={(id) => add.mutateAsync(id)}
          onClose={() => setAdding(false)}
        />
      )}
    </LinkCard>
  );
}

/** On a work order: the purchase orders it is linked to. The picker offers pending orders only. */
export function LinkedPurchaseOrders({ woId, canAdd }: { woId: number; canAdd: boolean }) {
  const { t } = useTranslation("common");
  const linked = useGet<Related[]>(`work-orders/${woId}/purchase-orders`);
  const add = useWrite((id: number) => api.put(`purchase-orders/${id}/work-orders/${woId}`), "purchase-orders", "work-orders");
  const remove = useWrite((id: number) => api.del(`purchase-orders/${id}/work-orders/${woId}`), "purchase-orders", "work-orders");
  const [adding, setAdding] = useState(false);
  return (
    <LinkCard
      title={t("related.purchaseOrders")}
      query={linked}
      items={linked.data?.map((r) => ({ id: r.id, label: r.name ?? "", canUnlink: r.canUnlink }))}
      canAdd={canAdd}
      onAdd={() => setAdding(true)}
      to={(id) => `/purchase-orders/${id}`}
      onRemove={(id) => remove.mutateAsync(id)}
    >
      {adding && (
        <LinkPicker
          title={t("related.purchaseOrders")}
          resource="purchase-orders"
          searchField="name"
          extra={[{ field: "status", operation: "in", values: ["PENDING"] }]}
          onPick={(id) => add.mutateAsync(id)}
          onClose={() => setAdding(false)}
        />
      )}
    </LinkCard>
  );
}

function LinkCard({
  title,
  query,
  items,
  canAdd,
  onAdd,
  to,
  onRemove,
  children,
}: {
  title: string;
  query: { isError: boolean; error: unknown; refetch: () => unknown; data?: unknown };
  items?: Item[];
  canAdd: boolean;
  onAdd: () => void;
  to: (id: number) => string;
  onRemove: (id: number) => Promise<unknown>;
  children?: ReactNode;
}) {
  const { t } = useTranslation("common");
  return (
    <Card>
      <Stack>
        <Group justify="space-between" wrap="wrap" gap="xs">
          <Title order={2} size="h4">
            {title}
          </Title>
          {canAdd && (
            <Button variant="light" leftSection={<Plus aria-hidden size={14} />} onClick={onAdd}>
              {t("related.add")}
            </Button>
          )}
        </Group>
        {query.isError && !query.data && <Failed error={query.error} onRetry={() => void query.refetch()} />}
        {items?.length === 0 && <Text c="dimmed">{t("related.empty")}</Text>}
        {items?.map((item) => (
          <Group key={item.id} justify="space-between" wrap="nowrap" gap="xs">
            <Anchor component={Link} to={to(item.id)} style={{ overflowWrap: "anywhere", minWidth: 0 }}>
              {item.label}
            </Anchor>
            {item.canUnlink && (
              <ConfirmButton size="compact-sm" message={t("related.confirmRemove")} onConfirm={() => onRemove(item.id)} />
            )}
          </Group>
        ))}
      </Stack>
      {children}
    </Card>
  );
}

function LinkPicker({
  title,
  resource,
  searchField,
  extra = [],
  onPick,
  onClose,
}: {
  title: string;
  resource: string;
  searchField: "title" | "name";
  extra?: FilterField[];
  onPick: (id: number) => Promise<unknown>;
  onClose: () => void;
}) {
  const { t } = useTranslation("common");
  const [text, setText] = useState("");
  const [query] = useDebouncedValue(text, 300);
  const [picked, setPicked] = useState<string | null>(null);
  const found = useSearch<Related>(resource, {
    filterFields: [...extra, ...(query ? [{ field: searchField, operation: "cn", value: query }] : [])],
    pageNum: 0,
    pageSize: 20,
  });
  const options = (found.data?.content ?? []).map((r) => ({ value: String(r.id), label: (r.title ?? r.name) || "" }));

  return (
    <FormModal
      opened
      onClose={onClose}
      title={title}
      onSubmit={async () => {
        if (!picked) throw new Error(t("related.pick"));
        await onPick(Number(picked));
      }}
    >
      <Select
        label={title}
        required
        searchable
        data={options}
        filter={({ options: all }) => all}
        searchValue={text}
        onSearchChange={setText}
        value={picked}
        onChange={setPicked}
        nothingFoundMessage={t("state.noResults")}
      />
    </FormModal>
  );
}
