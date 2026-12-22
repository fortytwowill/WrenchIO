import { Container, Stack } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { createBrowserRouter, Navigate, Outlet, RouterProvider, useLocation } from "react-router";
import { Empty, Failed, Loading } from "../components/States";
import { useAuth } from "./auth";
import { modules, navItems } from "./modules";
import { PublicLayout } from "./PublicLayout";
import { Shell } from "./Shell";

function Protected() {
  const { signedIn, loading, failed } = useAuth();
  const { pathname, search } = useLocation();
  if (!signedIn) return <Navigate to="/sign-in" replace state={{ from: pathname + search }} />;
  if (failed)
    return (
      <Container py="xl">
        <Failed onRetry={() => window.location.reload()} />
      </Container>
    );
  if (loading)
    return (
      <Container py="xl">
        <Loading />
      </Container>
    );
  return <Outlet />;
}

function NotFound() {
  const { t } = useTranslation();
  return (
    <Stack p="md">
      <Empty message={t("notFound")} />
    </Stack>
  );
}

const router = createBrowserRouter([
  { element: <PublicLayout />, children: modules.flatMap((m) => m.publicRoutes ?? []) },
  {
    element: <Protected />,
    children: [
      {
        element: <Shell />,
        children: [
          { index: true, element: <Navigate to={navItems[0]?.to ?? "/work-orders"} replace /> },
          ...modules.flatMap((m) => m.routes),
          { path: "*", element: <NotFound /> },
        ],
      },
    ],
  },
]);

export function App() {
  return <RouterProvider router={router} />;
}
