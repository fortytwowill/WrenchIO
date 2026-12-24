/** In-app notifications, written in each recipient's language. */
import { inArray } from "drizzle-orm";
import { localeFromTag } from "../../src/i18n/locales.ts";
import { companySettings, company, db, generalPreferences, notification, ownUser } from "../db/index.ts";
import { eq } from "drizzle-orm";
import { t } from "../i18n/index.ts";
import { actorOrNull } from "./context.ts";
import { Language, NotificationType } from "./enums.ts";
import { reportError, withoutQueryValues } from "./sentry.ts";

export interface Notice {
  userIds: number[];
  type: NotificationType;
  /** Id of the work order, request, asset… the notice links to. */
  resourceId: number;
  /** i18n key under `notifications.` plus its parameters; rendered in each recipient's language. */
  messageKey: string;
  params?: Record<string, unknown>;
  /** Java skips the person who caused the notice, except for a few single notifications. */
  includeActor?: boolean;
}

/** Like Java's asynchronous notifier, a failure is reported and never reaches the caller. */
export async function notify(notice: Notice): Promise<void> {
  const current = actorOrNull();
  const ids = [...new Set(notice.userIds)].filter((id) => notice.includeActor || id !== current?.id);
  if (!ids.length) return;
  const key = `notifications.${notice.messageKey.replace(/^notifications\./, "")}`;
  try {
    const users = await db
      .select({ id: ownUser.id, language: ownUser.language, companyLanguage: generalPreferences.language })
      .from(ownUser)
      .leftJoin(company, eq(company.id, ownUser.companyId))
      .leftJoin(companySettings, eq(companySettings.id, company.companySettingsId))
      .leftJoin(generalPreferences, eq(generalPreferences.id, companySettings.generalPreferencesId))
      .where(inArray(ownUser.id, ids));
    if (!users.length) return;
    await db.insert(notification).values(
      users.map((user) => {
        const language = user.language ?? user.companyLanguage;
        const locale = localeFromTag(language == null ? null : Language[language]);
        const params = { ...notice.params };
        if (typeof params.status === "string") {
          const status = t(locale, `notifications.status_${params.status}`);
          if (!status.startsWith("notifications.")) params.status = status;
        }
        return {
          userId: user.id,
          message: t(locale, key, params).slice(0, 255),
          notificationType: NotificationType.indexOf(notice.type),
          resourceId: notice.resourceId,
          seen: false,
          createdBy: current?.id ?? null,
          updatedBy: current?.id ?? null,
        };
      }),
    );
  } catch (error) {
    console.error(`[notify] ${key} failed`, withoutQueryValues(error));
    reportError(error);
  }
}
