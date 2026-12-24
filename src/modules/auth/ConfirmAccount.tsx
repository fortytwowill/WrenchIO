import { Alert, Anchor, Button, Stack, Text } from "@mantine/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useSearchParams } from "react-router";
import { api } from "../../api/client";
import { AuthCard } from "./AuthCard";

/**
 * Where the links in account e-mails land: /confirm-account?action=activate|delete&token=…
 * Nothing happens until the button is pressed, because mail scanners open links too.
 */
export default function ConfirmAccount() {
  const { t } = useTranslation("auth");
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get("token");
  const action = params.get("action");
  const deleting = action === "delete";
  const valid = !!token && (deleting || action === "activate");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      if (deleting) {
        await api.post("auth/delete-account-confirm", { token });
        void navigate("/account/deleted", { replace: true });
      } else {
        const { email } = await api.post<{ email: string }>("auth/activate-account", { token });
        void navigate(`/sign-in?email=${encodeURIComponent(email)}`, { replace: true });
      }
    } catch (e) {
      setError((e instanceof Error && e.message) || t("common:state.error"));
      setBusy(false);
    }
  };

  return (
    <AuthCard title={t(deleting ? "deleteTitle" : "activateTitle")}>
      <Stack>
        {(error || !valid) && (
          <Alert color="red" role="alert">
            {error ?? t("linkInvalid")}
          </Alert>
        )}
        {valid && (
          <>
            <Text ta="center">{t(deleting ? "deleteText" : "activateText")}</Text>
            <Button color={deleting ? "red" : undefined} loading={busy} onClick={() => void confirm()}>
              {t(deleting ? "deleteConfirm" : "activateConfirm")}
            </Button>
          </>
        )}
        <Anchor component={Link} to="/sign-in" ta="center">
          {t("signIn")}
        </Anchor>
      </Stack>
    </AuthCard>
  );
}
