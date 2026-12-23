import { Anchor, Group, Text } from "@mantine/core";
import { Bug } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { useTranslation } from "react-i18next";

const BugReportDialog = lazy(() => import("./BugReportDialog"));

/** The "Report a bug" link at the bottom of every page. Mounted by the app and public layouts. */
export function BugReportFooter() {
  const { t } = useTranslation("bug-report");
  const [open, setOpen] = useState(false);
  return (
    <Group component="footer" justify="center" py="sm" mt="xl">
      <Anchor component="button" type="button" size="sm" c="dimmed" onClick={() => setOpen(true)}>
        <Group component="span" gap={6}>
          <Bug size={14} aria-hidden />
          {t("link")}
        </Group>
      </Anchor>
      {open && (
        <Suspense fallback={<Text span size="sm" c="dimmed" role="status">{t("common:state.loading")}</Text>}>
          <BugReportDialog onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </Group>
  );
}
