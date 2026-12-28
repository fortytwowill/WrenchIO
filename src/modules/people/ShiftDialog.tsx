import { ActionIcon, Button, Group, NumberInput, Stack, Switch, Text, TextInput, Title } from "@mantine/core";
import { Plus, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../api/client";
import { useWrite } from "../../api/hooks";
import { FormModal } from "../../components/FormModal";

const WEEK = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"] as const;
type Day = { dayOfWeek: string; availabilityMinutes: number; enabled: boolean };
type Exception = { key: number; exceptionDate: string; availabilityMinutes: number; enabled: boolean };
export type ShiftConfiguration = {
  enabled: boolean;
  days: Day[];
  exceptions?: Omit<Exception, "key">[] | null;
};

export function ShiftDialog({ userId, config, onClose }: { userId: number; config?: ShiftConfiguration | null; onClose: () => void }) {
  const { t, i18n } = useTranslation("people");
  const save = useWrite(
    (body: ShiftConfiguration) => api.patch(`shift-configurations/user/${userId}`, body),
    "users",
    "work-orders",
  );
  const [enabled, setEnabled] = useState(config?.enabled ?? true);
  const [days, setDays] = useState<Day[]>(() =>
    WEEK.map((dayOfWeek) => config?.days.find((d) => d.dayOfWeek === dayOfWeek) ?? { dayOfWeek, availabilityMinutes: 480, enabled: true }),
  );
  const [exceptions, setExceptions] = useState<Exception[]>(() => (config?.exceptions ?? []).map((e, key) => ({ ...e, key })));
  const nextKey = useRef(exceptions.length);
  // 2024-01-01 was a Monday.
  const weekday = new Intl.DateTimeFormat(i18n.language, { weekday: "long", timeZone: "UTC" });
  const dayName = (i: number) => weekday.format(Date.UTC(2024, 0, 1 + i));
  const patchException = (key: number, next: Partial<Exception>) =>
    setExceptions((all) => all.map((e) => (e.key === key ? { ...e, ...next } : e)));

  return (
    <FormModal
      opened
      onClose={onClose}
      title={t("shift.title")}
      onSubmit={() => save.mutateAsync({ enabled, days, exceptions: exceptions.map(({ key: _key, ...e }) => e) })}
    >
      <Switch size="md" label={t("shift.enabled")} checked={enabled} onChange={(e) => setEnabled(e.currentTarget.checked)} />
      {days.map((day, i) => (
        <Duration
          key={day.dayOfWeek}
          label={dayName(i)}
          value={day}
          onChange={(next) => setDays((all) => all.map((d, j) => (j === i ? { ...d, ...next } : d)))}
        />
      ))}
      <Title order={2} size="h5">
        {t("shift.exceptions")}
      </Title>
      {exceptions.map((exception) => (
        <Stack key={exception.key} gap={4}>
          <Group wrap="nowrap" align="flex-end" gap="xs">
            <TextInput
              type="date"
              label={t("shift.date")}
              required
              style={{ flex: 1 }}
              value={exception.exceptionDate}
              onChange={(e) => patchException(exception.key, { exceptionDate: e.currentTarget.value })}
            />
            <ActionIcon
              variant="light"
              color="red"
              size={44}
              aria-label={t("common:actions.remove")}
              onClick={() => setExceptions((all) => all.filter((e) => e.key !== exception.key))}
            >
              <Trash2 aria-hidden size={18} />
            </ActionIcon>
          </Group>
          <Duration label={t("shift.available")} value={exception} onChange={(next) => patchException(exception.key, next)} />
        </Stack>
      ))}
      <Button
        type="button"
        variant="default"
        leftSection={<Plus aria-hidden size={16} />}
        onClick={() =>
          setExceptions((all) => [...all, { key: nextKey.current++, exceptionDate: "", availabilityMinutes: 0, enabled: true }])
        }
      >
        {t("shift.addException")}
      </Button>
    </FormModal>
  );
}

function Duration({
  label,
  value,
  onChange,
}: {
  label: string;
  value: { availabilityMinutes: number; enabled: boolean };
  onChange: (next: Partial<Day>) => void;
}) {
  const { t } = useTranslation("people");
  const hours = Math.floor(value.availabilityMinutes / 60);
  const minutes = value.availabilityMinutes % 60;
  return (
    <Group justify="space-between" gap="xs" wrap="wrap">
      <Switch size="md" label={<Text tt="capitalize">{label}</Text>} checked={value.enabled} onChange={(e) => onChange({ enabled: e.currentTarget.checked })} />
      <Group gap="xs" wrap="nowrap">
        <NumberInput
          aria-label={t("shift.hoursOf", { name: label })}
          suffix=" h"
          w={90}
          min={0}
          max={24}
          allowDecimal={false}
          disabled={!value.enabled}
          value={hours}
          onChange={(v) => onChange({ availabilityMinutes: Math.min(1440, Number(v) * 60 + minutes) })}
        />
        <NumberInput
          aria-label={t("shift.minutesOf", { name: label })}
          suffix=" min"
          w={100}
          min={0}
          max={59}
          allowDecimal={false}
          disabled={!value.enabled}
          value={minutes}
          onChange={(v) => onChange({ availabilityMinutes: Math.min(1440, hours * 60 + Number(v)) })}
        />
      </Group>
    </Group>
  );
}
