import { Alert, Button, Card, Container, PasswordInput, SimpleGrid, Stack, TextInput, Title, Anchor } from "@mantine/core";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link, Navigate } from "react-router";
import { api } from "../../api/client";
import { useAuth } from "../../app/auth";

const EMPTY = { firstName: "", lastName: "", email: "", phone: "", companyName: "", password: "" };

export default function SignUp() {
  const { t, i18n } = useTranslation("auth");
  const { signedIn, signIn } = useAuth();
  const [values, setValues] = useState(EMPTY);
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
        employeesCount: 0,
        language: i18n.language.toUpperCase(),
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      await signIn(values.email.trim(), values.password);
    } catch (e) {
      setError((e instanceof Error && e.message) || t("signUpFailed"));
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
              {error && (
                <Alert color="red" role="alert">
                  {error}
                </Alert>
              )}
              <SimpleGrid cols={{ base: 1, xs: 2 }}>
                <TextInput autoComplete="given-name" {...field("firstName")} />
                <TextInput autoComplete="family-name" {...field("lastName")} />
              </SimpleGrid>
              <TextInput autoComplete="organization" {...field("companyName")} />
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
