import { Files } from "lucide-react";
import type { ModuleDef } from "../../app/modules";
import { PermissionEntity } from "../../app/permissions";
import FilesPage from "./FilesPage";

const files: ModuleDef = {
  routes: [{ path: "/files", element: <FilesPage /> }],
  nav: [{ to: "/files", labelKey: "files:nav", icon: Files, permission: PermissionEntity.FILES, group: "admin",
      order: 93 }],
};
export default files;
