// Create or edit a part set (a named group of parts).
import { TextInput } from "@mantine/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSave } from "../../api/hooks";
import { EntityMultiSelect } from "../../components/EntitySelect";
import { FormModal } from "../../components/FormModal";
import { setBody, type SetBody } from "./body";
import type { SetRow } from "./types";

export default function SetForm({
  set,
  onClose,
  onSaved,
}: {
  set?: SetRow;
  onClose: () => void;
  onSaved?: (saved: SetRow) => void;
}) {
  const { t } = useTranslation("parts");
  const [name, setName] = useState(set?.name ?? "");
  const [parts, setParts] = useState<number[]>(() => set?.parts.map((p) => p.id) ?? []);
  const save = useSave<SetBody, SetRow>("multi-parts");

  return (
    <FormModal
      opened
      onClose={onClose}
      title={set ? t("editSetTitle") : t("addSetTitle")}
      onSubmit={async () => {
        const saved = await save.mutateAsync({ id: set?.id, values: setBody(name, parts) });
        onSaved?.(saved);
      }}
    >
      <TextInput label={t("setName")} required value={name} onChange={(e) => setName(e.currentTarget.value)} />
      <EntityMultiSelect kind="part" label={t("setParts")} value={parts} onChange={setParts} />
    </FormModal>
  );
}
