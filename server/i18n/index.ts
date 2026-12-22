import type { Request } from "express";
import { LOCALES, type Locale, localeFromTag } from "../../src/i18n/locales.ts";

export type Catalog = Record<string, Record<string, string>>;
export type Catalogs = Record<Locale, Catalog>;

/** Every `server/i18n/messages/<area>.ts` adds its own namespace, keyed by file name. */
const messages: Catalogs = { "en-CA": {}, "fr-CA": {}, "es-419": {} };
const dir = new URL("./messages/", import.meta.url).pathname;
for (const file of new Bun.Glob("*.ts").scanSync(dir)) {
  if (file.startsWith(".")) continue;
  const namespace = file.slice(0, -3);
  const catalog = ((await import(/* @vite-ignore */ `./messages/${file}`)) as { default: Record<Locale, Record<string, string>> })
    .default;
  for (const locale of LOCALES) messages[locale][namespace] = catalog[locale];
}

export { messages };

/** `namespace.key` with `{{name}}` placeholders. An unknown key comes back unchanged. */
export function t(locale: Locale, key: string, params?: Record<string, unknown>): string {
  const dot = key.indexOf(".");
  const namespace = key.slice(0, dot);
  const name = key.slice(dot + 1);
  const text = messages[locale][namespace]?.[name] ?? messages["en-CA"][namespace]?.[name];
  if (text === undefined) return key;
  return text.replace(/\{\{(\w+)\}\}/g, (_, p: string) => String(params?.[p] ?? ""));
}

/** The language of a request: the app's own header first, then the browser's preference. */
export function localeOf(req: Request): Locale {
  return localeFromTag(req.get("x-locale") || req.get("accept-language")?.split(",")[0]);
}
