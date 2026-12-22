import { LOCALE_NAMES, LOCALES } from "../../i18n/locales";

/** The server's Language values (EN, FR, ES), each named in its own language. */
export const languageOptions = () => LOCALES.map((l) => ({ value: l.slice(0, 2).toUpperCase(), label: LOCALE_NAMES[l] }));
