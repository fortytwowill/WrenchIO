import { z } from "zod";
import { loadEnv } from "./env.ts";

loadEnv();

/** An empty value means the default; anything but "true" or "false" stops the server. */
const flag = (fallback = false) =>
  z
    .enum(["true", "false", ""])
    .default("")
    .transform((v) => (v === "" ? fallback : v === "true"));
const withoutTrailingSlash = (url: string) => url.replace(/\/+$/, "");
const optional = z
  .string()
  .default("")
  .transform((v) => v.trim() || undefined);
const int = (fallback: number) => z.coerce.number().int().positive().default(fallback);

const schema = z.object({
  NODE_ENV: z.string().default("development"),
  PORT: int(3201),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  /** The address people open. Used for links in e-mails and for the origin check. */
  APP_URL: z.url().default("http://localhost:5190").transform(withoutTrailingSlash),
  /** Extra origins allowed to call the API with cookies, comma separated. */
  TRUSTED_ORIGINS: z.string().default(""),
  TRUST_PROXY: optional,
  BETTER_AUTH_SECRET: z.string().min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
  SUPER_ADMIN_PASSWORD: optional,

  S3_ENDPOINT: z.string().default("http://localhost:9010"),
  /** Set when browsers can reach object storage directly. Otherwise the app proxies /storage. */
  S3_PUBLIC_ENDPOINT: optional,
  S3_BUCKET: z.string().default("wrenchio"),
  S3_REGION: z.string().default("us-east-1"),
  S3_ACCESS_KEY_ID: z.string().default(""),
  S3_SECRET_ACCESS_KEY: z.string().default(""),

  SMTP_URL: optional,
  EMAIL_FROM: z.string().default("WrenchIO <no-reply@wrenchio.local>"),
  EMAIL_NOTIFICATIONS: flag(),
  INVITATION_VIA_EMAIL: flag(),

  OAUTH2_PROVIDER: optional,
  OAUTH2_CLIENT_ID: optional,
  OAUTH2_CLIENT_SECRET: optional,
  OAUTH2_DISCOVERY_URL: optional,

  LDAP_URL: optional,
  LDAP_BASE_DN: z.string().default(""),
  LDAP_MANAGER_DN: z.string().default(""),
  LDAP_MANAGER_PASSWORD: z.string().default(""),
  LDAP_USER_SEARCH_BASE: z.string().default(""),
  LDAP_USER_SEARCH_FILTER: z.string().default("(uid={0})"),
  LDAP_GROUP_ROLE_MAPPINGS: z.string().default(""),
  LDAP_DEFAULT_ROLE: z.string().default("TECHNICIAN"),
  LDAP_EMAIL_ATTRIBUTE: z.string().default("mail"),
  LDAP_FIRST_NAME_ATTRIBUTE: z.string().default("givenName"),
  LDAP_LAST_NAME_ATTRIBUTE: z.string().default("sn"),
  LDAP_PHONE_ATTRIBUTE: z.string().default("telephoneNumber"),
  LDAP_JOB_TITLE_ATTRIBUTE: z.string().default("title"),
  LDAP_SYNC_ENABLED: flag(),
  LDAP_SYNC_CRON: z.string().default("0 0,12 * * *"),
  LDAP_SYNC_CREATE: flag(true),
  LDAP_SYNC_UPDATE: flag(true),
  LDAP_SYNC_DISABLE: flag(),
  LDAP_ATTR_USERNAME: z.string().default("uid"),
  LDAP_OBJECT_CLASS: z.string().default("inetOrgPerson"),
  LDAP_ORG_ADMIN: z.string().default(""),

  PASSWORD_MIN_LENGTH: int(12),
  PASSWORD_MAX_LENGTH: int(128),
  PASSWORD_CHECK_COMMON: flag(true),
  /** E-mail addresses allowed to create a new company, comma separated. Empty: anyone. */
  ALLOWED_ORGANIZATION_ADMINS: z.string().default(""),
  RECAPTCHA_SITE_KEY: optional,
  RECAPTCHA_SECRET_KEY: optional,

  /** Receives bug reports by e-mail. Reports are stored even when empty. */
  BUG_REPORT_EMAIL: optional,
  BUG_REPORT_MAX_ATTACHMENTS: int(5),
  BUG_REPORT_MAX_ATTACHMENT_MB: int(5),
  UPLOAD_MAX_FILE_MB: int(35),

  /** Limits per signed-in person or API key, and per address before sign-in. */
  RATE_LIMIT_ENABLED: flag(true),
  AI_ALLOW_PRIVATE_ENDPOINTS: flag(),
  SENTRY_DSN: optional,
  APP_VERSION: z.string().default("dev"),
});

export const config = schema.parse(process.env);
/** The single sign-on provider, when it is configured. */
export const ssoProviderId = (): string | undefined =>
  config.OAUTH2_CLIENT_ID && config.OAUTH2_CLIENT_SECRET && config.OAUTH2_PROVIDER
    ? config.OAUTH2_PROVIDER.toLowerCase()
    : undefined;
/** Google and a single Microsoft tenant own the addresses they send; any other provider must say it verified one. */
export const trustedSsoProviders = (): string[] => {
  const id = ssoProviderId();
  return id === "google" || id === "microsoft" ? [id] : [];
};
/** Those whose word alone proves an address. Microsoft's does not: it has to say so for each one (xms_edov). */
export const addressProvingProviders = (): string[] => trustedSsoProviders().filter((id) => id !== "microsoft");
export const isProduction = config.NODE_ENV === "production";
export const trustedOrigins = [
  config.APP_URL,
  ...config.TRUSTED_ORIGINS.split(",").map((o) => o.trim()),
]
  .filter(Boolean)
  .map(withoutTrailingSlash);
