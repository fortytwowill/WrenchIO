import { Alert, Button, Group, Modal, Stack } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import { useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

/**
 * A dialog that saves. `onSubmit` rejects to keep the dialog open with the
 * server's message. Use native `required` on inputs for required fields.
 */
export function FormModal({
  opened,
  onClose,
  title,
  onSubmit,
  submitLabel,
  silent,
  children,
}: {
  opened: boolean;
  onClose: () => void;
  title: string;
  onSubmit: () => Promise<unknown>;
  submitLabel?: string;
  /** `onSubmit` reports success itself. */
  silent?: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const phone = useMediaQuery("(max-width: 48em)");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    setBusy(true);
    setError(null);
    try {
      await onSubmit();
      if (!silent) notifications.show({ message: t("saved"), color: "green" });
      onClose();
    } catch (e) {
      setError((e instanceof Error && e.message) || t("state.error"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal opened={opened} onClose={onClose} title={title} size="lg" fullScreen={phone}>
      <form onSubmit={(e) => void submit(e)}>
        <Stack>
          {error && (
            <Alert color="red" role="alert">
              {error}
            </Alert>
          )}
          {children}
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              {t("actions.cancel")}
            </Button>
            <Button type="submit" loading={busy}>
              {submitLabel ?? t("actions.save")}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
