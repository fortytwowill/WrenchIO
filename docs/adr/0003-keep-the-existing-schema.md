# 0003. Keep the existing database schema

Status: accepted, 2026-12-22.

Data integrity comes before tidiness. Migration `0000_baseline` is the exact schema the Java app's
Liquibase change sets produced; a database created by Java is detected and the baseline is recorded,
not run. Later migrations are additive: Better Auth tables, `own_user.auth_user_id`, `bug_report`,
`schedule_state`, and id sequences moved to steps of one past every existing id.

Tables for dropped features (subscriptions, licences, mobile offline, Quartz) stay, unused. Removing
them would be destructive and needs its own approval.

Approved exception: `0008_drop_own_user_password` removes `own_user.password`, a second copy of the hash
that `account.password` holds. An image from before that migration cannot run on the migrated database.
