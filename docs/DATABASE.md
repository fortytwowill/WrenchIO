# Database

PostgreSQL 19. Schema in `server/db/schema.ts` (plus `auth-schema.ts`), about 135 tables, most with a
`company_id`. The names and columns are those the Java app created, so data carries over as it is.

| Group | Tables |
|---|---|
| Sign-in | `user`, `session`, `account`, `verification`; `own_user.auth_user_id` links the person |
| Company | `company`, `company_settings`, `general_preferences`, `role` and `role_*_permissions` |
| Work | `work_order`, `task`, `task_base`, `checklist`, `labor`, `additional_cost`, `comment`, `relation`, `work_order_aud` + `revinfo` (history) |
| Planning | `preventive_maintenance`, `schedule`, `schedule_state`, `request`, `request_portal`, `workflow*` |
| Things | `asset`, `location`, `floor_plan`, `meter`, `reading`, `asset_downtime`, `file` |
| Inventory | `part`, `multi_parts`, `part_quantity`, `part_transaction`, `purchase_order`, `vendor`, `customer` |
| Other | `custom_field*`, `notification`, `webhook_endpoint`, `api_key`, `bug_report` |

Enumerations are mostly stored as their position (`server/lib/enums.ts` keeps the order; never reorder).
Timestamps without a zone are UTC.

## Migrations

Edit `schema.ts`, run `bun run db:generate`, review the SQL, commit it. `bun run db:migrate` applies
them; the container does this on start. Never edit a shipped migration.

`0000_baseline` is the Java schema, `0001_upgrade` adds sign-in identities and fixes id sequences,
`0002_schedule_state` supports the scheduler. On a database made by Java, the migrator checks that the
last Liquibase change set is present and records the baseline without running it.

## Backups

`scripts/backup.sh` writes a `pg_dump` and the files; `scripts/restore.sh <dir>` restores into empty
volumes and refuses otherwise. See [DEPLOYMENT](DEPLOYMENT.md).
