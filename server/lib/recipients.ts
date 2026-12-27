/** The language of the people notices and mail go to. */
import { eq, sql, type SQL } from "drizzle-orm";
import { company, companySettings, db, generalPreferences, ownUser } from "../db/index.ts";
import { t } from "../i18n/index.ts";
import { type Locale, localeFromTag } from "../i18n/locales.ts";
import { Language } from "./enums.ts";

/** The locale of a stored `Language` index; none means the default locale. */
export const localeOfLanguage = (index: number | null | undefined): Locale => localeFromTag(index == null ? null : Language[index]);

/** People with their own language, else their company's. */
export const recipients = (where: SQL) =>
  db
    .select({
      id: ownUser.id,
      email: ownUser.email,
      language: sql<number | null>`coalesce(${ownUser.language}, ${generalPreferences.language})`,
    })
    .from(ownUser)
    .leftJoin(company, eq(company.id, ownUser.companyId))
    .leftJoin(companySettings, eq(companySettings.id, company.companySettingsId))
    .leftJoin(generalPreferences, eq(generalPreferences.id, companySettings.generalPreferencesId))
    .where(where);

/** A work order status in words; any other text stays as it is. */
export function statusLabel(locale: Locale, status: string): string {
  const key = `notifications.status_${status}`;
  const label = t(locale, key);
  return label === key ? status : label;
}
