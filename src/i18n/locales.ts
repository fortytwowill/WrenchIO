/** The three supported languages. Shared by the web app and the server. */
export const LOCALES = ["en-CA", "fr-CA", "es-419"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en-CA";
export const LOCALE_NAMES: Record<Locale, string> = {
  "en-CA": "English (Canada)",
  "fr-CA": "Français (Canada)",
  "es-419": "Español (Latinoamérica)",
};

/** Nearest supported language for any tag or stored language code (`fr`, `FR`, `es-MX`, …). */
export function localeFromTag(tag: string | null | undefined): Locale {
  const language = tag?.slice(0, 2).toLowerCase();
  if (language === "fr") return "fr-CA";
  if (language === "es") return "es-419";
  return DEFAULT_LOCALE;
}
