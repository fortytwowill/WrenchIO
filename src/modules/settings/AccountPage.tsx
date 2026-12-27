import { useTranslation } from "react-i18next";
import { useAuth } from "../../app/auth";
import { AccountPassword, AccountProfile } from "./Account";
import { NotificationPreferences } from "./NotificationPreferences";
import { Sessions } from "./Sessions";
import { TabbedPage } from "../../components/TabbedPage";

const TABS = ["profile", "notifications", "password", "sessions"] as const;

export default function AccountPage() {
  const { t } = useTranslation("settings");
  const { user } = useAuth();
  if (!user) return null;

  return (
    <TabbedPage
      title={t("accountTitle")}
      tabs={TABS}
      label={(tab) => t(`tabs.${tab}`)}
      render={(tab) => {
        if (tab === "profile") return <AccountProfile me={user} />;
        if (tab === "notifications") return <NotificationPreferences id={user.userSettingsId} />;
        if (tab === "password") return <AccountPassword />;
        return <Sessions me={user} />;
      }}
    />
  );
}
