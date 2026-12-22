import { Package } from "lucide-react";
import type { ModuleDef } from "../../app/modules";
import { PermissionEntity } from "../../models/owns/role";
import AssetDetail from "./AssetDetail";
import AssetsPage from "./AssetsPage";

const assets: ModuleDef = {
  routes: [
    { path: "/assets", element: <AssetsPage /> },
    { path: "/assets/:id", element: <AssetDetail /> },
  ],
  nav: [{ to: "/assets", labelKey: "assets:nav", icon: Package, permission: PermissionEntity.ASSETS, order: 40 }],
};
export default assets;
