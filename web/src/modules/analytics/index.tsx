import { ChartColumn } from "lucide-react";
import type { ModuleDef } from "../../app/modules";
import { PermissionEntity } from "../../models/owns/role";
import Analytics from "./Analytics";

const analytics: ModuleDef = {
  routes: [{ path: "/analytics", element: <Analytics /> }],
  nav: [{ to: "/analytics", labelKey: "analytics:nav", icon: ChartColumn, permission: PermissionEntity.ANALYTICS, order: 80 }],
};
export default analytics;
