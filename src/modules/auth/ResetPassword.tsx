import { Alert, Anchor, Button, PasswordInput, Stack } from "@mantine/core";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import { api } from "../../api/client";
import { AuthCard } from "./AuthCard";
import { usePasswordMin } from "./password-rule";

/** Where the emailed link lands: /reset-password?token=… (or ?error=INVALID_TOKEN). */
export default function ResetPassword() {
  const { t } = useTranslation("auth");
  const [params] = useSearchParams();
  const token = params.get("token");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const passwordMin = usePasswordMin();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (password !== confirm) return setError(t("mismatch"));
    setBusy(true);
    setError(null);
    try {
      await api.post("auth/reset-password", { newPassword: password, token });
      setDone(true);
    } catch (e) {
      setError((e instanceof Error && e.message) || t("common:state.error"));
    }
    setBusy(false);
  };

  return (
    <AuthCard title={t("resetTitle")}>
      <form onSubmit={(e) => void submit(e)}>
        <Stack>
          {!token && (
            <Alert color="red" role="alert">
              {t("linkInvalid")}
            </Alert>
          )}
          {done && (
            <Alert color="green" role="alert">
              {t("resetDone")}
            </Alert>
          )}
          {error && (
            <Alert color="red" role="alert">
              {error}
            </Alert>
          )}
          {token && !done && (
            <>
              <PasswordInput
                label={t("newPassword")}
                description={t("passwordRule", { min: passwordMin })}
                autoComplete="new-password"
                minLength={passwordMin}
                required
                value={password}
                onChange={(e) => setPassword(e.currentTarget.value)}
              />
              <PasswordInput
                label={t("confirmPassword")}
                autoComplete="new-password"
                required
                value={confirm}
                onChange={(e) => setConfirm(e.currentTarget.value)}
              />
              <Button type="submit" loading={busy}>
                {t("resetSubmit")}
              </Button>
            </>
          )}
          {!token && (
            <Anchor component={Link} to="/recover-password" ta="center">
              {t("resetSend")}
            </Anchor>
          )}
          <Anchor component={Link} to="/sign-in" ta="center">
            {t("signIn")}
          </Anchor>
        </Stack>
      </form>
    </AuthCard>
  );
}
