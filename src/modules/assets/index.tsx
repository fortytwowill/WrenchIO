import { Package } from "lucide-react";
import type { ModuleDef } from "../../app/modules";
import { PermissionEntity } from "../../app/permissions";
import AssetDetail from "./AssetDetail";
import AssetsPage from "./AssetsPage";

const assets: ModuleDef = {
  routes: [
    { path: "/assets", element: <AssetsPage /> },
    { path: "/assets/:id", element: <AssetDetail /> },
  ],
  nav: [{ to: "/assets", labelKey: "assets:nav", icon: Package, permission: PermissionEntity.ASSETS, group: "assets",
      order: 40 }],
};
export default assets;
