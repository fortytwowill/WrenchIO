import { ClipboardList } from "lucide-react";
import type { ModuleDef } from "../../app/modules";
import { PermissionEntity } from "../../app/permissions";
import PortalsPage from "./PortalsPage";
import PublicPortal from "./PublicPortal";
import RequestPage from "./RequestPage";
import RequestsPage from "./RequestsPage";

const requests: ModuleDef = {
  routes: [
    { path: "/requests", element: <RequestsPage /> },
    { path: "/requests/portals", element: <PortalsPage /> },
    { path: "/requests/:id", element: <RequestPage /> },
  ],
  publicRoutes: [{ path: "/request-portal/:uuid", element: <PublicPortal /> }],
  nav: [
    {
      to: "/requests",
      labelKey: "requests:nav",
      icon: ClipboardList,
      permission: PermissionEntity.REQUESTS,
      group: "work",
      order: 20,
    },
  ],
};

export default requests;
