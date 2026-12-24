import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { api, setSignedOutHandler } from "../api/client";
import { clearOfflineData, keepUnsent, resendKept } from "../api/offline";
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
  language?: "EN" | "FR" | "ES" | null;
  /** Accounts this person can switch to. */
  superAccountRelations?: SuperAccountRelation[];
  /** Set while acting as a child account: the way back. */
  parentSuperAccount?: SuperAccountRelation | null;
};

export type SuperAccountRelation = {
  childCompanyName: string;
  childCompanyId: number;
  childUserId: number;
  superUserId: number;
};

type Audited = { createdBy?: number | null };

type Auth = {
  signedIn: boolean;
  user: Me | undefined;
  loading: boolean;
  failure: Error | null;
  expired: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  /** Marks the app signed in after a flow that already set the session cookie (sign-up, SSO, LDAP). */
  resume: () => void;
  signOut: () => void;
  /** Ends every session of this account, on all devices. */
  signOutEverywhere: () => Promise<void>;
  /** Replaces the session with a linked account and reloads the app. */
  switchAccount: (userId: number) => Promise<void>;
  canView: (entity: PermissionEntity) => boolean;
  /** Sees any record of the entity, not only their own; goes with `canView`. */
  canViewOther: (entity: PermissionEntity) => boolean;
  canCreate: (entity: PermissionEntity) => boolean;
  canEdit: (entity: PermissionEntity, record?: Audited | null) => boolean;
  /** Edits any record of the entity, not only one this person created. */
  canEditOther: (entity: PermissionEntity) => boolean;
  canDelete: (entity: PermissionEntity, record?: Audited | null) => boolean;
};

const Context = createContext<Auth | null>(null);

// The cookie is invisible to scripts; this remembers that there is one, so the app opens offline.
const SIGNED_IN = "wrenchio-signed-in";

export function AuthProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const [signedIn, setSignedIn] = useState(() => localStorage.getItem(SIGNED_IN) === "1");
  const me = useQuery({ queryKey: ["auth", "me"], queryFn: () => api.get<Me>("auth/me"), enabled: signedIn });
  const user = signedIn ? me.data : undefined;

  const [expired, setExpired] = useState(false);
  // This tab's own view of the session: a 401 that arrives after a sign-out here is a late answer, not an expiry.
  const live = useRef(signedIn);

  const reset = () => {
    live.current = false;
    localStorage.removeItem(SIGNED_IN);
    client.clear();
    // A signed-out phone must not keep the previous user's records.
    void clearOfflineData();
    setSignedIn(false);
  };
  // A 401 ends the session without the person asking: their unsent changes wait for their next sign-in.
  // The id comes from the cache: this handler is registered once, so `user` in its closure is stale.
  const expire = () => {
    if (!live.current) return;
    try {
      keepUnsent(client.getQueryData<Me>(["auth", "me"])?.id);
    } catch {
      // Storage is full: nothing more can be kept, and the wipe below must still happen.
    }
    setExpired(true);
    reset();
  };
  useEffect(() => setSignedOutHandler(expire), []);

  const userId = user?.id;
  useEffect(() => {
    if (userId !== undefined) resendKept(userId);
  }, [userId]);

  const resume = () => {
    live.current = true;
    setExpired(false);
    localStorage.setItem(SIGNED_IN, "1");
    client.clear();
    setSignedIn(true);
  };

  const role = user?.role;
  const value: Auth = {
    signedIn,
    user,
    loading: signedIn && me.isPending,
    failure: signedIn && !me.data ? me.error : null,
    expired,
    signIn: async (email, password) => {
      await api.post("auth/sign-in/email", { email, password });
      resume();
    },
    resume,
    signOut: () => {
      void api.post("auth/sign-out").catch(() => {});
      reset();
    },
    signOutEverywhere: async () => {
      await api.post("auth/logout-all");
      reset();
    },
    switchAccount: async (userId) => {
      await api.get(`auth/switch-account?id=${userId}`);
      // Nothing cached or queued for one account may leak into the other.
      client.clear();
      await clearOfflineData();
      window.location.assign("/");
    },
    // The server enforces permissions; these only hide what would be refused.
    canView: (e) => !!role?.viewPermissions.includes(e),
    canViewOther: (e) => !!role?.viewOtherPermissions.includes(e),
    canCreate: (e) => !!role?.createPermissions.includes(e),
    canEdit: (e, record) => !!record && (record.createdBy === user?.id || !!role?.editOtherPermissions.includes(e)),
    canEditOther: (e) => !!role?.editOtherPermissions.includes(e),
    canDelete: (e, record) => !!record && (record.createdBy === user?.id || !!role?.deleteOtherPermissions.includes(e)),
  };

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useAuth(): Auth {
  const value = useContext(Context);
  if (!value) throw new Error("useAuth outside AuthProvider");
  return value;
}
