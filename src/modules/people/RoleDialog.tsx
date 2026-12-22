import { Checkbox, Modal, Table, Text, TextInput } from "@mantine/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../app/auth";
import { useSave } from "../../api/hooks";
import { FormModal } from "../../components/FormModal";
import { PermissionEntity, type PermissionRoot, type Role } from "../../models/owns/role";

const KINDS: PermissionRoot[] = [
  "viewPermissions",
  "viewOtherPermissions",
  "createPermissions",
  "editOtherPermissions",
  "deleteOtherPermissions",
];
type Grants = Record<PermissionRoot, string[]>;

export function RoleDialog({ role, editable, onClose }: { role: Role | null; editable: boolean; onClose: () => void }) {
  const { t } = useTranslation("people");
  const save = useSave<Record<string, unknown>>("roles");
  const [name, setName] = useState(role?.name ?? "");
  const [description, setDescription] = useState(role?.description ?? "");
  const [grants, setGrants] = useState<Grants>(
    () => Object.fromEntries(KINDS.map((k) => [k, [...(role?.[k] ?? [])]])) as Grants,
  );
  const title = role ? role.name : t("newRole");
  const matrix = <Matrix grants={grants} editable={editable} onChange={setGrants} />;

  if (!editable)
    return (
      <Modal opened onClose={onClose} title={title} size="lg">
        {matrix}
      </Modal>
    );

  return (
    <FormModal
      opened
      onClose={onClose}
      title={title}
      onSubmit={() =>
        save.mutateAsync({
          id: role?.id,
          values: {
            name: name.trim(),
            description: description.trim(),
            externalId: role?.externalId,
            ...grants,
            ...(role ? {} : { roleType: "ROLE_CLIENT" }),
          },
        })
      }
    >
      <TextInput label={t("name")} required value={name} onChange={(e) => setName(e.currentTarget.value)} />
      <TextInput label={t("description")} value={description} onChange={(e) => setDescription(e.currentTarget.value)} />
      {matrix}
    </FormModal>
  );
}

function Matrix({ grants, editable, onChange }: { grants: Grants; editable: boolean; onChange: (next: Grants) => void }) {
  const { t } = useTranslation("people");
  const { user } = useAuth();
  return (
    <>
      <Text size="sm">{t("viewOtherHint")}</Text>
      <Table.ScrollContainer minWidth={520}>
        <Table>
          <Table.Thead>
            <Table.Tr>
              <Table.Th />
              {KINDS.map((kind) => (
                <Table.Th key={kind} ta="center">
                  {t(`kinds.${kind}`)}
                </Table.Th>
              ))}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {Object.values(PermissionEntity).map((entity) => (
              <Table.Tr key={entity}>
                <Table.Th scope="row">{t(`entities.${entity}`)}</Table.Th>
                {KINDS.map((kind) => {
                  const checked = grants[kind].includes(entity);
                  // Nobody can grant what they do not have themselves.
                  const mayGrant = !!user?.role[kind].includes(entity);
                  return (
                    <Table.Td key={kind}>
                      <Checkbox
                        size="md"
                        aria-label={`${t(`entities.${entity}`)} – ${t(`kinds.${kind}`)}`}
                        styles={{ body: { justifyContent: "center" } }}
                        checked={checked}
                        disabled={!editable || (!checked && !mayGrant)}
                        onChange={(e) =>
                          onChange({
                            ...grants,
                            [kind]: e.currentTarget.checked ? [...grants[kind], entity] : grants[kind].filter((x) => x !== entity),
                          })
                        }
                      />
                    </Table.Td>
                  );
                })}
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
    </>
  );
}
