// Same theme as iCTRL so the family of apps looks alike.
import { Card, Drawer, Menu, Modal, createTheme, rem } from "@mantine/core";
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

export const theme = createTheme({
  primaryColor: "blue",
  // Shade 8 keeps white button text above 4.5:1 (Waycheck measured this).
  primaryShade: 8,
  respectReducedMotion: true,
  activeClassName: motionClasses.press,
  spacing: { xs: rem(8), lg: rem(24) },
  fontFamily: FONT_SANS,
  fontFamilyMonospace: FONT_MONO,
  headings: { fontFamily: FONT_SANS, fontWeight: "600" },
  components: {
    Button: { defaultProps: { radius: "md" } },
    TextInput: { defaultProps: { radius: "md" } },
    Select: { defaultProps: { radius: "md" } },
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
    Menu: Menu.extend({
      defaultProps: {
        position: "bottom-end",
        transitionProps: { transition: "pop-top-right", duration: 150, timingFunction: "ease-out" },
      },
    }),
  },
});
