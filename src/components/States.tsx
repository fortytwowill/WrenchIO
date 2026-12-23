import { Alert, Button, Center, Skeleton, Stack, Text } from "@mantine/core";
import { Inbox, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { failureText } from "../api/client";

export function Loading({ rows = 4 }: { rows?: number }) {
  const { t } = useTranslation();
  return (
    <Stack gap="xs" role="status" aria-label={t("state.loading")}>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} height={56} radius="md" />
      ))}
    </Stack>
  );
}

export function Empty({ message, action }: { message?: string; action?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <Center py="xl">
      <Stack align="center" gap="xs">
        <Inbox aria-hidden size={32} />
        <Text c="dimmed">{message ?? t("state.empty")}</Text>
        {action}
      </Stack>
    </Center>
  );
}

export function Failed({ error, onRetry }: { error?: unknown; onRetry?: () => void }) {
  const { t } = useTranslation();
  return (
    <Alert color="red" icon={<TriangleAlert aria-hidden />} title={t("state.error")}>
      <Stack gap="xs" align="flex-start">
        {error != null && <Text size="sm">{failureText(error)}</Text>}
        {onRetry && (
          <Button variant="light" color="red" onClick={onRetry}>
            {t("actions.retry")}
          </Button>
        )}
      </Stack>
    </Alert>
  );
}
