import { Store } from "lucide-react";
import type { ModuleDef } from "../../app/modules";
import { PermissionEntity } from "../../models/owns/role";
import CustomerPage from "./CustomerPage";
import CustomersPage from "./CustomersPage";
import VendorPage from "./VendorPage";
import VendorsPage from "./VendorsPage";

const vendors: ModuleDef = {
  routes: [
    { path: "/vendors", element: <VendorsPage /> },
    { path: "/vendors/:id", element: <VendorPage /> },
    { path: "/customers", element: <CustomersPage /> },
    { path: "/customers/:id", element: <CustomerPage /> },
  ],
  nav: [
    {
      to: "/vendors",
      labelKey: "vendors:nav",
      icon: Store,
      permission: PermissionEntity.VENDORS_AND_CUSTOMERS,
      order: 65,
    },
  ],
};
export default vendors;
