# WrenchIO planning documents

Checked against `e243736f` on 2026-12-23.

Six documents that describe the app as it is, so a person or a coding agent can work on it without guessing.
Each is the only home of its subject. Facts were read from the code.

| Document | Read it before |
| --- | --- |
| [PRD.md](PRD.md) | Adding, changing or removing a feature |
| [TRD.md](TRD.md) | Changing the stack, architecture, hosting or an integration |
| [FLOW.md](FLOW.md) | Changing a screen, a route or what a click does |
| [DESIGN-BRIEF.md](DESIGN-BRIEF.md) | Changing how something looks |
| [BACKEND-SCHEMA.md](BACKEND-SCHEMA.md) | Changing a table, a role or an access rule |
| [IMPLEMENTATION-PLAN.md](IMPLEMENTATION-PLAN.md) | Choosing what to build next, or asking what is built |

## How this relates to the other docs

The other documents are how-to and reference. They link here instead of repeating it.

| Document | Holds |
| --- | --- |
| [AGENTS.md](../../AGENTS.md) | Rules and commands for people and coding agents |
| [GLOSSARY.md](../../GLOSSARY.md) | Words |
| [SECURITY.md](../../SECURITY.md) | Reporting a vulnerability, known limits |
| [adr/](../adr/) | Decisions and their reasons |
| [API.md](../API.md) | Every endpoint |
| [BACKEND.md](../BACKEND.md), [FRONTEND.md](../FRONTEND.md) | Conventions for writing code |
| [ENVIRONMENT.md](../ENVIRONMENT.md) | Every setting |
| [DEPLOYMENT.md](../DEPLOYMENT.md) | Install, back up, restore, update, upgrade |
| [TESTING.md](../TESTING.md) | Running the tests |
| [MIGRATION.md](../MIGRATION.md) | What changed from Atlas CMMS |

## Consistency check

### Where documents or code disagree

Only what is still unresolved is listed.

| Subject | One place says | Another place says |
| --- | --- | --- |
| Quartz tables | They stay in the schema, unused (`docs/adr/0003-keep-the-existing-schema.md`) | There are none in `server/db/schema.ts` or `server/drizzle/0000_baseline.sql` |
| Number of tables | "All 130 tables" (`docs/adr/0005-tenant-isolation-in-the-application.md`) | 137: 130 in `server/db/schema.ts` and 7 in `server/db/auth-schema.ts` |
| reCAPTCHA | A supported setting (`docs/ENVIRONMENT.md`, `src/modules/requests/recaptcha.ts`) | The policy blocks scripts from other sites (`server/lib/security-headers.ts`) |
| Webhook events | 21 can be chosen (`src/modules/settings/webhooks.ts`) | Four are never sent; nothing outside `server/lib/enums.ts` names them on the server |
| Requester and their work order | May view and comment (`server/services/work-order-access.ts`) | The page refuses them (`src/modules/work-orders/WorkOrderDetail.tsx`) |
| Workload view | Shown with view on people (`src/modules/work-orders/WorkOrderList.tsx`) | Needs more rights (`server/routes/workload.ts`) |
| Roles on the people page | Loaded for everyone there (`src/modules/people/Users.tsx`) | Needs view on settings (`server/routes/roles.ts`) |
| Export button | Always shown (`src/components/ExportButton.tsx`) | Needs "view others'" (`server/routes/export.ts`) |

### What is missing to build without guessing

- Any targets for speed or load.
- The owner's ranking of features.
- A test address and the state of production.
- How long to keep records and files.
- Reasons for library choices that no ADR covers.

### What is still open for the owner

Each document ends with its open questions. The ones that block the most:

1. Allow reCAPTCHA in the security policy, or remove it? ([TRD](TRD.md#open-questions))
2. Should requesters open the work order raised from their request? ([FLOW](FLOW.md#open-questions))
3. Should secondary text be darkened for contrast? ([DESIGN-BRIEF](DESIGN-BRIEF.md#open-questions))
4. How long are records and files kept? ([BACKEND-SCHEMA](BACKEND-SCHEMA.md#open-questions))
5. Which gaps must close before launch? ([IMPLEMENTATION-PLAN](IMPLEMENTATION-PLAN.md#open-questions))

## Maintenance rule

When the app changes, update the matching document in the same pull request. If a document and the code
disagree, the code is what runs: say so and fix the document.
