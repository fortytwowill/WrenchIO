# Environment

All settings are environment variables. Put them in `.env` at the repository root
(start from `.env.example`). Never commit `.env`. The server reads and checks them at start
(`server/config.ts`) and refuses to start when a required one is missing or invalid.

## Required

| Variable | Meaning |
|---|---|
| `APP_URL` | The address people open. Used for links in e-mails and for the cross-site request check. `http://localhost:3201` for the container, `http://localhost:5190` with `bun run dev`. |
| `BETTER_AUTH_SECRET` | Signs sessions. At least 32 characters (`openssl rand -base64 32`). Changing it signs everyone out. |
| `DATABASE_URL` | The server's login, which row-level security applies to. The server refuses to start as a superuser. Compose builds it from `APP_DB_PASSWORD`. |
| `MIGRATION_DATABASE_URL` | The database owner, for the migrate step only. Compose builds it from the `POSTGRES_*` values. |
| `AI_ALLOW_PRIVATE_ENDPOINTS` | Lets the AI assistant use an `http` or private-network provider address (a local model server). Off by default: only public `https` addresses are used. |
| `APP_DB_PASSWORD` | Compose only: the password of the server's login, `wrenchio_app`. |
| `POSTGRES_USER`, `POSTGRES_PASSWORD` | Compose only: account of the bundled database. |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Object storage keys, also the root account of the bundled MinIO (secret of 8 characters or more). They must be allowed to list the bucket, not only to read, write and delete. |

## Database over a network

The bundled database is reached inside the Compose network and needs no TLS. For a database on another
host, end both `DATABASE_URL` and `MIGRATION_DATABASE_URL` with `?sslmode=verify-full`, plus
`&sslrootcert=/path/to/ca.pem` when a private authority signed its certificate.

Use `verify-full` and nothing weaker. The server has two database drivers and they read the other modes
differently: with `require`, the query driver (postgres.js) encrypts without checking the certificate,
while the job queue's driver (node-postgres) checks it. `compose.yaml` builds both URLs for the bundled
database, so an outside database means overriding them.

## Server

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `3201` | Port the server listens on. The container always uses 3201; use `APP_PORT` to publish another. |
| `TRUSTED_ORIGINS` | empty | Extra origins allowed to call the API with cookies, comma separated. |
| `TRUST_PROXY` | off | Behind a reverse proxy: hop count or CIDR. Without it every visitor shares the proxy's address for rate limits. |
| `RATE_LIMIT_ENABLED` | `true` | 100 requests a minute and 1000 an hour for each person or API key, and the limits on anonymous API calls. `false` turns these off; sign-in, password reset, invitation mail, report mail and upload limits stay. |
| `SUPER_ADMIN_PASSWORD` | random | Password of the platform administrator `superadmin@test.com`, 12 characters or more. |
| `SENTRY_DSN` | empty | Error reporting. |
| `APP_VERSION` | `dev` | Shown in bug reports. Compose sets it from `WRENCHIO_TAG`. |

## Object storage

| Variable | Default | Meaning |
|---|---|---|
| `S3_ENDPOINT` | host `http://localhost:9010`, compose `http://minio:9000` | Any S3-compatible service. |
| `S3_PUBLIC_ENDPOINT` | empty | Set only when browsers can reach storage directly. Otherwise the app serves files under `/storage`. |
| `S3_BUCKET` | `wrenchio` | Bucket name. Upgraded installations keep their old one (`atlas-bucket`). |
| `S3_REGION` | `us-east-1` | Region. |

For Google Cloud Storage use `S3_ENDPOINT=https://storage.googleapis.com` with HMAC
interoperability keys.

## E-mail

| Variable | Default | Meaning |
|---|---|---|
| `SMTP_URL` | empty | `smtp://user:password@host:587`. |
| `EMAIL_FROM` | `WrenchIO <no-reply@wrenchio.local>` | Sender. |
| `EMAIL_NOTIFICATIONS` | `false` | Send e-mail. Needed for every message except bug reports, including password resets and invitations. |
| `INVITATION_VIA_EMAIL` | `false` | Send invitations by e-mail, and confirm a new company's address by e-mail. Sign-up then answers the same for an address that already has an account, and mails its owner a notice. Needs `EMAIL_NOTIFICATIONS=true`. |

## Sign-up and passwords

| Variable | Default | Meaning |
|---|---|---|
| `ALLOWED_ORGANIZATION_ADMINS` | anyone | E-mail addresses allowed to create a company, comma separated. Empty also admits single sign-on users, one company per e-mail domain; a listed address is not held to that. |
| `PASSWORD_MIN_LENGTH` / `PASSWORD_MAX_LENGTH` | `12` / `128` | Rules for new passwords. |
| `PASSWORD_CHECK_COMMON` | `true` | Refuse well-known passwords. |
| `RECAPTCHA_SITE_KEY`, `RECAPTCHA_SECRET_KEY` | empty | Challenge on the public request portal. |

## Single sign-on

Set the first three to turn it on. Register `<APP_URL>/api/auth/callback/<provider>` as the
redirect address at the identity provider.

While it is on, a new company is created only by signing in through the provider; signing up with a
password only joins a company, through an invitation. It joins an existing password account only when
that account's address is proven: by an invitation sent by mail or by a password reset. Where no mail
can be sent, run `bun run auth:prove <email>` on the server (`bun server/prove-address.ts <email>` in
the container) for an account you know belongs to that address. It keeps its password.

| Variable | Meaning |
|---|---|
| `OAUTH2_PROVIDER` | `google`, `microsoft`, or a name for another OpenID Connect provider. |
| `OAUTH2_CLIENT_ID`, `OAUTH2_CLIENT_SECRET` | Client credentials. |
| `OAUTH2_DISCOVERY_URL` | Required for every provider except `google`. |

For Microsoft use your own tenant:
`https://login.microsoftonline.com/<tenant-id>/v2.0/.well-known/openid-configuration`. The shared
`common` endpoint is refused. To let people join an account that already exists, add the optional claim
`xms_edov` to the ID token of the app registration: without it Microsoft does not say whether the address
was verified, and only new accounts and accounts already joined can sign in. An account opened with an
address Microsoft did not verify passes to whoever signs in with that address verified. A provider other
than Google or Microsoft must send `email_verified`
for a person to sign in: to open a company the first time, or to join an account that already exists.

## LDAP

Setting `LDAP_URL` turns LDAP sign-in on. See [DEPLOYMENT.md](DEPLOYMENT.md#ldap).

| Variable | Default | Meaning |
|---|---|---|
| `LDAP_URL` | empty | `ldaps://host`. |
| `LDAP_ORG_ADMIN` | empty | Required with LDAP: e-mail of the company owner that directory users join. |
| `LDAP_BASE_DN` | empty | Base of the directory. |
| `LDAP_MANAGER_DN`, `LDAP_MANAGER_PASSWORD` | empty | Account used to search. |
| `LDAP_USER_SEARCH_BASE` | empty | Bases below the base DN, separated by `\|`. |
| `LDAP_USER_SEARCH_FILTER` | `(uid={0})` | `{0}` is the typed user name. |
| `LDAP_GROUP_ROLE_MAPPINGS` | empty | `ou=ROLE_CODE` pairs separated by `\|`. |
| `LDAP_DEFAULT_ROLE` | `TECHNICIAN` | Role when no mapping matches. |
| `LDAP_ATTR_USERNAME`, `LDAP_OBJECT_CLASS` | `uid`, `inetOrgPerson` | Directory schema. |
| `LDAP_EMAIL_ATTRIBUTE`, `LDAP_FIRST_NAME_ATTRIBUTE`, `LDAP_LAST_NAME_ATTRIBUTE` | `mail`, `givenName`, `sn` | Attribute names. |
| `LDAP_PHONE_ATTRIBUTE`, `LDAP_JOB_TITLE_ATTRIBUTE` | `telephoneNumber`, `title` | Attribute names. |
| `LDAP_SYNC_ENABLED` | `false` | Scheduled synchronization. |
| `LDAP_SYNC_CRON` | `0 0,12 * * *` | Five-field cron. |
| `LDAP_SYNC_CREATE`, `LDAP_SYNC_UPDATE` | `true` | Add and update people. |
| `LDAP_SYNC_DISABLE` | `false` | Disable people who left the directory, which ends their API keys, and enable them when they are back. Someone an administrator disabled stays disabled. A directory search that returns no entries at all skips the sync and disables nobody. |

## Uploads and bug reports

| Variable | Default | Meaning |
|---|---|---|
| `UPLOAD_MAX_FILE_MB` | `35` | Largest uploaded file. |
| `BUG_REPORT_EMAIL` | empty | Also send reports by e-mail. They are always stored. |
| `BUG_REPORT_MAX_ATTACHMENTS` | `5` | Screenshots in one report. |
| `BUG_REPORT_MAX_ATTACHMENT_MB` | `5` | Largest screenshot. |

## Compose and development only

| Variable | Default | Meaning |
|---|---|---|
| `POSTGRES_DB` | `wrenchio` | Database name. |
| `APP_PORT`, `POSTGRES_PORT`, `MINIO_PORT` | `3201`, `5440`, `9010` | Published ports. |
| `MAILPIT_SMTP_PORT`, `MAILPIT_UI_PORT` | `1026`, `8026` | Development mail catcher. |
| `WRENCHIO_TAG` | `local` | Image tag and reported version. |
| `VITE_WEB_PORT`, `VITE_API_PROXY_TARGET` | `5190`, `http://localhost:3201` | Development web server. |
| `SEED_URL` | `http://localhost:3201` | Server used by `bun run db:seed`. |

Test variables are in [TESTING.md](TESTING.md).

## Names that changed from Atlas CMMS

| Before | Now |
|---|---|
| `PUBLIC_SERVER_URL`, `PUBLIC_FRONT_URL`, `PUBLIC_API_URL` | `APP_URL` |
| `POSTGRES_PWD`, `DB_URL`, `DB_USER`, `DB_PWD` | `POSTGRES_PASSWORD`, `DATABASE_URL` |
| `JWT_SECRET_KEY` | `BETTER_AUTH_SECRET` (use a new value) |
| `MINIO_USER`, `MINIO_PASSWORD`, `MINIO_ENDPOINT`, `MINIO_BUCKET` | `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_ENDPOINT`, `S3_BUCKET` |
| `PUBLIC_MINIO_ENDPOINT` | `S3_PUBLIC_ENDPOINT` (leave empty to use `/storage`) |
| `STORAGE_TYPE`, `GCP_*` | S3 settings with HMAC keys |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PWD`, `SENDGRID_*`, `MAIL_TYPE` | `SMTP_URL` |
| `SMTP_FROM` | `EMAIL_FROM` |
| `ENABLE_EMAIL_NOTIFICATIONS` | `EMAIL_NOTIFICATIONS` |
| `ENABLE_SSO` | set the `OAUTH2_*` values |
| `TRUSTED_PROXY_IPS`, `SINGLE_INGRESS` | `TRUST_PROXY` |
| `ENABLE_CORS` | `TRUSTED_ORIGINS` |
| `LDAP_ENABLED` | set `LDAP_URL` |
| `LDAP_USER_SEARCH_BASES` | `LDAP_USER_SEARCH_BASE` |
| `LDAP_OU_ROLE_MAPPINGS` | `LDAP_GROUP_ROLE_MAPPINGS` (same format) |
| `LDAP_ATTR_EMAIL`, `LDAP_ATTR_FIRSTNAME`, `LDAP_ATTR_LASTNAME` | `LDAP_EMAIL_ATTRIBUTE`, `LDAP_FIRST_NAME_ATTRIBUTE`, `LDAP_LAST_NAME_ATTRIBUTE` |
| `LDAP_SYNC_CRON` (six or seven fields) | `LDAP_SYNC_CRON` (five fields) |

Removed with their features: `PADDLE_*`, `KEYGEN_PRODUCT_TOKEN`, `LOGO_PATHS`, `CUSTOM_COLORS`,
`BRAND_CONFIG`, `MAIL_RECIPIENTS`, `SPRING_PROFILES_ACTIVE`.
