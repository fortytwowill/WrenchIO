import { Stack, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { useSearch } from "../../api/hooks";
import { Failed, Loading } from "../../components/States";
import MapView, { type MapPoint } from "./MapView";
import type { LocationShowDTO } from "./types";

export default function LocationMap() {
  const { t } = useTranslation("locations");
  const navigate = useNavigate();
  // shortcut: one page of 10 000, the server's limit; query by map bounds if a company outgrows it.
  const query = useSearch<LocationShowDTO>("locations", { filterFields: [], pageNum: 0, pageSize: 10_000 });
  if (query.isError && !query.data) return <Failed error={query.error} onRetry={() => void query.refetch()} />;
  if (!query.data) return <Loading />;
  const points = query.data.content.filter(
    (l): l is LocationShowDTO & MapPoint => l.latitude != null && l.longitude != null,
  );
  return (
    <Stack gap="xs">
      {points.length === 0 && <Text c="dimmed">{t("map.empty")}</Text>}
      <MapView label={t("map.all")} height={480} points={points} onOpen={(id) => navigate(`/locations/${id}`)} />
    </Stack>
  );
}
