import { Alert, Button, Card, Container, PasswordInput, Stack, TextInput, Title, Group, Anchor } from "@mantine/core";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link, Navigate, useLocation, useSearchParams } from "react-router";
import { useAuth } from "../../app/auth";

export default function SignIn() {
  const { t } = useTranslation("auth");
  const { signedIn, signIn } = useAuth();
  const from = (useLocation().state as { from?: string } | null)?.from ?? "/";
  const [params] = useSearchParams();
  const [email, setEmail] = useState(params.get("email") ?? "");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (signedIn) return <Navigate to={from} replace />;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signIn(email.trim(), password);
    } catch {
      setError(t("failed"));
      setBusy(false);
    }
  };

  return (
    <Container size={420} py="xl">
      <Stack align="center">
        <Group gap="xs">
          <img src="/icon.svg" alt="" width={40} height={40} />
          <Title order={1}>{t("common:appName")}</Title>
        </Group>
        <Card w="100%" padding="lg">
          <form onSubmit={(e) => void submit(e)}>
            <Stack>
              {error && (
                <Alert color="red" role="alert">
                  {error}
                </Alert>
              )}
              <TextInput
                label={t("email")}
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.currentTarget.value)}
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
              <Anchor component={Link} to="/recover-password" ta="center">
                {t("forgot")}
              </Anchor>
              <Anchor component={Link} to="/sign-up" ta="center">
                {t("createAccount")}
              </Anchor>
            </Stack>
          </form>
        </Card>
      </Stack>
    </Container>
  );
}
