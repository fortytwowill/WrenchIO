import { Button, CopyButton, Modal, Stack, Text, TextInput } from "@mantine/core";
import { useTranslation } from "react-i18next";

/** Shows a value that cannot be read again. */
export function SecretModal({ title, help, value, onClose }: { title: string; help: string; value: string | null; onClose: () => void }) {
  const { t } = useTranslation("settings");
  return (
    <Modal opened={value !== null} onClose={onClose} title={title} closeOnClickOutside={false}>
      <Stack>
        <Text size="sm">{help}</Text>
        <TextInput aria-label={title} value={value ?? ""} readOnly onFocus={(e) => e.currentTarget.select()} />
        {/* Browsers only allow copying from HTTPS or localhost. */}
        {window.isSecureContext && value && (
          <CopyButton value={value}>
            {({ copied, copy }) => (
              <Button variant="default" onClick={copy}>
                {t(copied ? "copied" : "copy")}
              </Button>
            )}
          </CopyButton>
        )}
      </Stack>
    </Modal>
  );
}
