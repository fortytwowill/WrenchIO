import { Gauge } from "lucide-react";
import type { ModuleDef } from "../../app/modules";
import { PermissionEntity } from "../../app/permissions";
import MeterDetail from "./MeterDetail";
import MetersPage from "./MetersPage";

const meters: ModuleDef = {
  routes: [
    { path: "/meters", element: <MetersPage /> },
    { path: "/meters/:id", element: <MeterDetail /> },
  ],
  nav: [{ to: "/meters", labelKey: "meters:nav", icon: Gauge, permission: PermissionEntity.METERS, group: "assets",
      order: 50 }],
};
export default meters;
