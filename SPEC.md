# WrenchIO specification

## Purpose

A maintenance team plans, does and records work on its assets. A technician opens the app on a phone,
with or without signal, scans an asset, sees its history, does the job and closes it.

## People

Administrator, limited administrator, technician, limited technician, view-only, requester, custom
roles, and anonymous submitters on a request portal. Permissions are per record type: create, view,
view others', edit others', delete others'.

## Functions

| Area | Behaviour |
|---|---|
| Work orders | Create, assign, prioritise, schedule; tasks and checklists with answers; timers and labour; extra costs; parts used (stock goes down); comments and files; signature; links between work orders; history; board, calendar and workload views; PDF report, also by e-mail |
| Preventive maintenance | Schedules (daily, weekly by day, monthly, yearly) create each occurrence exactly once, in the company's time zone; advance notice; checklists |
| Requests | From signed-in people or a public portal; approve (creates a work order) or cancel |
| Assets and locations | Trees, custom fields, barcode and NFC lookup, downtime, floor plans, map |
| Meters | Readings; triggers that create work orders |
| Inventory | Parts, sets, categories, stock, low-stock alerts, purchase orders with approval, vendors, customers |
| Analytics | Work order status, completion, ageing, time and cost; asset reliability and cost; parts consumption; requests |
| Data | CSV import with column matching and row errors; CSV export; file library |
| Automation and integration | Workflows, signed outbound webhooks, API keys, single sign-on (OpenID Connect), LDAP |
| Notifications | In the app and by e-mail, per person's preferences, in their language |
| Offline | Records already viewed stay readable; work order status changes and comments queue and send later |
| Bug reports | A link at the bottom of every page: title, description, steps, expected, actual, screenshots |
| Languages and theme | en-CA, fr-CA, es-419; light, dark or system; both remembered on the device |

## Not included

Billing, subscription plans, licence keys, demo data, native mobile app, push notifications, chat.

## Guarantees

- A company never reads or changes another company's records or files.
- A scheduled occurrence creates one work order, even after restarts or with two server processes.
- Stock cannot be double-spent by concurrent use; approving a purchase order twice adds stock once.
