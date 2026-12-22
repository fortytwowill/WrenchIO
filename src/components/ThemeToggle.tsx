// Same control as iCTRL: light, system, dark. Mantine keeps the choice in localStorage.
import { Center, SegmentedControl, useMantineColorScheme, type MantineColorScheme } from "@mantine/core";
import { useReducedMotion } from "@mantine/hooks";
import { Monitor, Moon, Sun } from "lucide-react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";

const OPTIONS = [
  ["light", Sun],
  ["auto", Monitor],
  ["dark", Moon],
] as const;

export function ThemeToggle() {
  const { t } = useTranslation();
  const { colorScheme, setColorScheme } = useMantineColorScheme();
  const reduceMotion = useReducedMotion();

  const change = (value: string) => {
    const apply = () => setColorScheme(value as MantineColorScheme);
    // Browsers without View Transitions, and anyone who asked for less motion, get the plain swap.
    if (!reduceMotion && "startViewTransition" in document) document.startViewTransition(() => flushSync(apply));
    else apply();
  };

  return (
    <SegmentedControl
      data={OPTIONS.map(([value, Icon]) => ({
        value,
        label: (
          <Center title={t(`theme.${value}`)}>
            <Icon size={16} aria-label={t(`theme.${value}`)} />
          </Center>
        ),
      }))}
      value={colorScheme}
      onChange={change}
      size="xs"
      radius="md"
      data-testid="theme-toggle"
      aria-label={t("theme.label")}
    />
  );
}
