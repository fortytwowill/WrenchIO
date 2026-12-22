import { CalendarClock } from "lucide-react";
import type { ModuleDef } from "../../app/modules";
import { PermissionEntity } from "../../models/owns/role";
import PMPage from "./PMPage";
import PMsPage from "./PMsPage";

const preventiveMaintenances: ModuleDef = {
  routes: [
    { path: "/preventive-maintenances", element: <PMsPage /> },
    { path: "/preventive-maintenances/:id", element: <PMPage /> },
  ],
  nav: [
    {
      to: "/preventive-maintenances",
      labelKey: "preventive-maintenances:nav",
      icon: CalendarClock,
      permission: PermissionEntity.PREVENTIVE_MAINTENANCES,
      order: 30,
    },
  ],
};

export default preventiveMaintenances;
