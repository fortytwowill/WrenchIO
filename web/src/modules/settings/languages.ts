import i18next from "i18next";

/** Language codes the Atlas API accepts (see the Language enum). Labels come from the browser, in the UI language. */
const TAGS: Record<string, string> = {
  EN: "en",
  FR: "fr",
  TR: "tr",
  ES: "es",
  PT_BR: "pt-BR",
  PL: "pl",
  DE: "de",
  AR: "ar",
  IT: "it",
  SV: "sv",
  RU: "ru",
  PT: "pt",
  HU: "hu",
  NL: "nl",
  ZH_CN: "zh-CN",
  ZH: "zh",
  BA: "ba",
  JA: "ja",
};

export function languageOptions() {
  const names = new Intl.DisplayNames(i18next.language, { type: "language" });
  return Object.entries(TAGS).map(([value, tag]) => ({ value, label: names.of(tag) ?? value }));
}
