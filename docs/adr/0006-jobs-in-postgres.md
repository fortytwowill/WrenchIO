# 0006. Background jobs in PostgreSQL with pg-boss

Status: accepted, 2026-12-22.

Quartz is replaced by pg-boss, as in Waycheck: no new service. A job runs every minute and compares
each schedule with `schedule_state`; claiming the occurrence and creating the work order happen in one
transaction, so restarts and two server processes cannot create it twice.

On upgrade, runs missed between stopping Java and starting WrenchIO are not created.
