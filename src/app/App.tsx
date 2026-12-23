import { Button } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { createBrowserRouter, Link, Navigate, Outlet, RouterProvider, useLocation } from "react-router";
import { Splash, StateScreen } from "../components/StateScreen";
import { failureText } from "../api/client";
import { isReloading } from "../lib/stale-release";
import { useAuth } from "./auth";
import { modules, navItems } from "./modules";
import { PublicLayout } from "./PublicLayout";
import { Shell } from "./Shell";

function Protected() {
  const { t } = useTranslation();
  const { signedIn, loading, failure, signOut } = useAuth();
  const { pathname, search } = useLocation();
  if (!signedIn) return <Navigate to="/sign-in" replace state={{ from: pathname + search }} />;
  // The session could not be checked and nothing is saved on this device.
  if (failure)
    return (
      <StateScreen title={t("state.error")} message={failureText(failure)}>
        <Button onClick={() => window.location.reload()}>{t("actions.retry")}</Button>
        <Button variant="default" onClick={signOut}>
          {t("nav.signOut")}
        </Button>
      </StateScreen>
    );
  if (loading) return <Splash />;
  return <Outlet />;
}

function NotFound() {
  const { t } = useTranslation();
  return (
    <StateScreen title={t("notFound")} message={t("notFoundHelp")}>
      <Button component={Link} to="/">
        {t("actions.home")}
      </Button>
    </StateScreen>
  );
}

/** The first page this person's role can open. */
function Home() {
  const { canView } = useAuth();
  const first = navItems.find((i) => i.permission && canView(i.permission));
  return <Navigate to={first?.to ?? "/settings/account"} replace />;
}

function Crashed() {
  const { t } = useTranslation();
  // The reload for a new release is under way: no error screen for those few milliseconds.
  if (isReloading()) return <Splash />;
  return (
    <StateScreen title={t("state.error")} message={t("state.crashed")}>
      <Button onClick={() => window.location.reload()}>{t("actions.reload")}</Button>
      <Button variant="default" component="a" href="/">
        {t("actions.home")}
      </Button>
    </StateScreen>
  );
}

const router = createBrowserRouter([
  {
    errorElement: <Crashed />,
    children: [
      {
        element: <PublicLayout />,
        children: [...modules.flatMap((m) => m.publicRoutes ?? []), { path: "*", element: <NotFound /> }],
      },
      {
        element: <Protected />,
        children: [
          {
            element: <Shell />,
            children: [
              { index: true, element: <Home /> },
              ...modules.flatMap((m) => m.routes),
            ],
          },
        ],
      },
    ],
  },
]);

export function App() {
  return <RouterProvider router={router} />;
}
