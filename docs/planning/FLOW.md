# WrenchIO screens and flows

Checked against `e243736f` on 2026-12-23.

This file owns the screens and what happens in them. Routes come from the `ModuleDef` in each
`src/modules/<name>/index.tsx` and from `src/app/App.tsx`.

## How people arrive

| From | Lands on |
| --- | --- |
| The app address, signed in | `/`, which opens the first page in the menu their role can view |
| The app address, signed out | `/sign-in`, then back to the page they asked for |
| The installed app | `/` |
| An invitation link | `/account/register?…`, forwarded to `/sign-up` with e-mail, role and token |
| A password reset e-mail | `/reset-password?token=…` |
| An activation or account deletion e-mail | `/confirm-account?action=…&token=…`, which asks first |
| A single sign-on provider | `/sign-in?sso=done` or `/sign-in?sso=error` |
| An asset's QR label | `/assets/:id` |
| A request portal link or QR code | `/request-portal/:uuid` |
| A notification or its e-mail | The record; old `/app/…` addresses are forwarded (`src/modules/auth/legacy.ts`) |

## Screens

35 signed-in routes and 8 public ones, plus `/` and the not-found page. "View" means the view permission
for that record type.

### Without an account

| Route | Screen | Purpose | Who |
| --- | --- | --- | --- |
| `/sign-in` | Sign in | Password, LDAP or single sign-on | Anyone |
| `/sign-up` | Sign up | Create a company, or join one by invitation | Anyone; see [First-time setup](#first-time-setup) |
| `/recover-password` | Forgotten password | Ask for a reset link | Anyone |
| `/reset-password` | New password | Set a password from the link | Holder of the link |
| `/confirm-account` | Confirm account, or delete it | Asks before an e-mailed link takes effect | Holder of the link |
| `/account/deleted` | Account deleted | Confirms a deletion | Anyone |
| `/request-portal/:uuid` | Request portal | File a request | Anyone with the link |
| `/app/*`, `/account/*` | None | Forward old addresses | Anyone |
| `*` | Not found | Says no page matches, with a way home | Anyone |

### Signed in

| Route | Screen | Purpose | Who |
| --- | --- | --- | --- |
| `/work-orders` | Work orders | List, board, calendar and workload views; filters; saved views; new; import and export | View work orders |
| `/work-orders/:id` | Work order | Details, files, tasks, time, costs, parts, links, linked purchase orders, comments, status bar | View work orders |
| `/scan` | Scan | Open an asset from a QR code or barcode | Everyone signed in |
| `/requests` | Requests | List and file requests | View requests |
| `/requests/:id` | Request | Details; approve, reject, edit, delete | People who may view the request |
| `/requests/portals` | Request portals | Create, share and edit portals | View settings |
| `/preventive-maintenances` | Preventive maintenance | List and create | View preventive maintenance |
| `/preventive-maintenances/:id` | One preventive maintenance | Schedule, tasks, recent work orders, run now | View preventive maintenance |
| `/assets` | Assets | List and tree | View assets |
| `/assets/:id` | Asset | Tabs: details, work orders, sub-assets, downtime, meters, parts, analytics; QR label; archive or unarchive with edit rights | View assets |
| `/locations` | Locations | List and map | View locations |
| `/locations/:id` | Location | Tabs: details, assets, work orders, sub-locations, floor plans, files, people | View locations |
| `/meters` | Meters | List | View meters |
| `/meters/:id` | Meter | Readings and meter triggers | View meters |
| `/parts` | Parts | List and stock | View parts |
| `/parts/:id` | Part | Details, stock, work orders | View parts |
| `/part-sets` | Sets | List sets of parts | View parts |
| `/part-sets/:id` | Set | Parts in the set | View parts |
| `/vendors` | Vendors | List | View vendors and customers |
| `/vendors/:id` | Vendor | Details | View vendors and customers |
| `/customers` | Customers | List, reached by a switch on the vendors page | View vendors and customers |
| `/customers/:id` | Customer | Details | View vendors and customers |
| `/purchase-orders` | Purchase orders | List | View purchase orders |
| `/purchase-orders/new` | New purchase order | Create, with custom fields | Create purchase orders |
| `/purchase-orders/:id` | Purchase order | Details, with custom fields and linked work orders; download as PDF; approve or reject | View purchase orders |
| `/purchase-orders/:id/edit` | Edit purchase order | Change | Edit rights on it |
| `/analytics` | Analytics | Work orders, assets, parts and requests | View analytics |
| `/people` | People | Users, teams and roles tabs | View people and teams |
| `/files` | Files | File library | View files |
| `/categories` | Categories | Categories of every record type | View categories |
| `/settings` | Settings | Company, preferences, features, fields, custom fields, checklists, workflows, API keys, webhooks | View settings; others are sent to `/settings/account` |
| `/settings/account` | My account | Profile, notifications, password, sessions | Everyone signed in |
| `/notifications` | Notifications | All notices | Everyone signed in |
| `/imports`, `/imports/:entity` | Import | CSV wizard | Create permission for that record type |

Every page has the bug report link at the bottom. On wide screens the menu is a sidebar. Below 62em the
bottom bar shows Work orders, Scan and Parts (as permitted) and More, which opens the full menu
(`src/app/Shell.tsx`).

## Main path

A technician does a job:

1. Open `/work-orders`, or scan the asset at `/scan` and open the work order from it.
2. Open the work order. The status bar at the bottom shows one main action.
3. Tap Start: Open becomes In progress. A timer is started separately, in the time card.
4. Answer tasks, record time, parts and costs, add files, write comments.
5. Tap Complete. A dialog asks for feedback and a signature.
6. The server checks the rules below, stops running timers and stores who completed it and when. If no
   other work order for the asset is open, it ends the asset's downtime. It then notifies people and runs workflows.

Status moves on the detail page (`src/modules/work-orders/WorkOrderDetail.tsx`):

| From | Main action | Other action |
| --- | --- | --- |
| Open | In progress | On hold |
| On hold | In progress | Complete |
| In progress | Complete | On hold |
| Complete | Open (reopen) | None |

What completing can require (`server/services/work-order-status.ts`):

- A signature, when the work order asks for one.
- Feedback, when the company preference is on. It is on for a new company.
- A file, answers to every task, time, a part or a cost, for each of these the company marks required.

## Other paths

- **Request to work order.** Someone files a request. An administrator or limited administrator approves
  it, choosing an asset status if it names an asset they may edit, and lands on the new work order. Rejecting needs a reason.
- **Request portal.** The visitor fills in the fields the portal shows and sends. They see a thank-you message
  and no link to the request. If the contact is an e-mail address, status changes are mailed to it.
- **Preventive maintenance.** A job runs every minute and creates each due work order once, from the start of the
  first day in the company's time zone. A reminder goes
  out the number of days before that the company set (one by default).
- **Meter trigger.** A reading past the threshold creates a work order.
- **Purchase order.** A new one starts as pending. Approving adds the quantities to stock; it cannot be
  approved twice. After that its part lines are fixed, and only someone who may approve orders edits its details. A
  workflow that approves or rejects follows the same rules, and leaves an order without parts pending. It
  decides only on pending orders: one that was rejected waits for a person.
- **Edit a part.** The quantity is saved only when it was changed in the form. If the stock moved since the
  form was opened, a changed quantity is refused and the form says to open it again.
- **Import.** Choose a CSV file, match columns, review, import; row errors are listed. Negative part numbers and
  weekly schedules without a day are refused.
- **Invitation.** Choose a role and addresses. The links are mailed, or shown to copy when mail is off.
- **Ask AI.** When an administrator has turned the assistant on in Settings, the header shows "Ask AI" and ⌘K opens
  `/ai-assistant`. Answers read the records the person may see and stream in; a draft opens the normal work order or
  request form to review and save. Nothing is saved by the assistant. Off or not set up, `/ai-assistant` says so and
  links to Settings.
- **Switch company.** A super account switches from My account, Sessions. Saved offline data is cleared first.
- **Delete an account.** From My account, Sessions. A mailed link, valid for 20 minutes, opens a page
  that asks once more. For a
  company owner it deletes the whole company.

## What each click does

Buttons show a spinner while working unless noted. "Notice" is a toast; error notices stay until closed.

| Action | Checked | While loading | Success | Error | Next screen |
| --- | --- | --- | --- | --- | --- |
| Sign in | Fields filled; server checks password and limits | Button spinner | Session starts | Alert in the form; a separate message for too many attempts | Page first asked for, or home |
| Sign up | Fields filled, password length; server checks the rest | Button spinner | Signed in, or told to check e-mail (also when the address already has an account) | Alert in the form | Home |
| Ask for a reset link | E-mail format | Button spinner | Message that a link was sent, whether or not the account exists | Alert | Same |
| Save a form that stays on screen | Required fields; server checks the rest | Button spinner | "Saved" on the button for 2 s | Alert near the form | Same |
| Save a dialog | Required fields; server checks the rest | Button spinner | Green "Saved" notice, dialog closes, lists refresh | Alert in the dialog, which stays open | Same |
| Delete | Asks to confirm; server refuses a part, part category, meter, asset or work order [with history](BACKEND-SCHEMA.md#when-things-are-deleted) | Button spinner | Record removed | Red notice with the reason | The list; the same page after an error |
| Start, hold, resume or reopen | Edit rights | No spinner | Status changes | Red notice with the reason | Same |
| Complete | Rules above | Button spinner | Dialog closes, completed details show | Alert in the dialog | Same |
| Start or stop a timer | Edit rights, timer version | No spinner | Time card refreshes | Red notice | Same |
| Send a comment | Not empty | Button spinner | Comment appears, box clears | Red notice, text kept | Same |
| Add or remove a file | Size, count, rights | Button spinner while uploading | File list refreshes | Red notice | Same |
| Scan or type a code | Code found in the company | "Starting" or "Scanning" text; spinner when typed | Asset found | Alert under the field | `/assets/:id` |
| Approve a request | Settings view or limited administrator; edit others' on requests; create work orders | Button spinner | Work order created | Alert in the dialog | The new work order |
| Reject a request | Same, without the work order right, plus a reason | Button spinner | Status shows rejected, with the reason | Alert in the dialog | Same |
| Send a portal request | Required fields, photo or file if required, challenge if set | Button spinner | Thank-you message | Alert in the form | Same |
| Export CSV | View others' permission | Button spinner | File downloads | Red notice | Same |
| Sign out | Warns if changes are unsent | None | Session and saved data removed | Saved data is removed; the sign-in page says the session is still open on the server and repeats the request every 30 seconds, on reconnecting and at the next start | `/sign-in` |

## Empty, offline and error screens

### Offline

| What | Behaviour |
| --- | --- |
| Readable | The app itself, and records and lists already opened, kept for up to seven days |
| Queued | Work order status changes, and new comments |
| Needs a connection | Everything else: creating or editing records, tasks, timers, parts, costs, files, barcode lookup, search not already loaded, analytics |
| Shown | A yellow bar says saved data is shown and how many changes wait |

A QR label holds the asset's address, so scanning one opens an asset already saved on the device. Other
barcodes are looked up on the server.

Queued changes are sent in order when the connection returns. A change the server refuses shows a red notice.
This matters when completing offline: the feedback, signature and required-field rules are checked only when
the change is sent. If the session expires, unsent changes are kept for the same person's next sign-in on that
device. Signing out deletes them, after a warning. (`src/api/offline.ts`, `src/app/auth.tsx`)

### States

| State | What shows | Source |
| --- | --- | --- |
| Starting | The mark, centred | `public/boot.css` |
| Loading | Grey placeholder rows | `src/components/States.tsx` |
| Empty | Icon and "Nothing here yet"; "No results" for a search | `src/components/DataList.tsx` |
| Offline, nothing saved | "You're offline. Showing saved data." | `src/components/DataList.tsx` |
| Failed | Red alert with the reason and Try again; saved rows stay | `src/components/States.tsx` |
| No access | "You don't have access to this page", with Home | `src/components/StateScreen.tsx` |
| Not found | "Page not found", with Home | `src/app/App.tsx` |
| Page crashed | Reload or Home. After a new release the tab reloads once by itself | `src/app/App.tsx` |
| Session expired | Yellow message on the sign-in page | `src/modules/auth/SignIn.tsx` |
| Server down for maintenance | A standalone page in three languages, for the reverse proxy to serve | `public/maintenance.html` |

### Where the screen and the server differ

- A requester may view and comment on the work order raised from their request, but the web page refuses anyone
  without the work order view permission (`server/services/work-order-access.ts`,
  `src/modules/work-orders/WorkOrderDetail.tsx`).
- The workload view shows for anyone who can view people and teams. The server also needs "view others'" on
  work orders and "edit others'" on people, so limited administrators and view-only people see an error
  (`src/modules/work-orders/WorkOrderList.tsx`, `server/routes/workload.ts`).
- The people page loads roles, which need the settings permission, so those two roles also see an error there
  (`src/modules/people/Users.tsx`, `server/routes/roles.ts`).
- Export CSV shows for everyone on the page; the server needs "view others'" (`src/components/ExportButton.tsx`,
  `server/routes/export.ts`).

## First-time setup

1. The operator installs the containers and opens the app address ([DEPLOYMENT.md](../DEPLOYMENT.md#install)).
2. The first person signs up. Creating a company makes them its administrator and owner.
   `ALLOWED_ORGANIZATION_ADMINS` can limit who may do this. With single sign-on on, a company is created
   only by signing in through the provider.
3. If invitations go by e-mail, the new account must first be confirmed from a mailed link.
4. The administrator sets time zone, currency and language in Settings, then adds or imports locations and assets.
5. They invite people with a role.

There is no guided tour or setup wizard.

## Open questions

- Should a requester be able to open the work order raised from their request?
- Should the workload view, roles list and export button be hidden from roles the server refuses?
- Should the app check completion rules before queueing a completion offline?
- Is a guided first-time setup wanted?
