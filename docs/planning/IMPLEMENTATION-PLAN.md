# WrenchIO implementation plan

Checked against `e243736f` on 2026-12-23.

This file owns the build status. No other document says what is built, partly built or not started.

## Rule

One step at a time. Finish it, test it, then start the next. A step is done only when its tests pass and
nothing under "What is left" blocks the next one.

Status is read from the code and tests in the repository. No test was run while writing this file.

## Where the project is now

The rewrite from Atlas CMMS is in the code: web app, API, jobs, migrations, backup, restore and upgrade
scripts, and tests. `package.json` says version 1.0.0. The only WrenchIO-era tag found is `pre-wrenchio`, which marks
the last Java version. The repository does not say whether a production installation runs.

| Step | Status |
| --- | --- |
| 1. Project on a test link | Partly done |
| 2. Database and login | Done |
| 3. Main user path | Done |
| 4. Remaining features | Partly done |
| 5. Errors, security and speed | Partly done |
| 6. Launch and roll back | Partly done |

## Step 1: project on a test link

- **Status:** Partly done.
- **What goes in:** `Dockerfile`, `compose.yaml`, `.env.example`, Kiri.
- **What comes out:** The app answering at an address a tester can open.
- **How to test it:**

  ```bash
  cp .env.example .env      # then fill in the required values
  kiri compose up -d --build
  curl http://localhost:3201/health-check
  ```

- **What is left:** A shared test address over HTTPS. The repository describes a local start and a reverse
  proxy, but names no test installation.

## Step 2: database and login

- **Status:** Done.
- **What goes in:** `server/db/schema.ts`, `server/drizzle/`, `server/auth/`, `server/services/roles.ts`.
- **What comes out:** 137 tables, sign-up, sign-in by password, single sign-on, LDAP and API key, invitations,
  password reset, default and custom roles, company isolation.
- **How to test it:** Start the services and set `TEST_DATABASE_URL` as [TESTING.md](../TESTING.md#services)
  describes. Without it the integration tests are skipped.

  ```bash
  kiri compose up -d db minio
  bun run db:migrate
  bun run test tests/integration/auth.test.ts tests/integration/smoke.test.ts tests/integration/security.test.ts
  ```

- **What is left:** Try a real identity provider and a production LDAP directory. Tests use a mock provider, and
  LDAP tests are skipped without a directory.

## Step 3: main user path

- **Status:** Done.
- **What goes in:** `src/modules/work-orders/`, `src/modules/scan/`, `src/api/offline.ts`,
  `server/services/work-orders.ts`, `server/services/work-order-status.ts`.
- **What comes out:** A technician finds a work order, does it, records the work and completes it. Status changes
  and comments wait on the device without signal.
- **How to test it:**

  ```bash
  bun run test tests/integration/work-orders.test.ts src/api/offline.test.ts
  bun x playwright install chromium
  bun run e2e
  ```

- **What is left:** Nothing blocks it. Two improvements wait for an owner decision: checking completion rules
  before queueing offline, and idempotency keys so a queued comment cannot be sent twice.

## Step 4: remaining features

- **Status:** Partly done.
- **What goes in:** The other folders of `src/modules/`, with their routes and services in `server/`.
- **What comes out:** Requests and portals, preventive maintenance, assets, locations, meters, inventory,
  analytics, people, notifications, import and export, workflows, webhooks, bug reports.
- **How to test it:**

  ```bash
  bun run test tests/integration/planning.test.ts tests/integration/scheduler.test.ts
  bun run test tests/integration/assets.test.ts tests/integration/inventory.test.ts
  bun run test tests/integration/data.test.ts tests/integration/files.test.ts
  bun run test tests/integration/history.test.ts
  bun run test tests/integration/notifications.test.ts tests/integration/bug-reports.test.ts
  ```

- **What is left:**

| Gap | Evidence |
| --- | --- |
| Four webhook events can be chosen but are never sent: new purchase order, purchase order change, purchase order status change, work order overdue | `src/modules/settings/webhooks.ts` lists them; no route, service or job emits them |
| An asset can be archived through the API or a CSV import, but the web app has no button for it | `server/services/assets.ts`, `src/modules/assets/AssetDetail.tsx` |
| NFC lookup has an endpoint but no reader or editable field in the web app | `server/routes/assets.ts`, `src/modules/assets/AssetForm.tsx` |
| Work order history shows only in the PDF report, not on the work order page | `src/modules/work-orders/Report.tsx`, `src/modules/work-orders/WorkOrderDetail.tsx` |
| A requester cannot open the work order raised from their request in the web app | [FLOW.md](FLOW.md#where-the-screen-and-the-server-differ) |
| Workload, roles and export are shown to people the server refuses | [FLOW.md](FLOW.md#where-the-screen-and-the-server-differ) |
| The interface settings (`ui_configuration`) are stored and returned but no screen uses them | `server/routes/settings.ts` |

## Step 5: errors, security and speed

- **Status:** Partly done.
- **What goes in:** `server/lib/errors.ts`, `server/lib/rate-limit.ts`, `server/lib/tenant.ts`,
  `server/lib/security-headers.ts`, `src/components/States.tsx`, `src/components/StateScreen.tsx`.
- **What comes out:** Clear loading, empty, error and offline states; limits; company isolation tests; dependency
  and image scans.
- **How to test it:**

  ```bash
  bun run check
  bun audit --audit-level=high
  bun run test tests/integration/security-permissions.test.ts tests/integration/security-limits.test.ts
  ```

- **What is left:**
  - reCAPTCHA on the request portal looks blocked by the content security policy
    ([TRD.md](TRD.md#external-integrations)). Try it with a real key.
  - A company that has a request portal looks impossible to delete
    ([BACKEND-SCHEMA.md](BACKEND-SCHEMA.md#when-things-are-deleted)).
  - No load or speed test exists, and no speed target is set.
  - Try a real SMTP provider and the 100 MB limit on a whole upload request.
  - The known limits in [SECURITY.md](../../SECURITY.md#known-limits).

## Step 6: launch and roll back

- **Status:** Partly done.
- **What goes in:** `scripts/backup.sh`, `scripts/restore.sh`, `scripts/upgrade-from-atlas.sh`, a host with HTTPS.
- **What comes out:** A running installation, backups, and a tested way back.
- **How to test it:**

  ```bash
  scripts/backup.sh
  kiri compose down
  COMPOSE_PROJECT_NAME=wrenchio-restore scripts/restore.sh backups/<time>
  COMPOSE_PROJECT_NAME=wrenchio-restore kiri compose up -d
  curl http://localhost:3201/health-check
  ```

  To roll back, check out the previous version and restore the backup. An installation upgraded from Atlas CMMS
  can also return to its old volumes, which the upgrade never changes. See
  [DEPLOYMENT.md](../DEPLOYMENT.md#update).

- **What is left:** A record of the first production launch, a release tag, scheduled backups and monitoring.
  The upgrade and restore rehearsals are recorded in [MIGRATION.md](../MIGRATION.md#checklist).

## Open questions

- Where is the test link, and who may use it?
- Is there a production installation, and which version does it run?
- Which gaps in step 4 must close before launch?
- What load and response time must it handle?
- Who runs backups, and how often?
