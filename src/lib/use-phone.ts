import { useMediaQuery } from "@mantine/hooks";

/** A phone-width window: cards instead of tables, full-screen dialogs. */
export const usePhone = () => useMediaQuery("(max-width: 48em)", undefined, { getInitialValueInEffect: false });
