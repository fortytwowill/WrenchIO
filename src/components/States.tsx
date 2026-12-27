import { Alert, Button, Center, Skeleton, Stack, Text } from "@mantine/core";
import { Inbox, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { failureText } from "../api/client";

export function Loading({ rows = 4 }: { rows?: number }) {
  const { t } = useTranslation();
  return (
    <Stack gap="xs" role="status" aria-label={t("state.loading")}>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} height={56} radius="md" />
      ))}
    </Stack>
  );
}

export function Empty({ message, action }: { message?: string; action?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <Center py="xl">
      <Stack align="center" gap="xs">
        <Inbox aria-hidden size={32} />
        <Text c="dimmed">{message ?? t("state.empty")}</Text>
        {action}
      </Stack>
    </Center>
  );
}

type QueryLike<T> = { data?: T; isError: boolean; error: unknown; refetch: () => unknown };

/** A query's data, or what stands in for it. Data already loaded stays visible when a refetch fails. */
export function QueryState<T>({
  query,
  rows,
  empty,
  children,
}: {
  query: QueryLike<T>;
  /** Height of the loading placeholder. */
  rows?: number;
  /** Shown instead of an empty list. */
  empty?: string;
  children: (data: T) => ReactNode;
}) {
  const { data } = query;
  if (data === undefined)
    return query.isError ? <Failed error={query.error} onRetry={() => void query.refetch()} /> : <Loading rows={rows} />;
  if (empty !== undefined && Array.isArray(data) && data.length === 0) return <Empty message={empty} />;
  return children(data);
}

/** A short list under a tab or heading. */
export function Rows<T extends { id: number }>({
  query,
  empty,
  render,
}: {
  query: QueryLike<T[]>;
  empty: string;
  render: (row: T) => ReactNode;
}) {
  return (
    <QueryState query={query} rows={2} empty={empty}>
      {(data) => (
        <Stack gap="sm">
          {data.map((row) => (
            <div key={row.id}>{render(row)}</div>
          ))}
        </Stack>
      )}
    </QueryState>
  );
}

export function Failed({ error, onRetry }: { error?: unknown; onRetry?: () => void }) {
  const { t } = useTranslation();
  return (
    <Alert color="red" icon={<TriangleAlert aria-hidden />} title={t("state.error")}>
      <Stack gap="xs" align="flex-start">
        {error != null && <Text size="sm">{failureText(error)}</Text>}
        {onRetry && (
          <Button variant="light" color="red" onClick={onRetry}>
            {t("actions.retry")}
          </Button>
        )}
      </Stack>
    </Alert>
  );
}
