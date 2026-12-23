import { Button, Center, Group, Stack, Text, Title } from "@mantine/core";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

/** A whole-page state under the mark. The actions are the children. */
export function StateScreen({ title, message, children }: { title: string; message?: string; children?: ReactNode }) {
  return (
    <Center mih="70dvh" p="md">
      <Stack align="center" gap="sm" maw={420}>
        <img src="/icon.svg" alt="" width={64} height={64} />
        <Title order={1} size="h3" ta="center">
          {title}
        </Title>
        {message && (
          <Text c="dimmed" ta="center">
            {message}
          </Text>
        )}
        {children && (
          <Group justify="center" mt="xs">
            {children}
          </Group>
        )}
      </Stack>
    </Center>
  );
}

/** The boot splash of index.html, kept up while the app checks the session. Styled by public/boot.css. */
export function Splash() {
  const { t } = useTranslation();
  return (
    <div className="boot" role="status" aria-label={t("state.loading")}>
      <img src="/icon.svg" alt="" width={72} height={72} />
    </div>
  );
}

/** The page a role may not open. */
export function Forbidden() {
  const { t } = useTranslation();
  return (
    <StateScreen title={t("noAccess")} message={t("notAllowed")}>
      <Button component={Link} to="/">
        {t("actions.home")}
      </Button>
    </StateScreen>
  );
}
