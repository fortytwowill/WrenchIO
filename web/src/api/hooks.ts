// Query hooks shared by every module. Keys start with the resource path, so
// saving a record refreshes every list and detail view of that resource.
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./client";

export type Page<T> = { content: T[]; totalElements: number; totalPages: number; number: number; size: number };

export type FilterField = {
  field: string;
  operation: string; // "eq" | "ne" | "cn" (contains) | "in" | "ge" | "le" | "nu" (is null) | "nn"
  value: unknown;
  values?: unknown[];
  joinType?: string;
  enumName?: string;
  alternatives?: FilterField[];
};

export type SearchCriteria = {
  filterFields: FilterField[];
  pageNum: number;
  pageSize: number;
  sortField?: string;
  direction?: "ASC" | "DESC";
};

/** POST {resource}/search */
export function useSearch<T>(resource: string, criteria: SearchCriteria, enabled = true) {
  return useQuery({
    queryKey: [resource, "search", criteria],
    queryFn: () => api.post<Page<T>>(`${resource}/search`, criteria),
    placeholderData: keepPreviousData,
    enabled,
  });
}

/** GET any path; `resource` is the first key segment used for invalidation. */
export function useGet<T>(path: string, enabled = true) {
  return useQuery({
    queryKey: [path.split(/[/?]/)[0], "get", path],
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
