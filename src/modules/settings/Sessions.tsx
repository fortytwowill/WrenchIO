import { Button, Card, Stack, Text, Title } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { useMutationState } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useAuth, type Me } from "../../app/auth";
import { api } from "../../api/client";
import { ConfirmButton } from "../../components/ConfirmButton";

/** Devices, linked accounts and account removal. */
export function Sessions({ me }: { me: Me }) {
  const { t } = useTranslation("settings");
  const { signOutEverywhere, switchAccount } = useAuth();
  // Changes waiting to sync belong to this account and are lost when it is left.
  const pending = useMutationState({ filters: { status: "pending" } }).length;
  const linked = me.superAccountRelations ?? [];

  const change = (userId: number) => {
    if (pending && !window.confirm(t("common:nav.signOutPending"))) return;
    switchAccount(userId).catch((e: unknown) =>
      notifications.show({ color: "red", message: (e instanceof Error && e.message) || t("common:state.error") }),
    );
  };

  return (
    <Stack>
      {(linked.length > 0 || me.parentSuperAccount) && (
        <Card withBorder>
          <Stack align="flex-start">
            <Title order={2} size="h4">
              {t("sessions.switchTitle")}
            </Title>
            {me.parentSuperAccount && (
              <Button variant="default" onClick={() => change(me.parentSuperAccount!.superUserId)}>
                {t("sessions.switchBack")}
              </Button>
            )}
            {linked.map((account) => (
              <Button key={account.childUserId} variant="default" onClick={() => change(account.childUserId)}>
                {t("sessions.switchTo", { name: account.childCompanyName })}
              </Button>
            ))}
          </Stack>
        </Card>
      )}
      <Card withBorder>
        <Stack align="flex-start">
          <Title order={2} size="h4">
            {t("sessions.title")}
          </Title>
          <Text size="sm">{t("sessions.help")}</Text>
          <ConfirmButton
            message={pending ? t("common:nav.signOutPending") : t("sessions.allConfirm")}
            onConfirm={signOutEverywhere}
          >
            {t("sessions.all")}
          </ConfirmButton>
        </Stack>
      </Card>
      <Card withBorder>
        <Stack align="flex-start">
          <Title order={2} size="h4">
            {t("sessions.deleteTitle")}
          </Title>
          <Text size="sm">{t(me.ownsCompany ? "sessions.deleteOwnerHelp" : "sessions.deleteHelp")}</Text>
          <ConfirmButton
            message={t("sessions.deleteConfirm")}
            onConfirm={async () => {
              await api.post("auth/delete-account-request");
              notifications.show({ color: "green", message: t("sessions.deleteSent") });
            }}
          >
            {t("sessions.deleteRequest")}
          </ConfirmButton>
        </Stack>
      </Card>
    </Stack>
  );
}
