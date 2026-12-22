import { Navigate, useLocation } from "react-router";
import type { ModuleDef } from "../../app/modules";
import { legacyTarget } from "./legacy";
import RecoverPassword from "./RecoverPassword";
import SignIn from "./SignIn";
import SignUp from "./SignUp";

function Legacy() {
  const { pathname, search } = useLocation();
  return <Navigate to={legacyTarget(pathname, search)} replace />;
}

const auth: ModuleDef = {
  routes: [],
  publicRoutes: [
    { path: "/sign-in", element: <SignIn /> },
    { path: "/sign-up", element: <SignUp /> },
    { path: "/recover-password", element: <RecoverPassword /> },
    { path: "/app/*", element: <Legacy /> },
    { path: "/account/*", element: <Legacy /> },
  ],
};
export default auth;
