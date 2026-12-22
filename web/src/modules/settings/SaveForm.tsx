import { Alert, Button, Group, Stack } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

/** A settings form that saves in place. A rejected save keeps the form and shows the server's message. */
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSave();
      notifications.show({ message: t("saved"), color: "green" });
    } catch (e) {
      setError((e instanceof Error && e.message) || t("state.error"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)}>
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
