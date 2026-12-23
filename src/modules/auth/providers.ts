import { useQuery } from "@tanstack/react-query";
import { api } from "../../api/client";

export type Providers = { sso: "google" | "microsoft" | null; ldap: boolean };

/** What the server offers besides its own passwords. */
export const useProviders = () =>
  useQuery({ queryKey: ["auth", "providers"], queryFn: () => api.get<Providers>("auth/providers") });
