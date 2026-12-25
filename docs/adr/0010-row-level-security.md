# 0010. Company isolation enforced by the database

Status: accepted, 2026-12-24. Supersedes [0005](0005-tenant-isolation-in-the-application.md).

## Context

The application limited every query to the person's company, and the server connected as a superuser.
One forgotten filter would have shown another company's rows.

## Decision

- The server logs in as `wrenchio_app`, which holds no table privileges. Each statement switches, for its
  transaction, to `wrenchio_tenant` (a list of company ids) or `wrenchio_system` (bypasses row-level
  security). Without a scope, every statement is refused.
- Policies are code in `server/db/rls.ts`, one rule per table, applied after every migration run. Link
  tables are readable with their owning side and writable only with both sides.
- A signed-in person's requests run as their company and its child companies.
- These run as system: finding out who is asking, the sign-in routes and their hooks, public auth and bug
  report routes, switching accounts, rate limits, the uniqueness of an e-mail address, background jobs,
  startup, and `auth:prove`. Platform super administrators are system too.
- A public portal page looks the portal up as system, then runs as the portal's company.
- The job queue's schema is installed by the owner at migrate time; the server's login has direct access
  to it.

## Behaviour changes

- Another company's id answers 404 instead of 403.
- In upgraded databases with super accounts: a person in a child company no longer sees the names of
  parent-company people on shared records; an in-app notice to a person outside the sender's companies is
  skipped; mail to an address whose account is in another company uses the sender's language.
- `DATABASE_URL` is the server's login, and the server refuses to start as a superuser.

## Limits

This stops a query that forgot its filter. It does not stop SQL injection, because injected SQL can change
the setting. Foreign-key checks run outside row-level security, so a trigger (`REFS` in
`server/db/rls.ts`) refuses a new or changed reference the writing scope cannot see. `assertRefs` stays
for the 400 reply.
