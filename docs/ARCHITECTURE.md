# Architecture

One container serves the web app, the API and file links. PostgreSQL holds the data and the job queue;
an S3-compatible store (MinIO by default) holds files.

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

## Folders

| Path | Holds |
|---|---|
| `src/` | Web app: `app/` shell and auth, `components/`, `modules/<feature>/`, `i18n/`, `api/` |
| `server/routes/` | One router per resource, mounted automatically under `/api` |
| `server/services/` | Behaviour shared by routes and jobs |
| `server/lib/` | Request context, permissions, company scoping, search, errors, mail, storage |
| `server/auth/` | Better Auth, sign-in middleware, password rules |
| `server/db/`, `server/drizzle/` | Schema and migrations |
| `server/jobs/` | pg-boss jobs: scheduler, webhook delivery, LDAP sync |
| `server/i18n/`, `server/templates/` | Messages and import templates |
| `tests/` | Integration and browser tests; unit tests sit beside their code |

## A request

Security headers, compression, then for `/api`: origin check, Better Auth (sign-in routes), public
routers, then `requireActor` (session cookie or `x-api-key`), per-person rate limit, the resource
router, and one error handler that answers `{success: false, message}` in the caller's language.

`requireActor` loads the person with role, permissions, company and preferences into request context;
`actor()` reads it anywhere below.

## Offline

The service worker caches the app; TanStack Query persists what was read. Work order status changes and
comments made offline are queued and sent later. Everything else needs a connection.
