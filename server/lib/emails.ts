/**
 * Outgoing e-mail. Text comes from `server/i18n/messages/email.ts` in each recipient's language.
 * Like Java's asynchronous mailer, a delivery failure is reported and never reaches the caller.
 */
import { inArray } from "drizzle-orm";
import { createTransport } from "nodemailer";
import addressparser from "nodemailer/lib/addressparser";
import type { Locale } from "../i18n/locales.ts";
import { config } from "../config.ts";
import { ownUser } from "../db/index.ts";
import { t } from "../i18n/index.ts";
import { BRAND, renderMail } from "./mail-templates.ts";
import { localeOfLanguage, recipients } from "./recipients.ts";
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

/** The addresses in what someone typed as one, such as a customer's "a@example.com; b@example.com". */
export const addressesIn = (typed: string): string[] => addressparser(typed, { flatten: true }).flatMap(({ address }) => (address ? [address] : []));

async function byLanguage(to: string[], fallback: Locale): Promise<Map<Locale, string[]>> {
  const users = await recipients(inArray(ownUser.email, to));
  const known = new Map(users.map((u) => [u.email, u.language == null ? fallback : localeOfLanguage(u.language)]));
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
  // No mail server: say what would have gone out. Logs never carry addresses, subjects, links or tokens.
  if (!transport) return void console.log(`[mail] ${mail.template} to ${mail.to.length} recipient(s) (SMTP_URL not set)`);
  try {
    const attachments = mail.attachments?.map((a) => ({ ...a, content: Buffer.from(a.content) }));
    for (const [locale, recipients] of await byLanguage([...new Set(mail.to.flatMap(addressesIn))], mail.locale)) {
      const subject = t(locale, mail.subjectKey, { brand: BRAND, ...mail.params });
      const html = renderMail(mail.template, locale, mail.params, config.APP_URL);
      // One message each, so recipients do not see one another's addresses.
      for (const to of recipients) {
        await transport.sendMail({ from: config.EMAIL_FROM, to, subject, html, attachments });
      }
    }
  } catch (error) {
    // A mail server's answer names the address it refused.
    // Nothing may throw here: a mail that fails must not fail the request.
    const { code, message } = (error ?? {}) as { code?: string; message?: string };
    const failure = new Error(`[mail] ${mail.template} failed: ${code ?? ""} ${String(message).replace(/[^\s<>"']+@[^\s<>"']+/g, "<address>")}`);
    console.error(failure.message);
    reportError(failure);
  }
}

export async function sendPasswordReset(email: string, url: string, deletesKeys = false): Promise<void> {
  await sendMail({ to: [email], subjectKey: "email.resetSubject", template: "reset-password", params: { url, deletesKeys }, locale: "en-CA" });
}
