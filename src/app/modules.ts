// A feature module is a folder in src/modules with an index.tsx that default
// exports a ModuleDef. It is picked up here without editing any shared file.
import type { LucideIcon } from "lucide-react";
import type { RouteObject } from "react-router";
import type { PermissionEntity } from "./permissions";

export type NavItem = {
  to: string;
  /** i18n key with namespace, e.g. "assets:nav" */
  labelKey: string;
  icon: LucideIcon;
  permission?: PermissionEntity;
  order: number;
  /** Shown in the phone bottom bar (the first four by order). */
  mobileTab?: boolean;
  /** Group for navigation ordering (stacked sidebars). */
  group: "work" | "assets" | "inventory" | "admin";
};

export type ModuleDef = {
  /** Pages inside the signed-in shell. */
  routes: RouteObject[];
  /** Pages reachable without an account. */
  publicRoutes?: RouteObject[];
  nav?: NavItem[];
};

const found = import.meta.glob<ModuleDef>("../modules/*/index.tsx", { eager: true, import: "default" });
export const modules = Object.values(found);
export const navItems = modules.flatMap((m) => m.nav ?? []).sort((a, b) => {
  const ga = a.group ?? "admin";
  const gb = b.group ?? "admin";
  if (ga !== gb) return ga.localeCompare(gb);
  return a.order - b.order;
});