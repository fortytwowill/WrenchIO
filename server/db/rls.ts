/**
 * Row-level security as code, applied after every migration run. Every table has one rule.
 *
 * "Visible" below means: passes the other table's own policy, which PostgreSQL applies
 * inside the subquery. A table without a rule keeps row-level security on with no policy
 * and no grant. FORCE is not used: the owner must stay exempt, or data migrations and
 * owner scripts would silently change no rows. Foreign-key checks run outside row-level
 * security, so the direct references a company writes are checked by a trigger (REFS).
 */
import type postgres from "postgres";
import { GROUP_ROLES, ensureGroupRoles } from "./roles.ts";

type Command = "ALL" | "SELECT" | "INSERT" | "UPDATE" | "DELETE";

interface Policy {
  name: string;
  command: Command;
  using?: string;
  check?: string;
}

export interface Rule {
  /** For wrenchio_tenant. wrenchio_system bypasses row-level security. */
  policies: Policy[];
  grants: string;
  /** Every `table.column` the policies read. */
  columns: string[];
  /** Columns whose parent a company's write must already see to pass the policy. */
  checked: string[];
}

const ALL = "SELECT, INSERT, UPDATE, DELETE";

const quoted = (table: string) => `"${table}"`;

const tenant = (visible: string, columns: string[], grants = ALL, checked: string[] = [], check = visible): Rule => ({
  policies: [{ name: "tenant", command: "ALL", using: visible, check }],
  grants,
  columns,
  checked,
});

const exists = (from: string, where: string) => `EXISTS (SELECT 1 FROM ${from} WHERE ${where})`;

/** Rows carrying their company. */
const byCompany = (column = "company_id", table?: string): Rule =>
  tenant(`${column} = ANY (app.company_ids())`, table ? [`${table}.${column}`] : [], ALL, [column]);

/** Rows that follow another row. */
const byParent = (table: string, fk: string, parent: string, grants = ALL): Rule =>
  tenant(exists(`${quoted(parent)} p`, `p.id = ${quoted(table)}.${fk}`), [`${table}.${fk}`, `${parent}.id`], grants, [fk]);

/** Every table a link table points at from its other side. */
const linked = new Set<string>();

/** Link tables: visible with the owning side; writing needs both sides, the other may be a supervisor's. */
function link(table: string, ownerFk: string, owner: string, otherFk: string, other: string): Rule {
  linked.add(other);
  const side = (fk: string, parent: string) => exists(`${quoted(parent)} p`, `p.id = ${quoted(table)}.${fk}`);
  return tenant(
    side(ownerFk, owner),
    [`${table}.${ownerFk}`, `${table}.${otherFk}`, `${owner}.id`, `${other}.id`],
    ALL,
    [ownerFk, otherFk],
    `${side(ownerFk, owner)} AND (${side(otherFk, other)} OR app.supervisor_has('${other}', ${quoted(table)}.${otherFk}::text))`,
  );
}

const bySettings = (table: string): Rule =>
  tenant(
    exists("company c", `c.company_settings_id = ${table}.company_settings_id`),
    [`${table}.company_settings_id`, "company.company_settings_id"],
    ALL,
    ["company_settings_id"],
  );

/** Settings rows that company_settings points at, or that point back at it. */
const byConfig = (table: string, back: string): Rule =>
  tenant(exists("company_settings s", `s.id = ${table}.company_settings_id OR s.${back} = ${table}.id`), [
    `${table}.id`,
    `${table}.company_settings_id`,
    `company_settings.${back}`,
  ]);

/** Lists every company reads and none changes. */
const shared: Rule = { policies: [{ name: "tenant_read", command: "SELECT", using: "true" }], grants: "SELECT", columns: [], checked: [] };

/** Tables no company scope may touch. */
const system: Rule = { policies: [], grants: "", columns: [], checked: [] };

const ownRole = exists("company c", "c.company_settings_id = role.company_settings_id");

/** Default roles are readable by all and writable by none, so reading and writing differ. */
const roleRule: Rule = {
  policies: [
    { name: "tenant_read", command: "SELECT", using: `company_settings_id IS NULL OR ${ownRole}` },
    { name: "tenant_insert", command: "INSERT", check: ownRole },
    { name: "tenant_update", command: "UPDATE", using: ownRole, check: ownRole },
    { name: "tenant_delete", command: "DELETE", using: ownRole },
  ],
  grants: ALL,
  columns: ["role.company_settings_id", "company.company_settings_id"],
  checked: ["company_settings_id"],
};

function rolePermissions(table: string): Rule {
  const read = exists("role r", `r.id = ${table}.role_id`);
  const write = exists("role r", `r.id = ${table}.role_id AND r.company_settings_id IS NOT NULL`);
  return {
    policies: [
      { name: "tenant_read", command: "SELECT", using: read },
      { name: "tenant_insert", command: "INSERT", check: write },
      { name: "tenant_update", command: "UPDATE", using: write, check: write },
      { name: "tenant_delete", command: "DELETE", using: write },
    ],
    grants: ALL,
    columns: [`${table}.role_id`, "role.id", "role.company_settings_id"],
    checked: ["role_id"],
  };
}

const rules: Record<string, Rule> = {
  company: byCompany("id", "company"),
  company_settings: tenant(exists("company c", "c.company_settings_id = company_settings.id"), [
    "company_settings.id",
    "company.company_settings_id",
  ]),
  role: roleRule,
  shift_configuration: tenant(
    // Inserted and returned before the person is linked to it.
    exists("own_user u", "u.shift_configuration_id = shift_configuration.id OR u.id = shift_configuration.created_by"),
    ["shift_configuration.id", "shift_configuration.created_by", "own_user.shift_configuration_id"],
  ),
  user_settings: tenant(exists("own_user u", "u.user_settings_id = user_settings.id"), ["own_user.user_settings_id"], "SELECT, UPDATE"),
  user_app_stats: tenant(exists("own_user u", "u.app_stats_id = user_app_stats.id"), ["own_user.app_stats_id"], "SELECT, UPDATE"),
  revinfo: {
    policies: [
      {
        name: "tenant_read",
        command: "SELECT",
        using: `user_id IS NULL OR ${exists("own_user u", "u.id = revinfo.user_id")} OR ${exists("work_order_aud a", "a.rev = revinfo.rev")}`,
      },
      { name: "tenant_insert", command: "INSERT", check: `user_id IS NULL OR ${exists("own_user u", "u.id = revinfo.user_id")}` },
    ],
    grants: "SELECT, INSERT",
    columns: ["revinfo.user_id", "revinfo.rev", "work_order_aud.rev"],
    checked: ["user_id"],
  },
  user_invitation: tenant(
    `${exists("own_user u", "u.id = user_invitation.created_by")} OR ${exists("role r", "r.id = user_invitation.role_id AND r.company_settings_id IS NOT NULL")}`,
    ["user_invitation.created_by", "user_invitation.role_id", "role.company_settings_id"],
  ),
  super_account_relation: {
    policies: [{ name: "tenant_read", command: "SELECT", using: exists("own_user u", "u.id IN (super_user_id, child_user_id)") }],
    grants: "SELECT",
    columns: ["super_account_relation.super_user_id", "super_account_relation.child_user_id"],
    checked: [],
  },
  field_configuration: tenant(
    `${exists("work_order_configuration c", "c.id = work_order_configuration_id")} OR ${exists("work_order_request_configuration c", "c.id = work_order_request_configuration_id")}`,
    ["field_configuration.work_order_configuration_id", "field_configuration.work_order_request_configuration_id"],
  ),
  schedule: tenant(
    exists("preventive_maintenance p", "p.id = schedule.preventive_maintenance_id OR p.schedule_id = schedule.id"),
    ["schedule.preventive_maintenance_id", "preventive_maintenance.schedule_id"],
  ),
  user: tenant(exists("own_user u", 'u.auth_user_id = "user".id'), ["own_user.auth_user_id", "user.id"], "SELECT, UPDATE, DELETE"),
  subscription: {
    policies: [{ name: "tenant_read", command: "SELECT", using: exists("company c", "c.subscription_id = subscription.id") }],
    grants: "SELECT",
    columns: ["company.subscription_id", "subscription.id"],
    checked: [],
  },

  general_preferences: byConfig("general_preferences", "general_preferences_id"),
  work_order_configuration: byConfig("work_order_configuration", "work_order_configuration_id"),
  work_order_request_configuration: byConfig("work_order_request_configuration", "work_order_request_configuration_id"),
  ui_configuration: byConfig("ui_configuration", "ui_configuration_id"),

  role_create_permissions: rolePermissions("role_create_permissions"),
  role_view_permissions: rolePermissions("role_view_permissions"),
  role_view_other_permissions: rolePermissions("role_view_other_permissions"),
  role_edit_other_permissions: rolePermissions("role_edit_other_permissions"),
  role_delete_other_permissions: rolePermissions("role_delete_other_permissions"),

  currency: shared,
  subscription_plan: shared,
  subscription_plan_features: shared,

  // Also those a person of the company opened by switching to an account in another one: ending theirs ends these.
  session: tenant(
    exists('"user" p', "p.id IN (session.user_id, session.switched_from)"),
    ["session.user_id", "session.switched_from", "user.id"],
    "SELECT, DELETE",
    ["user_id", "switched_from"],
  ),

  verification: system,
  auth_rate_limit: system,
  rate_limit_bucket: system,
  bug_report: system,
  keygen_request_tracker: system,
};

/** Tables whose rows carry their company. */
const COMPANY_TABLES = [
  "api_key", "asset", "asset_downtime", "comment", "custom_sequence", "customer", "deprecation", "file", "labor",
  "location", "meter", "mobile_offline_device", "mobile_offline_preparation", "mobile_offline_receipt", "multi_parts",
  "own_user", "part", "part_quantity", "part_transaction", "preventive_maintenance", "purchase_order", "relation",
  "request", "request_portal", "request_portal_field", "saved_work_order_view", "ai_setting", "subscription_change_request", "task", "task_base",
  "task_option", "team", "vendor", "webhook_endpoint", "work_order", "work_order_meter_trigger", "workflow",
  "workflow_action", "workflow_condition",
];
for (const table of COMPANY_TABLES) rules[table] = byCompany("company_id", table);

/** Tables whose rows belong to a company through its settings. */
const SETTINGS_TABLES = [
  "asset_category", "cost_category", "work_order_category", "time_category", "purchase_order_category",
  "part_category", "meter_category", "checklist", "custom_field",
];
for (const table of SETTINGS_TABLES) rules[table] = bySettings(table);

for (const [table, fk, parent, grants] of [
  ["additional_cost", "work_order_id", "work_order"],
  ["work_order_history", "work_order_id", "work_order"],
  ["reading", "meter_id", "meter"],
  ["floor_plan", "location_id", "location"],
  ["webhook_endpoint_asset_statuses", "webhook_endpoint_id", "webhook_endpoint"],
  ["webhook_endpoint_part_fields", "webhook_endpoint_id", "webhook_endpoint"],
  ["webhook_endpoint_wo_fields", "webhook_endpoint_id", "webhook_endpoint"],
  ["webhook_endpoint_work_order_statuses", "webhook_endpoint_id", "webhook_endpoint"],
  ["company_custom_field_options", "field_id", "custom_field"],
  ["custom_field_value", "custom_field_id", "custom_field"],
  ["schedule_days_of_week", "schedule_id", "schedule"],
  ["schedule_state", "schedule_id", "schedule"],
  ["shift_configuration_days", "shift_configuration_id", "shift_configuration"],
  ["shift_configuration_exceptions", "shift_configuration_id", "shift_configuration"],
  ["verification_token", "user_id", "own_user"],
  ["refresh_token", "user_id", "own_user"],
  ["push_notification_token", "user_id", "own_user"],
  ["notification", "user_id", "own_user"],
  // History is written, never rewritten.
  ["work_order_aud", "id", "work_order", "SELECT, INSERT"],
  ["account", "user_id", "user"],
] as const) {
  rules[table] = byParent(table, fk, parent, grants ?? ALL);
}

for (const [table, ownerFk, owner, otherFk, other] of [
  ["t_multi_parts_part_associations", "id_multi_parts", "multi_parts", "id_part", "part"],
  ["t_team_user_associations", "id_team", "team", "id_user", "own_user"],
  ["t_part_customer_associations", "id_part", "part", "id_customer", "customer"],
  ["t_part_user_associations", "id_part", "part", "id_user", "own_user"],
  ["t_part_vendor_associations", "id_part", "part", "id_vendor", "vendor"],
  ["t_part_team_associations", "id_part", "part", "id_team", "team"],
  ["t_part_file_associations", "id_part", "part", "id_file", "file"],
  ["t_asset_team_associations", "id_asset", "asset", "id_team", "team"],
  ["t_asset_file_associations", "id_asset", "asset", "id_file", "file"],
  ["t_asset_customer_associations", "id_asset", "asset", "id_customer", "customer"],
  ["t_asset_user_associations", "id_asset", "asset", "id_user", "own_user"],
  ["t_asset_part_associations", "id_asset", "asset", "id_part", "part"],
  ["t_asset_vendor_associations", "id_asset", "asset", "id_vendor", "vendor"],
  ["purchase_order_work_order", "purchase_order_id", "purchase_order", "work_order_id", "work_order"],
  ["t_location_customer_associations", "id_location", "location", "id_customer", "customer"],
  ["t_location_user_associations", "id_location", "location", "id_user", "own_user"],
  ["t_location_vendor_associations", "id_location", "location", "id_vendor", "vendor"],
  ["t_location_file_associations", "id_location", "location", "id_file", "file"],
  ["t_location_team_associations", "id_location", "location", "id_team", "team"],
  ["t_meter_user_associations", "id_meter", "meter", "id_user", "own_user"],
  ["t_work_order_file_associations", "id_work_order", "work_order", "id_file", "file"],
  ["t_request_file_associations", "id_request", "request", "id_file", "file"],
  ["checklist_task_bases", "task_bases_id", "task_base", "checklist_id", "checklist"],
  ["comment_files", "comment_id", "comment", "files_id", "file"],
  ["own_user_preventive_maintenances", "preventive_maintenances_id", "preventive_maintenance", "own_user_id", "own_user"],
  ["own_user_work_orders", "work_orders_id", "work_order", "own_user_id", "own_user"],
  ["part_preventive_maintenances", "preventive_maintenances_id", "preventive_maintenance", "part_id", "part"],
  ["preventive_maintenance_assigned_to", "preventive_maintenance_id", "preventive_maintenance", "assigned_to_id", "own_user"],
  ["preventive_maintenance_customers", "preventive_maintenance_id", "preventive_maintenance", "customers_id", "customer"],
  ["preventive_maintenance_files", "preventive_maintenance_id", "preventive_maintenance", "files_id", "file"],
  ["request_assigned_to", "request_id", "request", "assigned_to_id", "own_user"],
  ["request_customers", "request_id", "request", "customers_id", "customer"],
  ["request_files", "request_id", "request", "files_id", "file"],
  ["work_order_assigned_to", "work_order_id", "work_order", "assigned_to_id", "own_user"],
  ["work_order_customers", "work_order_id", "work_order", "customers_id", "customer"],
  ["work_order_files", "work_order_id", "work_order", "files_id", "file"],
  ["work_order_meter_trigger_assigned_to", "work_order_meter_trigger_id", "work_order_meter_trigger", "assigned_to_id", "own_user"],
  ["work_order_meter_trigger_customers", "work_order_meter_trigger_id", "work_order_meter_trigger", "customers_id", "customer"],
  ["work_order_meter_trigger_files", "work_order_meter_trigger_id", "work_order_meter_trigger", "files_id", "file"],
  ["workflow_secondary_conditions", "workflow_id", "workflow", "secondary_conditions_id", "workflow_condition"],
  ["webhook_endpoint_work_order_categories", "webhook_endpoint_id", "webhook_endpoint", "work_order_categories_id", "work_order_category"],
] as const) {
  rules[table] = link(table, ownerFk, owner, otherFk, other);
}

export const RULES: Readonly<Record<string, Rule>> = rules;

/**
 * Direct references a company writes that no policy checks, as `column: parent` per table. A new or
 * changed value must be visible in the writing scope; unchanged values of old rows pass. Left out:
 * `work_order_aud`, a copy of values already stored, which may include a parent company's ids.
 */
export const REFS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  additional_cost: { assigned_to_id: "own_user", category_id: "cost_category" },
  api_key: { user_id: "own_user" },
  saved_work_order_view: { user_id: "own_user" },
  asset: {
    category_id: "asset_category", deprecation_id: "deprecation", image_id: "file", location_id: "location",
    parent_asset_id: "asset", primary_user_id: "own_user",
  },
  asset_downtime: { asset_id: "asset" },
  comment: { user_id: "own_user", work_order_id: "work_order" },
  company: { company_settings_id: "company_settings", logo_id: "file", subscription_id: "subscription" },
  company_settings: {
    company_id: "company", general_preferences_id: "general_preferences", ui_configuration_id: "ui_configuration",
    work_order_configuration_id: "work_order_configuration",
    work_order_request_configuration_id: "work_order_request_configuration",
  },
  custom_field_value: {
    asset_id: "asset", customer_id: "customer", location_id: "location", meter_id: "meter", part_id: "part",
    preventive_maintenance_id: "preventive_maintenance", request_id: "request", vendor_id: "vendor",
    purchase_order_id: "purchase_order", work_order_id: "work_order", work_order_meter_trigger_id: "work_order_meter_trigger",
  },
  field_configuration: {
    work_order_configuration_id: "work_order_configuration",
    work_order_request_configuration_id: "work_order_request_configuration",
  },
  file: { task_id: "task" },
  floor_plan: { image_id: "file" },
  general_preferences: { company_settings_id: "company_settings" },
  labor: { assigned_to_id: "own_user", time_category_id: "time_category", work_order_id: "work_order" },
  location: { image_id: "file", parent_location_id: "location" },
  meter: { asset_id: "asset", image_id: "file", location_id: "location", meter_category_id: "meter_category" },
  own_user: {
    app_stats_id: "user_app_stats", auth_user_id: "user", image_id: "file", location_id: "location",
    role_id: "role", shift_configuration_id: "shift_configuration", user_settings_id: "user_settings",
  },
  part: { category_id: "part_category", image_id: "file" },
  part_quantity: { part_id: "part", purchase_order_id: "purchase_order", work_order_id: "work_order" },
  part_transaction: { part_id: "part", work_order_id: "work_order" },
  preventive_maintenance: {
    asset_id: "asset", category_id: "work_order_category", image_id: "file", location_id: "location",
    primary_user_id: "own_user", schedule_id: "schedule", team_id: "team",
  },
  purchase_order: { category_id: "purchase_order_category", vendor_id: "vendor" },
  relation: { child_id: "work_order", parent_id: "work_order" },
  request: {
    asset_id: "asset", audio_description_id: "file", category_id: "work_order_category", image_id: "file",
    location_id: "location", primary_user_id: "own_user", request_portal_id: "request_portal", team_id: "team",
    work_order_id: "work_order",
  },
  request_portal_field: { asset_id: "asset", location_id: "location", request_portal_id: "request_portal" },
  schedule: { preventive_maintenance_id: "preventive_maintenance" },
  task: { preventive_maintenance_id: "preventive_maintenance", task_base_id: "task_base", work_order_id: "work_order" },
  task_base: { asset_id: "asset", meter_id: "meter", user_id: "own_user" },
  task_option: { task_base_id: "task_base" },
  ui_configuration: { company_settings_id: "company_settings" },
  user_invitation: { role_id: "role" },
  work_order: {
    asset_id: "asset", category_id: "work_order_category", completed_by_id: "own_user", image_id: "file",
    location_id: "location", parent_preventive_maintenance_id: "preventive_maintenance",
    parent_request_id: "request", primary_user_id: "own_user", signature_id: "file", team_id: "team",
  },
  work_order_configuration: { company_settings_id: "company_settings" },
  work_order_history: { user_id: "own_user" },
  work_order_meter_trigger: {
    asset_id: "asset", category_id: "work_order_category", image_id: "file", location_id: "location",
    meter_id: "meter", primary_user_id: "own_user", team_id: "team",
  },
  work_order_request_configuration: { company_settings_id: "company_settings" },
  workflow: { action_id: "workflow_action" },
  workflow_action: {
    asset_id: "asset", checklist_id: "checklist", location_id: "location",
    purchase_order_category_id: "purchase_order_category", team_id: "team", user_id: "own_user",
    vendor_id: "vendor", work_order_category_id: "work_order_category",
  },
  workflow_condition: {
    asset_id: "asset", location_id: "location", part_id: "part",
    purchase_order_category_id: "purchase_order_category", team_id: "team", user_id: "own_user",
    vendor_id: "vendor", work_order_category_id: "work_order_category",
  },
};

/**
 * Whether a row belongs to a company that supervises one in scope. A super account puts its own people,
 * places and categories on a child's records, and the child's own work copies them on (an approved
 * request, a fired meter trigger). One level up only, and only yes or no.
 */
function supervisorHas(): string {
  const referenced = new Set([...linked, ...Object.values(REFS).flatMap((refs) => Object.values(refs))]);
  const cases = [
    ...COMPANY_TABLES.map((table) => [table, "company_id"]),
    ...SETTINGS_TABLES.map((table) => [table, "company_settings_id"]),
  ]
    .filter(([table]) => referenced.has(table!))
    .map(([table, owner]) => `WHEN '${table}' THEN EXISTS (SELECT 1 FROM public."${table}" p JOIN above a USING (${owner}) WHERE p.id = ref::bigint)`);
  return `CREATE OR REPLACE FUNCTION app.supervisor_has(parent text, ref text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $fn$
    WITH above AS (
      SELECT c.id AS company_id, c.company_settings_id FROM public.super_account_relation r
      JOIN public.own_user child ON child.id = r.child_user_id
      JOIN public.own_user supervisor ON supervisor.id = r.super_user_id
      JOIN public.company c ON c.id = supervisor.company_id
      WHERE child.company_id = ANY (app.company_ids()))
    SELECT CASE parent ${cases.join("\n      ")} ELSE false END
    $fn$`;
}

/**
 * SECURITY INVOKER: the parent is looked up under the writer's own row-level security, and only then,
 * through app.supervisor_has, among the supervising company's rows.
 */
const CHECK_REF = `CREATE OR REPLACE FUNCTION app.check_ref() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER
  SET search_path = pg_catalog, public AS $fn$
  DECLARE ok boolean;
  BEGIN
    IF TG_OP = 'UPDATE' AND to_jsonb(NEW)->TG_ARGV[1] IS NOT DISTINCT FROM to_jsonb(OLD)->TG_ARGV[1] THEN
      RETURN NEW;
    END IF;
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM public.%I p WHERE p.id = ($1).%I)', TG_ARGV[0], TG_ARGV[1]) INTO ok USING NEW;
    -- Nested: PostgreSQL checks EXECUTE on every function of an expression, and only wrenchio_tenant has it.
    IF NOT ok THEN
      IF NOT app.supervisor_has(TG_ARGV[0], to_jsonb(NEW)->>TG_ARGV[1]) THEN
        RAISE EXCEPTION '%.% points outside the company scope', TG_TABLE_NAME, TG_ARGV[1] USING ERRCODE = 'insufficient_privilege';
      END IF;
    END IF;
    RETURN NEW;
  END $fn$`;

export function rlsStatements(): string[] {
  const policies = Object.entries(RULES).flatMap(([table, rule]) => [
    ...rule.policies.map(
      ({ name, command, using: visible, check }) =>
        `CREATE POLICY ${name} ON public."${table}" FOR ${command} TO wrenchio_tenant` +
        (visible ? ` USING (${visible})` : "") +
        (check ? ` WITH CHECK (${check})` : ""),
    ),
    ...(rule.grants ? [`GRANT ${rule.grants} ON public."${table}" TO wrenchio_tenant`] : []),
    `GRANT ${ALL} ON public."${table}" TO wrenchio_system`,
  ]);
  const triggers = Object.entries(REFS).flatMap(([table, refs]) =>
    Object.entries(refs).map(
      ([column, parent]) =>
        `CREATE TRIGGER tenant_ref_${column} BEFORE INSERT OR UPDATE OF "${column}" ON public."${table}" ` +
        `FOR EACH ROW WHEN (NEW."${column}" IS NOT NULL) EXECUTE FUNCTION app.check_ref('${parent}', '${column}')`,
    ),
  );
  return [...policies, ...triggers];
}

/** Safe to run any number of times. */
export async function applyRls(owner: postgres.Sql): Promise<void> {
  const roles = GROUP_ROLES.join(", ");
  await owner.begin(async (tx) => {
    await ensureGroupRoles(tx);
    for (const statement of [
      "CREATE SCHEMA IF NOT EXISTS app",
      `CREATE OR REPLACE FUNCTION app.company_ids() RETURNS bigint[] LANGUAGE sql STABLE PARALLEL SAFE
         AS $fn$ SELECT string_to_array(nullif(current_setting('app.company_ids', true), ''), ',')::bigint[] $fn$`,
      CHECK_REF,
      supervisorHas(),
      "REVOKE ALL ON FUNCTION app.supervisor_has(text, text) FROM PUBLIC",
      "GRANT EXECUTE ON FUNCTION app.supervisor_has(text, text) TO wrenchio_tenant",
      "REVOKE CREATE ON SCHEMA public FROM PUBLIC",
      `GRANT USAGE ON SCHEMA app TO ${roles}`,
      `GRANT USAGE ON SCHEMA public TO ${roles}`,
      `REVOKE ALL ON ALL TABLES IN SCHEMA public FROM ${roles}`,
      `REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM ${roles}`,
    ]) {
      await tx.unsafe(statement);
    }

    const tables = (await tx<{ tablename: string }[]>`select tablename from pg_tables where schemaname = 'public'`).map((row) => row.tablename);
    const missing = Object.keys(RULES).filter((table) => !tables.includes(table));
    if (missing.length) throw new Error(`Policy rules name missing tables: ${missing.join(", ")}`);

    for (const table of tables) await tx`alter table public.${tx(table)} enable row level security`;
    const policies = await tx<{ tablename: string; policyname: string }[]>`
      select tablename, policyname from pg_policies where schemaname = 'public'`;
    for (const { tablename, policyname } of policies) await tx`drop policy ${tx(policyname)} on public.${tx(tablename)}`;
    const triggers = await tx<{ tablename: string; tgname: string }[]>`
      select c.relname as tablename, t.tgname from pg_trigger t join pg_class c on c.oid = t.tgrelid
      join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and starts_with(t.tgname, 'tenant_ref_')`;
    for (const { tablename, tgname } of triggers) await tx`drop trigger ${tx(tgname)} on public.${tx(tablename)}`;

    for (const statement of rlsStatements()) await tx.unsafe(statement);
    await tx.unsafe(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${roles}`);

    // An adopted Java database keeps Liquibase's tables: nobody but the owner reads them.
    const unlisted = tables.filter((table) => !(table in RULES));
    if (unlisted.length) console.warn(`No row-level security rule, so no access: ${unlisted.join(", ")}`);
  });
}
