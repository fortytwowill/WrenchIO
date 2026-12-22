import type { ModuleDef } from "../../app/modules";
import SignIn from "./SignIn";
import SignUp from "./SignUp";

const auth: ModuleDef = {
  routes: [],
  publicRoutes: [
    { path: "/sign-in", element: <SignIn /> },
    { path: "/sign-up", element: <SignUp /> },
  ],
};
export default auth;
