/**
 * Outgoing e-mail. Text comes from `server/i18n/messages/email.ts` in each recipient's language.
 * Like Java's asynchronous mailer, a delivery failure is reported and never reaches the caller.
 */
import { eq, inArray } from "drizzle-orm";
import { createTransport } from "nodemailer";
import { type Locale, localeFromTag } from "../../src/i18n/locales.ts";
import { config } from "../config.ts";
import { company, companySettings, db, generalPreferences, ownUser } from "../db/index.ts";
import { t } from "../i18n/index.ts";
import { BRAND, renderMail } from "./mail-templates.ts";
import { Language } from "./enums.ts";
import { reportError } from "./sentry.ts";

export interface Mail {
  to: string[];
  /** `email.<name>` subject key, e.g. `email.invitationSubject`. */
  subjectKey: string;
  /** Template name. */
  template: string;
  params: Record<string, unknown>;
  /** For addresses that belong to no user (customers, invitees). Users get their own language. */
  locale: Locale;
  attachments?: { filename: string; content: Uint8Array; contentType: string }[];
}

const transport = config.SMTP_URL
  ? createTransport({ url: config.SMTP_URL, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 30_000 })
  : null;

async function byLanguage(to: string[], fallback: Locale): Promise<Map<Locale, string[]>> {
  const users = await db
    .select({ email: ownUser.email, language: ownUser.language, companyLanguage: generalPreferences.language })
    .from(ownUser)
    .leftJoin(company, eq(company.id, ownUser.companyId))
    .leftJoin(companySettings, eq(companySettings.id, company.companySettingsId))
    .leftJoin(generalPreferences, eq(generalPreferences.id, companySettings.generalPreferencesId))
    .where(inArray(ownUser.email, to));
  const known = new Map(
    users.map((u) => {
      const language = u.language ?? u.companyLanguage;
      return [u.email, language == null ? fallback : localeFromTag(Language[language])];
    }),
  );
  const groups = new Map<Locale, string[]>();
  for (const email of to) {
    const locale = known.get(email) ?? fallback;
    groups.set(locale, [...(groups.get(locale) ?? []), email]);
  }
  return groups;
}

export async function sendMail(mail: Mail): Promise<void> {
  // Bug reports go to the operator, so the switch for user notifications does not apply.
  if ((!config.EMAIL_NOTIFICATIONS && mail.template !== "bug-report") || !mail.to.length) return;
  // No mail server: say what would have gone out, never links or tokens.
  if (!transport) {
    const subject = t(mail.locale, mail.subjectKey, { brand: BRAND, ...mail.params });
    return void console.log(`[mail] "${subject}" to ${mail.to.join(", ")} (SMTP_URL not set)`);
  }
  try {
    const appUrl = config.APP_URL.replace(/\/+$/, "");
    const attachments = mail.attachments?.map((a) => ({ ...a, content: Buffer.from(a.content) }));
    for (const [locale, recipients] of await byLanguage(mail.to, mail.locale)) {
      const subject = t(locale, mail.subjectKey, { brand: BRAND, ...mail.params });
      const html = renderMail(mail.template, locale, mail.params, appUrl);
      // One message each, so recipients do not see one another's addresses.
      for (const to of recipients) {
        await transport.sendMail({ from: config.EMAIL_FROM, to, subject, html, attachments });
      }
    }
  } catch (error) {
    console.error(`[mail] "${mail.subjectKey}" (${mail.template}) failed`, error);
    reportError(error);
  }
}

export async function sendPasswordReset(email: string, url: string, deletesKeys = false): Promise<void> {
  await sendMail({ to: [email], subjectKey: "email.resetSubject", template: "reset-password", params: { url, deletesKeys }, locale: "en-CA" });
}
