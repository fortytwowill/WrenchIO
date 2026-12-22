import { Button, Card, Group, Stack, Text } from "@mantine/core";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../app/auth";
import { useGet, useRemove } from "../../api/hooks";
import { ConfirmButton } from "../../components/ConfirmButton";
import { Empty, Failed, Loading } from "../../components/States";
import { PermissionEntity, type Role } from "../../models/owns/role";
import { RoleDialog } from "./RoleDialog";

export function Roles() {
  const { t } = useTranslation("people");
  const { canView } = useAuth();
  const roles = useGet<Role[]>("roles");
  const remove = useRemove("roles");
  const [open, setOpen] = useState<Role | "new" | null>(null);
  // The server gates role changes on access to the settings.
  const manage = canView(PermissionEntity.SETTINGS);

  if (roles.isError) return <Failed error={roles.error} onRetry={() => void roles.refetch()} />;
  if (!roles.data) return <Loading />;

  return (
    <Stack>
      {manage && (
        <Group justify="flex-end">
          <Button leftSection={<Plus aria-hidden size={16} />} onClick={() => setOpen("new")}>
            {t("newRole")}
          </Button>
        </Group>
      )}
      {roles.data.length === 0 && <Empty />}
      {roles.data.map((role) => {
        const custom = role.code === "USER_CREATED";
        return (
          <Card key={role.id} withBorder padding="sm">
            <Group justify="space-between" gap="xs">
              <Stack gap={2} style={{ minWidth: 0 }}>
                <Text fw={600} style={{ overflowWrap: "anywhere" }}>
                  {role.name}
                </Text>
                {role.description && <Text size="sm">{role.description}</Text>}
                <Text size="sm" c="dimmed">
                  {t("usersCount", { count: role.users })}
                </Text>
              </Stack>
              <Group gap="xs">
                <Button variant="default" onClick={() => setOpen(role)}>
                  {manage && custom ? t("common:actions.edit") : t("permissions")}
                </Button>
                {manage && custom && (
                  <ConfirmButton message={t("deleteRoleConfirm")} onConfirm={() => remove.mutateAsync(role.id)} />
                )}
              </Group>
            </Group>
          </Card>
        );
      })}
      {open && (
        <RoleDialog
          role={open === "new" ? null : open}
          editable={open === "new" || (manage && open.code === "USER_CREATED")}
          onClose={() => setOpen(null)}
        />
      )}
    </Stack>
  );
}
