/** In-app notifications, written in each recipient's language. */
import { inArray } from "drizzle-orm";
import { db, notification, ownUser } from "../db/index.ts";
import { t } from "../i18n/index.ts";
import { actorOrNull } from "./context.ts";
import { NotificationType } from "./enums.ts";
import { localeOfLanguage, recipients, statusLabel } from "./recipients.ts";
import { logFailure } from "./sentry.ts";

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
    const users = await recipients(inArray(ownUser.id, ids));
    if (!users.length) return;
    await db.insert(notification).values(
      users.map((user) => {
        const locale = localeOfLanguage(user.language);
        const params = { ...notice.params };
        if (typeof params.status === "string") params.status = statusLabel(locale, params.status);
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
    logFailure(error, `[notify] ${key} failed`);
  }
}
