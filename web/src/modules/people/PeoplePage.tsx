import { Stack, Tabs } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import { useAuth } from "../../app/auth";
import { Empty } from "../../components/States";
import { PageHeader } from "../../components/PageHeader";
import { PermissionEntity } from "../../models/owns/role";
import { Roles } from "./Roles";
import { Teams } from "./Teams";
import { Users } from "./Users";

const TABS = ["users", "teams", "roles"] as const;
type Tab = (typeof TABS)[number];

export default function PeoplePage() {
  const { t } = useTranslation("people");
  const { canView } = useAuth();
  const [params, setParams] = useSearchParams();
  if (!canView(PermissionEntity.PEOPLE_AND_TEAMS)) return <Empty message={t("common:notAllowed")} />;

  const tab: Tab = TABS.find((x) => x === params.get("tab")) ?? "users";
  const selectTab = (value: string | null) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set("tab", value ?? "users");
        next.delete("page");
        next.delete("q");
        return next;
      },
      { replace: true },
    );

  return (
    <Stack>
      <PageHeader title={t("title")} />
      <Tabs value={tab} onChange={selectTab}>
        <Tabs.List style={{ flexWrap: "wrap" }}>
          {TABS.map((x) => (
            <Tabs.Tab key={x} value={x}>
              {t(`tabs.${x}`)}
            </Tabs.Tab>
          ))}
        </Tabs.List>
      </Tabs>
      {tab === "users" && <Users />}
      {tab === "teams" && <Teams />}
      {tab === "roles" && <Roles />}
    </Stack>
  );
}
