import { Navigate, useLocation } from "react-router";
import type { ModuleDef } from "../../app/modules";
import AccountDeleted from "./AccountDeleted";
import ConfirmAccount from "./ConfirmAccount";
import { legacyTarget } from "./legacy";
import RecoverPassword from "./RecoverPassword";
import ResetPassword from "./ResetPassword";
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
    { path: "/reset-password", element: <ResetPassword /> },
    { path: "/confirm-account", element: <ConfirmAccount /> },
    { path: "/account/deleted", element: <AccountDeleted /> },
    { path: "/app/*", element: <Legacy /> },
    { path: "/account/*", element: <Legacy /> },
  ],
};
export default auth;
