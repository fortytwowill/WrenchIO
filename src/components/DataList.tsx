// A table on wide screens, stacked cards on phones. Server paging and sorting.
import { Card, Group, Pagination, SimpleGrid, Stack, Table, Text, TextInput, UnstyledButton } from "@mantine/core";
import { useDebouncedCallback } from "@mantine/hooks";
import { ArrowDown, ArrowUp, Search } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import { useSearch, type FilterField, type Page } from "../api/hooks";
import { usePhone } from "../lib/use-phone";
import { Empty, Failed, Loading } from "./States";

export type Column<T> = {
  key: string;
  label: string;
  render: (row: T) => ReactNode;
  /** Server field name; makes the header sortable. */
  sort?: string;
};

/** Page, search text, sort and filters live in the URL so views can be shared. */
export function useListParams(defaults: { sort?: string; dir?: "ASC" | "DESC" } = {}) {
  const [params, setParams] = useSearchParams();
  const set = (changes: Record<string, string | null>) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(changes)) {
          if (v === null || v === "") next.delete(k);
          else next.set(k, v);
        }
        if (!("page" in changes)) next.delete("page");
        return next;
      },
      { replace: true },
    );
  return {
    page: Math.max(0, Number(params.get("page") ?? 1) - 1),
    q: params.get("q") ?? "",
    sort: params.get("sort") ?? defaults.sort,
    dir: (params.get("dir") as "ASC" | "DESC" | null) ?? defaults.dir ?? "ASC",
    get: (key: string) => params.get(key),
    set,
  };
}

export type ListParams = ReturnType<typeof useListParams>;

/** The page of `resource` that a list's address asks for. */
export function useListSearch<T>(
  resource: string,
  { page, sort, dir }: ListParams,
  filterFields: FilterField[],
  { enabled, query }: { enabled?: boolean; query?: string } = {},
) {
  return useSearch<T>(resource, { filterFields, pageNum: page, pageSize: 20, sortField: sort, direction: dir }, enabled, query);
}

export function SearchBox({ params }: { params: ListParams }) {
  const { t } = useTranslation();
  const [value, setValue] = useState(params.q);
  const commit = useDebouncedCallback((q: string) => params.set({ q }), 300);
  return (
    <TextInput
      type="search"
      aria-label={t("nav.search")}
      placeholder={t("nav.search")}
      leftSection={<Search aria-hidden size={16} />}
      value={value}
      onChange={(e) => {
        setValue(e.currentTarget.value);
        commit(e.currentTarget.value);
      }}
      style={{ flex: 1, minWidth: 180 }}
    />
  );
}

export function DataList<T extends { id: number }>({
  columns,
  query,
  params,
  onOpen,
  empty,
  cards,
}: {
  columns: Column<T>[];
  query: { data?: Page<T>; isError: boolean; fetchStatus: string; error: unknown; refetch: () => unknown };
  params: ListParams;
  onOpen?: (row: T) => void;
  empty?: ReactNode;
  /** Cards on wide screens too, in a grid. */
  cards?: boolean;
}) {
  const { t } = useTranslation();
  const phone = usePhone();

  // Saved rows stay visible when a refetch fails, for example offline.
  if (query.isError && !query.data) return <Failed error={query.error} onRetry={() => void query.refetch()} />;
  if (!query.data) return query.fetchStatus === "paused" ? <Empty message={t("state.offline")} /> : <Loading />;
  const rows = query.data.content;
  if (rows.length === 0) return <>{empty ?? <Empty message={params.q ? t("state.noResults") : undefined} />}</>;

  // The first column is the record's name; it carries the keyboard-focusable link.
  const open = (row: T, content: ReactNode) =>
    onOpen ? (
      <UnstyledButton
        onClick={() => onOpen(row)}
        fw={600}
        mih={44}
        style={{ textAlign: "left", overflowWrap: "anywhere", display: "inline-flex", alignItems: "center" }}
      >
        {content}
      </UnstyledButton>
    ) : (
      content
    );

  return (
    <Stack>
      {phone || cards ? (
        <SimpleGrid cols={{ base: 1, sm: cards ? 2 : 1, lg: cards ? 3 : 1 }} spacing="xs">
          {rows.map((row) => (
            <Card key={row.id} padding="sm" onClick={onOpen && (() => onOpen(row))}>
              <Stack gap={4}>
                <div>{open(row, columns[0]!.render(row))}</div>
                {columns.slice(1).map((c) => (
                  <Group key={c.key} justify="space-between" wrap="nowrap" gap="xs">
                    <Text size="sm" c="dimmed">
                      {c.label}
                    </Text>
                    <Text component="div" size="sm" ta="right" style={{ overflowWrap: "anywhere" }}>
                      {c.render(row)}
                    </Text>
                  </Group>
                ))}
              </Stack>
            </Card>
          ))}
        </SimpleGrid>
      ) : (
        <Card padding={0}>
          <Table.ScrollContainer minWidth={600}>
            <Table verticalSpacing="sm" horizontalSpacing="md" highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  {columns.map((c) => (
                    <Table.Th
                      key={c.key}
                      aria-sort={
                        c.sort && params.sort === c.sort ? (params.dir === "ASC" ? "ascending" : "descending") : undefined
                      }
                    >
                      {c.sort ? (
                        <UnstyledButton
                          fw={700}
                          fz="sm"
                          onClick={() =>
                            params.set({ sort: c.sort!, dir: params.sort === c.sort && params.dir === "ASC" ? "DESC" : "ASC" })
                          }
                        >
                          <Group gap={4} wrap="nowrap">
                            {c.label}
                            {params.sort === c.sort &&
                              (params.dir === "ASC" ? <ArrowUp aria-hidden size={14} /> : <ArrowDown aria-hidden size={14} />)}
                          </Group>
                        </UnstyledButton>
                      ) : (
                        c.label
                      )}
                    </Table.Th>
                  ))}
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {rows.map((row) => (
                  <Table.Tr
                    key={row.id}
                    onClick={onOpen && (() => onOpen(row))}
                    style={onOpen ? { cursor: "pointer" } : undefined}
                  >
                    {columns.map((c, i) => (
                      <Table.Td key={c.key}>{i === 0 ? open(row, c.render(row)) : c.render(row)}</Table.Td>
                    ))}
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        </Card>
      )}
      <Group justify="space-between">
        <Text size="sm" c="dimmed">
          {t("pageOf", { total: query.data.totalElements })}
        </Text>
        {query.data.totalPages > 1 && (
          <Pagination
            total={query.data.totalPages}
            value={params.page + 1}
            onChange={(page) => params.set({ page: String(page) })}
          />
        )}
      </Group>
    </Stack>
  );
}
