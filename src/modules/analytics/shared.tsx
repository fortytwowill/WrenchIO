import { Card, SimpleGrid, Text, Title, UnstyledButton } from "@mantine/core";
import { keepPreviousData, useQuery, type UseQueryResult } from "@tanstack/react-query";
import { createContext, use, type ReactNode } from "react";
import { api } from "../../api/client";
import type { FilterField } from "../../api/hooks";
import { Failed, Loading } from "../../components/States";
import type { Period } from "./period";

export type Drill = (title: string, filters: FilterField[]) => void;

export const AnalyticsContext = createContext<{ period: Period; drill: Drill }>({
  period: { start: "", end: "" },
  drill: () => {},
});
export const useAnalytics = () => use(AnalyticsContext);

/** The server caches these results per date range, so a new work order can take a while to show. */
export function useStat<T>(path: string, period: Period) {
  return useQuery({
    queryKey: ["analytics", path, period],
    queryFn: () => api.post<T>(`analytics/${path}`, period),
    placeholderData: keepPreviousData,
  });
}

export function Section<T>({ title, query, children }: { title: string; query: UseQueryResult<T>; children: (data: T) => ReactNode }) {
  return (
    <Card component="section" withBorder radius="md">
      <Title order={2} size="h4" mb="sm">
        {title}
      </Title>
      {query.data !== undefined ? (
        children(query.data)
      ) : query.isError ? (
        <Failed error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <Loading rows={2} />
      )}
    </Card>
  );
}

export type StatItem = { label: string; value: string; onClick?: () => void };

export function Stats({ items }: { items: StatItem[] }) {
  return (
    <SimpleGrid cols={{ base: 2, sm: 3, lg: items.length > 4 ? 5 : items.length }}>
      {items.map(({ label, value, onClick }) => {
        const body = (
          <>
            <Text component="span" display="block" size="sm" c="dimmed">
              {label}
            </Text>
            <Text component="span" display="block" size="xl" fw={700} td={onClick ? "underline" : undefined}>
              {value}
            </Text>
          </>
        );
        return onClick ? (
          <UnstyledButton key={label} onClick={onClick} mih={44}>
            {body}
          </UnstyledButton>
        ) : (
          <div key={label}>{body}</div>
        );
      })}
    </SimpleGrid>
  );
}

// Work-order search filters matching what the analytics endpoints count.
export const createdIn = ({ start, end }: Period): FilterField[] => [
  { field: "createdAt", operation: "ge", value: start },
  { field: "createdAt", operation: "le", value: end },
];
export const statusIn = (...values: string[]): FilterField => ({ field: "status", operation: "in", value: "", values, enumName: "STATUS" });
export const priorityIs = (value: string): FilterField => ({ field: "priority", operation: "in", value: "", values: [value], enumName: "PRIORITY" });
export const equals = (field: string, value: number): FilterField => ({ field, operation: "eq", value });
export const INCOMPLETE = ["OPEN", "IN_PROGRESS", "ON_HOLD"];
