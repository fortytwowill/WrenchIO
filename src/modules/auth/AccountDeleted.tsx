import { Anchor, Stack, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { AuthCard } from "./AuthCard";

/** Where the account deletion confirmation link ends. */
export default function AccountDeleted() {
  const { t } = useTranslation("auth");
  return (
    <AuthCard title={t("deletedTitle")}>
      <Stack align="center">
        <Text ta="center">{t("deletedText")}</Text>
        <Anchor component={Link} to="/sign-in">
          {t("signIn")}
        </Anchor>
      </Stack>
    </AuthCard>
  );
}
