import { Users } from "lucide-react";
import type { ModuleDef } from "../../app/modules";
import { PermissionEntity } from "../../models/owns/role";
import PeoplePage from "./PeoplePage";

const people: ModuleDef = {
  routes: [{ path: "/people", element: <PeoplePage /> }],
  nav: [{ to: "/people", labelKey: "people:nav", icon: Users, permission: PermissionEntity.PEOPLE_AND_TEAMS, order: 90 }],
};
export default people;
