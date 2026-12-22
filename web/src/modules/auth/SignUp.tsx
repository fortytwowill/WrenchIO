import { Alert, Button, Card, Container, PasswordInput, SimpleGrid, Stack, TextInput, Title, Anchor } from "@mantine/core";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link, Navigate, useSearchParams } from "react-router";
import { api, ApiError } from "../../api/client";
import { useAuth } from "../../app/auth";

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
      await api.post("auth/signup", {
        ...values,
        ...(role ? { role: { id: role }, invitationToken } : {}),
        employeesCount: 0,
        language: i18n.language.toUpperCase(),
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      // With email turned on, the account stays disabled until the link in the message is opened.
      await signIn(values.email.trim(), values.password).catch(() => setActivate(true));
      setBusy(false);
    } catch (e) {
      const badLink = role && e instanceof ApiError && e.status === 406;
      setError(badLink ? t("inviteInvalid") : (e instanceof Error && e.message) || t("signUpFailed"));
      setBusy(false);
    }
  };

  return (
    <Container size={480} py="xl">
      <Stack>
        <Title order={1} ta="center">
          {t("createAccount")}
        </Title>
        <Card padding="lg">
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
              <PasswordInput autoComplete="new-password" description={t("passwordRule")} minLength={8} {...field("password")} />
              <Button type="submit" loading={busy}>
                {t("createAccount")}
              </Button>
              <Anchor component={Link} to="/sign-in" ta="center">
                {t("signIn")}
              </Anchor>
            </Stack>
          </form>
        </Card>
      </Stack>
    </Container>
  );
}
