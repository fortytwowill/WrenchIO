import { Alert, Anchor, Button, PasswordInput, SimpleGrid, Stack, Text, TextInput } from "@mantine/core";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link, Navigate, useSearchParams } from "react-router";
import { api, ApiError, failureText } from "../../api/client";
import { useAuth } from "../../app/auth";
import { AuthCard } from "./AuthCard";
import { usePasswordMin } from "./password-rule";
import { useProviders } from "./providers";
import { SsoButton } from "./SsoButton";
import { languageCode } from "../../i18n/language";

const EMPTY = { firstName: "", lastName: "", email: "", phone: "", companyName: "", password: "" };

export default function SignUp() {
  const { t, i18n } = useTranslation("auth");
  const { signedIn, signIn } = useAuth();
  const [params] = useSearchParams();
  // An invitation link carries the role to join; an invited person does not create a company.
  const role = Number(params.get("role")) || null;
  const invitationToken = params.get("token");
  const [values, setValues] = useState(() => ({ ...EMPTY, email: params.get("email") ?? "" }));
  const [activate, setActivate] = useState(false);
  const passwordMin = usePasswordMin();
  const providers = useProviders();
  // Beside single sign-on a password sign-up only joins a company, through an invitation.
  const sso = role ? null : (providers.data?.sso ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (signedIn) return <Navigate to="/" replace />;

  const field = (name: keyof typeof EMPTY) => ({
    value: values[name],
    onChange: (e: { currentTarget: { value: string } }) => {
      const value = e.currentTarget.value;
      setValues((v) => ({ ...v, [name]: value }));
    },
    label: t(name),
    required: true,
  });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { user } = await api.post<{ user: object | null }>("auth/signup", {
        ...values,
        ...(role ? { role: { id: role }, invitationToken } : {}),
        language: languageCode(i18n.language),
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      // With email turned on, a new account waits for the link in the message; an address that had one got a notice.
      if (user) await signIn(values.email.trim(), values.password);
      else setActivate(true);
      setBusy(false);
    } catch (e) {
      const badLink = role && e instanceof ApiError && e.status === 406;
      setError(badLink ? t("inviteInvalid") : failureText(e));
      setBusy(false);
    }
  };

  if (sso) {
    return (
      <AuthCard title={t("createAccount")} size={480}>
        <Stack>
          {error && (
            <Alert color="red" role="alert">
              {error}
            </Alert>
          )}
          <Text ta="center">{t("ssoSignUp")}</Text>
          <SsoButton provider={sso} from="/" onError={() => setError(t("signUpFailed"))} />
          <Anchor component={Link} to="/sign-in" ta="center">
            {t("signIn")}
          </Anchor>
        </Stack>
      </AuthCard>
    );
  }

  return (
    <AuthCard title={t("createAccount")} size={480}>
      <form onSubmit={(e) => void submit(e)}>
        <Stack>
          {activate && (
            <Alert color="green" role="alert">
              {t("checkEmail")}
            </Alert>
          )}
          {error && (
            <Alert color="red" role="alert">
              {error}
            </Alert>
          )}
          <SimpleGrid cols={{ base: 1, xs: 2 }}>
            <TextInput autoComplete="given-name" {...field("firstName")} />
            <TextInput autoComplete="family-name" {...field("lastName")} />
          </SimpleGrid>
          {!role && <TextInput autoComplete="organization" {...field("companyName")} />}
          <TextInput type="tel" autoComplete="tel" {...field("phone")} />
          <TextInput type="email" autoComplete="email" {...field("email")} />
          <PasswordInput autoComplete="new-password" description={t("passwordRule", { min: passwordMin })} minLength={passwordMin} {...field("password")} />
          <Button type="submit" loading={busy}>
            {t("createAccount")}
          </Button>
          <Anchor component={Link} to="/sign-in" ta="center">
            {t("signIn")}
          </Anchor>
        </Stack>
      </form>
    </AuthCard>
  );
}
