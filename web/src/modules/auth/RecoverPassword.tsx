import { Alert, Anchor, Button, Card, Container, Stack, TextInput, Title } from "@mantine/core";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { api } from "../../api/client";

export default function RecoverPassword() {
  const { t } = useTranslation("auth");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setResult(null);
    try {
      // In the body, so the address does not end up in server logs.
      const form = new FormData();
      form.set("email", email.trim());
      await api.post("auth/resetpwd", form);
      setResult({ ok: true, text: t("resetSent") });
    } catch (e) {
      // For example: the server has no mail settings.
      setResult({ ok: false, text: (e instanceof Error && e.message) || t("common:state.error") });
    }
    setBusy(false);
  };

  return (
    <Container size={420} py="xl">
      <Stack>
        <Title order={1} ta="center">
          {t("resetTitle")}
        </Title>
        <Card padding="lg">
          <form onSubmit={(e) => void submit(e)}>
            <Stack>
              {result && (
                <Alert color={result.ok ? "green" : "red"} role="alert">
                  {result.text}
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
              <Button type="submit" loading={busy}>
                {t("resetSend")}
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
