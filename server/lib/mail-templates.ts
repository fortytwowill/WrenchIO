/** The Thymeleaf mail templates of the Java app as functions. Every inserted value is escaped. */
import type { Locale } from "../../src/i18n/locales.ts";
import { t } from "../i18n/index.ts";

export const BRAND = "WrenchIO";
const COLOR = "#5569ff";

type Params = Record<string, unknown>;

export const escapeHtml = (value: unknown): string =>
  String(value ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Comment text with `@[Name](user:5)` mentions turned into links to the person. */
function commentHtml(content: unknown, appUrl: string): string {
  return escapeHtml(content)
    .replace(
      /@\[(.*?)\]\(user:(\d+)\)/g,
      (_, name: string, id: string) => `<a href="${escapeHtml(appUrl)}/app/people-teams/people/${id}">@${name}</a>`,
    )
    .replace(/\n/g, "<br>");
}

interface Layout {
  /** `email.<key>` for the big heading. */
  title: string;
  /** `email.<key>` for the inbox preview line. */
  preheader: string;
  message: (params: Params) => string;
  button?: { label: string; link: string };
  /** Values listed one per line, each labelled `email.bugReport_<name>`, instead of a sentence. */
  fields?: string[];
}

const BUG_REPORT_FIELDS = [
  "id", "title", "description", "steps", "expected", "actual", "reporter", "pageUrl", "appVersion",
  "serverVersion", "browser", "os", "viewport", "language", "userAgent", "timestamp", "receivedAt",
];

const details = (link: string) => ({ label: "seeDetails", link });
const same = (key: string) => ({ title: key, preheader: key });
const header = (key: string) => ({ title: key, preheader: `${key}Header` });
const fixed = (key: string) => () => key;

/** A sentence the caller already built (`params.message`), or one built here in the reader's language. */
const given = (name: string, fallbackKey: string) => (p: Params) => (p[name] == null ? fallbackKey : "");

const TEMPLATES: Record<string, Layout> = {
  "approved-request": { ...same("newWorkOrder"), message: fixed("approvedRequestMessage"), button: details("workOrderLink") },
  "coming-work-order": { ...header("comingWorkOrder"), message: fixed("comingWorkOrderMessage"), button: details("pmLink") },
  "comment-updated": { ...header("commentUpdated"), message: fixed("commentUpdatedMessage"), button: details("commentLink") },
  "delete-account": {
    ...same("deleteAccountHeader"),
    message: (p) => (p.ownsCompany ? "deleteAccountCompanyMessage" : "deleteAccountMessage"),
    button: { label: "confirmDelete", link: "deleteConfirmLink" },
  },
  "deleted-work-order": { ...same("deletedWorkOrder"), message: fixed("deletedWorkOrderMessage"), button: details("workOrdersLink") },
  invite: {
    title: "inviteTitle",
    preheader: "inviteHeader",
    message: fixed("inviteMessage"),
    button: { label: "joinCompany", link: "joinLink" },
  },
  "low-stock": { ...header("lowStock"), message: fixed("lowStockMessage"), button: details("partLink") },
  "new-comment": { ...header("newComment"), message: fixed("newCommentMessage"), button: details("commentLink") },
  "new-purchase-order": {
    ...header("newPurchaseOrder"),
    message: given("message", "notifications.newPurchaseOrder"),
    button: details("purchaseOrderLink"),
  },
  "new-request": { ...header("newRequest"), message: fixed("newRequestMessage"), button: details("requestLink") },
  "new-work-order": { ...header("newWorkOrder"), message: fixed("newWorkOrderMessage"), button: details("workOrderLink") },
  "rejected-request": { ...same("rejectedRequest"), message: fixed("rejectedRequestMessage"), button: details("requestLink") },
  "requester-update": {
    ...header("requestUpdate"),
    message: given("message", "notifications.requestUpdate"),
    button: details("workOrderLink"),
  },
  "reset-password": {
    ...same("resetPwdHeader"),
    message: (p) => (p.deletesKeys === true ? "resetPwdKeysMessage" : "resetPwdMessage"),
    button: { label: "confirmReset", link: "url" },
  },
  signup: {
    title: "welcome",
    preheader: "signupHeader",
    message: fixed("happyToWelcome"),
    button: { label: "verifyAccount", link: "verifyTokenLink" },
  },
  "signup-taken": {
    ...same("signupTakenHeader"),
    message: fixed("signupTakenMessage"),
    button: { label: "signIn", link: "signInLink" },
  },
  "work-order-report-email": {
    ...header("workOrderReport"),
    message: given("messageBody", "email.workOrderReportMessage"),
  },
  "bug-report": { ...same("bugReport"), message: fixed(""), fields: BUG_REPORT_FIELDS },
};

function content(layout: Layout, locale: Locale, params: Params, escaped: Params): string {
  if (layout.fields)
    return layout.fields
      .map(
        (name) =>
          `<b>${escapeHtml(t(locale, `email.bugReport_${name}`))}</b><br><span style="white-space: pre-wrap; overflow-wrap: anywhere;">${escapeHtml(params[name] ?? "—")}</span>`,
      )
      .join("<br><br>");
  const key = layout.message(params);
  // The sentence was supplied by the caller: plain text, so escape all of it.
  if (!key) return escapeHtml(params.message ?? params.messageBody).replace(/\n/g, "<br>");
  return t(locale, key.includes(".") ? key : `email.${key}`, escaped);
}

export function renderMail(template: string, locale: Locale, params: Params, appUrl: string): string {
  const layout = TEMPLATES[template];
  if (!layout) throw new Error(`Unknown mail template: ${template}`);
  const plain: Params = { brand: BRAND, title: params.workOrderTitle, ...params };
  if (typeof plain.status === "string") {
    const translated = t(locale, `notifications.status_${plain.status}`);
    if (!translated.startsWith("notifications.")) plain.status = translated;
  }
  const escaped: Params = Object.fromEntries(Object.entries(plain).map(([k, v]) => [k, escapeHtml(v)]));
  if ("commentContent" in plain) escaped.commentContent = commentHtml(plain.commentContent, appUrl);

  const text = (key: string) => escapeHtml(t(locale, `email.${key}`, plain));
  const link = layout.button && String(plain[layout.button.link] ?? "");
  const font = "font-family: 'Lato', Helvetica, Arial, sans-serif;";
  const row = (bg: string, inner: string) => `<tr><td bgcolor="${bg}" align="center" style="padding: 0 10px;">
<table border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width: 600px;">${inner}</table></td></tr>`;
  const button =
    layout.button && /^https?:\/\//i.test(link!)
      ? `<tr><td bgcolor="#ffffff" align="center" style="padding: 20px 30px 60px;">
<a href="${escapeHtml(link)}" target="_blank" style="${font} font-size: 20px; color: #ffffff; background-color: ${COLOR}; text-decoration: none; padding: 15px 25px; border-radius: 8px; display: inline-block;">${text(layout.button.label)}</a></td></tr>`
      : "";

  return `<!DOCTYPE html>
<html lang="${locale}"><head><meta http-equiv="Content-Type" content="text/html; charset=utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="background-color: #f4f4f4; margin: 0; padding: 0;">
<div style="display: none; max-height: 0; max-width: 0; opacity: 0; overflow: hidden;">${text(layout.preheader)}</div>
<table border="0" cellpadding="0" cellspacing="0" width="100%">
<tr><td bgcolor="${COLOR}" style="padding: 40px 10px;"></td></tr>
${row(COLOR, `<tr><td bgcolor="#ffffff" align="center" style="padding: 40px 20px 20px; border-radius: 8px 8px 0 0; color: #111111; ${font}">
<h1 style="font-size: 40px; font-weight: 400; margin: 2px;">${text(layout.title)}</h1>
<img src="${escapeHtml(appUrl)}/icon-192.png" width="150" height="150" alt="${BRAND}" style="display: block; border: 0; border-radius: 8px;"/></td></tr>`)}
${row("#f4f4f4", `<tr><td bgcolor="#ffffff" align="left" style="padding: 20px 30px 40px; color: #666666; ${font} font-size: 18px; line-height: 25px;">
<p style="margin: 0;">${content(layout, locale, plain, escaped)}</p></td></tr>${button}
<tr><td bgcolor="#ffffff" align="left" style="padding: 0 30px 40px; border-radius: 0 0 8px 8px; color: #666666; ${font} font-size: 18px; line-height: 25px;">
<p style="margin: 0;">${text("team")}</p></td></tr>`)}
</table></body></html>`;
}
