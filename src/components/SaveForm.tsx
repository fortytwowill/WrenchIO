import { Alert, Button, Group, Stack } from "@mantine/core";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useSubmit } from "./use-submit";

/** A form that saves in place. A rejected save keeps the form and shows the server's message. */
export function SaveForm({
  onSave,
  children,
  submitLabel,
}: {
  onSave: () => Promise<unknown>;
  children: ReactNode;
  submitLabel?: string;
}) {
  const { t } = useTranslation();
  const { busy, error, onSubmit } = useSubmit(onSave);
  return (
    <form onSubmit={onSubmit}>
      <Stack>
        {error && (
          <Alert color="red" role="alert">
            {error}
          </Alert>
        )}
        {children}
        <Group justify="flex-end">
          <Button type="submit" loading={busy}>
            {submitLabel ?? t("actions.save")}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
