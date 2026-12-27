import { NativeSelect } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { LOCALE_NAMES, LOCALES } from "../../server/i18n/locales";

/** The choice is saved on this device (i18n/index.ts) and sent with every request. */
export function LanguageSelect() {
  const { t, i18n } = useTranslation();
  return (
    <NativeSelect
      size="xs"
      w={180}
      aria-label={t("language")}
      data-testid="language-select"
      value={i18n.language}
      onChange={(e) => void i18n.changeLanguage(e.currentTarget.value)}
      data={LOCALES.map((value) => ({ value, label: LOCALE_NAMES[value] }))}
    />
  );
}
