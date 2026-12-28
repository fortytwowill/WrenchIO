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
  const { busy: b, error: e, onSubmit: os } = useSubmit(onSave, { silent: true, onDone: flash });
  return (
    <form onSubmit={os}>
      <Stack>
        {e && (
          <Alert color="red" role="alert">
            {e}
          </Alert>
        )}
        {children}
        <Group justify="flex-end">
          <Button type="submit" loading={b} leftSection={saved ? <Check aria-hidden size={16} /> : <Save aria-hidden size={16} />}>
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
