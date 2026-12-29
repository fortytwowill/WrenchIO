import { Settings as SettingsIcon } from "lucide-react";
import type { ModuleDef } from "../../app/modules";
import { PermissionEntity } from "../../app/permissions";
import AccountPage from "./AccountPage";
import Settings from "./Settings";

const settings: ModuleDef = {
  routes: [
    { path: "/settings", element: <Settings /> },
    { path: "/settings/account", element: <AccountPage /> },
  ],
  nav: [{ to: "/settings", labelKey: "settings:nav", icon: SettingsIcon, permission: PermissionEntity.SETTINGS, group: "admin",
      order: 100 }],
};
export default settings;
