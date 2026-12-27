// Query hooks shared by every module. Keys start with the resource path, so
// saving a record refreshes every list and detail view of that resource.
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./client";

export type Page<T> = { content: T[]; totalElements: number; totalPages: number; number: number; size: number };

export type FilterField = {
  field: string;
  operation: string; // "eq" | "ne" | "cn" (contains) | "in" | "ge" | "le" | "nu" (is null) | "nn"
  value?: unknown;
  values?: unknown[];
  alternatives?: FilterField[];
};

export type SearchCriteria = {
  filterFields: FilterField[];
  pageNum: number;
  pageSize: number;
  sortField?: string;
  direction?: "ASC" | "DESC";
};

/** Case-insensitive "contains" over several fields, OR-ed by the server. */
export function textFilter(q: string, [first, ...rest]: [string, ...string[]]): FilterField[] {
  if (!q) return [];
  const contains = (field: string): FilterField => ({ field, operation: "cn", value: q });
  return [rest.length ? { ...contains(first), alternatives: rest.map(contains) } : contains(first)];
}

/** POST {resource}/search; `query` is an extra query string, such as "?enabledOnly=true". */
export function useSearch<T>(resource: string, criteria: SearchCriteria, enabled = true, query = "") {
  return useQuery({
    queryKey: [resource, "search", criteria, query],
    queryFn: () => api.post<Page<T>>(`${resource}/search${query}`, criteria),
    placeholderData: keepPreviousData,
    enabled,
  });
}

/** The cache key of a GET. Its first segment is the resource, which is what writes refresh. */
export const getKey = (path: string) => [path.split(/[/?]/)[0], "get", path];

/** GET any path. */
export function useGet<T>(path: string, enabled = true) {
  return useQuery({
    queryKey: getKey(path),
    queryFn: () => api.get<T>(path),
    enabled,
  });
}

/** Run any write, then refresh the named resources. */
export function useWrite<V, R = unknown>(run: (vars: V) => Promise<R>, ...resources: string[]) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: () => Promise.all(resources.map((r) => client.invalidateQueries({ queryKey: [r] }))),
  });
}

/** Create (no id) or patch (id) a record. */
export function useSave<V extends object, R = unknown>(resource: string) {
  return useWrite<{ id?: number; values: V }, R>(
    ({ id, values }) => (id ? api.patch<R>(`${resource}/${id}`, values) : api.post<R>(resource, values)),
    resource,
  );
}

export function useRemove(resource: string) {
  return useWrite((id: number) => api.del(`${resource}/${id}`), resource);
}
