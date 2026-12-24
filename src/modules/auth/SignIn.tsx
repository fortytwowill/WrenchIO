import { Alert, Anchor, Button, Divider, PasswordInput, Stack, TextInput } from "@mantine/core";
import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link, Navigate, useLocation, useSearchParams } from "react-router";
import { api, ApiError } from "../../api/client";
import { keptCount } from "../../api/offline";
import { useAuth } from "../../app/auth";
import { signOutPending } from "../../app/sign-out";
import { AuthCard } from "./AuthCard";
import { useProviders } from "./providers";
import { SsoButton } from "./SsoButton";

/** Only paths of this app, never another site. */
const safePath = (path: string | null | undefined) => (path && /^\/(?![/\\])/.test(path) ? path : "/");

export default function SignIn() {
  const { t } = useTranslation("auth");
  const { signedIn, signIn, signInWith, resume, expired, signOutUnconfirmed } = useAuth();
  const [params] = useSearchParams();
  const state = useLocation().state as { from?: string } | null;
  const from = safePath(state?.from ?? params.get("from"));
  const sso = params.get("sso");
  const providers = useProviders();
  const ldap = !!providers.data?.ldap;
  const provider = ldap ? null : (providers.data?.sso ?? null);
  const [login, setLogin] = useState(params.get("email") ?? "");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Back from the identity provider with the session cookie already set. With a sign-out still to finish
  // when the page opened, the cookie is the old one.
  const [leftOver] = useState(signOutPending);
  useEffect(() => {
    if (sso === "done" && !signedIn && !leftOver) resume();
  }, [sso, signedIn, leftOver, resume]);

  if (signedIn) return <Navigate to={from} replace />;

  const kept = keptCount();

  const fail = (e: unknown, fallback: string) => {
    setError(e instanceof ApiError && e.status === 429 ? t("tooMany") : fallback);
    setBusy(false);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (ldap) {
        await signInWith(() => api.post("auth/signin-ldap", { username: login.trim(), password }));
      } else await signIn(login.trim(), password);
    } catch (e) {
      fail(e, t(ldap ? "failedLdap" : "failed"));
    }
  };

  return (
    <AuthCard title={t("common:appName")}>
      <form onSubmit={(e) => void submit(e)}>
        <Stack>
          {expired && (
            <Alert color="yellow" role="status">
              {t("sessionExpired")}
            </Alert>
          )}
          {signOutUnconfirmed && (
            <Alert color="yellow" role="status">
              {t("signOutUnconfirmed")}
            </Alert>
          )}
          {kept > 0 && (
            <Alert color="blue" role="status">
              {t("unsentKept", { count: kept })}
            </Alert>
          )}
          {(error || sso === "error") && (
            <Alert color="red" role="alert">
              {error ?? t("ssoFailed")}
            </Alert>
          )}
          <TextInput
            label={t(ldap ? "userId" : "email")}
            type={ldap ? "text" : "email"}
            autoComplete="username"
            required
            value={login}
            onChange={(e) => setLogin(e.currentTarget.value)}
          />
          <PasswordInput
            label={t("password")}
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.currentTarget.value)}
          />
          <Button type="submit" loading={busy} fullWidth>
            {t("signIn")}
          </Button>
          {provider && (
            <>
              <Divider label={t("or")} />
              <SsoButton provider={provider} from={from} onError={(e) => fail(e, t("ssoFailed"))} />
            </>
          )}
          {!ldap && (
            <Anchor component={Link} to="/recover-password" ta="center">
              {t("forgot")}
            </Anchor>
          )}
          <Anchor component={Link} to="/sign-up" ta="center">
            {t("createAccount")}
          </Anchor>
        </Stack>
      </form>
    </AuthCard>
  );
}
