import { Group } from "@mantine/core";
import { Outlet } from "react-router";
import { LanguageSelect } from "../components/LanguageSelect";
import { ThemeToggle } from "../components/ThemeToggle";
import { BugReportFooter } from "../modules/bug-report/BugReportFooter";

/** Pages reached without signing in: language and theme on top, bug report at the bottom. */
export function PublicLayout() {
  return (
    <>
      <Group justify="flex-end" p="sm" gap="xs">
        <LanguageSelect />
        <ThemeToggle />
      </Group>
      <Outlet />
      <BugReportFooter />
    </>
  );
}
