import { notifications } from "@mantine/notifications";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { failureText } from "../api/client";

/** Runs a form's save. A rejected save keeps the form open and gives the reason in `error`. */
export function useSubmit(save: () => Promise<unknown>, { silent, onDone }: { silent?: boolean; onDone?: () => void } = {}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      await save();
      if (!silent) notifications.show({ message: t("saved"), color: "green" });
      onDone?.();
    } catch (e) {
      setError(failureText(e));
    } finally {
      setBusy(false);
    }
  };
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    // A dialog's form can sit inside another form in the React tree.
    event.stopPropagation();
    void run();
  };
  return { busy, error, onSubmit };
}
