import { Package } from "lucide-react";
import type { ModuleDef } from "../../app/modules";
import { PermissionEntity } from "../../app/permissions";
import PartPage from "./PartPage";
import PartsPage from "./PartsPage";
import SetPage from "./SetPage";
import SetsPage from "./SetsPage";

const parts: ModuleDef = {
  routes: [
    { path: "/parts", element: <PartsPage /> },
    { path: "/parts/:id", element: <PartPage /> },
    { path: "/part-sets", element: <SetsPage /> },
    { path: "/part-sets/:id", element: <SetPage /> },
  ],
  nav: [
    {
      to: "/parts",
      labelKey: "parts:nav",
      icon: Package,
      permission: PermissionEntity.PARTS_AND_MULTIPARTS,
      group: "inventory",
      order: 60,
      mobileTab: true,
    },
  ],
};
export default parts;
