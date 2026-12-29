import { ChartColumn } from "lucide-react";
import type { ModuleDef } from "../../app/modules";
import { PermissionEntity } from "../../app/permissions";

const analytics: ModuleDef = {
  routes: [{ path: "/analytics", lazy: async () => ({ Component: (await import("./Analytics")).default }) }],
  nav: [{ to: "/analytics", labelKey: "analytics:nav", icon: ChartColumn, permission: PermissionEntity.ANALYTICS, group: "admin",
      order: 80 }],
};
export default analytics;
