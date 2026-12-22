import { Alert, Anchor, Button, Divider, PasswordInput, Stack, TextInput } from "@mantine/core";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link, Navigate, useLocation, useSearchParams } from "react-router";
import { api, ApiError } from "../../api/client";
import { useAuth } from "../../app/auth";
import { AuthCard } from "./AuthCard";

type Providers = { sso: "google" | "microsoft" | null; ldap: boolean };
const PROVIDER_NAMES = { google: "Google", microsoft: "Microsoft" };

/** Only paths of this app, never another site. */
const safePath = (path: string | null | undefined) => (path && /^\/(?![/\\])/.test(path) ? path : "/");

export default function SignIn() {
  const { t } = useTranslation("auth");
  const { signedIn, signIn, resume } = useAuth();
  const [params] = useSearchParams();
  const state = useLocation().state as { from?: string } | null;
  const from = safePath(state?.from ?? params.get("from"));
  const sso = params.get("sso");
  const providers = useQuery({
    queryKey: ["auth", "providers"],
    queryFn: () => api.get<Providers>("auth/providers"),
  });
  const ldap = !!providers.data?.ldap;
  const provider = ldap ? null : (providers.data?.sso ?? null);
  const [login, setLogin] = useState(params.get("email") ?? "");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Back from the identity provider with the session cookie already set.
  useEffect(() => {
    if (sso === "done" && !signedIn) resume();
  }, [sso, signedIn, resume]);

  if (signedIn) return <Navigate to={from} replace />;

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
        await api.post("auth/signin-ldap", { username: login.trim(), password });
        resume();
      } else await signIn(login.trim(), password);
    } catch (e) {
      fail(e, t(ldap ? "failedLdap" : "failed"));
    }
  };

  const startSso = async () => {
    setBusy(true);
    setError(null);
    try {
      const back = `${window.location.origin}/sign-in`;
      const { url } = await api.post<{ url: string }>("auth/sign-in/social", {
        provider,
        callbackURL: `${back}?sso=done&from=${encodeURIComponent(from)}`,
        errorCallbackURL: `${back}?sso=error`,
      });
      window.location.assign(url);
    } catch (e) {
      fail(e, t("ssoFailed"));
    }
  };

  return (
    <AuthCard title={t("common:appName")}>
      <form onSubmit={(e) => void submit(e)}>
        <Stack>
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
              <Button variant="default" fullWidth disabled={busy} onClick={() => void startSso()}>
                {t("continueWith", { provider: PROVIDER_NAMES[provider] })}
              </Button>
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
