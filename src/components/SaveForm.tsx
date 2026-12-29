import { Alert, Button, Group, Stack, VisuallyHidden } from "@mantine/core";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Check, Save } from "lucide-react";
import { useSubmit } from "./use-submit";
import { useSavedFlash } from "./use-saved-flash";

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
  const [saved, flash] = useSavedFlash();
  const { busy, error, onSubmit } = useSubmit(onSave, { silent: true, onDone: flash });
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
          <Button type="submit" loading={busy} leftSection={saved ? <Check aria-hidden size={16} /> : <Save aria-hidden size={16} />}>
            {saved ? t("saved") : (submitLabel ?? t("actions.save"))}
          </Button>
          <VisuallyHidden role="status">
            {saved ? t("saved") : ""}
          </VisuallyHidden>
        </Group>
      </Stack>
    </form>
  );
}
