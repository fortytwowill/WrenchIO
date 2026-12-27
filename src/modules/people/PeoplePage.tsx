import { useTranslation } from "react-i18next";
import { useAuth } from "../../app/auth";
import { PermissionEntity } from "../../app/permissions";
import { Forbidden } from "../../components/StateScreen";
import { TabbedPage } from "../../components/TabbedPage";
import { Roles } from "./Roles";
import { Teams } from "./Teams";
import { Users } from "./Users";

const TABS = { users: Users, teams: Teams, roles: Roles };

export default function PeoplePage() {
  const { t } = useTranslation("people");
  const { canView } = useAuth();
  if (!canView(PermissionEntity.PEOPLE_AND_TEAMS)) return <Forbidden />;

  return (
    <TabbedPage
      title={t("title")}
      tabs={Object.keys(TABS) as (keyof typeof TABS)[]}
      label={(tab) => t(`tabs.${tab}`)}
      render={(tab) => {
        const Tab = TABS[tab];
        return <Tab />;
      }}
    />
  );
}
