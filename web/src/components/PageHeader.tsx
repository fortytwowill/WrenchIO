import { ActionIcon, Group, Title } from "@mantine/core";
import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

export function PageHeader({ title, back, actions }: { title: ReactNode; back?: string; actions?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <Group justify="space-between" mb="md" wrap="wrap" gap="xs">
      <Group gap="xs" wrap="nowrap" style={{ minWidth: 0 }}>
        {back && (
          <ActionIcon component={Link} to={back} variant="subtle" aria-label={t("actions.back")}>
            <ArrowLeft aria-hidden size={20} />
          </ActionIcon>
        )}
        <Title order={1} size="h2" style={{ overflowWrap: "anywhere" }}>
          {title}
        </Title>
      </Group>
      {actions && <Group gap="xs">{actions}</Group>}
    </Group>
  );
}
