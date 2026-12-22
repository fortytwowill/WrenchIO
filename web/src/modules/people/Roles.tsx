import { Badge, Card, Group, Stack, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { useGet } from "../../api/hooks";
import { Empty, Failed, Loading } from "../../components/States";
import type { Role } from "../../models/owns/role";

/** Read-only: roles and their permissions are managed elsewhere. */
export function Roles() {
  const { t } = useTranslation("people");
  const roles = useGet<Role[]>("roles");

  if (roles.isError) return <Failed error={roles.error} onRetry={() => void roles.refetch()} />;
  if (!roles.data) return <Loading />;
  if (roles.data.length === 0) return <Empty />;

  return (
    <Stack>
      <Text size="sm" c="dimmed">
        {t("roleOwnedHint")}
      </Text>
      {roles.data.map((role) => (
        <Card key={role.id} withBorder padding="sm">
          <Group justify="space-between" wrap="nowrap" align="flex-start">
            <Stack gap={2} style={{ minWidth: 0 }}>
              <Text fw={600} style={{ overflowWrap: "anywhere" }}>
                {role.name}
              </Text>
              {role.description && <Text size="sm">{role.description}</Text>}
              <Text size="sm" c="dimmed">
                {t("usersCount", { count: role.users })}
              </Text>
            </Stack>
            <Badge variant="light" color={role.paid ? "blue" : "gray"}>
              {role.paid ? t("paid") : t("free")}
            </Badge>
          </Group>
        </Card>
      ))}
    </Stack>
  );
}
