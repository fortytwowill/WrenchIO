import { Tags } from "lucide-react";
import type { ModuleDef } from "../../app/modules";
import { PermissionEntity } from "../../models/owns/role";
import Categories from "./Categories";

const categories: ModuleDef = {
  routes: [{ path: "/categories", element: <Categories /> }],
  nav: [{ to: "/categories", labelKey: "categories:nav", icon: Tags, permission: PermissionEntity.CATEGORIES, order: 95 }],
};
export default categories;
