// The date range shared by the analytics page and the per-asset panel.
import { Group, SegmentedControl, Stack, TextInput } from "@mantine/core";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

export type Period = { start: string; end: string };
export type RangeValue = { key: string; from: string; to: string };

const PRESETS: Record<string, number> = { "30": 30, "90": 90, "365": 365 };

/** ISO instants for a preset, or for two local calendar days; an incomplete custom range means the last 30 days. */
export function usePeriod({ key, from, to }: RangeValue): Period {
  return useMemo(() => {
    const today = new Date();
    today.setHours(23, 59, 59, 999);
    if (key === "custom" && from && to && from <= to) {
      return { start: new Date(`${from}T00:00:00`).toISOString(), end: new Date(`${to}T23:59:59.999`).toISOString() };
    }
    const start = new Date(today.getTime() - (PRESETS[key] ?? 30) * 86_400_000);
    return { start: start.toISOString(), end: today.toISOString() };
  }, [key, from, to]);
}

export function RangeControl({ value, onChange }: { value: RangeValue; onChange: (value: RangeValue) => void }) {
  const { t } = useTranslation("analytics");
  const custom = value.key === "custom";
  return (
    <Stack gap="xs">
      <SegmentedControl
        aria-label={t("range.label")}
        value={custom || value.key in PRESETS ? value.key : "30"}
        onChange={(key) => onChange({ ...value, key })}
        data={[
          { value: "30", label: t("range.d30") },
          { value: "90", label: t("range.d90") },
          { value: "365", label: t("range.d365") },
          { value: "custom", label: t("range.custom") },
        ]}
        styles={{ label: { minHeight: 44, display: "flex", alignItems: "center", justifyContent: "center" } }}
      />
      {custom && (
        <Group grow align="flex-start">
          <TextInput
            type="date"
            size="md"
            label={t("range.from")}
            value={value.from}
            max={value.to || undefined}
            onChange={(e) => onChange({ ...value, from: e.currentTarget.value })}
          />
          <TextInput
            type="date"
            size="md"
            label={t("range.to")}
            value={value.to}
            min={value.from || undefined}
            error={value.from && value.to && value.from > value.to ? t("range.invalid") : undefined}
            onChange={(e) => onChange({ ...value, to: e.currentTarget.value })}
          />
        </Group>
      )}
    </Stack>
  );
}
