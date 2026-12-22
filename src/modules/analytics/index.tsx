import { ChartColumn } from "lucide-react";
import type { ModuleDef } from "../../app/modules";
import { PermissionEntity } from "../../models/owns/role";

const analytics: ModuleDef = {
  routes: [{ path: "/analytics", lazy: async () => ({ Component: (await import("./Analytics")).default }) }],
  nav: [{ to: "/analytics", labelKey: "analytics:nav", icon: ChartColumn, permission: PermissionEntity.ANALYTICS, order: 80 }],
};
export default analytics;
