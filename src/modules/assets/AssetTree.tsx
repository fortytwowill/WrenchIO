// The asset hierarchy, loading each branch when it is opened.
import { ActionIcon, Anchor, Box, Group, Stack, Text } from "@mantine/core";
import { ChevronDown, ChevronRight } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useGet } from "../../api/hooks";
import { Empty, Failed, Loading } from "../../components/States";
import { byName } from "../../lib/format";
import { AssetStatusBadge } from "../../components/status";
import type { AssetShowDTO } from "./types";

export function AssetTree({ parent = 0 }: { parent?: number }) {
  const { t } = useTranslation("assets");
  const query = useGet<AssetShowDTO[]>(`assets/children/${parent}`);
  if (query.isError && !query.data) return <Failed error={query.error} onRetry={() => void query.refetch()} />;
  if (!query.data) return <Loading rows={2} />;
  if (query.data.length === 0) return <Empty message={t(parent ? "noSubAssets" : "noAssets")} />;
  return (
    <Stack component="ul" gap={4} m={0} p={0} style={{ listStyle: "none" }}>
      {[...query.data].sort(byName).map((a) => (
        <Node key={a.id} asset={a} />
      ))}
    </Stack>
  );
}

function Node({ asset }: { asset: AssetShowDTO }) {
  const { t } = useTranslation("assets");
  const [open, setOpen] = useState(false);
  const Icon = open ? ChevronDown : ChevronRight;
  return (
    <li>
      <Group gap="xs" wrap="nowrap" mih={44}>
        {asset.hasChildren ? (
          <ActionIcon
            variant="subtle"
            color="gray"
            size={44}
            aria-expanded={open}
            aria-label={t(open ? "collapse" : "expand", { name: asset.name })}
            onClick={() => setOpen(!open)}
          >
            <Icon aria-hidden size={18} />
          </ActionIcon>
        ) : (
          <Box w={44} style={{ flexShrink: 0 }} />
        )}
        <Anchor component={Link} to={`/assets/${asset.id}`} style={{ overflowWrap: "anywhere" }}>
          {asset.name}
        </Anchor>
        <AssetStatusBadge status={asset.status} />
        {asset.archived && <Text size="sm" c="dimmed">{t("archived")}</Text>}
      </Group>
      {open && (
        <Box pl="md">
          <AssetTree parent={asset.id} />
        </Box>
      )}
    </li>
  );
}
