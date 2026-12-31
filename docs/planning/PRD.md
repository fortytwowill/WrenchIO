# WrenchIO product requirements

Checked against `e243736f` on 2026-12-23.

This file owns what the product does, for whom, and its scope. Words follow [GLOSSARY.md](../../GLOSSARY.md).
What is built or not is in [IMPLEMENTATION-PLAN.md](IMPLEMENTATION-PLAN.md).

## Name and idea

WrenchIO is a self-hosted maintenance management system (CMMS). A maintenance team plans, does and records
work on its assets. A technician opens the app on a phone, with or without signal, scans an asset, sees
its history, does the job and closes it.

It is a modified version of Atlas CMMS under AGPL-3.0. The Java server was rewritten in TypeScript and the
web app replaced ([ADR 0002](../adr/0002-rewrite-the-java-server.md)). There is one product for every
company: no plans, no licence keys, no paid features.

## Who uses it and what they need

Permissions are set per record type: create, view, view others', edit others' and delete others'. The
default roles are in `server/services/roles.ts`; the full matrix is in
[BACKEND-SCHEMA.md](BACKEND-SCHEMA.md#who-can-view-create-edit-and-delete).

| Person | Needs |
| --- | --- |
| Administrator | Set up the company, people, roles and settings; see and change everything in the company |
| Limited administrator | Run daily work: plan, assign, approve requests, buy parts, read analytics. No company settings |
| Technician | See work orders, do them, create work orders, assets and locations |
| Limited technician | See and do the work orders they are on |
| View only | Read everything except settings |
| Requester | File requests and follow them |
| Custom role | Any mix of permissions an administrator chooses |
| Anonymous submitter | File a request on a request portal, from a link or QR code, without an account |
| Super account | Switch between companies linked to the account |
| Platform administrator | Run the installation, list bug reports. Belongs to no customer company |

## Problem today

The repository gives these reasons for the product:

- Maintenance records are needed at the asset, often on a phone and sometimes without signal
  (`src/api/offline.ts`).
- Atlas CMMS ran on Java 17 and Spring Boot, which no sibling project uses, and put features behind plans
  and licence keys ([ADR 0002](../adr/0002-rewrite-the-java-server.md)).
- Existing Atlas CMMS data, passwords, API keys and integrations must keep working
  ([ADR 0003](../adr/0003-keep-the-existing-schema.md), [ADR 0004](../adr/0004-better-auth-and-api-keys.md)).

What a specific team does today without WrenchIO: Not decided.

## Features (most to least important)

The order is Inferred from `src/modules/work-orders/index.tsx` and the other module files, which give
the navigation order. The owner has not ranked the features.

| Rank | Area | Behaviour |
| --- | --- | --- |
| 1 | Work orders | Create, assign, prioritize, schedule; saved list views; tasks and checklists with answers; timers and labour; extra costs; parts used (stock goes down); comments and files; signature; links between work orders and to purchase orders; history; list, board, calendar and workload views; PDF report, also by e-mail |
| 2 | Offline | Records already viewed stay readable; work order status changes and comments queue and send later. Everything else needs a connection |
| 3 | Scan | Open an asset from its QR label or barcode with the camera, or by typing the code |
| 4 | Requests | From signed-in people or a public request portal; approve (creates a work order) or reject with a reason |
| 5 | Preventive maintenance | Daily, weekly by day, monthly and yearly schedules create each occurrence exactly once, in the company's time zone; based on the scheduled date or the last completion; advance notice; tasks |
| 6 | Assets and locations | Trees, custom fields, barcodes, QR labels, downtime, floor plans, map. NFC lookup exists in the API only |
| 7 | Meters | Readings; meter triggers that create work orders past a threshold |
| 8 | Inventory | Parts, sets, categories, stock, low-stock alerts, purchase orders with approval, custom fields, links to work orders and a PDF, vendors, customers |
| 9 | Analytics | Work order status, completion, ageing, time and cost; asset reliability and cost; parts consumption; requests |
| 10 | People | Users, teams, roles, invitations, weekly working hours |
| 11 | Notifications | In the app and by e-mail, by each person's preferences and in their language |
| 12 | Data | CSV import with column matching and row errors; CSV export; file library |
| 13 | Automation and integration | Workflows, signed outbound webhooks, API keys, single sign-on (OpenID Connect), LDAP |
| 14 | Bug reports | A link at the bottom of every page: title, description, steps, expected, actual, screenshots |
| 15 | Languages and theme | en-CA, fr-CA, es-419; light, dark or system; both remembered on the device |

- **Ask AI** (optional, per company): ask questions about work orders, requests, assets, parts, locations and
  preventive maintenance in plain language, and get a draft to review and save. Each company brings its own
  OpenAI-compatible provider and key; history stays in the browser tab; nothing is saved without the person's own
  confirmation (`server/lib/ai-agent.ts`, `server/lib/ai-tools.ts`).

### Guarantees

- A company never reads or changes another company's records or files. The one exception is a super
  account, which reaches the companies linked to it (`server/lib/tenant.ts`).
- A scheduled occurrence creates one work order, even after restarts or with two server processes
  (`server/services/schedules.ts`).
- Stock cannot be double-spent by concurrent use; approving a purchase order twice adds stock once
  (`server/services/parts.ts`, `server/routes/purchase-orders.ts`).
- Deleting a part, part category, meter, asset or work order never removes stock movements, readings, downtime,
  time or costs: the delete is refused ([rules](BACKEND-SCHEMA.md#when-things-are-deleted)).

## Out of scope

- Billing, subscription plans and licence keys.
- Demo data generator.
- Native mobile app, push notifications and chat.
- White-label settings, a marketing site, and `.xlsx` import.
- Languages other than en-CA, fr-CA and es-419 ([ADR 0009](../adr/0009-languages.md)).
- Offline work beyond reading, status changes and comments.

The full list of what was removed from Atlas CMMS is in [MIGRATION.md](../MIGRATION.md#removed-on-purpose).

## Success signal

**Planned maintenance happens on time: at least 90% of the work orders made by preventive maintenance and due in a
month are completed by their due date.**

Working target, chosen on 2026-12-23 and not yet measured. Change it here once real use shows it is wrong.

- **How to measure:** for each company and month, take work orders with a `parent_preventive_maintenance_id` and compare
  `completed_on` with `due_date` in `server/db/schema.ts`. Those still open past the due date count as late. Report those
  with no due date separately.
- **Why this one:** a team that keeps up with planned work has fewer breakdowns. The number of work orders alone does not
  show that.
- The guarantees above are conditions, not targets: they must always hold.

## User stories

1. As a technician, I scan an asset's label and see its details and work orders, so I know what was done before.
2. As a technician without signal, I complete a work order I had already opened, and it is sent when the
   connection returns.
3. As a technician, I run a timer, record parts used and answer tasks, so time, stock and results are recorded.
4. As a limited administrator, I approve a request and get a work order that carries over its details.
5. As a requester, I file a request and am told when it is approved, rejected or its work order changes status.
6. As a visitor, I scan a QR code, describe a problem and send it without an account.
7. As a planner, I set a schedule once and get one work order for each occurrence.
8. As a planner, I see each person's hours for a week and schedule unscheduled work orders.
9. As a storekeeper, I approve a purchase order and the stock goes up once.
10. As an administrator, I invite people with a role and they join my company through a link.
11. As an integrator, I use an API key and receive signed webhooks.
12. As an operator, I move an Atlas CMMS installation over without changing the old data.

## Open questions

- Is the feature order above the owner's order?
- Is an NFC reader wanted in the web app, or should the NFC lookup stay API only?
- Which team or site uses WrenchIO first?
