import { ShoppingCart } from "lucide-react";
import type { ModuleDef } from "../../app/modules";
import { PermissionEntity } from "../../app/permissions";
import PurchaseOrderNew from "./PurchaseOrderNew";
import PurchaseOrderPage from "./PurchaseOrderPage";
import PurchaseOrdersPage from "./PurchaseOrdersPage";

const purchaseOrders: ModuleDef = {
  routes: [
    { path: "/purchase-orders", element: <PurchaseOrdersPage /> },
    { path: "/purchase-orders/new", element: <PurchaseOrderNew /> },
    { path: "/purchase-orders/:id", element: <PurchaseOrderPage /> },
    { path: "/purchase-orders/:id/edit", element: <PurchaseOrderNew /> },
  ],
  nav: [
    {
      to: "/purchase-orders",
      labelKey: "purchase-orders:nav",
      icon: ShoppingCart,
      permission: PermissionEntity.PURCHASE_ORDERS,
      group: "inventory",
      order: 70,
    },
  ],
};
export default purchaseOrders;
