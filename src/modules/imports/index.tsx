import { lazy, Suspense } from "react";
import type { ModuleDef } from "../../app/modules";
import { Loading } from "../../components/States";

// Lazy: the CSV parser is only needed here. Reached from the list pages' "Import CSV".
const ImportPage = lazy(() => import("./ImportPage"));
const page = (
  <Suspense fallback={<Loading />}>
    <ImportPage />
  </Suspense>
);

const imports: ModuleDef = {
  routes: [
    { path: "/imports", element: page },
    { path: "/imports/:entity", element: page },
  ],
};
export default imports;
