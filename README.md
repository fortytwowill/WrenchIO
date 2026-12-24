<!-- markdownlint-disable MD033 MD041 -->
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/wrenchio-logo-dark.svg" />
    <img src=".github/assets/wrenchio-logo.svg" alt="WrenchIO" width="644" />
  </picture>
</p>
<p align="center">
  <img src=".github/assets/wrenchio-banner.jpg" alt="WrenchIO: maintenance management on your own servers. A maintenance technician tightens a pipe flange with a wrench." />
</p>

<div align="center">

[Quick start](#quick-start) ·
[Features](#features) ·
[Tech stack](#tech-stack) ·
[Architecture](#architecture) ·
[Development](#development) ·
[Contributing](#contributing) ·
[Docs](#documentation)

[![Licence: AGPL-3.0](https://img.shields.io/badge/Licence-AGPL--3.0-011034)](LICENSE)
[![CI](https://github.com/fortytwowill/wrenchio/actions/workflows/ci.yml/badge.svg)](https://github.com/fortytwowill/wrenchio/actions/workflows/ci.yml)
![Bun 1.5](https://img.shields.io/badge/Bun-1.5-000?logo=bun&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)
![TypeScript 7](https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white)
![Mantine 9](https://img.shields.io/badge/Mantine-9-339AF0?logo=mantine&logoColor=white)
![PostgreSQL 19](https://img.shields.io/badge/PostgreSQL-19-4169E1?logo=postgresql&logoColor=white)
[![Stars](https://img.shields.io/github/stars/fortytwowill/wrenchio?style=flat&color=FE9703)](https://github.com/fortytwowill/wrenchio/stargazers)

</div>
<!-- markdownlint-enable MD033 MD041 -->

# WrenchIO

WrenchIO is a modified version of [Atlas CMMS](https://github.com/Grashjs/cmms), © Intelloop / Grashjs
and the Atlas CMMS contributors, licensed [AGPL-3.0](LICENSE). WrenchIO modifications are © 2026 the
WrenchIO contributors, starting December 2026. Source: <https://github.com/fortytwowill/wrenchio>.
The change history is the git log after `e2759980`. See [NOTICE](NOTICE) and
[ADR 0002](docs/adr/0002-rewrite-the-java-server.md).

## What is WrenchIO?

WrenchIO is a computerized maintenance management system (CMMS). A maintenance team plans, does and
records work on its assets. A technician opens the app on a phone, with or without signal, scans an
asset, sees its history, does the job and closes it.

It covers work orders, preventive maintenance, assets, locations, meters, parts, purchasing, vendors,
requests from a public portal, and reports, in English (Canada), French (Canada) and Spanish (Latin
America).

WrenchIO is open source. **Self-host it, change it, or run your maintenance team on it.**

## Why WrenchIO is different

- **Everything is included.** There is no billing, no subscription plan and no licence key. Every
  feature is available to every company.
- **Made for the phone, with or without signal.** The web app installs on a phone. Records already
  viewed stay readable offline, and work order status changes and comments wait on the device until
  the connection returns.
- **One app container.** A single Bun process serves the web app, the API and the file links, and
  runs the background jobs. PostgreSQL holds the data and the job queue, and an S3-compatible store
  holds the files. There is no Redis and no separate worker.
- **Guarantees with tests behind them.** A company never reads or changes another company's records
  or files. A scheduled occurrence creates one work order, even after restarts or with two server
  processes. Stock cannot be double-spent by concurrent use.
- **Three languages throughout.** English (Canada), French (Canada) and Spanish (Latin America) in
  screens, e-mails and notifications. Dates, numbers and money follow the language.
- **A way out of Atlas CMMS.** Existing data, passwords and API keys carry over. The API kept its
  paths, request bodies and response shapes, now under `/api`.
  [docs/MIGRATION.md](docs/MIGRATION.md) lists what changed.

## Features

Every record belongs to one company. What a person can do follows their role, for each record type:
create, view, view others', edit others' and delete others'.

### Work

- **Work orders.** Create, assign, prioritize and schedule. Tasks and checklists with answers, timers
  and labour, extra costs, parts used (stock goes down), comments, files, a signature, links between
  work orders and a history. Board, calendar and workload views. A PDF report, also by e-mail.
- **Preventive maintenance.** Daily, weekly (by day), monthly and yearly schedules in the company's
  time zone, with advance notice and checklists. Each occurrence creates its work order exactly once.
- **Requests.** From signed-in people, or from a public request portal reached by link or QR code.
  Approving a request creates a work order.

### Assets and inventory

- **Assets and locations.** Trees of both, custom fields, barcode lookup, QR labels,
  downtime, floor plans and a map. NFC lookup is in the API only.
- **Meters.** Readings over time, and triggers that create a work order past a threshold.
- **Parts and purchasing.** Parts, sets, categories, stock and low-stock alerts, purchase orders with
  approval, vendors and customers.

### Reports and data

- **Analytics.** Work order status, completion, ageing, time and cost; asset reliability and cost;
  parts consumption; requests.
- **Import and export.** CSV import with column matching and row errors, CSV export, and a file
  library.

### Platform

- **Roles.** Administrator, limited administrator, technician, limited technician, view-only and
  requester, plus custom roles.
- **Automation and integration.** Workflows, signed outbound webhooks, API keys, single sign-on
  (OpenID Connect) and LDAP.
- **Notifications.** In the app and by e-mail, following each person's preferences and language.
- **Offline.** Records already viewed stay readable, and work order status changes and comments are
  queued and sent later. Everything else needs a connection.
- **Bug reports.** A link at the bottom of every page: title, description, steps, expected, actual
  and screenshots. Reports go to whoever runs the installation.
- **Languages and theme.** en-CA, fr-CA and es-419; light, dark or system. Both are remembered on
  the device.

## Tech stack

Bun 1.5 and TypeScript 7 throughout. The web app is React 19, Vite 8 and Mantine 9; the API is Express 5 with
zod 4, Drizzle ORM and Better Auth. PostgreSQL 19 holds the data and the pg-boss job queue, and an S3-compatible
store holds the files. There is no Redis. [The technical requirements](docs/planning/TRD.md#stack) list every
layer, version, integration and reason.

## Architecture

One container serves the web app (`src/`), the API (`server/`) and the file links, and runs the background jobs.
Every query on company data is limited to the caller's company in `server/lib/tenant.ts`, and every id a request
points at is checked before use. [The technical requirements](docs/planning/TRD.md#where-it-runs) have the diagram,
the folders and the path of a request.

## Quick start

You need [Kiri](https://runkiri.com/) for the containers. Commands use `kiri compose` where other
projects say `docker compose`.

```bash
git clone https://github.com/fortytwowill/wrenchio.git
cd wrenchio
cp .env.example .env      # then fill in the required values
kiri compose up -d --build
curl http://localhost:3201/health-check
```

The required values are `BETTER_AUTH_SECRET` (`openssl rand -base64 32`), `POSTGRES_PASSWORD` and
`S3_SECRET_ACCESS_KEY` (8 characters or more). Compose refuses to start without them. The database
is created and upgraded every time the app container starts.

Open `APP_URL` (`http://localhost:3201` as shipped) and sign up. The account that creates a company
is its administrator.

> [!NOTE]
> The camera scanner and installing on a phone need HTTPS. On a server, put a reverse proxy in
> front: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#https) shows how.

[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) also covers backups, restores, updates and LDAP.
[docs/ENVIRONMENT.md](docs/ENVIRONMENT.md) lists every setting.

## Development

You need [Kiri](https://runkiri.com/) and [Bun](https://bun.sh) 1.5.

```bash
# 1. Install dependencies
bun install

# 2. Configure: fill in the required values, set APP_URL=http://localhost:5190
#    and put the database password in DATABASE_URL
cp .env.example .env

# 3. Start PostgreSQL, MinIO and Mailpit
kiri compose up -d db minio mailpit

# 4. Create the database schema
bun run db:migrate

# 5. Run the web app and the API
bun run dev

# 6. Optional, in a second terminal: create a sample company and print its sign-in
bun run db:seed
```

Then open:

| Service | Address |
|---|---|
| Web app | <http://localhost:5190> |
| API | <http://localhost:3201/health-check> |
| Mailpit, the development mail catcher | <http://localhost:8026> |

PostgreSQL listens on `localhost:5440` and MinIO on `localhost:9010`. Mailpit receives the app's
e-mail when `.env` has `SMTP_URL=smtp://localhost:1026` and `EMAIL_NOTIFICATIONS=true`.

| Command | What it does |
|---|---|
| `bun run dev` | Web app and API together |
| `bun run db:generate` | Generate a migration after editing `server/db/schema.ts` |
| `bun run db:migrate` | Apply the committed migrations |
| `bun run db:seed` | Create a sample company through the running development server |
| `bun run typecheck` | TypeScript for the web app and the server |
| `bun run lint` | ESLint |
| `bun run test` | Vitest: unit and integration tests |
| `bun run e2e` | Playwright browser tests |
| `bun run build` | Production web build |
| `bun run check` | Type check, lint, tests, build and documentation checks |

Integration and browser tests need PostgreSQL, MinIO and `TEST_DATABASE_URL`. Without it the
integration tests are skipped, so a green run proves much less. See
[docs/TESTING.md](docs/TESTING.md).

## Coming from Atlas CMMS

Existing data moves over with `scripts/upgrade-from-atlas.sh`. It reads the old volumes and never
changes them, so the old stack still starts if you need to go back. Read
[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#upgrading-from-atlas-cmms) first: passwords and API keys keep
working, several settings were renamed, and the mobile app is gone.
[docs/MIGRATION.md](docs/MIGRATION.md) lists what was removed and what behaves differently.

## Documentation

| Document | What it covers |
|---|---|
| [docs/planning/](docs/planning/README.md) | Source of truth: product, technology, screens, design, data and access, build status |
| [GLOSSARY.md](GLOSSARY.md) | Words used in code and screens |
| [AGENTS.md](AGENTS.md) | Rules for people and coding agents working here |
| [docs/BACKEND.md](docs/BACKEND.md) | Server conventions |
| [docs/FRONTEND.md](docs/FRONTEND.md) | Web app conventions, languages |
| [docs/API.md](docs/API.md) | HTTP API |
| [docs/ENVIRONMENT.md](docs/ENVIRONMENT.md) | Every setting |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Deploy, back up, upgrade, roll back |
| [docs/TESTING.md](docs/TESTING.md) | Test lanes |
| [docs/MIGRATION.md](docs/MIGRATION.md) | Move from Atlas CMMS: checklist, removed and changed behaviour |
| [docs/adr/](docs/adr/) | Decisions and their reasons |
| [SECURITY.md](SECURITY.md) | Reporting and known risks |

## Contributing

Contributions are welcome as pull requests.

1. Fork the repository and create a feature branch.
2. Follow [Development](#development).
3. Use the words in [GLOSSARY.md](GLOSSARY.md) and follow [AGENTS.md](AGENTS.md): every user-visible
   string in `en-CA`, `fr-CA` and `es-419`, and a test with a second company for every new endpoint.
4. Keep `bun run check` green, and run `bun run e2e` when you change a screen.
5. Open a pull request that says what changed and how you tested it.

## Security

Report a vulnerability privately through a
[GitHub security advisory](https://github.com/fortytwowill/wrenchio/security/advisories/new), not in
public.

Company isolation is enforced by the application, not by the database
([ADR 0005](docs/adr/0005-tenant-isolation-in-the-application.md)). Every query on company data goes
through `server/lib/tenant.ts`, every referenced id is checked, and a test sweeps the routes as a
second company. Session cookies are HTTP-only and checked against the `Origin` of every write.
Uploaded files are served with a `sandbox` policy. Webhook addresses must be public.
[SECURITY.md](SECURITY.md) lists the known limits.

## Dependency maintenance

- A new release waits one day before it can be installed (`minimumReleaseAge` in `bunfig.toml`).
- The isolated linker lets a package import only what it declares.
- Dependabot proposes Bun updates every week, and container image and GitHub Actions updates every
  month.
- CI fails on an advisory rated high or critical (`bun audit --audit-level=high`).
- TypeScript 7 is installed as `@typescript/native`. The name `typescript` points at the TypeScript 6
  API, because lint tools do not support the version 7 API yet
  ([ADR 0001](docs/adr/0001-one-bun-package-like-ictrl.md)).

## Licence

WrenchIO is licensed under the **[GNU Affero General Public License v3.0](LICENSE)**.

In plain terms: you are free to use, change and self-host it. If you let people use a modified
version over a network, you must offer them its source (section 13). The account menu of the app
links to the source.

Copyright © Intelloop / Grashjs and the Atlas CMMS contributors. WrenchIO modifications are © 2026
the WrenchIO contributors, under the same licence. See [NOTICE](NOTICE).

---

<!-- markdownlint-disable MD033 -->
<p align="center">
  <em>Self-host it, extend it, and keep your maintenance records on your own servers.</em>
</p>
<!-- markdownlint-enable MD033 -->
