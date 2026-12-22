import { ActionIcon, AppShell, Burger, Group, Menu, NavLink, SegmentedControl, Stack, Text, useMantineColorScheme } from "@mantine/core";
import { useDisclosure, useMediaQuery, useNetwork } from "@mantine/hooks";
import { useMutationState } from "@tanstack/react-query";
import { CircleUserRound, CloudOff, LogOut, Monitor, Moon, Sun, Menu as MenuIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, Outlet, useLocation } from "react-router";
import { useAuth } from "./auth";
import { navItems } from "./modules";

const SOURCE_URL = "https://github.com/fortytwowill/atlas-cmms";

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
  const { t, i18n } = useTranslation();
  const { user, signOut } = useAuth();
  const { colorScheme, setColorScheme } = useMantineColorScheme();
  const pending = useMutationState({ filters: { status: "pending" } }).length;
  return (
    <Menu closeOnItemClick={false} width={260}>
      <Menu.Target>
        <ActionIcon variant="subtle" color="gray" size="lg" aria-label={t("nav.menu")}>
          <CircleUserRound aria-hidden />
        </ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>{user?.email}</Menu.Label>
        <Stack gap="xs" p="xs">
          <SegmentedControl
            aria-label={t("theme.label")}
            fullWidth
            value={colorScheme}
            onChange={(v) => setColorScheme(v as "light" | "dark" | "auto")}
            data={[
              { value: "light", label: <Sun size={16} aria-label={t("theme.light")} /> },
              { value: "auto", label: <Monitor size={16} aria-label={t("theme.auto")} /> },
              { value: "dark", label: <Moon size={16} aria-label={t("theme.dark")} /> },
            ]}
          />
          <SegmentedControl
            aria-label={t("language")}
            fullWidth
            value={i18n.language}
            onChange={(v) => void i18n.changeLanguage(v)}
            data={[
              { value: "en", label: "English" },
              { value: "fr", label: "Français" },
            ]}
          />
        </Stack>
        <Menu.Divider />
        <Menu.Item component="a" href={SOURCE_URL} target="_blank" rel="noreferrer">
          {t("source")}
        </Menu.Item>
        <Menu.Item leftSection={<LogOut aria-hidden size={16} />} onClick={() => (pending === 0 || window.confirm(t("nav.signOutPending"))) && signOut()}>
          {t("nav.signOut")}
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}

export function Shell() {
  const { t } = useTranslation();
  const { canView } = useAuth();
  const { pathname } = useLocation();
  const [opened, { toggle, close }] = useDisclosure(false);
  const phone = useMediaQuery("(max-width: 62em)", undefined, { getInitialValueInEffect: false });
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
          <AccountMenu />
        </Group>
      </AppShell.Header>

      <AppShell.Navbar p="xs" style={{ overflowY: "auto" }}>
        <nav aria-label={t("nav.menu")}>
          {items.map((item) => (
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
        </nav>
      </AppShell.Navbar>

      <AppShell.Main pb={phone ? 92 : "md"}>
        <SyncStatus />
        <Outlet />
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
