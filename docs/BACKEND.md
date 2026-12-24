# Server conventions

## Adding an endpoint

1. Add it to a router in `server/routes/` (or a new file; it is mounted by itself). Export `router` for
   signed-in callers, `publicRouter` only for anonymous ones, which must validate and rate-limit.
2. Parse the body with `body(req, zodSchema)`; read ids with `intParam`.
3. Check permission: `requireClient`, `assertCan`, `assertCanEdit`, `assertCanDelete`.
4. Stay inside the company: `findOwned`, `inCompany`, and `assertRefs` for every referenced id.
5. Do writes in one transaction. Notify, mail, emit webhooks and run workflows after it commits.
6. Throw `badRequest("area.key")`; add the key in three languages in `server/i18n/messages/area.ts`.
7. Add a test, including a second company that must get 403 or 404.

## Shared pieces

| Need | Use |
|---|---|
| Current person | `actor()` (`lib/context.ts`) |
| Search endpoints | `searchCriteria`, `searchPage`, a `SearchFields` map (`lib/search.ts`) |
| Page replies | `page()` |
| Human ids (`WO000042`) | `nextCustomId` |
| Files | `lib/storage.ts`, `fileMini`/`fileShow` |
| Mail, in-app notices, webhooks | `sendMail`, `notify`, `emitWebhook` |
| Automations | `runWorkflows` |
| Background work | `enqueue`, or a `server/jobs/<name>.job.ts` |

## Security

Session cookies are HTTP-only and checked against the `Origin` of every write. Uploaded files are
served with a `sandbox` policy; `signedUrl` lets pictures, PDF, text, sound and video open in the browser
and makes everything else download, also on links that go to storage directly. Webhook addresses must be public. Exported CSV cells cannot start a
spreadsheet formula. Settings come only from `server/config.ts`.

A route that attaches files also calls `assertAttachable` (a reply carries the file's link). A route
that assigns a role, or changes another person's access, calls `assertRoleWithinReach`. An import
that updates a record requires the same right as editing it.
