/** Whose rows the current work may see. See ./scoped.ts and ./rls.ts. */
import { AsyncLocalStorage } from "node:async_hooks";

export type Scope = { role: "wrenchio_system" } | { role: "wrenchio_tenant"; companyIds: number[] };

const storage = new AsyncLocalStorage<Scope>();
export const currentScope = () => storage.getStore();
export const systemScope: Scope = { role: "wrenchio_system" };

export function companyScope(ids: number[]): Scope {
  if (!ids.length || ids.some((id) => !Number.isSafeInteger(id) || id <= 0)) throw new Error("A company scope needs positive integer ids");
  return { role: "wrenchio_tenant", companyIds: ids };
}

/**
 * For middleware only: `fn` calls next() and everything it starts runs in the scope.
 * A query is scoped when it is awaited, not when it is built, so do not return one from `fn`.
 */
export const withScope = <T>(scope: Scope, fn: () => T): T => storage.run(scope, fn);
/** Awaits inside the scope, so a query the callback returns runs there. */
export const asSystem = <T>(fn: () => T) => withScope(systemScope, async () => await fn());
export const asCompanies = <T>(ids: number[], fn: () => T) => withScope(companyScope(ids), async () => await fn());
