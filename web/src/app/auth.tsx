import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api, setSignedOutHandler, tokens } from "../api/client";
import { clearOfflineData } from "../api/offline";
import type { PermissionEntity, Role } from "../models/owns/role";

export type Me = {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  jobTitle: string;
  rate: number;
  companyId: number;
  companySettingsId: number;
  userSettingsId: number;
  ownsCompany: boolean;
  role: Role;
  image: { id: number; url: string } | null;
};

type Audited = { createdBy?: number | null };

type Auth = {
  signedIn: boolean;
  user: Me | undefined;
  loading: boolean;
  failed: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => void;
  canView: (entity: PermissionEntity) => boolean;
  canCreate: (entity: PermissionEntity) => boolean;
  canEdit: (entity: PermissionEntity, record?: Audited | null) => boolean;
  canDelete: (entity: PermissionEntity, record?: Audited | null) => boolean;
};

const Context = createContext<Auth | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const [signedIn, setSignedIn] = useState(() => tokens.access !== null);
  const me = useQuery({ queryKey: ["auth", "me"], queryFn: () => api.get<Me>("auth/me"), enabled: signedIn });
  const user = signedIn ? me.data : undefined;

  const reset = () => {
    tokens.clear();
    client.clear();
    // A signed-out phone must not keep the previous user's records.
    void clearOfflineData();
    setSignedIn(false);
  };
  useEffect(() => setSignedOutHandler(reset), []);

  const role = user?.role;
  const value: Auth = {
    signedIn,
    user,
    loading: signedIn && me.isPending,
    failed: signedIn && me.isError && !me.data,
    signIn: async (email, password) => {
      const res = await api.post<{ accessToken: string; refreshToken: string }>("auth/signin", {
        email,
        password,
        type: "client",
      });
      tokens.set(res.accessToken, res.refreshToken);
      client.clear();
      setSignedIn(true);
    },
    signOut: () => {
      void api.post("auth/logout").catch(() => {});
      reset();
    },
    // The server enforces permissions; these only hide what would be refused.
    canView: (e) => !!role?.viewPermissions.includes(e),
    canCreate: (e) => !!role?.createPermissions.includes(e),
    canEdit: (e, record) => !!record && (record.createdBy === user?.id || !!role?.editOtherPermissions.includes(e)),
    canDelete: (e, record) => !!record && (record.createdBy === user?.id || !!role?.deleteOtherPermissions.includes(e)),
  };

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useAuth(): Auth {
  const value = useContext(Context);
  if (!value) throw new Error("useAuth outside AuthProvider");
  return value;
}
