import { MapPin } from "lucide-react";
import type { ModuleDef } from "../../app/modules";
import { PermissionEntity } from "../../models/owns/role";
import LocationDetail from "./LocationDetail";
import LocationsPage from "./LocationsPage";

const locations: ModuleDef = {
  routes: [
    { path: "/locations", element: <LocationsPage /> },
    { path: "/locations/:id", element: <LocationDetail /> },
  ],
  nav: [{ to: "/locations", labelKey: "locations:nav", icon: MapPin, permission: PermissionEntity.LOCATIONS, order: 45 }],
};
export default locations;
