# 0005. Company isolation in the application layer

Status: superseded by [0010](0010-row-level-security.md), 2026-12-24.

Waycheck and SafeOps add PostgreSQL row-level security; iCTRL scopes queries in the application. The
Java app scoped in the application, and many child and join tables have no `company_id`, so row-level
security would need a schema change and new policies on all 130 tables.

WrenchIO scopes in the application through `server/lib/tenant.ts` and checks every referenced id, and a
test sweeps the routes as a second company. Row-level security is a possible later hardening step.
