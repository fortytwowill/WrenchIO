// Small accessible charts: bars carry their numbers as text, trend columns have a table alternative.
import { Box, ColorSwatch, Group, Stack, Table, Text, UnstyledButton } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { Empty } from "../../components/States";
import { formatDate } from "../../lib/format";

export type BarItem = { key: string | number; label: string; value: number; detail: string; onClick?: () => void };

export function BarList({ items }: { items: BarItem[] }) {
  if (!items.some((i) => i.value > 0)) return <Empty />;
  const max = Math.max(...items.map((i) => i.value));
  return (
    <Stack component="ul" gap="xs" m={0} p={0} style={{ listStyle: "none" }}>
      {items.map(({ key, label, value, detail, onClick }) => {
        const body = (
          <>
            <Group component="span" justify="space-between" wrap="nowrap" gap="xs" mb={4}>
              <Text component="span" size="sm" td={onClick ? "underline" : undefined} style={{ overflowWrap: "anywhere" }}>
                {label}
              </Text>
              <Text component="span" size="sm" c="dimmed" ta="right">
                {detail}
              </Text>
            </Group>
            <Box component="span" display="block" h={8} bg="var(--mantine-color-default-border)" style={{ borderRadius: 4 }} aria-hidden>
              <Box component="span" display="block" h={8} w={`${Math.max(0, (value / max) * 100)}%`} bg="blue" style={{ borderRadius: 4 }} />
            </Box>
          </>
        );
        return (
          <li key={key}>
            {onClick ? (
              <UnstyledButton w="100%" mih={44} onClick={onClick}>
                {body}
              </UnstyledButton>
            ) : (
              body
            )}
          </li>
        );
      })}
    </Stack>
  );
}

const COLORS = ["blue", "teal", "orange", "grape"];

export type Series<T> = { key: keyof T & string; label: string };

/** Columns per date bucket; `stacked` when the series add up to a total. */
export function TrendChart<T extends { date: string }>({
  label,
  data,
  series,
  format,
  stacked = false,
}: {
  label: string;
  data: T[];
  series: Series<T>[];
  format: (value: number) => string;
  stacked?: boolean;
}) {
  const { t } = useTranslation("analytics");
  const value = (row: T, key: keyof T) => Number(row[key]) || 0;
  const max = Math.max(0, ...data.map((row) => (stacked ? series.reduce((n, s) => n + value(row, s.key), 0) : Math.max(...series.map((s) => value(row, s.key))))));
  if (!data.length || max <= 0) return <Empty />;
  // The server sends UTC days; noon keeps the same calendar day in every time zone.
  const day = (date: string) => formatDate(`${date.slice(0, 10)}T12:00:00`);
  const width = stacked ? 8 : 8 / series.length;
  return (
    <Stack gap="xs">
      <Text size="xs" c="dimmed">
        {t("chart.max", { value: format(max) })}
      </Text>
      <svg viewBox={`0 0 ${data.length * 10} 100`} width="100%" height={160} preserveAspectRatio="none" role="img" aria-label={label}>
        {data.map((row, i) => {
          let top = 100;
          return series.map((s, j) => {
            const height = (value(row, s.key) / max) * 100;
            const y = stacked ? (top -= height) : 100 - height;
            return <rect key={s.key} x={i * 10 + 1 + (stacked ? 0 : j * width)} y={y} width={width} height={height} fill={`var(--mantine-color-${COLORS[j % COLORS.length]}-6)`} />;
          });
        })}
      </svg>
      <Group justify="space-between">
        <Text size="xs" c="dimmed">
          {day(data[0].date)}
        </Text>
        <Text size="xs" c="dimmed">
          {day(data[data.length - 1].date)}
        </Text>
      </Group>
      {series.length > 1 && (
        <Group gap="md">
          {series.map((s, j) => (
            <Group key={s.key} gap={6}>
              <ColorSwatch color={`var(--mantine-color-${COLORS[j % COLORS.length]}-6)`} size={12} withShadow={false} aria-hidden />
              <Text size="sm">{s.label}</Text>
            </Group>
          ))}
        </Group>
      )}
      <details>
        <Box component="summary" mih={44} style={{ cursor: "pointer", alignContent: "center" }}>
          <Text component="span" size="sm">
            {t("chart.table")}
          </Text>
        </Box>
        <Table.ScrollContainer minWidth={240}>
          <Table striped>
            <Table.Caption>{label}</Table.Caption>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t("chart.date")}</Table.Th>
                {series.map((s) => (
                  <Table.Th key={s.key} ta="right">
                    {s.label}
                  </Table.Th>
                ))}
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {data.map((row) => (
                <Table.Tr key={row.date}>
                  <Table.Th scope="row" fw={400}>
                    {day(row.date)}
                  </Table.Th>
                  {series.map((s) => (
                    <Table.Td key={s.key} ta="right">
                      {format(value(row, s.key))}
                    </Table.Td>
                  ))}
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      </details>
    </Stack>
  );
}
