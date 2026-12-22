// EN and FR. Each module owns its strings in modules/<name>/locales.ts and
// gets its own namespace, so modules never edit a shared file.
import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import common from "./common";

type Strings = { en: Record<string, unknown>; fr: Record<string, unknown> };
const modules = import.meta.glob<Strings>("../modules/*/locales.ts", { eager: true, import: "default" });

const en: Record<string, Record<string, unknown>> = { common: common.en };
const fr: Record<string, Record<string, unknown>> = { common: common.fr };
for (const [file, strings] of Object.entries(modules)) {
  const ns = file.split("/")[2]!;
  en[ns] = strings.en;
  fr[ns] = strings.fr;
}

const saved = localStorage.getItem("language");
const lng = saved ?? (navigator.language.startsWith("fr") ? "fr" : "en");

void i18next.use(initReactI18next).init({
  lng,
  fallbackLng: "en",
  defaultNS: "common",
  resources: { en, fr },
  interpolation: { escapeValue: false },
});

document.documentElement.lang = lng;
i18next.on("languageChanged", (next) => {
  localStorage.setItem("language", next);
  document.documentElement.lang = next;
});

export default i18next;
