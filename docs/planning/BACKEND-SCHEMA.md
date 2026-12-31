# WrenchIO data and access

Checked against `e243736f` on 2026-12-23.

This file owns the tables, relationships, roles and access rules. The schema is `server/db/schema.ts` and
`server/db/auth-schema.ts`; migrations are in `server/drizzle/`. Backup and restore commands are in
[DEPLOYMENT.md](../DEPLOYMENT.md#back-up).

## What the app stores

Companies and their people, roles and settings; work orders with tasks, time, costs, comments and history;
preventive maintenance and requests; assets, locations, meters and readings; parts, purchase orders, vendors
and customers; files (the file itself is in object storage, the table holds its key); notifications,
webhooks, API keys, workflows and bug reports.

There are **139 tables**: 132 `pgTable` definitions in `server/db/schema.ts` and 7 in
`server/db/auth-schema.ts`. The same 139 are in the latest migration snapshot,
`server/drizzle/meta/0017_snapshot.json`. Tables made by pg-boss are not counted.

Names and columns are those the Java app created, so its data carries over as it is
([ADR 0003](../adr/0003-keep-the-existing-schema.md)).

- **Enumerations** are mostly stored as their position in the lists of `server/lib/enums.ts`. Never reorder those lists.
- **Times** without a zone are UTC.
- **Human ids** such as `WO000042` are in `custom_id`, counted per company (`server/lib/sequence.ts`).
- **Text** has markup removed and is not HTML encoded.

### Migrations

Edit `server/db/schema.ts`, run `bun run db:generate`, review the SQL and commit it. `bun run db:migrate`
applies migrations; the container does this on start. Never edit a migration that has shipped.

| Migration | What it does |
| --- | --- |
| `0000_baseline` | The Java schema |
| `0001_upgrade` | Sign-in identities, bug reports, and id sequences moved to steps of one |
| `0002_schedule_state` | Supports the scheduler |
| `0003_neat_lorna_dane` | Records whether an invitation was mailed |
| `0004_deep_jackal` | Rate-limit tables; marks addresses of password-only accounts as unproven |
| `0005_clear_plain_oauth_tokens` | Removes single sign-on tokens stored readable |
| `0006_keep_history_authors` | Comments and history outlive their author's account |
| `0007_hash_session_tokens` | Replaces stored session tokens with their hashes |
| `0008_drop_own_user_password` | Gives every sign-in without a password account one (not those opened by single sign-on, whose column held a random hash), then drops `own_user.password`; stops if any password would be lost |

On a database made by Java, the migrator checks that the last Liquibase change set is present and records the
baseline without running it (`server/db/migrate.ts`).

## Tables

The core tables follow, field by field. "Required" means the column does not allow null. The note names the
table a field points to. Most tables made by the Java app also have `created_at` and `updated_at` (required)
and `created_by` and `updated_by` (ids of people, without a foreign key); these are left out below.
`own_user` also has unused marketing and billing fields, left out too.

### Sign-in and people

#### `user`

Better Auth's sign-in identity.

| Field | Type | Required | Note |
| --- | --- | --- | --- |
| `id` | text | Yes | key |
| `name` | text | Yes | |
| `email` | text | Yes | unique |
| `email_verified` | boolean | Yes | default `false` |
| `image` | text | No | |

#### `session`

One signed-in browser.

| Field | Type | Required | Note |
| --- | --- | --- | --- |
| `id` | text | Yes | key |
| `expires_at` | timestamptz | Yes | |
| `token` | text | Yes | unique; SHA-256 of the cookie's token, never the token (`server/auth/session-storage.ts`) |
| `ip_address` | text | No | |
| `user_agent` | text | No | |
| `user_id` | text | Yes | `user` |

#### `own_user`

The person. `auth_user_id` links the sign-in identity.

| Field | Type | Required | Note |
| --- | --- | --- | --- |
| `auth_user_id` | text | No | `user`, unique |
| `id` | bigint | Yes | key |
| `email` | varchar(255) | Yes | unique |
| `enabled` | boolean | Yes | |
| `first_name` | varchar(255) | Yes | |
| `job_title` | varchar(255) | No | |
| `last_name` | varchar(255) | Yes | |
| `owns_company` | boolean | Yes | |
| `phone` | varchar(255) | No | |
| `rate` | bigint | Yes | |
| `username` | varchar(255) | Yes | |
| `company_id` | bigint | No | `company` |
| `image_id` | bigint | No | `file` |
| `location_id` | bigint | No | `location` |
| `role_id` | bigint | Yes | `role` |
| `user_settings_id` | bigint | No | `user_settings` |
| `enabled_in_subscription` | boolean | Yes | |
| `last_login` | timestamp | No | |
| `created_via_sso` | boolean | Yes | default `false` |
| `sso_provider` | varchar(255) | No | |
| `sso_provider_id` | varchar(255) | No | |
| `app_stats_id` | bigint | No | `user_app_stats`, unique |
| `shift_configuration_id` | bigint | No | `shift_configuration` |
| `session_invalidated_at` | timestamp | No | |
| `language` | integer | No | position in `Language` |

#### `role`

A named set of permissions. No `company_settings_id` means a default role shared by all companies.

| Field | Type | Required | Note |
| --- | --- | --- | --- |
| `id` | bigint | Yes | key |
| `code` | smallint | No | position in `RoleCode` |
| `description` | text | No | |
| `external_id` | varchar(255) | No | |
| `name` | varchar(255) | Yes | |
| `paid` | boolean | Yes | |
| `role_type` | smallint | Yes | position in `RoleType` |
| `company_settings_id` | bigint | No | `company_settings` |

#### `user_invitation`

An invitation to join with a role. Only the token hash is kept.

| Field | Type | Required | Note |
| --- | --- | --- | --- |
| `id` | bigint | Yes | key |
| `email` | varchar(255) | Yes | |
| `role_id` | bigint | Yes | `role` |
| `token_hash` | varchar(64) | No | |
| `expires_at` | timestamp | No | |
| `mailed` | boolean | Yes | default `false` |

#### `api_key`

A key for integrations. `code` is the hash.

| Field | Type | Required | Note |
| --- | --- | --- | --- |
| `id` | bigint | Yes | key |
| `label` | varchar(255) | Yes | |
| `code` | varchar(500) | Yes | |
| `user_id` | bigint | Yes | `own_user` |
| `company_id` | bigint | Yes | `company` |
| `last_used` | timestamp | No | |
| `expires_at` | timestamp | No | |
| `revoked_at` | timestamp | No | |

#### AI assistant settings (`ai_setting`)

One row per company: whether the assistant is on, the provider's address and model, and the API key sealed with
`server/lib/secret-seal.ts`. Company-scoped with row-level security (`server/db/rls.ts`). The key is never returned
to the browser; it is cleared when the address changes without a new key.

### Company

#### `company`

One organisation.

| Field | Type | Required | Note |
| --- | --- | --- | --- |
| `id` | bigint | Yes | key |
| `address` | varchar(255) | No | |
| `city` | varchar(255) | No | |
| `email` | varchar(255) | No | |
| `employees_count` | integer | Yes | |
| `name` | varchar(255) | No | |
| `phone` | varchar(255) | No | |
| `state` | varchar(255) | No | |
| `website` | varchar(255) | No | |
| `zip_code` | varchar(255) | No | |
| `company_settings_id` | bigint | No | `company_settings` |
| `logo_id` | bigint | No | `file` |
| `subscription_id` | bigint | No | `subscription` |
| `demo` | boolean | No | default `false` |
| `first_work_order_created` | boolean | Yes | default `false` |
| `invited_users` | boolean | Yes | default `false` |
| `imported_assets` | boolean | Yes | default `false` |
| `ldap_domain` | varchar(255) | No | unique |

#### `company_settings`

Joins a company to its configuration rows.

| Field | Type | Required | Note |
| --- | --- | --- | --- |
| `id` | bigint | Yes | key |
| `work_order_request_configuration_id` | bigint | No | `work_order_request_configuration` |
| `company_id` | bigint | No | `company` |
| `general_preferences_id` | bigint | No | `general_preferences` |
| `work_order_configuration_id` | bigint | No | `work_order_configuration` |
| `ui_configuration_id` | bigint | No | `ui_configuration` |

#### `general_preferences`

A company's preferences.

| Field | Type | Required | Note |
| --- | --- | --- | --- |
| `id` | bigint | Yes | key |
| `ask_feed_back_onwoclosed` | boolean | Yes | |
| `auto_assign_requests` | boolean | Yes | |
| `auto_assign_work_orders` | boolean | Yes | |
| `business_type` | smallint | No | position in `BusinessType` |
| `date_format` | smallint | No | position in `DateFormat` |
| `disable_closed_work_orders_notif` | boolean | Yes | |
| `labor_cost_in_total_cost` | boolean | Yes | |
| `language` | smallint | No | position in `Language` |
| `time_zone` | varchar(255) | Yes | |
| `wo_update_for_requesters` | boolean | Yes | |
| `company_settings_id` | bigint | No | `company_settings` |
| `currency_id` | bigint | No | `currency` |
| `simplified_work_order` | boolean | Yes | default `false` |
| `days_before_prev_maint_notification` | integer | Yes | default `1` |
| `csv_separator` | varchar(1) | No | default `,` |
| `auto_generate_asset_barcode` | boolean | No | |
| `color` | varchar | No | |

### Work

#### `work_order`

A job to do.

| Field | Type | Required | Note |
| --- | --- | --- | --- |
| `id` | bigint | Yes | key |
| `description` | text | No | |
| `due_date` | timestamp | No | |
| `estimated_duration` | double | Yes | |
| `priority` | smallint | No | position in `Priority` |
| `required_signature` | boolean | Yes | |
| `title` | varchar(255) | Yes | |
| `archived` | boolean | Yes | |
| `completed_on` | timestamp | No | |
| `feedback` | text | No | |
| `status` | smallint | No | position in `StatusStatus` |
| `company_id` | bigint | Yes | `company` |
| `asset_id` | bigint | No | `asset` |
| `category_id` | bigint | No | `work_order_category` |
| `image_id` | bigint | No | `file` |
| `location_id` | bigint | No | `location` |
| `primary_user_id` | bigint | No | `own_user` |
| `team_id` | bigint | No | `team` |
| `completed_by_id` | bigint | No | `own_user` |
| `parent_preventive_maintenance_id` | bigint | No | `preventive_maintenance` |
| `parent_request_id` | bigint | No | `request` |
| `signature_id` | bigint | No | `file` |
| `first_time_to_react` | timestamp | No | |
| `estimated_start_date` | timestamp | No | |
| `custom_id` | varchar(255) | No | |
| `signature` | text | No | |
| `is_demo` | boolean | Yes | |
| `timer_status_revision` | bigint | Yes | default `0` |
| `overdue_notified_for` | timestamp | No | due date the overdue webhook was last sent for |

#### `task`

One step of a work order or preventive maintenance, with its answer.

| Field | Type | Required | Note |
| --- | --- | --- | --- |
| `id` | bigint | Yes | key |
| `notes` | varchar(255) | No | |
| `value` | varchar(255) | No | |
| `company_id` | bigint | Yes | `company` |
| `task_base_id` | bigint | Yes | `task_base` |
| `work_order_id` | bigint | No | `work_order` |
| `preventive_maintenance_id` | bigint | No | `preventive_maintenance` |
| `version` | bigint | Yes | default `0` |

#### `task_base`

The definition of a task: label and type.

| Field | Type | Required | Note |
| --- | --- | --- | --- |
| `id` | bigint | Yes | key |
| `label` | varchar(255) | Yes | |
| `task_type` | smallint | No | position in `TaskType` |
| `company_id` | bigint | Yes | `company` |
| `asset_id` | bigint | No | `asset` |
| `meter_id` | bigint | No | `meter` |
| `user_id` | bigint | No | `own_user` |

#### `labor`

Time spent, by timer or entered.

| Field | Type | Required | Note |
| --- | --- | --- | --- |
| `id` | bigint | Yes | key |
| `duration` | bigint | Yes | |
| `hourly_rate` | bigint | Yes | |
| `include_to_total_time` | boolean | Yes | |
| `logged` | boolean | Yes | |
| `started_at` | timestamp | No | |
| `status` | smallint | No | position in `TimeStatus` |
| `company_id` | bigint | Yes | `company` |
| `assigned_to_id` | bigint | No | `own_user` |
| `time_category_id` | bigint | No | `time_category` |
| `work_order_id` | bigint | Yes | `work_order` |
| `is_demo` | boolean | Yes | |
| `version` | bigint | Yes | default `0` |
| `timer_run_id` | uuid | No | |

#### `additional_cost`

An extra cost on a work order.

| Field | Type | Required | Note |
| --- | --- | --- | --- |
| `id` | bigint | Yes | key |
| `cost` | double | Yes | |
| `date` | timestamp | No | |
| `description` | text | No | |
| `include_to_total_cost` | boolean | Yes | |
| `category_id` | bigint | No | `cost_category` |
| `assigned_to_id` | bigint | No | `own_user` |
| `work_order_id` | bigint | Yes | `work_order` |
| `is_demo` | boolean | Yes | |

#### `comment`

A comment on a work order.

| Field | Type | Required | Note |
| --- | --- | --- | --- |
| `id` | bigint | Yes | key |
| `work_order_id` | bigint | Yes | `work_order` |
| `user_id` | bigint | Yes | `own_user` |
| `content` | text | Yes | |
| `company_id` | bigint | Yes | `company` |
| `source_operation_id` | uuid | No | |

#### `relation`

A link between two work orders.

| Field | Type | Required | Note |
| --- | --- | --- | --- |
| `id` | bigint | Yes | key |
| `relation_type` | smallint | Yes | position in `RelationTypeInternal` |
| `company_id` | bigint | Yes | `company` |
| `child_id` | bigint | Yes | `work_order` |
| `parent_id` | bigint | Yes | `work_order` |

### Planning

#### `preventive_maintenance`

The recurring work order definition.

| Field | Type | Required | Note |
| --- | --- | --- | --- |
| `id` | bigint | Yes | key |
| `description` | text | No | |
| `due_date` | timestamp | No | |
| `estimated_duration` | double | Yes | |
| `priority` | smallint | No | position in `Priority` |
| `required_signature` | boolean | Yes | |
| `title` | varchar(255) | Yes | |
| `name` | varchar(255) | No | |
| `company_id` | bigint | Yes | `company` |
| `asset_id` | bigint | No | `asset` |
| `category_id` | bigint | No | `work_order_category` |
| `image_id` | bigint | No | `file` |
| `location_id` | bigint | No | `location` |
| `primary_user_id` | bigint | No | `own_user` |
| `team_id` | bigint | No | `team` |
| `schedule_id` | bigint | No | `schedule` |
| `estimated_start_date` | timestamp | No | |
| `custom_id` | varchar(255) | No | |
| `is_demo` | boolean | Yes | |

#### `schedule`

When a preventive maintenance runs.

| Field | Type | Required | Note |
| --- | --- | --- | --- |
| `id` | bigint | Yes | key |
| `disabled` | boolean | Yes | |
| `ends_on` | timestamp | No | |
| `frequency` | integer | Yes | |
| `starts_on` | timestamp | Yes | |
| `preventive_maintenance_id` | bigint | No | `preventive_maintenance` |
| `due_date_delay` | integer | No | |
| `recurrence_type` | varchar(255) | Yes | |
| `recurrence_based_on` | varchar(255) | Yes | |
| `is_demo` | boolean | Yes | |

#### `schedule_state`

How far the scheduler has got, so a run happens once.

| Field | Type | Required | Note |
| --- | --- | --- | --- |
| `schedule_id` | bigint | Yes | key, `schedule` |
| `fired_up_to` | timestamp | No | |
| `notified_up_to` | timestamp | No | |

#### `request`

Somebody asking for work. Approved when `work_order_id` is set, rejected when `cancelled`.

| Field | Type | Required | Note |
| --- | --- | --- | --- |
| `id` | bigint | Yes | key |
| `description` | text | No | |
| `due_date` | timestamp | No | |
| `estimated_duration` | double | Yes | |
| `priority` | smallint | No | position in `Priority` |
| `required_signature` | boolean | Yes | |
| `title` | varchar(255) | Yes | |
| `cancelled` | boolean | Yes | |
| `company_id` | bigint | Yes | `company` |
| `asset_id` | bigint | No | `asset` |
| `category_id` | bigint | No | `work_order_category` |
| `image_id` | bigint | No | `file` |
| `location_id` | bigint | No | `location` |
| `primary_user_id` | bigint | No | `own_user` |
| `team_id` | bigint | No | `team` |
| `work_order_id` | bigint | No | `work_order` |
| `cancellation_reason` | text | No | |
| `estimated_start_date` | timestamp | No | |
| `audio_description_id` | bigint | No | `file` |
| `custom_id` | varchar(255) | No | |
| `is_demo` | boolean | Yes | |
| `request_portal_id` | bigint | No | `request_portal` |
| `contact` | varchar | No | |

#### `request_portal`

A public page for requests, addressed by `uuid`.

| Field | Type | Required | Note |
| --- | --- | --- | --- |
| `id` | bigint | Yes | key |
| `company_id` | bigint | Yes | `company` |
| `title` | varchar(255) | Yes | |
| `welcome_message` | text | No | |
| `uuid` | varchar(255) | Yes | |

#### `request_portal_field`

A field the portal shows. A set asset or location is fixed for the submitter.

| Field | Type | Required | Note |
| --- | --- | --- | --- |
| `id` | bigint | Yes | key |
| `company_id` | bigint | Yes | `company` |
| `type` | varchar(50) | Yes | |
| `location_id` | bigint | No | `location` |
| `asset_id` | bigint | No | `asset` |
| `required` | boolean | Yes | default `false` |
| `request_portal_id` | bigint | Yes | `request_portal` |

### Things

#### `asset`

A thing being maintained.

| Field | Type | Required | Note |
| --- | --- | --- | --- |
| `id` | bigint | Yes | key |
| `acquisition_cost` | double | No | |
| `additional_infos` | text | No | |
| `archived` | boolean | Yes | |
| `area` | varchar(255) | No | |
| `bar_code` | varchar(255) | No | unique per company |
| `description` | text | No | |
| `in_service_date` | timestamp | No | |
| `model` | varchar(255) | No | |
| `name` | varchar(255) | Yes | |
| `serial_number` | varchar(255) | No | |
| `status` | smallint | No | position in `AssetStatus` |
| `warranty_expiration_date` | timestamp | No | |
| `company_id` | bigint | Yes | `company` |
| `category_id` | bigint | No | `asset_category` |
| `deprecation_id` | bigint | No | `deprecation` |
| `image_id` | bigint | No | `file` |
| `location_id` | bigint | No | `location` |
| `parent_asset_id` | bigint | No | `asset` |
| `primary_user_id` | bigint | No | `own_user` |
| `nfc_id` | varchar(255) | No | |
| `power` | varchar | No | |
| `manufacturer` | varchar | No | |
| `custom_id` | varchar(255) | No | |
| `is_demo` | boolean | Yes | |

#### `location`

A place.

| Field | Type | Required | Note |
| --- | --- | --- | --- |
| `id` | bigint | Yes | key |
| `address` | varchar(255) | No | |
| `latitude` | double | No | |
| `longitude` | double | No | |
| `name` | varchar(255) | Yes | |
| `company_id` | bigint | Yes | `company` |
| `image_id` | bigint | No | `file` |
| `parent_location_id` | bigint | No | `location` |
| `custom_id` | varchar(255) | No | |
| `is_demo` | boolean | Yes | |

#### `meter`

A value read over time.

| Field | Type | Required | Note |
| --- | --- | --- | --- |
| `id` | bigint | Yes | key |
| `name` | varchar(255) | Yes | |
| `unit` | varchar(255) | No | |
| `update_frequency` | integer | Yes | |
| `company_id` | bigint | Yes | `company` |
| `asset_id` | bigint | Yes | `asset` |
| `image_id` | bigint | No | `file` |
| `location_id` | bigint | No | `location` |
| `meter_category_id` | bigint | No | `meter_category` |
| `is_demo` | boolean | Yes | |

#### `reading`

One reading.

| Field | Type | Required | Note |
| --- | --- | --- | --- |
| `id` | bigint | Yes | key |
| `value` | double | Yes | |
| `meter_id` | bigint | Yes | `meter` |

#### `work_order_meter_trigger`

Creates a work order when a reading passes a value.

| Field | Type | Required | Note |
| --- | --- | --- | --- |
| `id` | bigint | Yes | key |
| `description` | text | No | |
| `due_date` | timestamp | No | |
| `estimated_duration` | double | Yes | |
| `priority` | smallint | No | position in `Priority` |
| `required_signature` | boolean | Yes | |
| `title` | varchar(255) | Yes | |
| `name` | varchar(255) | Yes | |
| `recurrent` | boolean | Yes | unused; kept from Atlas CMMS |
| `trigger_condition` | smallint | Yes | position in `WorkOrderMeterTriggerCondition` |
| `value` | integer | Yes | |
| `wait_before` | integer | Yes | unused; kept from Atlas CMMS |
| `company_id` | bigint | Yes | `company` |
| `asset_id` | bigint | No | `asset` |
| `category_id` | bigint | No | `work_order_category` |
| `image_id` | bigint | No | `file` |
| `location_id` | bigint | No | `location` |
| `primary_user_id` | bigint | No | `own_user` |
| `team_id` | bigint | No | `team` |
| `meter_id` | bigint | Yes | `meter` |
| `estimated_start_date` | timestamp | No | |

#### `file`

A stored file. `path` is the object key.

| Field | Type | Required | Note |
| --- | --- | --- | --- |
| `id` | bigint | Yes | key |
| `name` | varchar(255) | Yes | |
| `type` | smallint | No | position in `FileType` |
| `path` | text | Yes | |
| `company_id` | bigint | Yes | `company` |
| `task_id` | bigint | No | `task` |
| `hidden` | boolean | Yes | |
| `thumbnail_path` | varchar(255) | No | |

### Inventory

#### `part`

A stocked item.

| Field | Type | Required | Note |
| --- | --- | --- | --- |
| `id` | bigint | Yes | key |
| `additional_infos` | text | No | |
| `area` | varchar(255) | No | |
| `barcode` | varchar(255) | No | unique per company |
| `category_id` | bigint | No | `part_category` |
| `cost` | double | Yes | |
| `description` | text | No | |
| `min_quantity` | double | Yes | |
| `name` | varchar(255) | Yes | |
| `non_stock` | boolean | Yes | |
| `quantity` | double | Yes | |
| `company_id` | bigint | Yes | `company` |
| `image_id` | bigint | No | `file` |
| `unit` | varchar | No | |
| `is_demo` | boolean | Yes | |
| `version` | bigint | Yes | default `0` |

#### `part_quantity`

A quantity of a part on a work order or purchase order.

| Field | Type | Required | Note |
| --- | --- | --- | --- |
| `id` | bigint | Yes | key |
| `quantity` | double | Yes | |
| `company_id` | bigint | Yes | `company` |
| `part_id` | bigint | Yes | `part` |
| `purchase_order_id` | bigint | No | `purchase_order` |
| `work_order_id` | bigint | No | `work_order` |
| `is_demo` | boolean | Yes | |

#### `purchase_order`

An order to a vendor.

| Field | Type | Required | Note |
| --- | --- | --- | --- |
| `id` | bigint | Yes | key |
| `additional_info_date` | timestamp | No | |
| `additional_info_notes` | varchar(255) | No | |
| `additional_info_requisitioned_name` | varchar(255) | No | |
| `additional_info_shipping_order_category` | varchar(255) | No | |
| `additional_info_term` | varchar(255) | No | |
| `name` | varchar(255) | Yes | |
| `shipping_additional_detail` | varchar(255) | No | |
| `shipping_address` | varchar(255) | No | |
| `shipping_city` | varchar(255) | No | |
| `shipping_company_name` | varchar(255) | No | |
| `shipping_due_date` | timestamp | No | |
| `shipping_fax` | varchar(255) | No | |
| `shipping_phone` | varchar(255) | No | |
| `shipping_ship_to_name` | varchar(255) | No | |
| `shipping_state` | varchar(255) | No | |
| `shipping_zip_code` | varchar(255) | No | |
| `status` | smallint | No | position in `ApprovalStatus` |
| `company_id` | bigint | Yes | `company` |
| `category_id` | bigint | No | `purchase_order_category` |
| `vendor_id` | bigint | No | `vendor` |
| `is_demo` | boolean | Yes | |

#### `purchase_order_work_order`

Which work orders a purchase order is linked to. Both columns are the key. A link is added or removed only while the
order is pending.

| Field | Type | Required | Note |
| --- | --- | --- | --- |
| `purchase_order_id` | bigint | Yes | `purchase_order`, key |
| `work_order_id` | bigint | Yes | `work_order`, key |

#### `saved_work_order_view`

A named set of work order list filters that one person keeps for themselves. `configuration` is
`{ "version": 1, "params": { ... } }`: at most 40 keys of up to 40 characters, 16 KiB in all. A person keeps 50 at most.

| Field | Type | Required | Note |
| --- | --- | --- | --- |
| `id` | bigint | Yes | key |
| `user_id` | bigint | Yes | `own_user`; only this person sees the view |
| `company_id` | bigint | Yes | `company` |
| `name` | varchar(80) | Yes | |
| `configuration` | jsonb | Yes | |

#### `vendor`

Supplies parts or services.

| Field | Type | Required | Note |
| --- | --- | --- | --- |
| `id` | bigint | Yes | key |
| `address` | varchar(255) | No | |
| `email` | varchar(255) | No | |
| `name` | varchar(255) | Yes | |
| `phone` | varchar(255) | No | |
| `website` | varchar(255) | No | |
| `company_name` | varchar(255) | Yes | |
| `description` | text | No | |
| `rate` | bigint | Yes | |
| `vendor_type` | varchar(255) | No | |
| `company_id` | bigint | Yes | `company` |
| `is_demo` | boolean | Yes | |

#### `customer`

Somebody the company does work for.

| Field | Type | Required | Note |
| --- | --- | --- | --- |
| `id` | bigint | Yes | key |
| `address` | varchar(255) | No | |
| `email` | varchar(255) | No | |
| `name` | varchar(255) | Yes | |
| `phone` | varchar(255) | No | |
| `website` | varchar(255) | No | |
| `billing_address` | varchar(255) | No | |
| `billing_address2` | varchar(255) | No | |
| `billing_name` | varchar(255) | No | |
| `customer_type` | varchar(255) | No | |
| `description` | text | No | |
| `rate` | bigint | Yes | |
| `company_id` | bigint | Yes | `company` |
| `billing_currency_id` | bigint | No | `currency` |
| `is_demo` | boolean | Yes | |

### Extension and messages

#### `custom_field`

A field a company adds to a record type.

| Field | Type | Required | Note |
| --- | --- | --- | --- |
| `id` | bigint | Yes | key |
| `label` | varchar(255) | Yes | |
| `field_type` | varchar(50) | Yes | |
| `entity_type` | varchar(50) | Yes | |
| `required` | boolean | Yes | default `false` |
| `copy_on_repeat` | boolean | Yes | default `false` |
| `company_settings_id` | bigint | Yes | `company_settings` |
| `field_order` | integer | Yes | default `0` |

#### `custom_field_value`

A value of a custom field, on one record.

| Field | Type | Required | Note |
| --- | --- | --- | --- |
| `id` | bigint | Yes | key |
| `custom_field_id` | bigint | Yes | `custom_field` |
| `value` | text | No | |
| `work_order_id` | bigint | No | `work_order` |
| `asset_id` | bigint | No | `asset` |
| `location_id` | bigint | No | `location` |
| `customer_id` | bigint | No | `customer` |
| `vendor_id` | bigint | No | `vendor` |
| `part_id` | bigint | No | `part` |
| `meter_id` | bigint | No | `meter` |
| `preventive_maintenance_id` | bigint | No | `preventive_maintenance` |
| `purchase_order_id` | bigint | No | `purchase_order` |
| `request_id` | bigint | No | `request` |
| `work_order_meter_trigger_id` | bigint | No | `work_order_meter_trigger` |

#### `notification`

An in-app notice.

| Field | Type | Required | Note |
| --- | --- | --- | --- |
| `id` | bigint | Yes | key |
| `message` | varchar(255) | Yes | |
| `notification_type` | smallint | No | position in `NotificationType` |
| `resource_id` | bigint | No | |
| `seen` | boolean | Yes | |
| `user_id` | bigint | No | `own_user` |

#### `webhook_endpoint`

Where one event is sent. `secret` signs it; replies mask it after it was made.

| Field | Type | Required | Note |
| --- | --- | --- | --- |
| `id` | bigint | Yes | key |
| `url` | varchar(255) | Yes | |
| `secret` | varchar(255) | Yes | |
| `enabled` | boolean | Yes | default `true` |
| `serialize` | boolean | No | default `false` |
| `event` | varchar(255) | Yes | |
| `last_triggered_at` | timestamp | No | |
| `company_id` | bigint | Yes | `company` |
| `approved` | boolean | No | |

#### `workflow`

An automation.

| Field | Type | Required | Note |
| --- | --- | --- | --- |
| `id` | bigint | Yes | key |
| `main_condition` | smallint | Yes | position in `WFMainCondition` |
| `company_id` | bigint | Yes | `company` |
| `action_id` | bigint | Yes | `workflow_action` |
| `title` | varchar(255) | Yes | |
| `enabled` | boolean | Yes | |

### The other 99 tables

| Group | Purpose | Path | Tables |
| --- | --- | --- | --- |
| Sign-in and limits (4) | Provider and password credentials, one-time tokens, Better Auth's limits, rate-limit buckets | `server/db/auth-schema.ts` | `account`, `verification`, `auth_rate_limit`, `rate_limit_bucket` |
| Bug reports (1) | Reports with metadata and screenshot keys. No foreign keys | `server/db/auth-schema.ts` | `bug_report` |
| People (10) | Mail link tokens (hashed), notification settings, statistics, linked accounts, weekly hours, teams, saved work order views | `server/db/schema.ts` | `verification_token`, `user_settings`, `user_app_stats`, `super_account_relation`, `shift_configuration`, `shift_configuration_days`, `shift_configuration_exceptions`, `team`, `t_team_user_associations`, `saved_work_order_view` |
| Role permissions (5) | One table per kind of permission; each row is a role and a record type | `server/db/schema.ts` | `role_create_permissions`, `role_view_permissions`, `role_view_other_permissions`, `role_edit_other_permissions`, `role_delete_other_permissions` |
| Company configuration (7) | Currencies, id counters, required and hidden form fields, custom field choices | `server/db/schema.ts` | `currency`, `custom_sequence`, `field_configuration`, `ui_configuration`, `work_order_configuration`, `work_order_request_configuration`, `company_custom_field_options` |
| Categories (7) | Categories by record type | `server/db/schema.ts` | `asset_category`, `cost_category`, `meter_category`, `part_category`, `purchase_order_category`, `time_category`, `work_order_category` |
| Work order links and history (10) | Assignees, customers, files, checklists, task choices, history | `server/db/schema.ts` | `work_order_assigned_to`, `work_order_customers`, `work_order_files`, `comment_files`, `checklist`, `checklist_task_bases`, `task_option`, `work_order_aud`, `revinfo`, `work_order_history` |
| Planning links (10) | Assignees, customers, files and weekdays | `server/db/schema.ts` | `preventive_maintenance_assigned_to`, `preventive_maintenance_customers`, `preventive_maintenance_files`, `schedule_days_of_week`, `request_assigned_to`, `request_customers`, `request_files`, `work_order_meter_trigger_assigned_to`, `work_order_meter_trigger_customers`, `work_order_meter_trigger_files` |
| Things (3) | Floor plans, downtime, depreciation values | `server/db/schema.ts` | `floor_plan`, `asset_downtime`, `deprecation` |
| Asset, location and meter links (12) | People, teams, vendors, customers, files and parts | `server/db/schema.ts` | `t_asset_customer_associations`, `t_asset_file_associations`, `t_asset_part_associations`, `t_asset_team_associations`, `t_asset_user_associations`, `t_asset_vendor_associations`, `t_location_customer_associations`, `t_location_file_associations`, `t_location_team_associations`, `t_location_user_associations`, `t_location_vendor_associations`, `t_meter_user_associations` |
| Inventory (9) | Sets, stock movements and links of parts, and purchase orders linked to work orders | `server/db/schema.ts` | `multi_parts`, `part_transaction`, `purchase_order_work_order`, `t_multi_parts_part_associations`, `t_part_customer_associations`, `t_part_file_associations`, `t_part_team_associations`, `t_part_user_associations`, `t_part_vendor_associations` |
| Webhook filters (5) | Which statuses, fields and categories an endpoint wants | `server/db/schema.ts` | `webhook_endpoint_asset_statuses`, `webhook_endpoint_part_fields`, `webhook_endpoint_wo_fields`, `webhook_endpoint_work_order_categories`, `webhook_endpoint_work_order_statuses` |
| Workflow parts (3) | Conditions and actions | `server/db/schema.ts` | `workflow_action`, `workflow_condition`, `workflow_secondary_conditions` |
| Older link tables (2) | File links from Atlas CMMS; the current ones are `request_files` and `work_order_files` | `server/db/schema.ts` | `t_request_file_associations`, `t_work_order_file_associations` |
| Dropped features (13) | Subscriptions, licences, the mobile app, the old sign-in and unused links. Kept, not used for features | `server/db/schema.ts` | `subscription`, `subscription_plan`, `subscription_plan_features`, `subscription_change_request`, `keygen_request_tracker`, `mobile_offline_device`, `mobile_offline_preparation`, `mobile_offline_receipt`, `push_notification_token`, `refresh_token`, `own_user_work_orders`, `own_user_preventive_maintenances`, `part_preventive_maintenances` |

## Relationships

```mermaid
erDiagram
  company ||--|| company_settings : has
  company ||--o{ own_user : employs
  role ||--o{ own_user : "is held by"
  user |o--o| own_user : "signs in as"
  company ||--o{ work_order : owns
  request |o--o| work_order : "approval creates"
  preventive_maintenance ||--o{ work_order : creates
  preventive_maintenance ||--o| schedule : follows
  schedule ||--o| schedule_state : tracks
  work_order ||--o{ task : has
  task_base ||--o{ task : defines
  work_order ||--o{ labor : has
  work_order ||--o{ comment : has
  work_order ||--o{ part_quantity : uses
  part ||--o{ part_quantity : "is counted in"
  purchase_order ||--o{ part_quantity : orders
  asset |o--o{ work_order : needs
  asset |o--o{ asset : contains
  location |o--o{ location : contains
  location |o--o{ asset : holds
  asset ||--o{ meter : has
  meter ||--o{ reading : records
  meter ||--o{ work_order_meter_trigger : fires
  request_portal ||--o{ request_portal_field : shows
```

- Assets and locations form trees through `parent_asset_id` and `parent_location_id`.
- People, teams, vendors, customers, files and parts are joined through link tables (`t_…` and `…_assigned_to`).
- A custom field value has one column per record type and fills only one of them.
- Work order history is in `work_order_aud`, one row per change, joined to `revinfo` for who and when.

## Who owns each record

Every record belongs to one company. 39 tables have a `company_id`. The others get their company from a parent
row: categories, roles, checklists and custom fields through `company_settings_id`; readings through the meter;
costs through the work order; link tables through either side.

PostgreSQL row-level security enforces it ([ADR 0010](../adr/0010-row-level-security.md)); the policies are in
`server/db/rls.ts`. The server checks it as well, in `server/lib/tenant.ts`:

| Function | Rule |
| --- | --- |
| `inCompany` | Lists hold only the person's own company |
| `findOwned` | One record: 404 if missing or in a company the person cannot reach |
| `assertRefs` | Every id in a request body must exist in the person's company, or in a linked child company |
| `assertPickable` | A newly linked vendor or customer must be one the person may pick |
| `assertAttachable` | A newly attached file must be the person's own upload, unless they may see others' files |

A super account also reaches the companies linked to it through `super_account_relation`. The platform
administrator reaches every company.

`created_by` holds the person who made the record. That person always keeps the right to edit and delete it.

## Login

`user`, `session`, `account` and `verification` belong to Better Auth. `own_user.auth_user_id` links a sign-in
identity to a person, who has exactly one company and one role. A disabled person cannot start a session.
Ways to sign in, password rules and limits are in [TRD.md](TRD.md#login-and-roles).

- The person who creates a company gets the Administrator role and `owns_company`.
- An invited person gets the role in the invitation.
- An LDAP person gets the role mapped from the directory, else `LDAP_DEFAULT_ROLE`. Each sign-in sets it again.
- API keys act as the person who made them, with that person's current role.

## Who can view, create, edit and delete

A role has five lists of record types: create, view, view others', edit others' and delete others'. Default
roles are written by `server/services/roles.ts` at every start and cannot be changed in the app.

**C** create, **V** view, **O** view others', **E** edit others', **D** delete others'. A dash is none.

| Record type | Administrator | Limited administrator | Technician | Limited technician | View only | Requester |
| --- | --- | --- | --- | --- | --- | --- |
| Work orders | CVOED | CVOE | CVO | V | VO | - |
| Requests | CVOED | VOE | - | - | VO | CV |
| Preventive maintenance | CVOED | CVOE | V | V | VO | - |
| Assets | CVOED | CVOE | CVO | VO | VO | - |
| Locations | CVOED | CVOE | CVO | VO | VO | - |
| Meters | CVOED | CVOE | V | V | VO | - |
| Parts and sets | CVOED | CVOE | VO | VO | VO | - |
| Purchase orders | CVOED | CVOE | - | - | VO | - |
| Vendors and customers | CVOED | CVOE | - | - | VO | - |
| Files | CVOED | CVOE | C | C | VO | C |
| Categories | CVOED | CVOE | V | V | VO | V |
| People and teams | CVOED | VO | - | - | VO | - |
| Analytics | CVOED | CVOE | - | - | VO | - |
| Settings | CVOED | COE | - | - | O | - |

`CATEGORIES_WEB` is a fifteenth record type that no code checks. A role without V on settings cannot open them,
whatever its other letters say.

### Rules on top of the matrix

| Record | View | Edit | Delete |
| --- | --- | --- | --- |
| Work order | V with O; or V and created it or is on it; or raised from their own request, even without V | E, created it, or is on it | D or created it |
| Preventive maintenance | V with O; or V and created it or is on it | E or created it. People on it may change its tasks only | D or created it |
| Request | V with O; or V and created it or is on it | E, created it, or is on it | D or created it |
| Asset | V with O; or V and created it or is assigned | E, created it or is assigned | D or created it |
| Location, meter | V with O; or V and created it or is assigned | E, created it or is assigned | D or created it |
| Part | V with O; or V and created it or is assigned | E, created it or is assigned | D or created it |
| Set, purchase order, vendor, customer, category | V with O; or V and created it | E or created it | D or created it |
| File | V with O; or V and created it | E or created it | D or created it |
| Comment | Anyone who may view the work order | Its author, while they may comment | Its author, while they may comment |
| Task, time, cost, part used, link | As the work order | As editing the work order | As editing the work order |

Being on a work order, request, asset, location, meter or part, or having created it, lets someone edit it
only while they may view it: a role that loses V loses both. The same goes for the tasks of a preventive
maintenance.

"Is on it" means primary user, additional assignee or member of the team.

Search lists show exactly the records the View column allows.

| Action | Who |
| --- | --- |
| Approve or reject a request | V on settings or the Limited administrator role, with E on requests. Approving also needs C on work orders |
| Approve or reject a purchase order | E on purchase orders |
| Change an approved purchase order | Its details: E on purchase orders. Its part lines: nobody |
| Delete an approved purchase order | D on purchase orders, or its creator with E |
| Company settings, roles, checklists, custom fields, workflows, webhooks, portals | V on settings |
| A workflow that approves or rejects | Also the rights to do so by hand; for approving requests, E on assets too, since the rule sets the asset's status |
| API keys | V on settings, and only one's own keys |
| Change or delete a custom role | V on settings, for a role that can do no more than theirs |
| Create a work order for a preventive maintenance | C on work orders, and may view the preventive maintenance |
| Set an asset's status with a new work order or a request's approval | Edit rights on the asset |
| Workload | O on work orders and E on people; scheduling also needs edit rights on the work order |
| CSV import | C on the record type; changing an existing record needs edit rights on it, and a new category C on categories |
| CSV export | O on the record type; time and costs also needs V and O on people |
| Invite a person | C on people, and only into a role that can do no more than theirs |
| Change a role, disable, enable or remove a person | E on people, for roles within their own reach. Nobody changes their own role |
| Set an hourly rate | E on people |
| See an hourly rate or the labour cost made from it | Whoever may view the person, and the person. In a time entry it is empty for anyone else; a report sent to customers has every cost |
| Comment | Edit rights on the work order, or having made the request it came from |
| List bug reports, manage currencies | Platform administrator |
| Request portal | Anyone with the link; file a request, and list assets or locations only if the portal leaves that field open |

The pick lists of parts, sets and meters need V on them. Those of assets and locations, and finding an asset by
its code, need V on them or C on requests or work orders. Each shows the whole company's names.
The pick lists of parts and sets, and an asset's parts, show only the name of a part the person may not open.

The pick lists of people and teams show the whole company's names, whatever "view others'" says
([known limits](../../SECURITY.md#known-limits)).

## When things are deleted

Deleting is permanent. There is no recycle bin. Work orders and assets can be archived instead.

A record that holds maintenance history is not deleted: the server answers 409 and says why
(`server/services/history.ts`). The check and the delete share one transaction, under a row lock, so history
written at the same moment counts.

| Record | Kept when it has |
| --- | --- |
| Part | A stock movement (restock or use), or a line on a work order or purchase order |
| Meter | A reading |
| Asset | Downtime, or a meter with a reading, on it or any asset below it |
| Work order | Time, a cost, a part line or a stock movement |

Deleting an asset or location needs the right to delete every one below it too.

Tasks, comments, files and links alone do not keep a work order. Setting the stock while creating or editing a
part is not a stock movement. Deleting a whole company does not apply these rules. What still goes with a record
that may be deleted:

| Deleted | Goes with it | Stays |
| --- | --- | --- |
| Work order | Tasks, comments and links | Its request and its history rows |
| Asset | Its sub-assets and their meters | Work orders, requests, tasks and preventive maintenance, without the asset |
| Location | Its sub-locations and floor plans | Assets, meters and work orders, with their history, without the location |
| Meter | Meter triggers | Work orders already created, and tasks that named it |
| Preventive maintenance | Schedule, tasks | Work orders already created |
| Request | Its links | The work order made from it |
| Part | Its places in sets, on assets and in preventive maintenance | Those records |
| Part category | | The parts in it, without the category |
| Purchase order | Its part lines | Stock already added |
| Vendor, customer | Their links | Records that named them |
| Request portal | Its fields | Requests filed through it |
| File | Its links and stored object | A stored object that another file record still names (`server/routes/files.ts`) |
| Person removed from People | Sign-in, sessions; API keys are revoked | The person's row, disabled, with a changed e-mail so the address can be used again |
| Own account (mailed link) | The person and API keys | Work orders, time, comments and history, without the person |
| Custom role | Its permissions and pending invitations | Refused with 409 while anyone has the role (`server/routes/roles.ts`) |
| Company (its owner deletes their account) | Everything with a foreign key to the company, and its people's sign-ins | Bug reports and stored files |

- An asset or location fixed in a request portal field cannot be deleted: the foreign keys there do not cascade,
  so the server answers 409.
- Rate-limit buckets idle for a day are deleted every hour (`server/jobs/rate-limit-prune.job.ts`).
- Files sent through a request portal that no record points at, 24 hours after upload, are deleted every hour
  with their stored objects (`server/jobs/portal-upload-cleanup.job.ts`). This includes files left behind by a
  deleted request. A request can attach an upload only within 23 hours.
- CSV exports and report PDFs are deleted four hours after they were made, when their links no longer work
  (`server/jobs/generated-file-cleanup.job.ts`).
- There is no other automatic deletion or retention period.

## Open questions

- How long must records, bug reports and stored files be kept?
- Should a company's stored objects be deleted with it, or with records that delete their files by cascade?
- When may the tables of dropped features be removed? It is destructive and needs its own approval (ADR 0003).
