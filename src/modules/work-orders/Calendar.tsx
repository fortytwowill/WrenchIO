// Month and week calendar of work orders and upcoming preventive maintenance. Phones get an agenda.
import { ActionIcon, Button, Group, Paper, SegmentedControl, SimpleGrid, Stack, Text, Title, UnstyledButton } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import dayjs, { type Dayjs } from "dayjs";
import { CalendarClock, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useAuth } from "../../app/auth";
import { api } from "../../api/client";
import type { ListParams } from "../../components/DataList";
import { Failed, Loading } from "../../components/States";
import { PermissionEntity } from "../../models/owns/role";
import { workOrderFilters } from "./filters";

type CalendarEvent = {
  type: "WORK_ORDER" | "PREVENTIVE_MAINTENANCE";
  event: { id: number; title: string };
  date: string;
  endDate: string | null;
};

const ISO_DAY = "YYYY-MM-DD";

export default function Calendar({ params }: { params: ListParams }) {
  const { t, i18n } = useTranslation("work-orders");
  const { canCreate } = useAuth();
  const phone = useMediaQuery("(max-width: 48em)");
  const unit = params.get("range") === "week" ? "week" : "month";
  const anchor = dayjs(params.get("date") ?? undefined);
  const first = anchor.startOf(unit);
  const start = first.startOf("week");
  const end = anchor.endOf(unit).endOf("week");
  const days = Array.from({ length: end.diff(start, "day") + 1 }, (_, i) => start.add(i, "day"));

  const body = {
    start: start.toISOString(),
    end: end.toISOString(),
    filterFields: workOrderFilters(params),
  };
  const query = useQuery({
    queryKey: ["work-orders", "events", body],
    queryFn: () => api.post<CalendarEvent[]>("work-orders/events", body),
    placeholderData: keepPreviousData,
  });

  const format = (d: Dayjs, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(i18n.language, options).format(d.toDate());
  const byDay = new Map<string, CalendarEvent[]>();
  for (const e of [...(query.data ?? [])].sort((a, b) => a.date.localeCompare(b.date))) {
    const key = dayjs(e.date).format(ISO_DAY);
    byDay.set(key, [...(byDay.get(key) ?? []), e]);
  }
  const creatable = canCreate(PermissionEntity.WORK_ORDERS);
  const go = (d: Dayjs) => params.set({ date: d.format(ISO_DAY) });
  // A phone lists the days that have something, plus today, instead of squeezing seven columns.
  const listed =
    phone && unit === "month"
      ? days.filter((d) => d.isSame(anchor, "month") && (byDay.has(d.format(ISO_DAY)) || d.isSame(dayjs(), "day")))
      : days;

  return (
    <Stack>
      <Group justify="space-between" wrap="wrap">
        <Group gap="xs" wrap="nowrap">
          <ActionIcon variant="default" size={44} aria-label={t("calendar.previous")} onClick={() => go(anchor.subtract(1, unit))}>
            <ChevronLeft aria-hidden size={18} />
          </ActionIcon>
          <ActionIcon variant="default" size={44} aria-label={t("calendar.next")} onClick={() => go(anchor.add(1, unit))}>
            <ChevronRight aria-hidden size={18} />
          </ActionIcon>
          <Button variant="default" onClick={() => go(dayjs())}>
            {t("calendar.today")}
          </Button>
        </Group>
        <Title order={2} size="h4" aria-live="polite">
          {unit === "month"
            ? format(anchor, { month: "long", year: "numeric" })
            : t("calendar.weekOf", { date: format(start, { dateStyle: "medium" }) })}
        </Title>
        <SegmentedControl
          aria-label={t("calendar.range")}
          data={[
            { value: "month", label: t("calendar.month") },
            { value: "week", label: t("calendar.week") },
          ]}
          value={unit}
          onChange={(v) => params.set({ range: v })}
        />
      </Group>
      {query.isError && !query.data ? (
        <Failed error={query.error} onRetry={() => void query.refetch()} />
      ) : !query.data ? (
        <Loading rows={6} />
      ) : (
        <SimpleGrid cols={{ base: 1, sm: 7 }} spacing={4} verticalSpacing={4}>
          {listed.map((d) => {
            const key = d.format(ISO_DAY);
            const today = d.isSame(dayjs(), "day");
            const label = format(d, { weekday: "long", month: "long", day: "numeric" });
            return (
              <Paper
                key={key}
                withBorder
                p={6}
                mih={phone ? undefined : unit === "week" ? 240 : 110}
                style={{
                  borderColor: today ? "var(--mantine-primary-color-filled)" : undefined,
                  opacity: unit === "month" && !d.isSame(anchor, "month") ? 0.55 : 1,
                  minWidth: 0,
                }}
              >
                <Stack gap={4}>
                  <Group justify="space-between" wrap="nowrap" gap={2}>
                    <Text size="xs" fw={today ? 700 : 500} aria-label={label}>
                      {phone ? label : format(d, { weekday: "short", day: "numeric" })}
                    </Text>
                    {creatable && (
                      <UnstyledButton
                        aria-label={t("calendar.addOn", { date: label })}
                        onClick={() => params.set({ new: "1", due: d.hour(12).toISOString() })}
                        miw={24}
                        mih={phone ? 44 : 24}
                        style={{ display: "grid", placeItems: "center" }}
                      >
                        <Plus aria-hidden size={14} />
                      </UnstyledButton>
                    )}
                  </Group>
                  {byDay.get(key)?.map((e) => {
                    const pm = e.type === "PREVENTIVE_MAINTENANCE";
                    return (
                      <Button
                        key={`${e.type}-${e.event.id}-${e.date}`}
                        component={Link}
                        to={`/${pm ? "preventive-maintenances" : "work-orders"}/${e.event.id}`}
                        variant={pm ? "outline" : "light"}
                        size="compact-xs"
                        mih={phone ? 44 : 24}
                        justify="flex-start"
                        leftSection={pm ? <CalendarClock aria-label={t("calendar.pm")} size={12} /> : undefined}
                        title={e.event.title}
                        fullWidth
                      >
                        {e.event.title}
                      </Button>
                    );
                  })}
                </Stack>
              </Paper>
            );
          })}
        </SimpleGrid>
      )}
      {phone && query.data && !listed.length && <Text c="dimmed">{t("calendar.empty")}</Text>}
    </Stack>
  );
}
