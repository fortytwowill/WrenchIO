import { Button, Group, Modal, Stack, Text, type ButtonProps } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

/** A destructive action that asks first. Defaults to "Delete". */
export function ConfirmButton({
  onConfirm,
  message,
  children,
  ...props
}: ButtonProps & { onConfirm: () => Promise<unknown>; message?: string; children?: ReactNode }) {
  const { t } = useTranslation();
  const [opened, { open, close }] = useDisclosure(false);
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setBusy(true);
    try {
      await onConfirm();
      close();
    } catch (e) {
      notifications.show({ color: "red", autoClose: false, message: (e instanceof Error && e.message) || t("state.error") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button color="red" variant="light" {...props} onClick={open}>
        {children ?? t("actions.delete")}
      </Button>
      <Modal opened={opened} onClose={close} title={t("actions.confirm")} variant="sheet">
        <Stack>
          <Text>{message ?? t("confirmDelete")}</Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={close}>
              {t("actions.cancel")}
            </Button>
            <Button color="red" loading={busy} onClick={() => void run()}>
              {children ?? t("actions.delete")}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}
