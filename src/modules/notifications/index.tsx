import { lazy, Suspense } from "react";
import type { ModuleDef } from "../../app/modules";
import { Loading } from "../../components/States";

const NotificationsPage = lazy(() => import("./NotificationsPage"));

const notifications: ModuleDef = {
  routes: [
    {
      path: "/notifications",
      element: (
        <Suspense fallback={<Loading />}>
          <NotificationsPage />
        </Suspense>
      ),
    },
  ],
};
export default notifications;
