import { useState } from "react";
import { Button, Group, Modal, Stack, Text } from "@mantine/core";

interface Confirmation {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
}

export function useConfirmDialog() {
  const [opened, setOpened] = useState(false);
  // Kept after closing: the dialog animates out with its text still in it.
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);

  return {
    ask: (next: Confirmation) => {
      setConfirmation(next);
      setOpened(true);
    },
    dialog: (
      <Modal opened={opened} onClose={() => setOpened(false)} title={confirmation?.title} variant="sheet">
        <Stack gap="md">
          <Text>{confirmation?.message}</Text>
          <Group justify="flex-end" gap="sm">
            <Button variant="default" onClick={() => setOpened(false)}>
              {confirmation?.cancelLabel}
            </Button>
            <Button
              color="red"
              onClick={() => {
                confirmation?.onConfirm();
                setOpened(false);
              }}
            >
              {confirmation?.confirmLabel}
            </Button>
          </Group>
        </Stack>
      </Modal>
    ),
  };
}
