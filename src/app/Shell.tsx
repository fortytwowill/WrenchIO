import { ActionIcon, AppShell, Box, Burger, Button, Group, Menu, NavLink, Stack, Text } from "@mantine/core";
import { useDisclosure, useHotkeys, useMediaQuery, useNetwork } from "@mantine/hooks";
import { useMutationState } from "@tanstack/react-query";
import { CircleUserRound, CloudOff, LogOut, Menu as MenuIcon, Sparkles, UserCog } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, Outlet, useLocation, useNavigate } from "react-router";
import { useCompany } from "../api/company";
import { useGet } from "../api/hooks";
import { AssistantChatProvider } from "../modules/ai-assistant/chat";
import { LanguageSelect } from "../components/LanguageSelect";
import { ThemeToggle } from "../components/ThemeToggle";
import { Loading } from "../components/States";
import { setCurrency } from "../lib/format";
import { SOURCE_URL } from "../lib/links";
import { BugReportFooter } from "../modules/bug-report/BugReportFooter";
import { NotificationBell } from "../modules/notifications/NotificationBell";
import { useConfirmDialog } from "../components/ConfirmDialog";
import { useAuth } from "./auth";
import { navItems } from "./modules";

function SyncStatus() {
  const { t } = useTranslation();
  const { online } = useNetwork();
  const pending = useMutationState({ filters: { status: "pending" }, select: (m) => m.state.isPaused }).filter(Boolean).length;
  if (online && pending === 0) return null;
  return (
    <Group gap={6} bg="yellow.2" c="dark.9" px="md" py={6} role="status">
      <CloudOff aria-hidden size={16} />
      <Text size="sm">
        {online ? "" : t("state.offline")} {pending > 0 ? t("state.pending", { count: pending }) : ""}
      </Text>
    </Group>
  );
}

function AccountMenu() {
  const { t } = useTranslation();
  const { user, signOut } = useAuth();
  const confirm = useConfirmDialog();
  const pending = useMutationState({ filters: { status: "pending" } }).length;
  return (
    <>
      <Menu closeOnItemClick={false} width={260}>
        <Menu.Target>
          <ActionIcon variant="subtle" color="gray" size="lg" aria-label={t("nav.menu")}>
            <CircleUserRound aria-hidden />
          </ActionIcon>
        </Menu.Target>
        <Menu.Dropdown>
          <Menu.Label>{user?.email}</Menu.Label>
          {/* Wide screens have these in the header. */}
          <Box hiddenFrom="md">
            <Stack gap="xs" p="xs" align="center">
              <ThemeToggle />
              <LanguageSelect />
            </Stack>
            <Menu.Divider />
          </Box>
          <Menu.Item component={Link} to="/settings/account" leftSection={<UserCog aria-hidden size={16} />}>
            {t("nav.account")}
          </Menu.Item>
          <Menu.Item component="a" href={SOURCE_URL} target="_blank" rel="noreferrer">
            {t("source")}
          </Menu.Item>
          <Menu.Item
            leftSection={<LogOut aria-hidden size={16} />}
            onClick={() => {
              if (pending === 0) {
                void signOut();
                return;
              }
              confirm.ask({
                title: t("actions.confirm"),
                message: t("nav.signOutPending"),
                confirmLabel: t("nav.signOut"),
                cancelLabel: t("actions.cancel"),
                onConfirm: () => void signOut(),
              });
            }}
          >
            {t("nav.signOut")}
          </Menu.Item>
        </Menu.Dropdown>
      </Menu>
      {confirm.dialog}
    </>
  );
}

export function Shell() {
  return (
    <AssistantChatProvider>
      <ShellFrame />
    </AssistantChatProvider>
  );
}

function ShellFrame() {
  const { t } = useTranslation();
  const { canView } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [opened, { toggle, close }] = useDisclosure(false);
  const phone = useMediaQuery("(max-width: 61.99em)", undefined, { getInitialValueInEffect: false });
  const company = useCompany();
  const assistant = useGet<{ enabled: boolean }>("ai-assistant");
  const assistantOn = !!assistant.data?.enabled;
  useHotkeys(assistantOn ? [["mod+K", () => navigate("/ai-assistant")]] : []);
  setCurrency(company.data?.companySettings.generalPreferences.currency?.code);
  // Pages format money while rendering, so nothing is drawn before the currency is known.
  if (company.isLoading) return <Loading />;
  const items = navItems.filter((i) => !i.permission || canView(i.permission));
  const tabs = items.filter((i) => i.mobileTab).slice(0, 4);
  const active = (to: string) => pathname === to || pathname.startsWith(`${to}/`);

  return (
    <AppShell
      header={{ height: 56 }}
      navbar={{ width: 240, breakpoint: "md", collapsed: { mobile: !opened } }}
      padding="md"
    >
      <AppShell.Header>
        <Group h="100%" px="md" justify="space-between" wrap="nowrap">
          <Group gap="xs" wrap="nowrap">
            <Burger opened={opened} onClick={toggle} hiddenFrom="md" size="sm" aria-label={t("nav.menu")} />
            <img src="/icon.svg" alt="" width={28} height={28} />
            <Text fw={700} size="lg">
              {t("appName")}
            </Text>
          </Group>
          <Group gap={4} wrap="nowrap">
            <Group gap="xs" wrap="nowrap" visibleFrom="md" mr="xs">
              <LanguageSelect />
              <ThemeToggle />
            </Group>
            {assistantOn && (
              <>
                <Button
                  variant="default"
                  visibleFrom="md"
                  leftSection={<Sparkles aria-hidden size={16} />}
                  onClick={() => navigate("/ai-assistant")}
                >
                  {t("ai-assistant:title")}
                </Button>
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  size="lg"
                  hiddenFrom="md"
                  aria-label={t("ai-assistant:title")}
                  title={t("ai-assistant:title")}
                  onClick={() => navigate("/ai-assistant")}
                >
                  <Sparkles aria-hidden />
                </ActionIcon>
              </>
            )}
            <NotificationBell />
            <AccountMenu />
          </Group>
        </Group>
      </AppShell.Header>

      <AppShell.Navbar p="xs" style={{ overflowY: "auto" }}>
        <nav aria-label={t("nav.menu")}>
          {["work", "assets", "inventory", "admin"].map((group) => {
            const groupItems = items.filter((item) => item.group === group);
            if (groupItems.length === 0) return null;
            return (
              <Stack key={group} gap={2} mb="xs">
                <Text size="xs" fw={700} tt="uppercase" c="dimmed" px="sm" py={4}>
                  {t(`nav.groups.${group}`)}
                </Text>
                {groupItems.map((item) => (
                  <NavLink
                    key={item.to}
                    component={Link}
                    to={item.to}
                    onClick={close}
                    label={t(item.labelKey)}
                    leftSection={<item.icon aria-hidden size={18} />}
                    active={active(item.to)}
                    aria-current={active(item.to) ? "page" : undefined}
                  />
                ))}
              </Stack>
            );
          })}
        </nav>
      </AppShell.Navbar>

      <AppShell.Main pb={phone ? "calc(var(--tabbar-height) + 32px)" : "md"}>
        <SyncStatus />
        <Outlet />
        <BugReportFooter />
      </AppShell.Main>

      {phone && (
        <AppShell.Footer className="safe-bottom" withBorder>
          <Group gap={0} wrap="nowrap" component="nav" aria-label={t("nav.menu")}>
            {tabs.map((item) => (
              <Link key={item.to} to={item.to} className="tabbar-link" aria-current={active(item.to) ? "page" : undefined}>
                <item.icon aria-hidden size={22} />
                <span>{t(item.labelKey)}</span>
              </Link>
            ))}
            <button type="button" className="tabbar-link" onClick={toggle} style={{ background: "none", border: 0 }}>
              <MenuIcon aria-hidden size={22} />
              <span>{t("nav.more")}</span>
            </button>
          </Group>
        </AppShell.Footer>
      )}
    </AppShell>
  );
}
