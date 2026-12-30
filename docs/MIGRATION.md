# Migration from Atlas CMMS

Record of the move from the Java fork to WrenchIO. Steps for operators are in
[DEPLOYMENT.md](DEPLOYMENT.md#upgrading-from-atlas-cmms).

## Checklist

- [x] Audit the Java server and the sibling projects.
- [x] Single Bun package: web app in `src/`, API in `server/`.
- [x] Existing schema kept as the baseline; additive upgrade migrations.
- [x] API rewritten and compared with the Java server.
- [x] Screens of the old front end ported.
- [x] Light, dark and system themes; English, French and Spanish.
- [x] Bug report on every page.
- [x] Docker image, compose file, backup, restore and upgrade scripts.
- [x] Upgrade rehearsed on real Atlas volumes; restore rehearsed into empty volumes.
- [x] Java server, old front ends, mobile app and marketing site removed.

## Rollback points

- Git tag `pre-wrenchio`: the last Java version.
- Atlas volumes: the upgrade script never changes them.
- A backup taken before each upgrade (`scripts/backup.sh`).

## How behaviour was checked

While the Java server was still present, parity suites ran the same requests against both servers
(accounts, assets, inventory, planning, work orders, platform, data import and export). All passed
before the Java code was removed. The suites needed the Java server, so they were removed with it;
`tests/integration/` keeps the behaviour covered.

## Removed on purpose

| Removed | Replacement |
|---|---|
| Mobile app, its offline endpoints and push notifications | Web app, installable, works offline |
| Paddle billing, plans, license server, demo data generator and "delete demo data" | None; every feature is available |
| White-label settings (logo, colours, brand configuration) | None |
| Marketing site and terms of service link | None |
| Zapier sample data (`GET /zapier/samples/{eventType}`) | None; webhooks themselves are unchanged |
| App-rating prompts (`/reviews/*`), used by the mobile app | None |
| SendGrid SDK | Any SMTP provider |
| Sign-up notice sent to `MAIL_RECIPIENTS` | None |
| `POST /auth/signin` tokens | Session cookies, or API keys for integrations |
| Languages other than en-CA, fr-CA and es-419 | Those three; others show English |

## Behaviour that changed

- Import and export answer when finished instead of reporting progress over a websocket.
- CSV import only; `.xlsx` files are not accepted.
- A password reset e-mail holds a link to choose a password.
- Links in account e-mails open a page that asks before it activates or deletes the account.
- Switching to a linked account is a `POST`.
- A new purchase order always starts as pending. `POST /purchase-orders` also takes its part lines, as
  `partQuantities`.
- The part lines of an approved purchase order cannot change, and only people who may approve orders can
  edit its other details. A workflow that approves an order adds its stock, cannot undo an approval, and
  leaves an order that has no part lines yet pending.
- A part, meter, asset or work order with maintenance history is no longer deleted, nor is a part category
  holding such a part: the reply is 409. See
  [BACKEND-SCHEMA.md](planning/BACKEND-SCHEMA.md#when-things-are-deleted).
- The public portal accepts only title, description, contact, priority, due date, asset, location and
  files.
- A workflow that fails is logged and does not fail the request.
- Workflow rules that never did anything can no longer be saved: title conditions, "add checklist", "send
  reminder", "assign category" on purchase orders, "create request" and "create work order" on tasks, and
  every rule on parts. Stored ones stay and still do nothing.
- A `PATCH` leaves out what it does not change; Atlas CMMS cleared it.
- The first and last day of a preventive maintenance are days in the company's time zone.
- A person who turned off e-mail, or one kind of it, gets none of that kind. In-app notices still come.
- A webhook address on a private network is refused.
- Files other than pictures, PDF, text, sound and video always download instead of opening in the browser.
- An upload that does not declare its size is refused, as is one with more than 50 files.
- Microsoft single sign-on needs a tenant of your own; the shared `common` endpoint is refused.
- Your own password changes only with the current one; `PATCH /users/{id}` no longer sets it.
- `ALLOWED_ORGANIZATION_ADMINS` also applies to single sign-on.
- Nobody can invite into, change, disable or set the password of a role that can do more than theirs, nor
  edit or delete such a custom role.
- Attaching an existing file, to any record or as the company logo, needs the right to see it, unless you
  uploaded it. Files already on a record stay when someone else edits it. A duplicate made without that
  right starts without the files.
- An import that changes a record needs the right to edit it.
- The public portal answers with the new request's id only.
- Dates follow the reader's language, with month names; the company date order setting does not change
  screens.
- Free text is stored with markup removed, not HTML encoded.

## Closed security holes

The access holes carried over from Atlas CMMS are closed, so some requests that used to work are now
refused:

- Search and record pages list only, and all of, the records the person may open.
- The meters on an asset, the assets on a location or a part, and the sub-locations of a location are only
  those the person may view.
- Meter readings, comments, floor plans, task files and report e-mails need the matching edit or create
  right.
- Only people who may edit others set an hourly rate. Time entries and downloaded reports show the rate, and
  the cost made from it, only to those who may view that person; the time and cost export needs the right
  to view everyone.
- The pick lists of parts, sets and meters need the right to view them. Those of assets and locations, and
  finding an asset by its barcode or NFC tag, need that right or the right to create requests or work orders.
- A new work order names a preventive maintenance only if its author may view it.
- Setting an asset's status with a new work order, or while approving a request, needs edit rights on the
  asset. It now opens or ends the asset's downtime and sends the usual notices.
- Approving or rejecting a request needs the right to edit other people's requests, and approving also the
  right to create work orders.
- Only a session that a super account switched into a linked account can switch back; someone who signed in to
  that account cannot open the super account. Such a session ends with the super account's own: when it is
  disabled, resets its password or signs out everywhere. API keys made in it stop working while the super
  account is disabled. The upgrade signs linked accounts out once.
- A person lists, reads and deletes only their own API keys, and no reply contains the stored hash. Disabling
  or removing a person still ends their keys.
- An API key can replace itself, but not make or replace other keys, or switch to a linked account. Sign in
  for that.
- A password reset, a password set by an administrator and "Sign out of all devices" end the person's API
  keys. Changing one's own password does so only when asked to.
- A webhook's signing secret is shown when it is created or replaced, and masked after that.
- A request portal lists assets or locations only when it has that field open.
- Single sign-on joins a password account only after its address was proven by a mailed invitation or a
  password reset. Password accounts that existed before this count as unproven until their owner resets
  the password. Without outgoing mail, run
  `bun run auth:prove <email>` for each account instead. Either way, a single sign-on link from a
  provider other than Google is removed from such an account; it comes back at the next
  sign-in if the provider says it verified the address. `auth:prove` leaves an account alone that has
  no password and only such a link: it can still sign in as before.
- Microsoft single sign-on joins an existing account only when the ID token has the optional claim
  `xms_edov` set to true. Accounts already joined keep working. A new account whose address Microsoft did
  not verify passes to whoever signs in with it verified, without the earlier sign-ins, sessions and API keys.
- A provider other than Google or Microsoft must say it verified the address, or a first sign-in opens
  no company.
- Administrators can no longer set a password for the company owner, or for anyone who signs in through
  a provider or LDAP.
- A person whose account was created by LDAP or single sign-on cannot sign in with a password of their own,
  and gets no password reset mail, while that LDAP or provider is configured.
- With single sign-on, a new company is created only by signing in through the provider. An
  installation that uses single sign-on needs no password sign-up for its first administrator.
- Vendor and customer pick lists, and adding one to a record, follow "view" and "view other". Without
  both, a person picks only those they created; those already on a record stay. Duplicating a record
  that names others is refused until they are removed. A CSV or JSON import skips the names a person
  may not pick, as it skips unknown ones.

What is left is in [SECURITY.md](../SECURITY.md#known-limits).

## Later Atlas CMMS changes

Atlas CMMS kept changing after the split (reviewed up to `7c2e44bb`). Each change is rebuilt in WrenchIO's own
code, not merged, because the two code bases no longer share a layout.

- **Custom fields on purchase orders.** Taken. Known difference: Atlas checks the values of custom fields more
  strictly on the server; WrenchIO does not, as decided for this port.
