import { Users } from "lucide-react";
import type { ModuleDef } from "../../app/modules";
import { PermissionEntity } from "../../app/permissions";
import PeoplePage from "./PeoplePage";

const people: ModuleDef = {
  routes: [{ path: "/people", element: <PeoplePage /> }],
  nav: [{ to: "/people", labelKey: "people:nav", icon: Users, permission: PermissionEntity.PEOPLE_AND_TEAMS, group: "admin",
      order: 90 }],
};
export default people;
