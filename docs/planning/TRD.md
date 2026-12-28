# WrenchIO technical requirements

Checked against `e243736f` on 2026-12-23.

This file owns the stack, architecture, hosting shape, integrations and reasons. Every setting is in
[ENVIRONMENT.md](../ENVIRONMENT.md); every endpoint is in [API.md](../API.md).

## Where it runs

In a browser, on phones and computers. It installs as an app from the browser (`vite.config.ts` defines the
manifest and service worker). There is no native app. The camera scanner and installing on a phone need HTTPS.

One container serves the web app, the API and file links, and runs the background jobs in the same
process. PostgreSQL holds the data and the job queue. An S3-compatible store (MinIO by default) holds files.

```mermaid
flowchart LR
  B[Browser or installed app] -->|/ /api /storage| S[Bun: Express]
  I[Integrations with API keys] -->|/api| S
  S --> P[(PostgreSQL 19)]
  S --> O[(Object storage)]
  S --> J[pg-boss jobs in the same process]
  J --> P
  S --> M[SMTP, webhooks, LDAP, OpenID Connect]
```

### Folders

| Path | Holds |
| --- | --- |
| `src/` | Web app: `src/app/` shell and sign-in state, `src/components/`, `src/modules/` (one folder per feature), `src/i18n/`, `src/api/` (HTTP client, query hooks, offline cache and queue) |
| `server/routes/` | One router per resource, mounted automatically under `/api` |
| `server/services/` | Behaviour shared by routes and jobs |
| `server/lib/` | Request context, permissions, company scoping, search, errors, mail, storage |
| `server/auth/` | Better Auth, sign-in middleware, password rules |
| `server/db/`, `server/drizzle/` | Schema, database client, migrator and generated migrations |
| `server/jobs/` | pg-boss jobs: scheduler, webhook delivery, overdue work order webhook, LDAP sync, rate-limit, portal upload and generated file clean-up |
| `server/i18n/`, `server/templates/` | Messages in three languages and import templates |
| `tests/` | Integration and browser tests; unit tests sit beside their code |
| `scripts/` | Backup, restore, upgrade from Atlas CMMS, development seed, brand assets, link check |

### A request

The order is set in `server/app.ts`:

1. Security headers, then compression.
2. `/health-check` and `/storage` answer here, with a limit per address.
3. Under `/api`: CORS, then the origin check on writes.
4. Better Auth handles its own sign-in routes.
5. Public routers, which validate and rate-limit for themselves.
6. `requireActor`: a session cookie or an `x-api-key` header.
7. A rate limit for each person, then the resource router.
8. One error handler answers `{success: false, message}` in the caller's language.

`requireActor` loads the person with role, permissions, company and preferences into request context;
`actor()` reads it anywhere below (`server/lib/context.ts`).

### Offline

The service worker caches the app. TanStack Query keeps what was read in IndexedDB for up to seven days.
Work order status changes and comments made offline wait in one ordered queue. Everything else needs a
connection. The API has no idempotency keys, so a reply lost while sending can apply a queued comment twice;
this is why stock and time are not queued (`src/api/offline.ts`).

## Stack

Ranges are from `package.json`; container versions are from `compose.yaml` and `Dockerfile`.

| Layer | Choice | Shared with |
| --- | --- | --- |
| Runtime, package manager, scripts | Bun 1.5.0; runs the server's TypeScript with no compile step | iCTRL, Waycheck, SafeOps |
| Language | TypeScript 7.1 (`@typescript/native`), with the TypeScript 6 API as `typescript` for lint tools | iCTRL |
| API | Express 5.3 | iCTRL |
| Validation | zod 4.6 | iCTRL, Waycheck, SafeOps |
| Database | PostgreSQL 19.0, Drizzle ORM 0.45, postgres.js 4.3 | iCTRL, Waycheck, SafeOps |
| Sign-in | Better Auth 1.7 | iCTRL, Waycheck, SafeOps |
| Jobs | pg-boss 12 | Waycheck |
| Web | React 19, Vite 8, react-router 8 (newer than the siblings' 7), TanStack Query 5 | iCTRL |
| UI | Mantine 9, lucide-react, Outfit and JetBrains Mono (self-hosted) | iCTRL, Waycheck |
| Install and offline | vite-plugin-pwa 2, idb-keyval 6 | WrenchIO only, as far as this repository says |
| Languages | i18next 27, react-i18next 18 | iCTRL |
| Tests and checks | Vitest 5, Playwright 1.66, ESLint 10, markdownlint-cli2 | iCTRL (Vitest and Playwright) |
| Containers | Kiri (`kiri compose`) | iCTRL, Waycheck, SafeOps |

Specific to WrenchIO: `pdfmake` (work order report), `papaparse` (CSV), `ldapts` (LDAP), `leaflet` (maps),
`html5-qrcode` and `qrcode.react` (scan and labels), `multer` (uploads), `nodemailer` (mail),
`@sentry/bun` (error reports). Bun itself provides password hashing, the S3 client and image re-encoding.

A new release waits one day before it can be installed (`minimumReleaseAge` in `bunfig.toml`). The isolated
linker lets a package import only what it declares.

## Database

PostgreSQL 19, 137 tables, described in [BACKEND-SCHEMA.md](BACKEND-SCHEMA.md). Migrations in
`server/drizzle/` run every time the container starts (`Dockerfile`). pg-boss keeps its queue in the same
database, in tables it manages itself and that are not part of the 137.

## Login and roles

| Way in | How |
| --- | --- |
| E-mail and password | Better Auth, HTTP-only cookie sessions. New hashes are Argon2id; BCrypt hashes from Atlas CMMS still verify |
| Single sign-on | One OpenID Connect provider: Google, Microsoft (own tenant only) or another |
| LDAP | On when `LDAP_URL` is set. The sign-in page then shows the LDAP form and hides the single sign-on button |
| API key | `x-api-key` header, stored as a base64 SHA-256 hash; can expire or be revoked |
| Invitation | A link valid for seven days that carries a role; only its hash is stored |

New passwords are 12 to 128 characters by default and well-known ones are refused (`server/auth/password.ts`).
The session length is not set in `server/auth/auth.ts`, so the Better Auth default applies.

The six default roles and custom roles are enforced on the server; the web app only hides what would be
refused (`src/app/auth.tsx`). The matrix is in
[BACKEND-SCHEMA.md](BACKEND-SCHEMA.md#who-can-view-create-edit-and-delete).

Limits per window (`server/lib/rate-limit.ts`):

| What | Limit |
| --- | --- |
| Signed-in person or API key | 100 a minute, 1000 an hour; off with `RATE_LIMIT_ENABLED=false` |
| Anonymous API call, per address | 20 a minute, 80 an hour; off with `RATE_LIMIT_ENABLED=false` |
| API keys that do not work, per address | 300 a minute, 6000 an hour, counted in memory; then its working keys wait too |
| Health check, storage, pre-sign-in configuration | 300 a minute, 6000 an hour, counted in memory |
| Sign-in, per account and address | 5 in 15 minutes, 20 a day; per account 50 and 200 |
| Current password when changing it, per person | 5 in 15 minutes, 20 a day; a right one starts over |
| Password reset, per account and address | 3 in 10 minutes, 10 a day; per account 10 and 30 |
| Better Auth's own, per address, in production only | 10 sign-ins and 5 reset requests a minute |
| Mail to confirm deleting one's account, per person | 3 an hour, 10 a day |
| Notice of a sign-up with an address that has an account | 1 an hour, 3 a day per account |
| Uploads, per person | 20 a minute, 200 an hour |
| Uploads from a request portal, per address | 4 at once, refilled at 1 a minute; 12 an hour |
| Uploads from a request portal, per portal | 500 MB an hour, 2000 MB a day; an upload counts as at least 5 MB |

## Payments

None. Billing was dropped with the owner's approval ([ADR 0002](../adr/0002-rewrite-the-java-server.md)).
The old subscription tables stay in the database, unused.

## Hosting

Self-hosted by whoever runs the installation. `compose.yaml` starts the app, PostgreSQL and MinIO, plus
Mailpit for development. PostgreSQL and MinIO publish their ports on `127.0.0.1` only. A reverse proxy adds
HTTPS. Install, HTTPS, backup, restore, update and roll-back steps are in [DEPLOYMENT.md](../DEPLOYMENT.md).

GitHub Actions (`.github/workflows/ci.yml`) runs the dependency audit, type check, lint, tests, build,
documentation checks and browser tests on each pull request and on `main`. Woodpecker runs a Trivy scan
(`.woodpecker/trivy.yaml`). Dependabot proposes updates. No file in the repository deploys automatically or
names a hosted address.

## External integrations

The operator is whoever runs the installation and holds its `.env`.

| Service | What it does | Who holds the key | Required or optional |
| --- | --- | --- | --- |
| PostgreSQL 19 | Data and job queue | Operator | Required, bundled |
| S3-compatible storage | Files, exports, reports, screenshots | Operator | Required, MinIO bundled |
| SMTP server | All e-mail | Operator | Optional; without it no mail is sent |
| OpenID Connect provider | Single sign-on | Operator | Optional |
| LDAP directory | Sign-in and scheduled sync of people | Operator | Optional |
| Google reCAPTCHA v2 (invisible) | Challenge on the request portal | Operator | Optional; see the note below |
| Sentry | Error reporting from the server | Operator | Optional |
| OpenStreetMap tiles | Map background, loaded by the browser | No key | Used when a map is shown |
| Webhook receivers | Get signed events from WrenchIO | Each company, through its settings | Optional |
| API clients | Call `/api` | Each company, through its settings | Optional |

- `EMAIL_NOTIFICATIONS=true` is needed for every e-mail except bug reports, including password resets and
  invitations (`server/lib/emails.ts`).
- The request portal loads the reCAPTCHA script from Google (`src/modules/requests/recaptcha.ts`), but the
  content security policy allows scripts from the app's own address only (`server/lib/security-headers.ts`).
  By the code, setting the keys stops the portal from sending. This was not run.
- Each process sends up to ten webhooks at once, two for one company. A company has at most 100.
- Webhooks are signed with HMAC SHA-256 in `x-webhook-signature`, retried three times with a growing delay,
  and sent to public addresses only (`server/lib/webhooks.ts`, `server/jobs/webhook-delivery.job.ts`).

## Sensitive data and who sees it

| Data | Who sees it | Protection |
| --- | --- | --- |
| Password hashes | Nobody through the app | Argon2id or BCrypt |
| Session records (address, browser) | Not shown in the app | HTTP-only cookie; origin check on every write |
| API keys | Shown once to their owner, when created | Stored as a hash, which no reply contains |
| Webhook signing secrets | People who may view settings: in full once, when created or replaced, then the last four characters | Company scoping |
| Names, e-mails, phone numbers, hourly rates | People with "People and teams" permissions; names in pick lists are visible to the whole company | Company scoping |
| Signatures, comments, files | People who may open the work order or file | Signed links that expire after three hours (`server/lib/storage.ts`) |
| Contact given on a request portal | People who may open the request | Company scoping |
| Bug reports, which may hold an e-mail and screenshots | Platform administrator; also the bug report mailbox if set | Screenshots re-encoded, page address without query string |
| Error reports | Whoever owns the Sentry project | Query values removed first (`server/lib/sentry.ts`) |

Uploaded files are served with a `sandbox` policy. Known limits are in
[SECURITY.md](../../SECURITY.md#known-limits).

## Choices, reasons and what was rejected

| Choice | Reason | Rejected | Source |
| --- | --- | --- | --- |
| One Bun package, Vite app and Express API | Offline use needs the whole app on the phone; the API is a separate surface anyway | Next.js, as in Waycheck and SafeOps | [ADR 0001](../adr/0001-one-bun-package-like-ictrl.md) |
| Rewrite the server in TypeScript | No sibling uses Java | Upgrading the Java server in place | [ADR 0002](../adr/0002-rewrite-the-java-server.md) |
| Keep the existing schema | Data integrity before tidiness | Removing unused tables now | [ADR 0003](../adr/0003-keep-the-existing-schema.md) |
| Better Auth sessions, API keys unchanged | Sessions can be revoked; issued keys keep working | Hand-rolled JWT and refresh tokens | [ADR 0004](../adr/0004-better-auth-and-api-keys.md) |
| Company isolation in the application | Many tables have no `company_id` | Row-level security for now; possible later | [ADR 0005](../adr/0005-tenant-isolation-in-the-application.md) |
| Jobs in PostgreSQL | No new service | Quartz | [ADR 0006](../adr/0006-jobs-in-postgres.md) |
| Strip markup, keep characters | Users saw encoded characters | Entity-encoding stored text | [ADR 0007](../adr/0007-no-entity-encoding-of-stored-text.md) |
| Store and e-mail bug reports | A report survives a mail outage | E-mail only | [ADR 0008](../adr/0008-store-and-email-bug-reports.md) |
| Three languages with i18next | Owner's choice | The other languages of the Java e-mails | [ADR 0009](../adr/0009-languages.md) |
| Mantine, Leaflet, pdfmake and other libraries | Mantine is shared with siblings; other reasons Not decided | Not decided | `package.json` |

## Open questions

- Should the content security policy allow reCAPTCHA, or should reCAPTCHA be removed?
- Will row-level security be added, and when?
- When may the unused tables be removed?
- Is the default session length acceptable?
- Is there an expected number of companies, people or files per installation?
