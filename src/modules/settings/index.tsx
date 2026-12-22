import { Settings as SettingsIcon } from "lucide-react";
import type { ModuleDef } from "../../app/modules";
import { PermissionEntity } from "../../models/owns/role";
import AccountPage from "./AccountPage";
import Settings from "./Settings";

const settings: ModuleDef = {
  routes: [
    { path: "/settings", element: <Settings /> },
    { path: "/settings/account", element: <AccountPage /> },
  ],
  nav: [{ to: "/settings", labelKey: "settings:nav", icon: SettingsIcon, permission: PermissionEntity.SETTINGS, order: 100 }],
};
export default settings;
