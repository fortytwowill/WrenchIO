import { ClipboardList } from "lucide-react";
import type { ModuleDef } from "../../app/modules";
import { PermissionEntity } from "../../app/permissions";
import WorkOrderDetail from "./WorkOrderDetail";
import WorkOrderList from "./WorkOrderList";

const workOrders: ModuleDef = {
  routes: [
    { path: "/work-orders", element: <WorkOrderList /> },
    { path: "/work-orders/:id", element: <WorkOrderDetail /> },
  ],
  nav: [
    {
      to: "/work-orders",
      labelKey: "work-orders:nav",
      icon: ClipboardList,
      permission: PermissionEntity.WORK_ORDERS,
      group: "work",
      order: 10,
      mobileTab: true,
    },
  ],
};

export default workOrders;
