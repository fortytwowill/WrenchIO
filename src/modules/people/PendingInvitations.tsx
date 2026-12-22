import { Button, Card, Group, Stack, Text, Title } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { useTranslation } from "react-i18next";
import { useGet } from "../../api/hooks";
import { Failed } from "../../components/States";
import { useInvite } from "./InviteDialog";

type Invitation = { email: string; roleId: number; roleName: string };

/** Invitations of the last week, with a way to send one again. */
export function PendingInvitations({ canInvite }: { canInvite: boolean }) {
  const { t } = useTranslation("people");
  const query = useGet<Invitation[]>("users/invitations/last-week");
  const invite = useInvite();
  if (query.isError) return <Failed error={query.error} onRetry={() => void query.refetch()} />;
  if (!query.data?.length) return null;

  const resend = async ({ email, roleId }: Invitation) => {
    try {
      const { links } = await invite.mutateAsync({ role: { id: roleId }, emails: [email], disableSendingEmail: false });
      // A link comes back instead of an email when this server sends none.
      if (links?.length) notifications.show({ autoClose: false, title: t("linksTitle"), message: links[0]!.url });
      else notifications.show({ color: "green", message: t("resent") });
    } catch (e) {
      notifications.show({ color: "red", message: (e instanceof Error && e.message) || t("errorTryAgain") });
    }
  };

  return (
    <Card withBorder>
      <Stack gap="xs">
        <Title order={2} size="h4">
          {t("pending")}
        </Title>
        {query.data.map((invitation) => (
          <Group key={invitation.email} justify="space-between" gap="xs">
            <Text size="sm" style={{ overflowWrap: "anywhere" }}>
              {invitation.email} · {invitation.roleName}
            </Text>
            {canInvite && (
              <Button variant="default" loading={invite.isPending} onClick={() => void resend(invitation)}>
                {t("resend")}
              </Button>
            )}
          </Group>
        ))}
      </Stack>
    </Card>
  );
}
