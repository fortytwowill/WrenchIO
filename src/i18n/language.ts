import type { Language } from "../../server/lib/enums";
import { LOCALE_NAMES, LOCALES, localeFromTag } from "../../server/i18n/locales";

/** The server's code for a language the app offers. */
export const languageCode = (tag: string) => localeFromTag(tag).slice(0, 2).toUpperCase() as Language;

/** Each language named in itself. */
export const languageOptions = () => LOCALES.map((l) => ({ value: languageCode(l), label: LOCALE_NAMES[l] }));
