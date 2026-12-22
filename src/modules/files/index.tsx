import { Files } from "lucide-react";
import type { ModuleDef } from "../../app/modules";
import { PermissionEntity } from "../../models/owns/role";
import FilesPage from "./FilesPage";

const files: ModuleDef = {
  routes: [{ path: "/files", element: <FilesPage /> }],
  nav: [{ to: "/files", labelKey: "files:nav", icon: Files, permission: PermissionEntity.FILES, order: 93 }],
};
export default files;
