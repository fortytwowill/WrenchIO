import { Tags } from "lucide-react";
import type { ModuleDef } from "../../app/modules";
import { PermissionEntity } from "../../app/permissions";
import Categories from "./Categories";

const categories: ModuleDef = {
  routes: [{ path: "/categories", element: <Categories /> }],
  nav: [{ to: "/categories", labelKey: "categories:nav", icon: Tags, permission: PermissionEntity.CATEGORIES, group: "admin",
      order: 95 }],
};
export default categories;
