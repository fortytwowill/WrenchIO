import { Button, Group, Stack, Text, TextInput, Textarea } from "@mantine/core";
import { UsersRound } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../app/auth";
import { useRemove, useSave, textFilter } from "../../api/hooks";
import { ConfirmButton } from "../../components/ConfirmButton";
import { DataList, SearchBox, useListParams, useListSearch, type Column } from "../../components/DataList";
import { EntityMultiSelect } from "../../components/EntitySelect";
import { refs } from "../../lib/refs";
import { FormModal } from "../../components/FormModal";
import { PermissionEntity } from "../../app/permissions";

type TeamRow = {
  id: number;
  name: string;
  description?: string | null;
  users: { id: number }[];
  /** Optional: the permission check reads it when the API sends it. */
  createdBy?: number | null;
};

type TeamValues = { name: string; description: string; users: { id: number }[] };

export function Teams() {
  const { t } = useTranslation("people");
  const { canCreate, canEdit, canDelete } = useAuth();
  const params = useListParams({ sort: "name", dir: "ASC" });
  const query = useListSearch<TeamRow>("teams", params, textFilter(params.q, ["name"]));
  const remove = useRemove("teams");
  const [editing, setEditing] = useState<TeamRow | "new" | null>(null);
  const perm = PermissionEntity.PEOPLE_AND_TEAMS;

  const columns: Column<TeamRow>[] = [
    { key: "name", label: t("name"), sort: "name", render: (team) => team.name },
    { key: "description", label: t("description"), render: (team) => team.description || "—" },
    { key: "members", label: t("members"), render: (team) => t("membersCount", { count: team.users.length }) },
    {
      key: "actions",
      label: "",
      // Stops the row click, so a delete never also opens the editor.
      render: (team) =>
        canDelete(perm, team) && (
          <Group onClick={(e) => e.stopPropagation()} justify="flex-end">
            <ConfirmButton size="compact-sm" onConfirm={() => remove.mutateAsync(team.id)}>
              {t("common:actions.delete")}
            </ConfirmButton>
          </Group>
        ),
    },
  ];

  return (
    <Stack>
      <Group justify="space-between" wrap="wrap" gap="xs">
        <SearchBox params={params} />
        {canCreate(perm) && (
          <Button leftSection={<UsersRound aria-hidden size={16} />} onClick={() => setEditing("new")}>
            {t("newTeam")}
          </Button>
        )}
      </Group>

      <DataList
        columns={columns}
        query={query}
        params={params}
        onOpen={(team) => canEdit(perm, team) && setEditing(team)}
        empty={<Text c="dimmed" ta="center">{t("noTeams")}</Text>}
      />

      {editing && (
        <TeamForm
          key={editing === "new" ? "new" : editing.id}
          team={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </Stack>
  );
}

function TeamForm({ team, onClose }: { team: TeamRow | null; onClose: () => void }) {
  const { t } = useTranslation("people");
  const save = useSave<TeamValues>("teams");
  const [name, setName] = useState(team?.name ?? "");
  const [description, setDescription] = useState(team?.description ?? "");
  const [members, setMembers] = useState<number[]>(team?.users.map((u) => u.id) ?? []);

  return (
    <FormModal
      opened
      onClose={onClose}
      title={team ? t("editTeam") : t("newTeam")}
      onSubmit={() =>
        save.mutateAsync({
          id: team?.id,
          values: { name, description, users: refs(members) },
        })
      }
    >
      <TextInput label={t("name")} required value={name} onChange={(e) => setName(e.currentTarget.value)} />
      <Textarea
        label={t("description")}
        autosize
        minRows={2}
        value={description}
        onChange={(e) => setDescription(e.currentTarget.value)}
      />
      <EntityMultiSelect kind="user" label={t("members")} value={members} onChange={setMembers} />
    </FormModal>
  );
}
