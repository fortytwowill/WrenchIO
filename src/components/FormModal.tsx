import { Alert, Button, Group, Modal, Stack } from "@mantine/core";
import { usePhone } from "../lib/use-phone";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useSubmit } from "./use-submit";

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
  const phone = usePhone();
  const { busy, error, onSubmit: submit } = useSubmit(onSubmit, { silent, onDone: onClose });

  return (
    <Modal opened={opened} onClose={onClose} title={title} size="lg" fullScreen={phone}>
      <form onSubmit={submit}>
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
