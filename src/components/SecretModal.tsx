import { Button, CopyButton, Modal, Stack, Text, TextInput } from "@mantine/core";
import { useTranslation } from "react-i18next";

/** Shows values that cannot be read again. Closed while `values` is empty. */
export function SecretModal({
  title,
  help,
  values,
  onClose,
}: {
  title: string;
  help: string;
  values: { label?: string; value: string }[];
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Modal opened={values.length > 0} onClose={onClose} title={title} closeOnClickOutside={false}>
      <Stack>
        <Text size="sm">{help}</Text>
        {values.map(({ label, value }) => (
          <Stack key={value} gap={4}>
            <TextInput label={label} aria-label={label ?? title} value={value} readOnly onFocus={(e) => e.currentTarget.select()} />
            {/* Browsers only allow copying from HTTPS or localhost. */}
            {window.isSecureContext && (
              <CopyButton value={value}>
                {({ copied, copy }) => (
                  <Button variant="default" onClick={copy}>
                    {t(copied ? "actions.copied" : "actions.copy")}
                  </Button>
                )}
              </CopyButton>
            )}
          </Stack>
        ))}
      </Stack>
    </Modal>
  );
}
