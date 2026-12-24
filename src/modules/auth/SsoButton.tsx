import { Button } from "@mantine/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../api/client";
import { finishSignOut } from "../../app/sign-out";
import type { Providers } from "./providers";

const PROVIDER_NAMES: Record<string, string> = { google: "Google", microsoft: "Microsoft" };

/** Leaves for the identity provider and comes back to the sign-in page, then `from`. */
export function SsoButton({
  provider,
  from,
  onError,
}: {
  provider: NonNullable<Providers["sso"]>;
  from: string;
  onError: (error: unknown) => void;
}) {
  const { t } = useTranslation("auth");
  const [busy, setBusy] = useState(false);

  const start = async () => {
    setBusy(true);
    try {
      // Coming back from the provider opens the app only when no earlier sign-out is left to finish.
      await finishSignOut();
      const back = `${window.location.origin}/sign-in`;
      const { url } = await api.post<{ url: string }>("auth/sign-in/social", {
        provider,
        callbackURL: `${back}?sso=done&from=${encodeURIComponent(from)}`,
        errorCallbackURL: `${back}?sso=error`,
      });
      window.location.assign(url);
    } catch (e) {
      setBusy(false);
      onError(e);
    }
  };

  return (
    <Button variant="default" fullWidth loading={busy} onClick={() => void start()}>
      {t("continueWith", { provider: PROVIDER_NAMES[provider] ?? provider })}
    </Button>
  );
}
