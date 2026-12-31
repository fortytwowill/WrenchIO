import { lazy } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, useLocation } from "react-router";
import { useAuth } from "../../app/auth";
import { PermissionEntity } from "../../app/permissions";
import { TabbedPage } from "../../components/TabbedPage";

const CompanyTab = lazy(() => import("./CompanyTab"));
const PreferencesTab = lazy(() => import("./PreferencesTab"));
const FeaturesTab = lazy(() => import("./FeaturesTab"));
const FieldsTab = lazy(() => import("./FieldsTab"));
const CustomFieldsTab = lazy(() => import("./CustomFieldsTab"));
const ChecklistsTab = lazy(() => import("./ChecklistsTab"));
const Workflows = lazy(() => import("../workflows/Workflows"));
const ApiKeysTab = lazy(() => import("./ApiKeysTab"));
const WebhooksTab = lazy(() => import("./WebhooksTab"));
const AiAssistantTab = lazy(() => import("./AiAssistantTab"));

const TABS = {
  company: CompanyTab,
  preferences: PreferencesTab,
  features: FeaturesTab,
  fields: FieldsTab,
  customFields: CustomFieldsTab,
  checklists: ChecklistsTab,
  workflows: Workflows,
  apiKeys: ApiKeysTab,
  webhooks: WebhooksTab,
  aiAssistant: AiAssistantTab,
};

/** Company settings; needs the SETTINGS permission. Everyone's own settings are at /settings/account. */
export default function Settings() {
  const { t } = useTranslation("settings");
  const { canView } = useAuth();
  const { search } = useLocation();
  if (!canView(PermissionEntity.SETTINGS)) return <Navigate to={`/settings/account${search}`} replace />;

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
