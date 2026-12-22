// A small line chart of readings over time; the table beside it holds the exact values.
import { Box, Group, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { formatDate, formatNumber } from "../../lib/format";
import type { ReadingRow } from "./types";

const W = 600;
const H = 160;
const PAD = 6;

export function ReadingChart({ readings, unit }: { readings: ReadingRow[]; unit: string }) {
  const { t } = useTranslation("meters");
  if (readings.length < 2) return null;
  const sorted = [...readings].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const times = sorted.map((r) => new Date(r.createdAt).getTime());
  const values = sorted.map((r) => r.value);
  const min = values.reduce((a, b) => Math.min(a, b));
  const max = values.reduce((a, b) => Math.max(a, b));
  const span = times.at(-1)! - times[0]!;
  const x = (i: number) => PAD + (span ? (times[i]! - times[0]!) / span : 0.5) * (W - 2 * PAD);
  const y = (v: number) => H - PAD - (max === min ? 0.5 : (v - min) / (max - min)) * (H - 2 * PAD);
  const range = { min: formatNumber(min), max: formatNumber(max), unit };

  return (
    <Box>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        role="img"
        aria-label={t("readings.chart", { ...range, count: sorted.length })}
        style={{ display: "block", color: "var(--mantine-primary-color-filled)" }}
      >
        <polyline fill="none" stroke="currentColor" strokeWidth={2} points={values.map((v, i) => `${x(i)},${y(v)}`).join(" ")} />
        {values.map((v, i) => (
          <circle key={sorted[i]!.id} cx={x(i)} cy={y(v)} r={3} fill="currentColor" />
        ))}
      </svg>
      <Group justify="space-between">
        <Text size="xs" c="dimmed">
          {formatDate(sorted[0]!.createdAt)}
        </Text>
        <Text size="xs" c="dimmed">
          {t("readings.range", range)}
        </Text>
        <Text size="xs" c="dimmed">
          {formatDate(sorted.at(-1)!.createdAt)}
        </Text>
      </Group>
    </Box>
  );
}
