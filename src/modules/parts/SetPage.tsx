import { Anchor, Button, Stack, Text } from "@mantine/core";
import { Pencil } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router";
import { useAuth } from "../../app/auth";
import { useGet, useRemove } from "../../api/hooks";
import { ConfirmButton } from "../../components/ConfirmButton";
import { Field } from "../../components/Field";
import { PageHeader } from "../../components/PageHeader";
import { Failed, Loading } from "../../components/States";
import { PermissionEntity } from "../../models/owns/role";
import SetForm from "./SetForm";
import { type SetRow } from "./types";
import { formatMoney } from "../../lib/format";

export default function SetPage() {
  const { t } = useTranslation("parts");
  const { t: tc } = useTranslation("common");
  const { id } = useParams();
  const setId = Number(id);
  const navigate = useNavigate();
  const { canEdit, canDelete } = useAuth();
  const [editing, setEditing] = useState(false);

  const set = useGet<SetRow>(`multi-parts/${setId}`);
  const remove = useRemove("multi-parts");

  if (set.isError && !set.data) return <Failed error={set.error} onRetry={() => void set.refetch()} />;
  if (!set.data) return <Loading />;
  const s = set.data;
  const record = { createdBy: s.createdBy };

  return (
    <Stack>
      <PageHeader
        title={s.name}
        back="/part-sets"
        actions={
          <>
            {canEdit(PermissionEntity.PARTS_AND_MULTIPARTS, record) && (
              <Button leftSection={<Pencil aria-hidden size={16} />} onClick={() => setEditing(true)}>
                {tc("actions.edit")}
              </Button>
            )}
            {canDelete(PermissionEntity.PARTS_AND_MULTIPARTS, record) && (
              <ConfirmButton onConfirm={() => remove.mutateAsync(s.id).then(() => navigate("/part-sets"))} />
            )}
          </>
        }
      />
      <Field label={t("totalCost")}>{formatMoney(s.parts.reduce((sum, p) => sum + p.cost, 0))}</Field>
      <Stack gap={4}>
        <Text fw={600}>{t("setParts")}</Text>
        {s.parts.length ? (
          s.parts.map((p) => (
            <Anchor key={p.id} component={Link} to={`/parts/${p.id}`}>
              {p.name}
            </Anchor>
          ))
        ) : (
          <Text c="dimmed">{t("noSets")}</Text>
        )}
      </Stack>
      {editing && <SetForm set={s} onClose={() => setEditing(false)} />}
    </Stack>
  );
}
