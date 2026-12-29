// Same theme as iCTRL so the family of apps looks alike.
import { Card, Checkbox, Drawer, Input, Menu, Modal, Notification, createTheme, rem } from "@mantine/core";
import type { CSSVariablesResolver } from "@mantine/core";
import i18next from "i18next";
import motionClasses from "./components/motion.module.css";
import surfaces from "./components/surfaces.module.css";

const FONT_SANS = '"Outfit Variable", "Outfit", system-ui, -apple-system, "Segoe UI", sans-serif';
const FONT_MONO = '"JetBrains Mono Variable", "JetBrains Mono", ui-monospace, Menlo, monospace';

export const BRAND_GRADIENT = { from: "hsl(208, 90%, 52%)", to: "hsl(28, 92%, 54%)", deg: 105 };

// Read on every render, so the label follows the chosen language.
const closeButtonProps = {
  get "aria-label"() {
    return i18next.t("actions.close");
  },
};

/**
 * Coloured words Mantine ships below 4.5:1. Each value holds 4.5:1 on white, on the
 * grey panels and on the colour's own light tint (badges, alerts, light buttons).
 */
const READABLE = {
  red: "#af2525",
  orange: "#ab390c",
  yellow: "#9f5200",
  green: "#237133",
  teal: "#077050",
  blue: "#165a9a",
};

/**
 * Grey text is #5c636a (6.09:1 on white, 4.67:1 worst on a tint); dark grey text
 * is #b8b8b8 (6.85:1 on #2e2e2e). Error text in dark is #ff6b6b (4.89:1 on #2e2e2e).
 */
export const cssVariablesResolver: CSSVariablesResolver = () => ({
  variables: {},
  light: {
    "--mantine-color-dimmed": "#5c636a",
    "--mantine-color-placeholder": "#5c636a",
    "--mantine-color-error": READABLE.red,
    ...Object.fromEntries(
      Object.entries(READABLE).flatMap(([name, hex]) => [
        [`--mantine-color-${name}-text`, hex],
        [`--mantine-color-${name}-light-color`, hex],
        [`--mantine-color-${name}-outline`, hex],
      ]),
    ),
  },
  dark: {
    "--mantine-color-dimmed": "#b8b8b8",
    "--mantine-color-placeholder": "#969696",
    "--mantine-color-error": "#ff6b6b",
  },
});

export const theme = createTheme({
  primaryColor: "blue",
  // Shade 8 keeps white button text above 4.5:1 (Waycheck measured this).
  primaryShade: 8,
  // Black text on green, orange, yellow and teal fills; white on blue and red. Mantine's 0.3 default puts white on green (3.45:1).
  autoContrast: true,
  luminanceThreshold: 0.2,
  respectReducedMotion: true,
  activeClassName: motionClasses.press,
  spacing: { xs: rem(8), lg: rem(24) },
  fontFamily: FONT_SANS,
  fontFamilyMonospace: FONT_MONO,
  headings: { fontFamily: FONT_SANS, fontWeight: "600" },
  components: {
    Button: { defaultProps: { radius: "md" } },
    TextInput: { defaultProps: { radius: "md" } },
    Input: Input.extend({ defaultProps: { radius: "md", classNames: { input: surfaces.fieldEdge } } }),
    Checkbox: Checkbox.extend({ defaultProps: { radius: "md" }, classNames: { input: surfaces.checkEdge } }),
    Select: { defaultProps: { radius: "md", allowDeselect: false } },
    Card: Card.extend({ defaultProps: { radius: "md", withBorder: true } }),
    Modal: Modal.extend({
      defaultProps: {
        closeButtonProps,
        transitionProps: { transition: "pop", duration: 220, timingFunction: "ease-out" },
      },
      classNames: (_theme, props: { variant?: string }) =>
        props.variant === "sheet" ? { inner: surfaces.sheetInner, content: surfaces.sheetContent } : {},
    }),
    Drawer: Drawer.extend({ defaultProps: { closeButtonProps } }),
    Notification: Notification.extend({ defaultProps: { closeButtonProps } }),
    Menu: Menu.extend({
      defaultProps: {
        position: "bottom-end",
        transitionProps: { transition: "pop-top-right", duration: 150, timingFunction: "ease-out" },
      },
    }),
  },
});
