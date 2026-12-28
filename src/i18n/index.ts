// en-CA, fr-CA and es-419. Each module owns its strings in modules/<name>/locales.ts and gets its own
// namespace, so modules never edit a shared file.
import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import common from "./common";
import { LOCALES, type Locale, localeFromTag } from "../../server/i18n/locales";

export type Strings = Record<Locale, Record<string, unknown>>;
const modules = import.meta.glob<Strings>("../modules/*/locales.ts", { eager: true, import: "default" });
const namespaces: [string, Strings][] = [
  ["common", common],
  ...Object.entries(modules).map(([file, strings]): [string, Strings] => [file.split("/")[2]!, strings]),
];

const resources = Object.fromEntries(
  LOCALES.map((locale) => [locale, Object.fromEntries(namespaces.map(([ns, strings]) => [ns, strings[locale]]))]),
);

const STORAGE_KEY = "wrenchio-language";

/** The saved choice, else the browser's preferred language. */
function initialLocale(): Locale {
  const saved = localStorage.getItem(STORAGE_KEY);
  return LOCALES.find((l) => l === saved) ?? localeFromTag(saved ?? navigator.language);
}

const lng = initialLocale();
void i18next.use(initReactI18next).init({
  lng,
  fallbackLng: "en-CA",
  supportedLngs: [...LOCALES],
  load: "currentOnly",
  defaultNS: "common",
  resources,
  interpolation: { escapeValue: false },
});

document.documentElement.lang = lng;
i18next.on("languageChanged", (next) => {
  localStorage.setItem(STORAGE_KEY, next);
  document.documentElement.lang = next;
});

export default i18next;
