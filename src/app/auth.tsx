import { notifications } from "@mantine/notifications";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { api, setSignedOutHandler } from "../api/client";
import { clearOfflineData, keepUnsent, resendKept } from "../api/offline";
import { finishSignOut, forgetSignOut, signOutPending, startSignOut } from "./sign-out";
import type { PermissionEntity, Role } from "./permissions";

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
  /** Someone signed out here, but the server has not confirmed it: their session may still be open. */
  signOutUnconfirmed: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  /** Signs in through `request`, which sets the session cookie. */
  signInWith: (request: () => Promise<unknown>) => Promise<void>;
  /** Marks the app signed in after the provider set the session cookie. Does nothing while a sign-out is unconfirmed. */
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
const SIGN_OUT_RETRY_MS = 30_000;
// Written when the session of this browser ends or becomes another one: its other tabs see the write.
const CHANGE = "wrenchio-session-change";
type Change = "ended" | "expired" | "replaced";
const tellOtherTabs = (change: Change) => localStorage.setItem(CHANGE, `${change} ${Math.random()}`);

export function AuthProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const [signedIn, setSignedIn] = useState(() => localStorage.getItem(SIGNED_IN) === "1" && !signOutPending());
  // Always asked when the app opens: the cookie may belong to someone else by now than the stored answer.
  const me = useQuery({ queryKey: ["auth", "me"], queryFn: () => api.get<Me>("auth/me"), enabled: signedIn, refetchOnMount: "always" });
  const user = signedIn ? me.data : undefined;

  const [expired, setExpired] = useState(false);
  // This tab's own view of the session: a 401 that arrives after a sign-out here is a late answer, not an expiry.
  const live = useRef(signedIn);
  /** Whose data this tab holds. */
  const shown = useRef<number>(undefined);

  /** Drops what this tab holds in memory of the person: records, and messages, one of which may be an invitation link. */
  const wipe = () => {
    client.clear();
    notifications.clean();
    notifications.cleanQueue();
  };
  const reset = () => {
    live.current = false;
    shown.current = undefined;
    localStorage.removeItem(SIGNED_IN);
    wipe();
    // A signed-out phone must not keep the previous user's records.
    void clearOfflineData();
    setSignedIn(false);
  };
  // A 401 ends the session without the person asking: their unsent changes wait for their next sign-in.
  // The id comes from the cache: this handler is registered once, so `user` in its closure is stale.
  const keep = () => {
    try {
      keepUnsent(client.getQueryData<Me>(["auth", "me"])?.id);
    } catch {
      // Storage is full: nothing more can be kept, and the wipe that follows must still happen.
    }
  };
  const expire = () => {
    if (!live.current) return;
    keep();
    setExpired(true);
    reset();
  };
  useEffect(
    () =>
      setSignedOutHandler(() => {
        if (!live.current) return;
        expire();
        tellOtherTabs("expired");
      }),
    [],
  );

  /** Opens the app anew for whoever the cookie belongs to now. Nothing cached or queued for one account may leak into the other. */
  const restart = async () => {
    live.current = false;
    client.clear();
    await clearOfflineData();
    window.location.assign("/");
  };
  useEffect(() => {
    const follow = ({ key, newValue }: StorageEvent) => {
      if (key !== CHANGE || !newValue) return;
      const change = newValue.split(" ")[0] as Change;
      if (change === "expired") return expire();
      if (change === "ended") return reset();
      const { pathname } = window.location;
      // Kept for this tab's own user: anyone else's sign-in deletes them.
      if (live.current) keep();
      if (pathname.startsWith("/request-portal/")) {
        // Someone may be writing a request here, which needs no session: only the former user's data goes.
        live.current = false;
        wipe();
        setSignedIn(false);
      } else if (live.current || pathname === "/sign-in") void restart();
    };
    window.addEventListener("storage", follow);
    return () => window.removeEventListener("storage", follow);
  }, []);

  const userId = user?.id;
  useEffect(() => {
    if (userId === undefined) return;
    if (shown.current !== undefined && shown.current !== userId) return void restart();
    shown.current = userId;
    resendKept(userId);
  }, [userId]);

  const [signOutUnconfirmed, setSignOutUnconfirmed] = useState(false);
  // A repeated sign-out answered during a new sign-in would take the new cookie away.
  const signingIn = useRef(false);
  const settle = (ending: Promise<void>) =>
    ending.then(
      () => setSignOutUnconfirmed(false),
      () => setSignOutUnconfirmed(signOutPending()),
    );
  useEffect(() => void settle(finishSignOut()), []);
  useEffect(() => {
    if (!signOutUnconfirmed) return;
    const retry = () => {
      if (!signingIn.current) void settle(finishSignOut());
    };
    const timer = setInterval(retry, SIGN_OUT_RETRY_MS);
    window.addEventListener("online", retry);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", retry);
    };
  }, [signOutUnconfirmed]);

  const resume = () => {
    if (signOutPending()) return;
    live.current = true;
    setExpired(false);
    localStorage.setItem(SIGNED_IN, "1");
    wipe();
    shown.current = undefined;
    setSignedIn(true);
    tellOtherTabs("replaced");
  };

  const signInWith = async (request: () => Promise<unknown>) => {
    signingIn.current = true;
    try {
      // Best effort: when it fails, the new session replaces the old cookie anyway.
      await finishSignOut().catch(() => {});
      await request();
      forgetSignOut();
      setSignOutUnconfirmed(false);
      resume();
    } finally {
      signingIn.current = false;
    }
  };

  const role = user?.role;
  const value: Auth = {
    signedIn,
    user,
    loading: signedIn && me.isPending,
    failure: signedIn && !me.data ? me.error : null,
    expired,
    signOutUnconfirmed,
    signIn: (email, password) => signInWith(() => api.post("auth/sign-in/email", { email, password })),
    signInWith,
    resume,
    signOut: () => {
      void settle(startSignOut());
      reset();
      tellOtherTabs("ended");
    },
    signOutEverywhere: async () => {
      await api.post("auth/logout-all");
      reset();
      tellOtherTabs("ended");
    },
    switchAccount: async (userId) => {
      await api.post(`auth/switch-account?id=${userId}`);
      tellOtherTabs("replaced");
      await restart();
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
