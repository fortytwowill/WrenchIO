import { pgTable, index, foreignKey, bigint, timestamp, doublePrecision, boolean, type AnyPgColumn, type PgTableExtraConfigValue, varchar, smallint, text, unique, integer, uuid, date, primaryKey, pgSequence } from "drizzle-orm/pg-core"
import { sql } from "drizzle-orm"
import { user } from "./auth-schema.ts"

export * from "./auth-schema.ts"


export const hibernateSequence = pgSequence("hibernate_sequence", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const additionalCostSeq = pgSequence("additional_cost_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const assetSeq = pgSequence("asset_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const assetCategorySeq = pgSequence("asset_category_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const assetDowntimeSeq = pgSequence("asset_downtime_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const checklistSeq = pgSequence("checklist_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const companySeq = pgSequence("company_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const companySettingsSeq = pgSequence("company_settings_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const costCategorySeq = pgSequence("cost_category_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const currencySeq = pgSequence("currency_seq", {  startWith: "162", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const customerSeq = pgSequence("customer_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const customFieldSeq = pgSequence("custom_field_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const customSequenceSeq = pgSequence("custom_sequence_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const deprecationSeq = pgSequence("deprecation_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const fieldConfigurationSeq = pgSequence("field_configuration_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const fileSeq = pgSequence("file_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const floorPlanSeq = pgSequence("floor_plan_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const generalPreferencesSeq = pgSequence("general_preferences_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const laborSeq = pgSequence("labor_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const locationSeq = pgSequence("location_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const meterSeq = pgSequence("meter_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const meterCategorySeq = pgSequence("meter_category_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const multiPartsSeq = pgSequence("multi_parts_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const notificationSeq = pgSequence("notification_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const ownUserSeq = pgSequence("own_user_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const partSeq = pgSequence("part_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const partCategorySeq = pgSequence("part_category_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const partQuantitySeq = pgSequence("part_quantity_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const preventiveMaintenanceSeq = pgSequence("preventive_maintenance_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const purchaseOrderSeq = pgSequence("purchase_order_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const purchaseOrderCategorySeq = pgSequence("purchase_order_category_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const pushNotificationTokenSeq = pgSequence("push_notification_token_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const readingSeq = pgSequence("reading_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const relationSeq = pgSequence("relation_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const requestSeq = pgSequence("request_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const roleSeq = pgSequence("role_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const scheduleSeq = pgSequence("schedule_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const subscriptionSeq = pgSequence("subscription_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const subscriptionChangeRequestSeq = pgSequence("subscription_change_request_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const subscriptionPlanSeq = pgSequence("subscription_plan_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const superAccountRelationSeq = pgSequence("super_account_relation_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const taskSeq = pgSequence("task_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const taskBaseSeq = pgSequence("task_base_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const taskOptionSeq = pgSequence("task_option_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const teamSeq = pgSequence("team_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const timeCategorySeq = pgSequence("time_category_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const uiConfigurationSeq = pgSequence("ui_configuration_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const userInvitationSeq = pgSequence("user_invitation_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const userSettingsSeq = pgSequence("user_settings_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const vendorSeq = pgSequence("vendor_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const verificationTokenSeq = pgSequence("verification_token_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const workflowSeq = pgSequence("workflow_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const workflowActionSeq = pgSequence("workflow_action_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const workflowConditionSeq = pgSequence("workflow_condition_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const workOrderSeq = pgSequence("work_order_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const workOrderCategorySeq = pgSequence("work_order_category_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const workOrderConfigurationSeq = pgSequence("work_order_configuration_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const workOrderHistorySeq = pgSequence("work_order_history_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const workOrderMeterTriggerSeq = pgSequence("work_order_meter_trigger_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const workOrderRequestConfigurationSeq = pgSequence("work_order_request_configuration_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const requestPortalSeq = pgSequence("request_portal_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const requestPortalFieldSeq = pgSequence("request_portal_field_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const apiKeySeq = pgSequence("api_key_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const webhookEndpointSeq = pgSequence("webhook_endpoint_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const commentSeq = pgSequence("comment_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const companyCustomFieldSeq = pgSequence("company_custom_field_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const customFieldValueSeq = pgSequence("custom_field_value_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const shiftConfigurationSeq = pgSequence("shift_configuration_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const userAppStatsSeq = pgSequence("user_app_stats_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })
export const partTransactionSeq = pgSequence("part_transaction_seq", {  startWith: "1", increment: "1", minValue: "1", maxValue: "9223372036854775807", cache: "1", cycle: false })

export const tMultiPartsPartAssociations = pgTable("t_multi_parts_part_associations", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	idPart: bigint("id_part", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	idMultiParts: bigint("id_multi_parts", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_part_multi_parts_multi_parts_id").using("btree", table.idMultiParts.asc().nullsLast().op("int8_ops")),
	index("idx_part_multi_parts_part_id").using("btree", table.idPart.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.idMultiParts],
			foreignColumns: [multiParts.id],
			name: "fk68kd07kt2lpb0oach23f1spmm"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.idPart],
			foreignColumns: [part.id],
			name: "fkh2jvrtqx4b25nfqafdlc92aek"
		}).onDelete("cascade"),
]);

export const tTeamUserAssociations = pgTable("t_team_user_associations", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	idUser: bigint("id_user", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	idTeam: bigint("id_team", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_user_team_team_id").using("btree", table.idTeam.asc().nullsLast().op("int8_ops")),
	index("idx_user_team_user_id").using("btree", table.idUser.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.idTeam],
			foreignColumns: [team.id],
			name: "fk2p1ho57toyn0pe8vq0cgtd10o"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.idUser],
			foreignColumns: [ownUser.id],
			name: "fk18sbate5bpyyxby399j40x7re"
		}).onDelete("cascade"),
]);

export const tPartCustomerAssociations = pgTable("t_part_customer_associations", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	idPart: bigint("id_part", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	idCustomer: bigint("id_customer", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_customer_part_customer_id").using("btree", table.idCustomer.asc().nullsLast().op("int8_ops")),
	index("idx_part_customer_part_id").using("btree", table.idPart.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.idPart],
			foreignColumns: [part.id],
			name: "fk1lqox0hm74ii88ptyp0ks4hx6"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.idCustomer],
			foreignColumns: [customer.id],
			name: "fk1uem77bfgvi2e1a5bd2c9juoc"
		}).onDelete("cascade"),
]);

export const tAssetTeamAssociations = pgTable("t_asset_team_associations", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	idAsset: bigint("id_asset", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	idTeam: bigint("id_team", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_asset_team_asset_id").using("btree", table.idAsset.asc().nullsLast().op("int8_ops")),
	index("idx_team_asset_team_id").using("btree", table.idTeam.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.idTeam],
			foreignColumns: [team.id],
			name: "fk1wctjv9n7v7os67th2j241t0s"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.idAsset],
			foreignColumns: [asset.id],
			name: "fkqr34hfl16wsv4krhpdcatpeft"
		}).onDelete("cascade"),
]);

export const tAssetFileAssociations = pgTable("t_asset_file_associations", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	idAsset: bigint("id_asset", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	idFile: bigint("id_file", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_file_asset_asset_id").using("btree", table.idAsset.asc().nullsLast().op("int8_ops")),
	index("idx_file_asset_file_id").using("btree", table.idFile.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.idAsset],
			foreignColumns: [asset.id],
			name: "fk20hrlr3c09srq7yt5ibdal2pv"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.idFile],
			foreignColumns: [file.id],
			name: "fkefr6a3an7giyclgfs4e2vqjp0"
		}).onDelete("cascade"),
]);

export const partQuantity = pgTable("part_quantity", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('part_quantity_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	quantity: doublePrecision().notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companyId: bigint("company_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	partId: bigint("part_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	purchaseOrderId: bigint("purchase_order_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	workOrderId: bigint("work_order_id", { mode: "number" }),
	isDemo: boolean("is_demo").notNull(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_part_quantity_company_id").using("btree", table.companyId.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.partId],
			foreignColumns: [part.id],
			name: "fk21q7kq7mtnvshipi5oym9t2b3"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.purchaseOrderId],
			foreignColumns: [purchaseOrder.id],
			name: "fkb8l63n0csjq7q33wwbkvsj61u"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.workOrderId],
			foreignColumns: [workOrder.id],
			name: "fkoosoyfli9uk7bitxrpkrthrnj"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.companyId],
			foreignColumns: [company.id],
			name: "fkqipxpeva75fa76890xnl4u0fx"
		}).onDelete("cascade"),
]);

export const tLocationCustomerAssociations = pgTable("t_location_customer_associations", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	idLocation: bigint("id_location", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	idCustomer: bigint("id_customer", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_customer_location_location_id").using("btree", table.idLocation.asc().nullsLast().op("int8_ops")),
	index("idx_location_customer_customer_id").using("btree", table.idCustomer.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.idCustomer],
			foreignColumns: [customer.id],
			name: "fk26ljyp1uaoiw65qxqxtfr8i44"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.idLocation],
			foreignColumns: [location.id],
			name: "fkrohs7o68xw77yvwvlo0prue70"
		}).onDelete("cascade"),
]);

export const tLocationUserAssociations = pgTable("t_location_user_associations", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	idLocation: bigint("id_location", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	idUser: bigint("id_user", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_user_location_location_id").using("btree", table.idLocation.asc().nullsLast().op("int8_ops")),
	index("idx_user_location_user_id").using("btree", table.idUser.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.idLocation],
			foreignColumns: [location.id],
			name: "fk2vp8mot9fhshwsh8flivg2e61"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.idUser],
			foreignColumns: [ownUser.id],
			name: "fke43mw9vk8u1y3ugxjhwt19s0g"
		}).onDelete("cascade"),
]);

export const file = pgTable("file", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('file_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	name: varchar({ length: 255 }).notNull(),
	type: smallint(),
	path: text().notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companyId: bigint("company_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	taskId: bigint("task_id", { mode: "number" }),
	hidden: boolean().notNull(),
	thumbnailPath: varchar("thumbnail_path", { length: 255 }),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_file_company_id").using("btree", table.companyId.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.taskId],
			foreignColumns: [task.id],
			name: "fkkl8espv0gf1wcu82gvj2lccbm"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.companyId],
			foreignColumns: [company.id],
			name: "fkipblk8l80i440v7n7be1gnyet"
		}).onDelete("cascade"),
]);

export const tPartUserAssociations = pgTable("t_part_user_associations", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	idPart: bigint("id_part", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	idUser: bigint("id_user", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_part_user_part_id").using("btree", table.idPart.asc().nullsLast().op("int8_ops")),
	index("idx_user_part_user_id").using("btree", table.idUser.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.idPart],
			foreignColumns: [part.id],
			name: "fk690l6jljarx0xx5mq51qhgq64"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.idUser],
			foreignColumns: [ownUser.id],
			name: "fk82khjnm7mtmukbbuwnm5okidn"
		}).onDelete("cascade"),
]);

export const tPartVendorAssociations = pgTable("t_part_vendor_associations", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	idPart: bigint("id_part", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	idVendor: bigint("id_vendor", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_part_vendor_part_id").using("btree", table.idPart.asc().nullsLast().op("int8_ops")),
	index("idx_vendor_part_vendor_id").using("btree", table.idVendor.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.idPart],
			foreignColumns: [part.id],
			name: "fk7d9ha6pxi5gajdqeds5ekdcw5"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.idVendor],
			foreignColumns: [vendor.id],
			name: "fklhnjg0qhqks9ob72oybq4xk73"
		}).onDelete("cascade"),
]);

export const tMeterUserAssociations = pgTable("t_meter_user_associations", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	idMeter: bigint("id_meter", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	idUser: bigint("id_user", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_meter_user_meter_id").using("btree", table.idMeter.asc().nullsLast().op("int8_ops")),
	index("idx_meter_user_user_id").using("btree", table.idUser.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.idMeter],
			foreignColumns: [meter.id],
			name: "fk8ikpoqiwcc3i40wdfjl2dynv7"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.idUser],
			foreignColumns: [ownUser.id],
			name: "fkctimil7gh7ea6xa1n98kea0id"
		}).onDelete("cascade"),
]);

export const tLocationVendorAssociations = pgTable("t_location_vendor_associations", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	idLocation: bigint("id_location", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	idVendor: bigint("id_vendor", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_vendor_location_location_id").using("btree", table.idLocation.asc().nullsLast().op("int8_ops")),
	index("idx_vendor_location_vendor_id").using("btree", table.idVendor.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.idVendor],
			foreignColumns: [vendor.id],
			name: "fk8qdsmekvft0a8cjricw0fyjeq"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.idLocation],
			foreignColumns: [location.id],
			name: "fkb6alk3ojlofcs76q4hnce764b"
		}).onDelete("cascade"),
]);

export const tPartTeamAssociations = pgTable("t_part_team_associations", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	idPart: bigint("id_part", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	idTeam: bigint("id_team", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_part_team_part_id").using("btree", table.idPart.asc().nullsLast().op("int8_ops")),
	index("idx_part_team_team_id").using("btree", table.idTeam.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.idTeam],
			foreignColumns: [team.id],
			name: "fk8xln4ekdxsmga312jsw9lqxg8"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.idPart],
			foreignColumns: [part.id],
			name: "fkp3whk5onr642t9ts5p2jmuda9"
		}).onDelete("cascade"),
]);

export const verificationToken = pgTable("verification_token", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedByDefaultAsIdentity({ name: "verification_token_id_seq", startWith: 67, increment: 1, minValue: 1, maxValue: "9223372036854775807", cache: 1 }),
	createdAt: timestamp("created_at", { mode: 'date' }).$defaultFn(() => new Date()),
	expiryDate: timestamp("expiry_date", { mode: 'date' }),
	token: varchar({ length: 255 }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	userId: bigint("user_id", { mode: "number" }).notNull(),
	payload: varchar(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.userId],
			foreignColumns: [ownUser.id],
			name: "fk9sh6q5nyk1pmm19t235i67sxk"
		}).onDelete("cascade"),
]);

export const checklistTaskBases = pgTable("checklist_task_bases", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	checklistId: bigint("checklist_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	taskBasesId: bigint("task_bases_id", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.checklistId],
			foreignColumns: [checklist.id],
			name: "fkd34phs94o7382otdgl82mcoua"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.taskBasesId],
			foreignColumns: [taskBase.id],
			name: "fkhk7924rrpw72xmw6xcnd04xtf"
		}).onDelete("cascade"),
	unique("uk_h7shuxfq9i72379fte8od4pdm").on(table.taskBasesId),
]);

export const tWorkOrderFileAssociations = pgTable("t_work_order_file_associations", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	idFile: bigint("id_file", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	idWorkOrder: bigint("id_work_order", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_file_work_order_file_id").using("btree", table.idFile.asc().nullsLast().op("int8_ops")),
	index("idx_file_work_order_work_order_id").using("btree", table.idWorkOrder.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.idFile],
			foreignColumns: [file.id],
			name: "fkghh8ggrdasrs4wij0xneb4qhj"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.idWorkOrder],
			foreignColumns: [workOrder.id],
			name: "fkgky3mpbw56uh8apli8ys6w4lv"
		}).onDelete("cascade"),
]);

export const tLocationFileAssociations = pgTable("t_location_file_associations", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	idLocation: bigint("id_location", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	idFile: bigint("id_file", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_file_location_file_id").using("btree", table.idFile.asc().nullsLast().op("int8_ops")),
	index("idx_location_file_location_id").using("btree", table.idLocation.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.idFile],
			foreignColumns: [file.id],
			name: "fkhtvits97qtdn3ocj1kgik44j"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.idLocation],
			foreignColumns: [location.id],
			name: "fkpxrshqnllftrn323eubyaqqhq"
		}).onDelete("cascade"),
]);

export const tRequestFileAssociations = pgTable("t_request_file_associations", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	idFile: bigint("id_file", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	idRequest: bigint("id_request", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_file_request_file_id").using("btree", table.idFile.asc().nullsLast().op("int8_ops")),
	index("idx_file_request_request_id").using("btree", table.idRequest.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.idRequest],
			foreignColumns: [request.id],
			name: "fki27xearjt3x6ralbb0of1jmmd"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.idFile],
			foreignColumns: [file.id],
			name: "fklrujxbod3pgniljml93urvthe"
		}).onDelete("cascade"),
]);

export const tAssetCustomerAssociations = pgTable("t_asset_customer_associations", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	idCustomer: bigint("id_customer", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	idAsset: bigint("id_asset", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_customer_asset_asset_id").using("btree", table.idAsset.asc().nullsLast().op("int8_ops")),
	index("idx_customer_asset_customer_id").using("btree", table.idCustomer.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.idAsset],
			foreignColumns: [asset.id],
			name: "fkil356y7ax7m8tqfryd4p8pe6o"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.idCustomer],
			foreignColumns: [customer.id],
			name: "fkk6oovqj8yvfaxueq7pdjm9rj6"
		}).onDelete("cascade"),
]);

export const tAssetUserAssociations = pgTable("t_asset_user_associations", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	idUser: bigint("id_user", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	idAsset: bigint("id_asset", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_asset_user_user_id").using("btree", table.idUser.asc().nullsLast().op("int8_ops")),
	index("idx_user_asset_asset_id").using("btree", table.idAsset.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.idAsset],
			foreignColumns: [asset.id],
			name: "fktelhjpyo61q5q6ex771eug6y"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.idUser],
			foreignColumns: [ownUser.id],
			name: "fkjgn04l4eish0drw94bb50lrk3"
		}).onDelete("cascade"),
]);

export const tLocationTeamAssociations = pgTable("t_location_team_associations", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	idLocation: bigint("id_location", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	idTeam: bigint("id_team", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_location_team_location_id").using("btree", table.idLocation.asc().nullsLast().op("int8_ops")),
	index("idx_team_location_team_id").using("btree", table.idTeam.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.idLocation],
			foreignColumns: [location.id],
			name: "fkljl6bq0u1fc9qgyj3ry1pfu1n"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.idTeam],
			foreignColumns: [team.id],
			name: "fks4ryynu0uwcxtffdq28y54bbr"
		}).onDelete("cascade"),
]);

export const tAssetPartAssociations = pgTable("t_asset_part_associations", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	idPart: bigint("id_part", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	idAsset: bigint("id_asset", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_asset_part_asset_id").using("btree", table.idAsset.asc().nullsLast().op("int8_ops")),
	index("idx_asset_part_part_id").using("btree", table.idPart.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.idAsset],
			foreignColumns: [asset.id],
			name: "fklok6yse9itekmdxni6i1f58ys"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.idPart],
			foreignColumns: [part.id],
			name: "fkno24a5qbnjjn9xl0x2goppspd"
		}).onDelete("cascade"),
]);

export const tPartFileAssociations = pgTable("t_part_file_associations", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	idPart: bigint("id_part", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	idFile: bigint("id_file", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_file_part_file_id").using("btree", table.idFile.asc().nullsLast().op("int8_ops")),
	index("idx_part_file_part_id").using("btree", table.idPart.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.idPart],
			foreignColumns: [part.id],
			name: "fkmjt71i7hevju3uswyyumdgttb"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.idFile],
			foreignColumns: [file.id],
			name: "fkqny8ad10cc9oam3yrfhenfthp"
		}).onDelete("cascade"),
]);

export const tAssetVendorAssociations = pgTable("t_asset_vendor_associations", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	idVendor: bigint("id_vendor", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	idAsset: bigint("id_asset", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_vendor_asset_asset_id").using("btree", table.idAsset.asc().nullsLast().op("int8_ops")),
	index("idx_vendor_asset_vendor_id").using("btree", table.idVendor.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.idAsset],
			foreignColumns: [asset.id],
			name: "fkpgtou9e97sr7cmfyxfp1hp9sb"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.idVendor],
			foreignColumns: [vendor.id],
			name: "fkrqd179yspkkgkqn96oggb7lhp"
		}).onDelete("cascade"),
]);

export const pushNotificationToken = pgTable("push_notification_token", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedByDefaultAsIdentity({ name: "push_notification_token_id_seq", startWith: 11, increment: 1, minValue: 1, maxValue: "9223372036854775807", cache: 1 }),
	token: varchar({ length: 255 }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	userId: bigint("user_id", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.userId],
			foreignColumns: [ownUser.id],
			name: "fkrv32gwhy1ktdvrlfeg2y1pcqo"
		}).onDelete("cascade"),
]);

export const currency = pgTable("currency", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('currency_seq')`),
	code: varchar({ length: 255 }),
	name: varchar({ length: 255 }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	unique("uk_h84pd2rtr12isnifnj655rkra").on(table.code),
	unique("uk_ou8q9939fa4k88wjh17qwcmre").on(table.name),
]);

export const workflowSecondaryConditions = pgTable("workflow_secondary_conditions", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	workflowId: bigint("workflow_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	secondaryConditionsId: bigint("secondary_conditions_id", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.workflowId],
			foreignColumns: [workflow.id],
			name: "fkghlfm1gckeadderktdefpo66s"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.secondaryConditionsId],
			foreignColumns: [workflowCondition.id],
			name: "fkshydsqbgheutdqrqsol5h9e0p"
		}).onDelete("cascade"),
	unique("uk_qpmhueid5ujh87ujsfu30bq3e").on(table.secondaryConditionsId),
]);

export const checklist = pgTable("checklist", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('checklist_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	category: varchar({ length: 255 }),
	description: text(),
	name: varchar({ length: 255 }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companySettingsId: bigint("company_settings_id", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.companySettingsId],
			foreignColumns: [companySettings.id],
			name: "fkkffakgosiaa46j512a564wkpd"
		}).onDelete("cascade"),
]);

export const companySettings = pgTable("company_settings", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('company_settings_seq')`),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	workOrderRequestConfigurationId: bigint("work_order_request_configuration_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companyId: bigint("company_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	generalPreferencesId: bigint("general_preferences_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	workOrderConfigurationId: bigint("work_order_configuration_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	uiConfigurationId: bigint("ui_configuration_id", { mode: "number" }),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_company_settings_company_id").using("btree", table.companyId.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.workOrderRequestConfigurationId],
			foreignColumns: [workOrderRequestConfiguration.id],
			name: "fk5bl8j09pkd2jw3tpg4nlx8x9g"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.generalPreferencesId],
			foreignColumns: [generalPreferences.id],
			name: "fk9lv45cb6urv0o8r8sq1exw2rt"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.workOrderConfigurationId],
			foreignColumns: [workOrderConfiguration.id],
			name: "fklr3cfk7ltvoc41wylou0p9llc"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.uiConfigurationId],
			foreignColumns: [uiConfiguration.id],
			name: "fk_company_settings_ui_configuration"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.companyId],
			foreignColumns: [company.id],
			name: "fkokimhprb4eh1c0d48brd1fdaa"
		}).onDelete("cascade"),
]);

export const company = pgTable("company", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('company_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	address: varchar({ length: 255 }),
	city: varchar({ length: 255 }),
	email: varchar({ length: 255 }),
	employeesCount: integer("employees_count").notNull(),
	name: varchar({ length: 255 }),
	phone: varchar({ length: 255 }),
	state: varchar({ length: 255 }),
	website: varchar({ length: 255 }),
	zipCode: varchar("zip_code", { length: 255 }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companySettingsId: bigint("company_settings_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	logoId: bigint("logo_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	subscriptionId: bigint("subscription_id", { mode: "number" }),
	demo: boolean().default(false),
	firstWorkOrderCreated: boolean("first_work_order_created").default(false).notNull(),
	invitedUsers: boolean("invited_users").default(false).notNull(),
	importedAssets: boolean("imported_assets").default(false).notNull(),
	ldapDomain: varchar("ldap_domain", { length: 255 }),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_company_demo").using("btree", table.demo.asc().nullsLast().op("bool_ops")),
	foreignKey({
			columns: [table.logoId],
			foreignColumns: [file.id],
			name: "fkd2u2jho0d84whs0ryeg9ixs5t"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.subscriptionId],
			foreignColumns: [subscription.id],
			name: "fkr5eqioud6jn02js440qjt6mxb"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.companySettingsId],
			foreignColumns: [companySettings.id],
			name: "fkfv376ws8n2akfbxvagtxbkiu2"
		}).onDelete("cascade"),
	unique("company_ldap_domain_key").on(table.ldapDomain),
]);

export const assetCategory = pgTable("asset_category", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('asset_category_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	name: varchar({ length: 255 }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companySettingsId: bigint("company_settings_id", { mode: "number" }).notNull(),
	description: text(),
	isDemo: boolean("is_demo").notNull(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.companySettingsId],
			foreignColumns: [companySettings.id],
			name: "fklj3296bvmjcd0xlho5feip44a"
		}).onDelete("cascade"),
]);

export const assetDowntime = pgTable("asset_downtime", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('asset_downtime_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	duration: bigint({ mode: "number" }).notNull(),
	startsOn: timestamp("starts_on", { mode: 'date' }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companyId: bigint("company_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	assetId: bigint("asset_id", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_asset_downtime_company_id").using("btree", table.companyId.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.assetId],
			foreignColumns: [asset.id],
			name: "fkrbg55bho0cxaorbbt7jwskrpo"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.companyId],
			foreignColumns: [company.id],
			name: "fktm1akp965a93k4gdxg1st9rfi"
		}).onDelete("cascade"),
]);

export const additionalCost = pgTable("additional_cost", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('additional_cost_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	cost: doublePrecision().notNull(),
	date: timestamp({ mode: 'date' }),
	description: text(),
	includeToTotalCost: boolean("include_to_total_cost").notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	categoryId: bigint("category_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	assignedToId: bigint("assigned_to_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	workOrderId: bigint("work_order_id", { mode: "number" }).notNull(),
	isDemo: boolean("is_demo").notNull(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.workOrderId],
			foreignColumns: [workOrder.id],
			name: "fk3tboe213wgtlwl476ci6ue5ia"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.categoryId],
			foreignColumns: [costCategory.id],
			name: "fkhw3t1120mikcf9ajl5tvqb4le"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.assignedToId],
			foreignColumns: [ownUser.id],
			name: "fkov7r0agrfyv2u9v67rd4e4hxf"
		}).onDelete("set null"),
]);

export const costCategory = pgTable("cost_category", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('cost_category_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	name: varchar({ length: 255 }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companySettingsId: bigint("company_settings_id", { mode: "number" }).notNull(),
	description: text(),
	isDemo: boolean("is_demo").notNull(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.companySettingsId],
			foreignColumns: [companySettings.id],
			name: "fkkbgeqfdaesfnsrbf0vxfdho6t"
		}).onDelete("cascade"),
]);

export const floorPlan = pgTable("floor_plan", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('floor_plan_seq')`),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	area: bigint({ mode: "number" }).notNull(),
	name: varchar({ length: 255 }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	imageId: bigint("image_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	locationId: bigint("location_id", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.locationId],
			foreignColumns: [location.id],
			name: "fkidx35wj5iwhfi5xrcs9jdsr2d"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.imageId],
			foreignColumns: [file.id],
			name: "fkfg2lm01gcc8gwo3kkm1l64vc0"
		}).onDelete("set null"),
]);

export const deprecation = pgTable("deprecation", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('deprecation_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	currentValue: bigint("current_value", { mode: "number" }).notNull(),
	purchaseDate: timestamp("purchase_date", { mode: 'date' }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	purchasePrice: bigint("purchase_price", { mode: "number" }).notNull(),
	rate: integer().notNull(),
	residualValue: varchar("residual_value", { length: 255 }),
	usefullife: varchar({ length: 255 }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companyId: bigint("company_id", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_deprecation_company_id").using("btree", table.companyId.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.companyId],
			foreignColumns: [company.id],
			name: "fkfcqj01lp3ibnkgsmym76tx1hh"
		}).onDelete("cascade"),
]);

export const customer = pgTable("customer", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('customer_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	address: varchar({ length: 255 }),
	email: varchar({ length: 255 }),
	name: varchar({ length: 255 }).notNull(),
	phone: varchar({ length: 255 }),
	website: varchar({ length: 255 }),
	billingAddress: varchar("billing_address", { length: 255 }),
	billingAddress2: varchar("billing_address2", { length: 255 }),
	billingName: varchar("billing_name", { length: 255 }),
	customerType: varchar("customer_type", { length: 255 }),
	description: text(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	rate: bigint({ mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companyId: bigint("company_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	billingCurrencyId: bigint("billing_currency_id", { mode: "number" }),
	isDemo: boolean("is_demo").notNull(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_customer_company_id").using("btree", table.companyId.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.billingCurrencyId],
			foreignColumns: [currency.id],
			name: "fk86m32arbbnl01mtk7qjeqi0mu"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.companyId],
			foreignColumns: [company.id],
			name: "fkcc6lvs1hfb70cc5rjbyq0m8is"
		}).onDelete("cascade"),
]);

export const partPreventiveMaintenances = pgTable("part_preventive_maintenances", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	partId: bigint("part_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	preventiveMaintenancesId: bigint("preventive_maintenances_id", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.partId],
			foreignColumns: [part.id],
			name: "fkcec0nx6ooubsuiwcwg23jod93"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.preventiveMaintenancesId],
			foreignColumns: [preventiveMaintenance.id],
			name: "fk5cmcx8pexxynebufh9lh49vl6"
		}).onDelete("cascade"),
]);

export const purchaseOrder = pgTable("purchase_order", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('purchase_order_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	additionalInfoDate: timestamp("additional_info_date", { mode: 'date' }),
	additionalInfoNotes: varchar("additional_info_notes", { length: 255 }),
	additionalInfoRequisitionedName: varchar("additional_info_requisitioned_name", { length: 255 }),
	additionalInfoShippingOrderCategory: varchar("additional_info_shipping_order_category", { length: 255 }),
	additionalInfoTerm: varchar("additional_info_term", { length: 255 }),
	name: varchar({ length: 255 }).notNull(),
	shippingAdditionalDetail: varchar("shipping_additional_detail", { length: 255 }),
	shippingAddress: varchar("shipping_address", { length: 255 }),
	shippingCity: varchar("shipping_city", { length: 255 }),
	shippingCompanyName: varchar("shipping_company_name", { length: 255 }),
	shippingDueDate: timestamp("shipping_due_date", { mode: 'date' }),
	shippingFax: varchar("shipping_fax", { length: 255 }),
	shippingPhone: varchar("shipping_phone", { length: 255 }),
	shippingShipToName: varchar("shipping_ship_to_name", { length: 255 }),
	shippingState: varchar("shipping_state", { length: 255 }),
	shippingZipCode: varchar("shipping_zip_code", { length: 255 }),
	status: smallint(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companyId: bigint("company_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	categoryId: bigint("category_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	vendorId: bigint("vendor_id", { mode: "number" }),
	isDemo: boolean("is_demo").notNull(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_purchase_order_company_id").using("btree", table.companyId.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.vendorId],
			foreignColumns: [vendor.id],
			name: "fk20jcn7pw6hvx0uo0sh4y1d9xv"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.categoryId],
			foreignColumns: [purchaseOrderCategory.id],
			name: "fk29o4jh7n4ttmsfh50ulu11hjg"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.companyId],
			foreignColumns: [company.id],
			name: "fknhrkwmvmqly4yq8isdbsbs6mc"
		}).onDelete("cascade"),
]);

export const notification = pgTable("notification", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('notification_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	message: varchar({ length: 255 }).notNull(),
	notificationType: smallint("notification_type"),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	resourceId: bigint("resource_id", { mode: "number" }),
	seen: boolean().notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	userId: bigint("user_id", { mode: "number" }),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.userId],
			foreignColumns: [ownUser.id],
			name: "fk99ahq0v75lcyyue9jk2jx01xh"
		}).onDelete("set null"),
]);

export const requestCustomers = pgTable("request_customers", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	requestId: bigint("request_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	customersId: bigint("customers_id", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.requestId],
			foreignColumns: [request.id],
			name: "fklbeh6vh70b2pqoj6lri2ua4fk"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.customersId],
			foreignColumns: [customer.id],
			name: "fk676vq0swlk6qsrpecgud7rdww"
		}).onDelete("cascade"),
]);

export const multiParts = pgTable("multi_parts", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('multi_parts_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	name: varchar({ length: 255 }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companyId: bigint("company_id", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_multi_parts_company_id").using("btree", table.companyId.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.companyId],
			foreignColumns: [company.id],
			name: "fkam5yy13545on89ahiokjtb59q"
		}).onDelete("cascade"),
]);

export const preventiveMaintenanceFiles = pgTable("preventive_maintenance_files", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	preventiveMaintenanceId: bigint("preventive_maintenance_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	filesId: bigint("files_id", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.preventiveMaintenanceId],
			foreignColumns: [preventiveMaintenance.id],
			name: "fkqhoc4ma9gysgmv2445yitvs8f"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.filesId],
			foreignColumns: [file.id],
			name: "fk8mtccux67q9rtp914y4n7jvom"
		}).onDelete("cascade"),
]);

export const preventiveMaintenanceAssignedTo = pgTable("preventive_maintenance_assigned_to", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	preventiveMaintenanceId: bigint("preventive_maintenance_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	assignedToId: bigint("assigned_to_id", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.preventiveMaintenanceId],
			foreignColumns: [preventiveMaintenance.id],
			name: "fk8s7h4xe4shx1myrlnum9wj23h"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.assignedToId],
			foreignColumns: [ownUser.id],
			name: "fkjqfkojt6e6my5qxjgirsg6v8"
		}).onDelete("cascade"),
]);

export const preventiveMaintenance = pgTable("preventive_maintenance", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('preventive_maintenance_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	description: text(),
	dueDate: timestamp("due_date", { mode: 'date' }),
	estimatedDuration: doublePrecision("estimated_duration").notNull(),
	priority: smallint(),
	requiredSignature: boolean("required_signature").notNull(),
	title: varchar({ length: 255 }).notNull(),
	name: varchar({ length: 255 }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companyId: bigint("company_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	assetId: bigint("asset_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	categoryId: bigint("category_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	imageId: bigint("image_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	locationId: bigint("location_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	primaryUserId: bigint("primary_user_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	teamId: bigint("team_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	scheduleId: bigint("schedule_id", { mode: "number" }),
	estimatedStartDate: timestamp("estimated_start_date", { mode: 'date' }),
	customId: varchar("custom_id", { length: 255 }),
	isDemo: boolean("is_demo").notNull(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_preventive_maintenance_company_id").using("btree", table.companyId.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.assetId],
			foreignColumns: [asset.id],
			name: "fk2r1291umxjxrddelq96v3pl4n"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.scheduleId],
			foreignColumns: [schedule.id],
			name: "fk3a3u3u7kqwtapl3lskjayyyrl"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.locationId],
			foreignColumns: [location.id],
			name: "fk53hdmxmgd3fjb2fjsh43d1irf"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.imageId],
			foreignColumns: [file.id],
			name: "fk5uad3bfd5192xkt6u5lx1lhjw"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.teamId],
			foreignColumns: [team.id],
			name: "fkcp1qytc19odw5ngu7y4lx79me"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.categoryId],
			foreignColumns: [workOrderCategory.id],
			name: "fkp1wj9d43qdhi19swp3ab00r4e"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.primaryUserId],
			foreignColumns: [ownUser.id],
			name: "fkt6xom1a5ksujm9l99daervnjw"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.companyId],
			foreignColumns: [company.id],
			name: "fkibhc2hvq2hfbom3rwxu7pfxw0"
		}).onDelete("cascade"),
]);

export const ownUserWorkOrders = pgTable("own_user_work_orders", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	ownUserId: bigint("own_user_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	workOrdersId: bigint("work_orders_id", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.ownUserId],
			foreignColumns: [ownUser.id],
			name: "fk9shb970menrny3c08rd8hqwd5"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.workOrdersId],
			foreignColumns: [workOrder.id],
			name: "fkcgnpjx8ahn3ptxpl9ucot819u"
		}).onDelete("cascade"),
]);

export const ownUserPreventiveMaintenances = pgTable("own_user_preventive_maintenances", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	ownUserId: bigint("own_user_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	preventiveMaintenancesId: bigint("preventive_maintenances_id", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.ownUserId],
			foreignColumns: [ownUser.id],
			name: "fk9ttebk37s6yxteght7367u6hl"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.preventiveMaintenancesId],
			foreignColumns: [preventiveMaintenance.id],
			name: "fkcppm5srhdsuc9di027fiv62aa"
		}).onDelete("cascade"),
]);

export const requestFiles = pgTable("request_files", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	requestId: bigint("request_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	filesId: bigint("files_id", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.requestId],
			foreignColumns: [request.id],
			name: "fkd3vswlusjseoo7lpwb0697w2o"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.filesId],
			foreignColumns: [file.id],
			name: "fke28fh1hvbl1e8jww275n3b1w0"
		}).onDelete("cascade"),
]);

export const preventiveMaintenanceCustomers = pgTable("preventive_maintenance_customers", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	preventiveMaintenanceId: bigint("preventive_maintenance_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	customersId: bigint("customers_id", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.preventiveMaintenanceId],
			foreignColumns: [preventiveMaintenance.id],
			name: "fkjihm0pei7bll8d9oim1v4edjo"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.customersId],
			foreignColumns: [customer.id],
			name: "fkm4lsl8y9ttb1jvliu0af15mh3"
		}).onDelete("cascade"),
]);

export const meter = pgTable("meter", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('meter_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	name: varchar({ length: 255 }).notNull(),
	unit: varchar({ length: 255 }),
	updateFrequency: integer("update_frequency").notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companyId: bigint("company_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	assetId: bigint("asset_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	imageId: bigint("image_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	locationId: bigint("location_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	meterCategoryId: bigint("meter_category_id", { mode: "number" }),
	isDemo: boolean("is_demo").notNull(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_meter_company_id").using("btree", table.companyId.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.assetId],
			foreignColumns: [asset.id],
			name: "fkswqod52v3556tp6obl9c8lvxi"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.imageId],
			foreignColumns: [file.id],
			name: "fk7sr43v36jpwvqhwvuk0o8ob0w"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.locationId],
			foreignColumns: [location.id],
			name: "fk8jgoj4oi6b9sjqeuh9v592a6q"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.meterCategoryId],
			foreignColumns: [meterCategory.id],
			name: "fkoid61jgpxbr04np7rop8pag13"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.companyId],
			foreignColumns: [company.id],
			name: "fk578asjaixmqs7pn07tho2i1pc"
		}).onDelete("cascade"),
]);

export const relation = pgTable("relation", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('relation_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	relationType: smallint("relation_type").notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companyId: bigint("company_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	childId: bigint("child_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	parentId: bigint("parent_id", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_relation_company_id").using("btree", table.companyId.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.companyId],
			foreignColumns: [company.id],
			name: "fktka3m8kybt9riu4x4no4vwat0"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.childId],
			foreignColumns: [workOrder.id],
			name: "fkmn3265pc5poqrn82h1j75if3p"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.parentId],
			foreignColumns: [workOrder.id],
			name: "fkfi6xl41fol251r2391ypx9ga5"
		}).onDelete("cascade"),
]);

export const reading = pgTable("reading", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('reading_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	value: doublePrecision().notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	meterId: bigint("meter_id", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.meterId],
			foreignColumns: [meter.id],
			name: "fkrk4bo4tq59pfymwvx2jnjvlae"
		}).onDelete("cascade"),
]);

export const location = pgTable("location", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('location_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	address: varchar({ length: 255 }),
	latitude: doublePrecision(),
	longitude: doublePrecision(),
	name: varchar({ length: 255 }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companyId: bigint("company_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	imageId: bigint("image_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	parentLocationId: bigint("parent_location_id", { mode: "number" }),
	customId: varchar("custom_id", { length: 255 }),
	isDemo: boolean("is_demo").notNull(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_location_company_id").using("btree", table.companyId.asc().nullsLast().op("int8_ops")),
	index("idx_location_parent_location_id").using("btree", table.parentLocationId.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.parentLocationId],
			foreignColumns: [table.id],
			name: "fk9s1sco601u8l6ptdxf432h4kb"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.imageId],
			foreignColumns: [file.id],
			name: "fkjuo4g2hd6k6g383v9jr6megvr"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.companyId],
			foreignColumns: [company.id],
			name: "fkbxoiqd2lmvk7c3r3qhfoou2py"
		}).onDelete("cascade"),
]);

export const request = pgTable("request", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('request_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	description: text(),
	dueDate: timestamp("due_date", { mode: 'date' }),
	estimatedDuration: doublePrecision("estimated_duration").notNull(),
	priority: smallint(),
	requiredSignature: boolean("required_signature").notNull(),
	title: varchar({ length: 255 }).notNull(),
	cancelled: boolean().notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companyId: bigint("company_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	assetId: bigint("asset_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	categoryId: bigint("category_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	imageId: bigint("image_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	locationId: bigint("location_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	primaryUserId: bigint("primary_user_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	teamId: bigint("team_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	workOrderId: bigint("work_order_id", { mode: "number" }),
	cancellationReason: text("cancellation_reason"),
	estimatedStartDate: timestamp("estimated_start_date", { mode: 'date' }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	audioDescriptionId: bigint("audio_description_id", { mode: "number" }),
	customId: varchar("custom_id", { length: 255 }),
	isDemo: boolean("is_demo").notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	requestPortalId: bigint("request_portal_id", { mode: "number" }),
	contact: varchar(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_request_company_id").using("btree", table.companyId.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.imageId],
			foreignColumns: [file.id],
			name: "fk3j1uj2uh9af66u9jmfjtvraar"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.categoryId],
			foreignColumns: [workOrderCategory.id],
			name: "fkfweq9owhxrrcsowk9w12qgmrb"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.locationId],
			foreignColumns: [location.id],
			name: "fkj7y0rwrqngdydkkdcohwisqq6"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.assetId],
			foreignColumns: [asset.id],
			name: "fkml2rlcjiurmq5rjyw1gmsstf6"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.primaryUserId],
			foreignColumns: [ownUser.id],
			name: "fkn6hy6udqudy40u4cgtwvwtp9l"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.workOrderId],
			foreignColumns: [workOrder.id],
			name: "fkoo6uxlauwwyxfohx3lver2t0x"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.teamId],
			foreignColumns: [team.id],
			name: "fktb79vm0l79yhsnqtllqgf97nl"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.audioDescriptionId],
			foreignColumns: [file.id],
			name: "fk_request_audio_description"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.companyId],
			foreignColumns: [company.id],
			name: "fk5w6no964jn5lpg4tpeugv8xx7"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.requestPortalId],
			foreignColumns: [requestPortal.id],
			name: "fk_request_request_portal"
		}).onDelete("set null"),
]);

export const part = pgTable("part", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('part_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	additionalInfos: text("additional_infos"),
	area: varchar({ length: 255 }),
	barcode: varchar({ length: 255 }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	categoryId: bigint("category_id", { mode: "number" }),
	cost: doublePrecision().notNull(),
	description: text(),
	minQuantity: doublePrecision("min_quantity").notNull(),
	name: varchar({ length: 255 }).notNull(),
	nonStock: boolean("non_stock").notNull(),
	quantity: doublePrecision().notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companyId: bigint("company_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	imageId: bigint("image_id", { mode: "number" }),
	unit: varchar(),
	isDemo: boolean("is_demo").notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	version: bigint({ mode: "number" }).default(0).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_part_company_id").using("btree", table.companyId.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.imageId],
			foreignColumns: [file.id],
			name: "fkeh8vu21l8gci666ew34wnfgb9"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.categoryId],
			foreignColumns: [partCategory.id],
			name: "fk_part_category"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.companyId],
			foreignColumns: [company.id],
			name: "fkthru5degka2ss0r44n7uphvoj"
		}).onDelete("cascade"),
	unique("uq_part_company_barcode").on(table.barcode, table.companyId),
]);

export const userInvitation = pgTable("user_invitation", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('user_invitation_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	email: varchar({ length: 255 }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	roleId: bigint("role_id", { mode: "number" }).notNull(),
	tokenHash: varchar("token_hash", { length: 64 }),
	expiresAt: timestamp("expires_at", { mode: 'date' }),
	/** The link went to the address's mailbox only, so using it proves who owns the address. */
	mailed: boolean().notNull().default(false),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.roleId],
			foreignColumns: [role.id],
			name: "fkf77hi4ixclj9edbkfheps1sv9"
		}).onDelete("cascade"),
]);

export const workOrderAssignedTo = pgTable("work_order_assigned_to", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	workOrderId: bigint("work_order_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	assignedToId: bigint("assigned_to_id", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.workOrderId],
			foreignColumns: [workOrder.id],
			name: "fkmfhu1adi2mobtmdpsprmuo267"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.assignedToId],
			foreignColumns: [ownUser.id],
			name: "fks2pjdwafjgekyxtwj4f82qn4q"
		}).onDelete("cascade"),
]);

export const workOrderCategory = pgTable("work_order_category", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('work_order_category_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	name: varchar({ length: 255 }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companySettingsId: bigint("company_settings_id", { mode: "number" }).notNull(),
	description: text(),
	isDemo: boolean("is_demo").notNull(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.companySettingsId],
			foreignColumns: [companySettings.id],
			name: "fk29i1j8j23y946usq1eth5qf6a"
		}).onDelete("cascade"),
]);

export const workOrder = pgTable("work_order", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('work_order_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	description: text(),
	dueDate: timestamp("due_date", { mode: 'date' }),
	estimatedDuration: doublePrecision("estimated_duration").notNull(),
	priority: smallint(),
	requiredSignature: boolean("required_signature").notNull(),
	title: varchar({ length: 255 }).notNull(),
	archived: boolean().notNull(),
	completedOn: timestamp("completed_on", { mode: 'date' }),
	feedback: text(),
	status: smallint(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companyId: bigint("company_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	assetId: bigint("asset_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	categoryId: bigint("category_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	imageId: bigint("image_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	locationId: bigint("location_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	primaryUserId: bigint("primary_user_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	teamId: bigint("team_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	completedById: bigint("completed_by_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	parentPreventiveMaintenanceId: bigint("parent_preventive_maintenance_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	parentRequestId: bigint("parent_request_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	signatureId: bigint("signature_id", { mode: "number" }),
	firstTimeToReact: timestamp("first_time_to_react", { mode: 'date' }),
	estimatedStartDate: timestamp("estimated_start_date", { mode: 'date' }),
	customId: varchar("custom_id", { length: 255 }),
	signature: text(),
	isDemo: boolean("is_demo").notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	timerStatusRevision: bigint("timer_status_revision", { mode: "number" }).default(0).notNull(),
	/** The due date the overdue webhook was last sent for. */
	overdueNotifiedFor: timestamp("overdue_notified_for", { mode: 'date' }),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_work_order_company_id").using("btree", table.companyId.asc().nullsLast().op("int8_ops")),
	index("idx_work_order_due_date").on(table.dueDate),
	foreignKey({
			columns: [table.imageId],
			foreignColumns: [file.id],
			name: "fk3rui6pnm8in4f41ck17h595kg"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.categoryId],
			foreignColumns: [workOrderCategory.id],
			name: "fk4b1ej5p5dfnnqb68te2pd9hx4"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.parentPreventiveMaintenanceId],
			foreignColumns: [preventiveMaintenance.id],
			name: "fkajaqh96l0dquvxdfw8fj77241"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.teamId],
			foreignColumns: [team.id],
			name: "fkauql9ts1kbmwftgtrjbdys6a3"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.locationId],
			foreignColumns: [location.id],
			name: "fkdbtdl51i4yup1hs6ek3ecqros"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.parentRequestId],
			foreignColumns: [request.id],
			name: "fko87wf45c2qbyn4jhgjv8s4s5d"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.assetId],
			foreignColumns: [asset.id],
			name: "fkp4hbmaa9hcp6myymsfyxg6fo2"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.signatureId],
			foreignColumns: [file.id],
			name: "fks33w3o0htu3jkkj4r40w1plvs"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.companyId],
			foreignColumns: [company.id],
			name: "fk89batrcg5n0tvewqhad27e8oa"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.completedById],
			foreignColumns: [ownUser.id],
			name: "fkac4vsg728gaycwq1w9o77uw3c"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.primaryUserId],
			foreignColumns: [ownUser.id],
			name: "fknixhvhyqdk11xntyainal50tf"
		}).onDelete("set null"),
]);

export const vendor = pgTable("vendor", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('vendor_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	address: varchar({ length: 255 }),
	email: varchar({ length: 255 }),
	name: varchar({ length: 255 }).notNull(),
	phone: varchar({ length: 255 }),
	website: varchar({ length: 255 }),
	companyName: varchar("company_name", { length: 255 }).notNull(),
	description: text(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	rate: bigint({ mode: "number" }).notNull(),
	vendorType: varchar("vendor_type", { length: 255 }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companyId: bigint("company_id", { mode: "number" }).notNull(),
	isDemo: boolean("is_demo").notNull(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_vendor_company_id").using("btree", table.companyId.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.companyId],
			foreignColumns: [company.id],
			name: "fksfx6gf0an0bo7kwscuhi1hoya"
		}).onDelete("cascade"),
]);

export const taskBase = pgTable("task_base", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('task_base_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	label: varchar({ length: 255 }).notNull(),
	taskType: smallint("task_type"),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companyId: bigint("company_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	assetId: bigint("asset_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	meterId: bigint("meter_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	userId: bigint("user_id", { mode: "number" }),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_task_base_company_id").using("btree", table.companyId.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.assetId],
			foreignColumns: [asset.id],
			name: "fkfcyjas01bhns54mn9uxk3xqx8"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.meterId],
			foreignColumns: [meter.id],
			name: "fkgtij68ko3kykqk1od01ahoudg"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.companyId],
			foreignColumns: [company.id],
			name: "fkd4mq9o4l0yvmwa8n913k8xmei"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [ownUser.id],
			name: "fkjuw0e6wckoo1tqast1m6baj9f"
		}).onDelete("set null"),
]);

export const userSettings = pgTable("user_settings", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('user_settings_seq')`),
	emailNotified: boolean("email_notified").notNull(),
	emailUpdatesForPurchaseOrders: boolean("email_updates_for_purchase_orders").notNull(),
	emailUpdatesForRequests: boolean("email_updates_for_requests").notNull(),
	emailUpdatesForWorkOrders: boolean("email_updates_for_work_orders").notNull(),
	statsForAssignedWorkOrders: boolean("stats_for_assigned_work_orders").notNull(),
});

export const taskOption = pgTable("task_option", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('task_option_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	label: varchar({ length: 255 }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companyId: bigint("company_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	taskBaseId: bigint("task_base_id", { mode: "number" }),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_task_option_company_id").using("btree", table.companyId.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.taskBaseId],
			foreignColumns: [taskBase.id],
			name: "fkko048mkiejn0ikwy5t4rqwf7o"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.companyId],
			foreignColumns: [company.id],
			name: "fkepxf7nnly1w2n7w9c4wj9w68m"
		}).onDelete("cascade"),
]);

export const task = pgTable("task", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('task_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	notes: varchar({ length: 255 }),
	value: varchar({ length: 255 }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companyId: bigint("company_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	taskBaseId: bigint("task_base_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	workOrderId: bigint("work_order_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	preventiveMaintenanceId: bigint("preventive_maintenance_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	version: bigint({ mode: "number" }).default(0).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_task_company_id").using("btree", table.companyId.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.workOrderId],
			foreignColumns: [workOrder.id],
			name: "fkbopfrnwvm6sr4iq4y1j8xa36e"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.preventiveMaintenanceId],
			foreignColumns: [preventiveMaintenance.id],
			name: "fkqdyjp9iw7kxtukq2vlqrgtj16"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.companyId],
			foreignColumns: [company.id],
			name: "fkkovhsjug063l45ggbgdfxp21s"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.taskBaseId],
			foreignColumns: [taskBase.id],
			name: "fk40yui5s4d1qatg5yv31py6fr2"
		}).onDelete("cascade"),
]);

export const subscriptionPlan = pgTable("subscription_plan", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('subscription_plan_seq')`),
	code: varchar({ length: 255 }),
	monthlyCostPerUser: doublePrecision("monthly_cost_per_user").notNull(),
	name: varchar({ length: 255 }).notNull(),
	yearlyCostPerUser: doublePrecision("yearly_cost_per_user").notNull(),
	monthlyPaddlePriceId: varchar("monthly_paddle_price_id"),
	yearlyPaddlePriceId: varchar("yearly_paddle_price_id"),
});

export const schedule = pgTable("schedule", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('schedule_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	disabled: boolean().notNull(),
	endsOn: timestamp("ends_on", { mode: 'date' }),
	frequency: integer().notNull(),
	startsOn: timestamp("starts_on", { mode: 'date' }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	preventiveMaintenanceId: bigint("preventive_maintenance_id", { mode: "number" }),
	dueDateDelay: integer("due_date_delay"),
	recurrenceType: varchar("recurrence_type", { length: 255 }).notNull(),
	recurrenceBasedOn: varchar("recurrence_based_on", { length: 255 }).notNull(),
	isDemo: boolean("is_demo").notNull(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.preventiveMaintenanceId],
			foreignColumns: [preventiveMaintenance.id],
			name: "fkslpq17o786xhp0jbk869hvdhy"
		}).onDelete("cascade"),
]);

export const roleCreatePermissions = pgTable("role_create_permissions", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	roleId: bigint("role_id", { mode: "number" }).notNull(),
	createPermissions: smallint("create_permissions"),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.roleId],
			foreignColumns: [role.id],
			name: "fktncs84qs8gmbgb3qsula45o4r"
		}).onDelete("cascade"),
]);

export const timeCategory = pgTable("time_category", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('time_category_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	name: varchar({ length: 255 }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companySettingsId: bigint("company_settings_id", { mode: "number" }).notNull(),
	description: text(),
	isDemo: boolean("is_demo").notNull(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.companySettingsId],
			foreignColumns: [companySettings.id],
			name: "fk87e9ddkvokl4g0d787clik15c"
		}).onDelete("cascade"),
]);

export const subscription = pgTable("subscription", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('subscription_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	activated: boolean().notNull(),
	endsOn: timestamp("ends_on", { mode: 'date' }),
	monthly: boolean().notNull(),
	startsOn: timestamp("starts_on", { mode: 'date' }),
	usersCount: integer("users_count").notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	subscriptionPlanId: bigint("subscription_plan_id", { mode: "number" }).notNull(),
	downgradeNeeded: boolean("downgrade_needed").notNull(),
	upgradeNeeded: boolean("upgrade_needed").notNull(),
	paddleSubscriptionId: varchar("paddle_subscription_id", { length: 255 }),
	scheduledChangeDate: timestamp("scheduled_change_date", { mode: 'date' }),
	scheduledChangeType: smallint("scheduled_change_type"),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.subscriptionPlanId],
			foreignColumns: [subscriptionPlan.id],
			name: "fkhn8hnxbdoi29nb4m7ojkocqfm"
		}).onDelete("cascade"),
]);

export const role = pgTable("role", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('role_seq')`),
	code: smallint(),
	description: text(),
	externalId: varchar("external_id", { length: 255 }),
	name: varchar({ length: 255 }).notNull(),
	paid: boolean().notNull(),
	roleType: smallint("role_type").notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companySettingsId: bigint("company_settings_id", { mode: "number" }),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.companySettingsId],
			foreignColumns: [companySettings.id],
			name: "fk5vkif568seghq1gpej2f64dne"
		}).onDelete("cascade"),
]);

export const roleEditOtherPermissions = pgTable("role_edit_other_permissions", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	roleId: bigint("role_id", { mode: "number" }).notNull(),
	editOtherPermissions: smallint("edit_other_permissions"),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.roleId],
			foreignColumns: [role.id],
			name: "fk7rf93e2irl5320ogujwr8wcgt"
		}).onDelete("cascade"),
]);

export const roleViewPermissions = pgTable("role_view_permissions", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	roleId: bigint("role_id", { mode: "number" }).notNull(),
	viewPermissions: smallint("view_permissions"),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.roleId],
			foreignColumns: [role.id],
			name: "fkdcn9sty6hgjhdocywpdyqbl8s"
		}).onDelete("cascade"),
]);

export const roleDeleteOtherPermissions = pgTable("role_delete_other_permissions", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	roleId: bigint("role_id", { mode: "number" }).notNull(),
	deleteOtherPermissions: smallint("delete_other_permissions"),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.roleId],
			foreignColumns: [role.id],
			name: "fk3cjdng98d8kdkyhqniaatb1nq"
		}).onDelete("cascade"),
]);

export const subscriptionPlanFeatures = pgTable("subscription_plan_features", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	subscriptionPlanId: bigint("subscription_plan_id", { mode: "number" }).notNull(),
	features: smallint(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.subscriptionPlanId],
			foreignColumns: [subscriptionPlan.id],
			name: "fkt9uih9cwfu9enes7yueekd2rx"
		}).onDelete("cascade"),
]);

export const workOrderMeterTriggerCustomers = pgTable("work_order_meter_trigger_customers", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	workOrderMeterTriggerId: bigint("work_order_meter_trigger_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	customersId: bigint("customers_id", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.workOrderMeterTriggerId],
			foreignColumns: [workOrderMeterTrigger.id],
			name: "fkkvfp8se58k6wyyt8ctgv4r3f0"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.customersId],
			foreignColumns: [customer.id],
			name: "fk6tm1ncq9jkxakgv2imdbwnntj"
		}).onDelete("cascade"),
]);

export const workOrderMeterTrigger = pgTable("work_order_meter_trigger", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('work_order_meter_trigger_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	description: text(),
	dueDate: timestamp("due_date", { mode: 'date' }),
	estimatedDuration: doublePrecision("estimated_duration").notNull(),
	priority: smallint(),
	requiredSignature: boolean("required_signature").notNull(),
	title: varchar({ length: 255 }).notNull(),
	name: varchar({ length: 255 }).notNull(),
	recurrent: boolean().notNull(),
	triggerCondition: smallint("trigger_condition").notNull(),
	value: integer().notNull(),
	waitBefore: integer("wait_before").notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companyId: bigint("company_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	assetId: bigint("asset_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	categoryId: bigint("category_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	imageId: bigint("image_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	locationId: bigint("location_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	primaryUserId: bigint("primary_user_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	teamId: bigint("team_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	meterId: bigint("meter_id", { mode: "number" }).notNull(),
	estimatedStartDate: timestamp("estimated_start_date", { mode: 'date' }),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_work_order_meter_trigger_company_id").using("btree", table.companyId.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.meterId],
			foreignColumns: [meter.id],
			name: "fk87doqr843tj4vmxarqujm3sgy"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.teamId],
			foreignColumns: [team.id],
			name: "fk8ldob1vt7bg8dexi3p6x86sfo"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.imageId],
			foreignColumns: [file.id],
			name: "fkbdhu8fagmbqqtyf07h10lap9o"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.assetId],
			foreignColumns: [asset.id],
			name: "fkdkxi8xmqmo48y8xtml1860nbc"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.locationId],
			foreignColumns: [location.id],
			name: "fkmdb3avajahyo8mc6wi38ls8xi"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.primaryUserId],
			foreignColumns: [ownUser.id],
			name: "fkrle6bql4ubcd8vjmqb19aukwl"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.categoryId],
			foreignColumns: [workOrderCategory.id],
			name: "fkt8pkfck219uufrehqu9k8ekh5"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.companyId],
			foreignColumns: [company.id],
			name: "fkmlswjhdj6yvdr0gxttjbivans"
		}).onDelete("cascade"),
]);

export const team = pgTable("team", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('team_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	description: text(),
	name: varchar({ length: 255 }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companyId: bigint("company_id", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_team_company_id").using("btree", table.companyId.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.companyId],
			foreignColumns: [company.id],
			name: "fkq7becd703i1w0ry1jxy15qxid"
		}).onDelete("cascade"),
]);

export const workOrderConfiguration = pgTable("work_order_configuration", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('work_order_configuration_seq')`),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companySettingsId: bigint("company_settings_id", { mode: "number" }),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.companySettingsId],
			foreignColumns: [companySettings.id],
			name: "fk3kl0h9w3re1oi0vl5k8rx1ojh"
		}).onDelete("cascade"),
]);

export const workOrderMeterTriggerAssignedTo = pgTable("work_order_meter_trigger_assigned_to", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	workOrderMeterTriggerId: bigint("work_order_meter_trigger_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	assignedToId: bigint("assigned_to_id", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.workOrderMeterTriggerId],
			foreignColumns: [workOrderMeterTrigger.id],
			name: "fk42orqs7y05ghgkis54tathjv"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.assignedToId],
			foreignColumns: [ownUser.id],
			name: "fkbjgihoivnrlo4tnjf3mlb93e8"
		}).onDelete("cascade"),
]);

export const workOrderMeterTriggerFiles = pgTable("work_order_meter_trigger_files", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	workOrderMeterTriggerId: bigint("work_order_meter_trigger_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	filesId: bigint("files_id", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.workOrderMeterTriggerId],
			foreignColumns: [workOrderMeterTrigger.id],
			name: "fkol2wwydmtktqbnc7lvv23r5jy"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.filesId],
			foreignColumns: [file.id],
			name: "fk48ipt6j68d2prhkoeo6tv7toc"
		}).onDelete("cascade"),
]);

export const workOrderRequestConfiguration = pgTable("work_order_request_configuration", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('work_order_request_configuration_seq')`),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companySettingsId: bigint("company_settings_id", { mode: "number" }),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.companySettingsId],
			foreignColumns: [companySettings.id],
			name: "fkow32v30lf3pnb8wnvp5lqst0w"
		}).onDelete("cascade"),
]);

export const roleViewOtherPermissions = pgTable("role_view_other_permissions", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	roleId: bigint("role_id", { mode: "number" }).notNull(),
	viewOtherPermissions: smallint("view_other_permissions"),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.roleId],
			foreignColumns: [role.id],
			name: "fk2o0cjn2xwd4jkb5bsukxlnod8"
		}).onDelete("cascade"),
]);

export const workOrderCustomers = pgTable("work_order_customers", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	workOrderId: bigint("work_order_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	customersId: bigint("customers_id", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.workOrderId],
			foreignColumns: [workOrder.id],
			name: "fk5c0105hu4penp7v2u9tmjg50w"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.customersId],
			foreignColumns: [customer.id],
			name: "fkglrmndromgkolt5unqykpu45u"
		}).onDelete("cascade"),
]);

export const workOrderFiles = pgTable("work_order_files", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	workOrderId: bigint("work_order_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	filesId: bigint("files_id", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.workOrderId],
			foreignColumns: [workOrder.id],
			name: "fkdoggd73pxsy9naoq00g3epsg1"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.filesId],
			foreignColumns: [file.id],
			name: "fkccol3khq2jntfddtvcfv8hk56"
		}).onDelete("cascade"),
]);

export const requestAssignedTo = pgTable("request_assigned_to", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	requestId: bigint("request_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	assignedToId: bigint("assigned_to_id", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.requestId],
			foreignColumns: [request.id],
			name: "fkeg8mmectqp7vcxgxw7k64wt1h"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.assignedToId],
			foreignColumns: [ownUser.id],
			name: "fkqlbo8p3wkhw4ddewc0cx4d28q"
		}).onDelete("cascade"),
]);

export const workOrderHistory = pgTable("work_order_history", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('work_order_history_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	name: varchar({ length: 255 }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	// Null once the author's account is deleted: the history stays.
	userId: bigint("user_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	workOrderId: bigint("work_order_id", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.workOrderId],
			foreignColumns: [workOrder.id],
			name: "fkqxdc4ix6tovtwyr0on2f59hh4"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [ownUser.id],
			name: "fkggkgvrsfxoevabt4igrse99m3"
		}).onDelete("set null"),
]);

export const superAccountRelation = pgTable("super_account_relation", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('super_account_relation_seq')`),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	superUserId: bigint("super_user_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	childUserId: bigint("child_user_id", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.superUserId],
			foreignColumns: [ownUser.id],
			name: "fk_super_account_relation_super_user"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.childUserId],
			foreignColumns: [ownUser.id],
			name: "fk_super_account_relation_child_user"
		}).onDelete("cascade"),
]);

export const purchaseOrderCategory = pgTable("purchase_order_category", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('purchase_order_category_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	name: varchar({ length: 255 }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companySettingsId: bigint("company_settings_id", { mode: "number" }).notNull(),
	description: text(),
	isDemo: boolean("is_demo").notNull(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.companySettingsId],
			foreignColumns: [companySettings.id],
			name: "fkc7wlc4jicpk0243alj8biab6v"
		}).onDelete("cascade"),
]);

export const asset = pgTable("asset", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('asset_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	acquisitionCost: doublePrecision("acquisition_cost"),
	additionalInfos: text("additional_infos"),
	archived: boolean().notNull(),
	area: varchar({ length: 255 }),
	barCode: varchar("bar_code", { length: 255 }),
	description: text(),
	inServiceDate: timestamp("in_service_date", { mode: 'date' }),
	model: varchar({ length: 255 }),
	name: varchar({ length: 255 }).notNull(),
	serialNumber: varchar("serial_number", { length: 255 }),
	status: smallint(),
	warrantyExpirationDate: timestamp("warranty_expiration_date", { mode: 'date' }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companyId: bigint("company_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	categoryId: bigint("category_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	deprecationId: bigint("deprecation_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	imageId: bigint("image_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	locationId: bigint("location_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	parentAssetId: bigint("parent_asset_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	primaryUserId: bigint("primary_user_id", { mode: "number" }),
	nfcId: varchar("nfc_id", { length: 255 }),
	power: varchar(),
	manufacturer: varchar(),
	customId: varchar("custom_id", { length: 255 }),
	isDemo: boolean("is_demo").notNull(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_asset_company_id").using("btree", table.companyId.asc().nullsLast().op("int8_ops")),
	index("idx_asset_location_id").using("btree", table.locationId.asc().nullsLast().op("int8_ops")),
	index("idx_asset_parent_asset_id").using("btree", table.parentAssetId.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.parentAssetId],
			foreignColumns: [table.id],
			name: "fk6qu6wqhpppa2w4y09l3tt4q56"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.deprecationId],
			foreignColumns: [deprecation.id],
			name: "fkas2sx5fk8xkk8l6mppu2tmlvc"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.imageId],
			foreignColumns: [file.id],
			name: "fkhh76eg71adtmdagspxgbnmjd5"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.categoryId],
			foreignColumns: [assetCategory.id],
			name: "fkhw44q3ymkd329b8b6mvqxatsh"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.locationId],
			foreignColumns: [location.id],
			name: "fkoo11h2f4j12wv0axk6d8u1wy0"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.companyId],
			foreignColumns: [company.id],
			name: "fkbnbckrvy4gleqsugkauihx7d7"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.primaryUserId],
			foreignColumns: [ownUser.id],
			name: "fkmq4as1d1exvm4mg3ayokdan30"
		}).onDelete("set null"),
	unique("uq_asset_company_barcode").on(table.barCode, table.companyId),
]);

export const revinfo = pgTable("revinfo", {
	rev: integer().primaryKey().generatedByDefaultAsIdentity({ name: "revinfo_revision_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 2147483647, cache: 1 }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	revtstmp: bigint({ mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	userId: bigint("user_id", { mode: "number" }),
});

export const uiConfiguration = pgTable("ui_configuration", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedByDefaultAsIdentity({ name: "ui_configuration_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: "9223372036854775807", cache: 1 }),
	requests: boolean().default(true).notNull(),
	locations: boolean().default(true).notNull(),
	meters: boolean().default(true).notNull(),
	vendorsAndCustomers: boolean("vendors_and_customers").default(true).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companySettingsId: bigint("company_settings_id", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.companySettingsId],
			foreignColumns: [companySettings.id],
			name: "fk_ui_configuration_company_settings"
		}).onDelete("cascade"),
]);

export const subscriptionChangeRequest = pgTable("subscription_change_request", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('subscription_change_request_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	code: varchar({ length: 255 }).notNull(),
	monthly: boolean().notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companyId: bigint("company_id", { mode: "number" }).notNull(),
	usersCount: integer("users_count").default(3).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_subscription_change_request_company_id").using("btree", table.companyId.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.companyId],
			foreignColumns: [company.id],
			name: "fk_subscription_change_request_company"
		}).onDelete("cascade"),
]);

export const partCategory = pgTable("part_category", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('part_category_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	name: varchar({ length: 255 }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companySettingsId: bigint("company_settings_id", { mode: "number" }).notNull(),
	description: text(),
	isDemo: boolean("is_demo").notNull(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.companySettingsId],
			foreignColumns: [companySettings.id],
			name: "fk_part_category_company_settings"
		}).onDelete("cascade"),
]);

export const meterCategory = pgTable("meter_category", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('meter_category_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	name: varchar({ length: 255 }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companySettingsId: bigint("company_settings_id", { mode: "number" }).notNull(),
	description: text(),
	isDemo: boolean("is_demo").notNull(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.companySettingsId],
			foreignColumns: [companySettings.id],
			name: "fk26q7jqesxesg8d65hj8c9f1gv"
		}).onDelete("cascade"),
]);

export const customSequence = pgTable("custom_sequence", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedByDefaultAsIdentity({ name: "custom_sequence_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: "9223372036854775807", cache: 1 }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companyId: bigint("company_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	workOrderSequence: bigint("work_order_sequence", { mode: "number" }).default(1).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	assetSequence: bigint("asset_sequence", { mode: "number" }).default(1).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	preventiveMaintenanceSequence: bigint("preventive_maintenance_sequence", { mode: "number" }).default(1).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	locationSequence: bigint("location_sequence", { mode: "number" }).default(1).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	requestSequence: bigint("request_sequence", { mode: "number" }).default(1).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_custom_sequence_company_id").using("btree", table.companyId.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.companyId],
			foreignColumns: [company.id],
			name: "fk_custom_sequence_company"
		}).onDelete("cascade"),
]);

export const partTransaction = pgTable("part_transaction", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('part_transaction_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	quantity: doublePrecision().notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companyId: bigint("company_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	partId: bigint("part_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	workOrderId: bigint("work_order_id", { mode: "number" }),
	description: text(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_part_consumption_company_id").using("btree", table.companyId.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.partId],
			foreignColumns: [part.id],
			name: "fkbx2tggt11xc2ofuwui2xsxkg0"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.workOrderId],
			foreignColumns: [workOrder.id],
			name: "fkj99sa2uououd6s977aqyc0yri"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.companyId],
			foreignColumns: [company.id],
			name: "fkib1h4krpiuuk1meixq7qf9g86"
		}).onDelete("cascade"),
]);

export const scheduleDaysOfWeek = pgTable("schedule_days_of_week", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	scheduleId: bigint("schedule_id", { mode: "number" }).notNull(),
	daysOfWeek: integer("days_of_week"),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.scheduleId],
			foreignColumns: [schedule.id],
			name: "fk_schedule_days_of_week_schedule"
		}).onDelete("cascade"),
]);

export const ownUser = pgTable("own_user", {
	authUserId: text("auth_user_id").unique().references(() => user.id, { onDelete: "set null" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('own_user_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	email: varchar({ length: 255 }).notNull(),
	enabled: boolean().notNull(),
	firstName: varchar("first_name", { length: 255 }).notNull(),
	jobTitle: varchar("job_title", { length: 255 }),
	lastName: varchar("last_name", { length: 255 }).notNull(),
	ownsCompany: boolean("owns_company").notNull(),
	phone: varchar({ length: 255 }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	rate: bigint({ mode: "number" }).notNull(),
	username: varchar({ length: 255 }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companyId: bigint("company_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	imageId: bigint("image_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	locationId: bigint("location_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	roleId: bigint("role_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	userSettingsId: bigint("user_settings_id", { mode: "number" }),
	enabledInSubscription: boolean("enabled_in_subscription").notNull(),
	lastLogin: timestamp("last_login", { mode: 'date' }),
	createdViaSso: boolean("created_via_sso").default(false).notNull(),
	ssoProvider: varchar("sso_provider", { length: 255 }),
	ssoProviderId: varchar("sso_provider_id", { length: 255 }),
	gclid: varchar(),
	utmSource: varchar("utm_source", { length: 255 }),
	utmMedium: varchar("utm_medium", { length: 255 }),
	utmCampaign: varchar("utm_campaign", { length: 255 }),
	utmTerm: varchar("utm_term", { length: 255 }),
	utmContent: varchar("utm_content", { length: 255 }),
	fbclid: varchar({ length: 255 }),
	referrer: text(),
	paddleUserId: varchar("paddle_user_id"),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	appStatsId: bigint("app_stats_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	shiftConfigurationId: bigint("shift_configuration_id", { mode: "number" }),
	sessionInvalidatedAt: timestamp("session_invalidated_at", { mode: 'date' }),
	language: integer(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_own_user_company_id").using("btree", table.companyId.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.imageId],
			foreignColumns: [file.id],
			name: "fkqwalae8dm1n117q5p2k5xv8mk"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.userSettingsId],
			foreignColumns: [userSettings.id],
			name: "fkssx9vqtrk77wqmtsi1gokyi8l"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.locationId],
			foreignColumns: [location.id],
			name: "fktmprdfwe8axkp8cobywe2gc1d"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.companyId],
			foreignColumns: [company.id],
			name: "fkedmmabpmsf25ut5ak07i1rban"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.roleId],
			foreignColumns: [role.id],
			name: "fkrlvsrdrcmmbtbgeqr8y4j69p4"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.appStatsId],
			foreignColumns: [userAppStats.id],
			name: "fk_own_user_app_stats"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.shiftConfigurationId],
			foreignColumns: [shiftConfiguration.id],
			name: "fk_own_user_shift_config"
		}).onDelete("set null"),
	unique("uk_hw660abbm8lkw2m1ty1hhlkd7").on(table.email),
	unique("own_user_app_stats_id_key").on(table.appStatsId),
]);

export const workflowCondition = pgTable("workflow_condition", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('workflow_condition_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	createdTimeEnd: integer("created_time_end"),
	createdTimeStart: integer("created_time_start"),
	priority: smallint(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companyId: bigint("company_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	assetId: bigint("asset_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	locationId: bigint("location_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	teamId: bigint("team_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	userId: bigint("user_id", { mode: "number" }),
	label: varchar({ length: 255 }),
	numberValue: integer("number_value"),
	partCondition: smallint("part_condition"),
	purchaseOrderCondition: smallint("purchase_order_condition"),
	purchaseOrderStatus: smallint("purchase_order_status"),
	requestCondition: smallint("request_condition"),
	taskCondition: smallint("task_condition"),
	value: varchar({ length: 255 }),
	workOrderCondition: smallint("work_order_condition"),
	workOrderStatus: smallint("work_order_status"),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	partId: bigint("part_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	purchaseOrderCategoryId: bigint("purchase_order_category_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	vendorId: bigint("vendor_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	workOrderCategoryId: bigint("work_order_category_id", { mode: "number" }),
	endDate: timestamp("end_date", { mode: 'date' }),
	startDate: timestamp("start_date", { mode: 'date' }),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_workflow_condition_company_id").using("btree", table.companyId.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.teamId],
			foreignColumns: [team.id],
			name: "fk7mrdl03tbxy73louegqmtff5y"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.partId],
			foreignColumns: [part.id],
			name: "fkbn902y2gyu5mrf43spdiw8duo"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.vendorId],
			foreignColumns: [vendor.id],
			name: "fkexm8hsr4hficvbx66p66asyhs"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.assetId],
			foreignColumns: [asset.id],
			name: "fkhsrmx7f4fbfh4g1jdo5vray90"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.locationId],
			foreignColumns: [location.id],
			name: "fkoueqwngifye55uqf2pj5u0257"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.purchaseOrderCategoryId],
			foreignColumns: [purchaseOrderCategory.id],
			name: "fkr0f6t6jua29he3jhq40ty7wkc"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [ownUser.id],
			name: "fks9hh8bjsvrt9f5od4uyyw0j6c"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.workOrderCategoryId],
			foreignColumns: [workOrderCategory.id],
			name: "fktqo77yorjst58d6j6rovs4yi7"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.companyId],
			foreignColumns: [company.id],
			name: "fkjus3y7kh66dyo0ryefx02iqx3"
		}).onDelete("cascade"),
]);

export const workflowAction = pgTable("workflow_action", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('workflow_action_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	priority: smallint(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companyId: bigint("company_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	assetId: bigint("asset_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	checklistId: bigint("checklist_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	locationId: bigint("location_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	teamId: bigint("team_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	userId: bigint("user_id", { mode: "number" }),
	assetStatus: smallint("asset_status"),
	partAction: smallint("part_action"),
	purchaseOrderAction: smallint("purchase_order_action"),
	requestAction: smallint("request_action"),
	taskAction: smallint("task_action"),
	workOrderAction: smallint("work_order_action"),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	purchaseOrderCategoryId: bigint("purchase_order_category_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	vendorId: bigint("vendor_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	workOrderCategoryId: bigint("work_order_category_id", { mode: "number" }),
	numberValue: integer("number_value"),
	value: varchar({ length: 255 }),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_workflow_action_company_id").using("btree", table.companyId.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.locationId],
			foreignColumns: [location.id],
			name: "fk6nkenbmcv4vyxw23kwm4ftgaq"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.checklistId],
			foreignColumns: [checklist.id],
			name: "fkbvldf2gcw2fnr9flgnfr76i7i"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.purchaseOrderCategoryId],
			foreignColumns: [purchaseOrderCategory.id],
			name: "fkk62qy20rgsjmy2l8jvehrew58"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.workOrderCategoryId],
			foreignColumns: [workOrderCategory.id],
			name: "fklujtc6kod27c7hqhtuvfx5nx6"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.vendorId],
			foreignColumns: [vendor.id],
			name: "fkonpcm48v2k8p83xkj6gf5wwip"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.teamId],
			foreignColumns: [team.id],
			name: "fksc5wshd9hdy2gdfrgnh73r9n2"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.assetId],
			foreignColumns: [asset.id],
			name: "fkufu41twy3j9sfswo2tm7nkue"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.companyId],
			foreignColumns: [company.id],
			name: "fkd1dqs6sf06v5i8jp26pax02dc"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [ownUser.id],
			name: "fks2ytj9hm7fm8w9uekixsq2vip"
		}).onDelete("set null"),
]);

export const workflow = pgTable("workflow", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('workflow_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	mainCondition: smallint("main_condition").notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companyId: bigint("company_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	actionId: bigint("action_id", { mode: "number" }).notNull(),
	title: varchar({ length: 255 }).notNull(),
	enabled: boolean().notNull(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_workflow_company_id").using("btree", table.companyId.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.companyId],
			foreignColumns: [company.id],
			name: "fk2yopr6sxpui8gj22yt1qlot2g"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.actionId],
			foreignColumns: [workflowAction.id],
			name: "fk5bqe81hkk7jfmavn55a8yvca7"
		}).onDelete("cascade"),
]);

export const fieldConfiguration = pgTable("field_configuration", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('field_configuration_seq')`),
	fieldName: varchar("field_name", { length: 255 }).notNull(),
	fieldType: smallint("field_type"),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	workOrderConfigurationId: bigint("work_order_configuration_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	workOrderRequestConfigurationId: bigint("work_order_request_configuration_id", { mode: "number" }),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.workOrderConfigurationId],
			foreignColumns: [workOrderConfiguration.id],
			name: "fknm0jfo2of1li65idn1qvbbm00"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.workOrderRequestConfigurationId],
			foreignColumns: [workOrderRequestConfiguration.id],
			name: "fkqrsw1egn2l8w4ve311io2fa5e"
		}).onDelete("set null"),
]);

export const generalPreferences = pgTable("general_preferences", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('general_preferences_seq')`),
	askFeedBackOnwoclosed: boolean("ask_feed_back_onwoclosed").notNull(),
	autoAssignRequests: boolean("auto_assign_requests").notNull(),
	autoAssignWorkOrders: boolean("auto_assign_work_orders").notNull(),
	businessType: smallint("business_type"),
	dateFormat: smallint("date_format"),
	disableClosedWorkOrdersNotif: boolean("disable_closed_work_orders_notif").notNull(),
	laborCostInTotalCost: boolean("labor_cost_in_total_cost").notNull(),
	language: smallint(),
	timeZone: varchar("time_zone", { length: 255 }).notNull(),
	woUpdateForRequesters: boolean("wo_update_for_requesters").notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companySettingsId: bigint("company_settings_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	currencyId: bigint("currency_id", { mode: "number" }),
	simplifiedWorkOrder: boolean("simplified_work_order").default(false).notNull(),
	daysBeforePrevMaintNotification: integer("days_before_prev_maint_notification").default(1).notNull(),
	csvSeparator: varchar("csv_separator", { length: 1 }).default(','),
	autoGenerateAssetBarcode: boolean("auto_generate_asset_barcode"),
	color: varchar(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.currencyId],
			foreignColumns: [currency.id],
			name: "fkskbryn4bunuqp0op70ogiu4ow"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.companySettingsId],
			foreignColumns: [companySettings.id],
			name: "fk9of1ivg6k1wtws25cck4x7t50"
		}).onDelete("cascade"),
]);

export const labor = pgTable("labor", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('labor_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	duration: bigint({ mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	hourlyRate: bigint("hourly_rate", { mode: "number" }).notNull(),
	includeToTotalTime: boolean("include_to_total_time").notNull(),
	logged: boolean().notNull(),
	startedAt: timestamp("started_at", { mode: 'date' }),
	status: smallint(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companyId: bigint("company_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	assignedToId: bigint("assigned_to_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	timeCategoryId: bigint("time_category_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	workOrderId: bigint("work_order_id", { mode: "number" }).notNull(),
	isDemo: boolean("is_demo").notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	version: bigint({ mode: "number" }).default(0).notNull(),
	timerRunId: uuid("timer_run_id"),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_labor_company_id").using("btree", table.companyId.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.workOrderId],
			foreignColumns: [workOrder.id],
			name: "fk88ovjan75lbo5xk7k7omt0xb6"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.timeCategoryId],
			foreignColumns: [timeCategory.id],
			name: "fk4p8pded3s0v3w690dfbv829im"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.companyId],
			foreignColumns: [company.id],
			name: "fkfqjl9rhhuh45t4tyuo7i5qys9"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.assignedToId],
			foreignColumns: [ownUser.id],
			name: "fkr5slomxbec1ob9k9npjcdad05"
		}).onDelete("set null"),
]);

export const requestPortal = pgTable("request_portal", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedByDefaultAsIdentity({ name: "request_portal_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: "9223372036854775807", cache: 1 }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companyId: bigint("company_id", { mode: "number" }).notNull(),
	title: varchar({ length: 255 }).notNull(),
	welcomeMessage: text("welcome_message"),
	uuid: varchar({ length: 255 }).notNull(),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.companyId],
			foreignColumns: [company.id],
			name: "fk_request_portal_company"
		}),
]);

export const requestPortalField = pgTable("request_portal_field", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedByDefaultAsIdentity({ name: "request_portal_field_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: "9223372036854775807", cache: 1 }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companyId: bigint("company_id", { mode: "number" }).notNull(),
	type: varchar({ length: 50 }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	locationId: bigint("location_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	assetId: bigint("asset_id", { mode: "number" }),
	required: boolean().default(false).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	requestPortalId: bigint("request_portal_id", { mode: "number" }).notNull(),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.assetId],
			foreignColumns: [asset.id],
			name: "fk_request_portal_field_asset"
		}),
	foreignKey({
			columns: [table.locationId],
			foreignColumns: [location.id],
			name: "fk_request_portal_field_location"
		}),
	foreignKey({
			columns: [table.requestPortalId],
			foreignColumns: [requestPortal.id],
			name: "fk_request_portal_field_request_portal"
		}),
	foreignKey({
			columns: [table.companyId],
			foreignColumns: [company.id],
			name: "fk_request_portal_field_company"
		}),
]);

export const comment = pgTable("comment", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedByDefaultAsIdentity({ name: "comment_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: "9223372036854775807", cache: 1 }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	workOrderId: bigint("work_order_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	// Null once the author's account is deleted: the comment stays.
	userId: bigint("user_id", { mode: "number" }),
	content: text().notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companyId: bigint("company_id", { mode: "number" }).notNull(),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	sourceOperationId: uuid("source_operation_id"),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.workOrderId],
			foreignColumns: [workOrder.id],
			name: "fk_comment_work_order"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [ownUser.id],
			name: "fk_comment_user"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.companyId],
			foreignColumns: [company.id],
			name: "fk_comment_company"
		}).onDelete("cascade"),
	unique("comment_source_operation_unique").on(table.userId, table.companyId, table.sourceOperationId),
]);

export const webhookEndpointAssetStatuses = pgTable("webhook_endpoint_asset_statuses", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	webhookEndpointId: bigint("webhook_endpoint_id", { mode: "number" }).notNull(),
	assetStatuses: varchar("asset_statuses", { length: 255 }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.webhookEndpointId],
			foreignColumns: [webhookEndpoint.id],
			name: "fk_we_asset_status_endpoint"
		}).onDelete("cascade"),
]);

export const webhookEndpointWorkOrderStatuses = pgTable("webhook_endpoint_work_order_statuses", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	webhookEndpointId: bigint("webhook_endpoint_id", { mode: "number" }).notNull(),
	workOrderStatuses: varchar("work_order_statuses", { length: 255 }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.webhookEndpointId],
			foreignColumns: [webhookEndpoint.id],
			name: "fk_we_wo_status_endpoint"
		}).onDelete("cascade"),
]);

export const webhookEndpointWorkOrderCategories = pgTable("webhook_endpoint_work_order_categories", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	webhookEndpointId: bigint("webhook_endpoint_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	workOrderCategoriesId: bigint("work_order_categories_id", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.webhookEndpointId],
			foreignColumns: [webhookEndpoint.id],
			name: "fk_wo_category_endpoint"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.workOrderCategoriesId],
			foreignColumns: [workOrderCategory.id],
			name: "fk_wo_category_ref"
		}).onDelete("cascade"),
]);

export const webhookEndpointWoFields = pgTable("webhook_endpoint_wo_fields", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	webhookEndpointId: bigint("webhook_endpoint_id", { mode: "number" }).notNull(),
	woFields: varchar("wo_fields", { length: 255 }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.webhookEndpointId],
			foreignColumns: [webhookEndpoint.id],
			name: "fk_we_wo_field_endpoint"
		}).onDelete("cascade"),
]);

export const webhookEndpointPartFields = pgTable("webhook_endpoint_part_fields", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	webhookEndpointId: bigint("webhook_endpoint_id", { mode: "number" }).notNull(),
	partFields: varchar("part_fields", { length: 255 }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.webhookEndpointId],
			foreignColumns: [webhookEndpoint.id],
			name: "fk_we_part_field_endpoint"
		}).onDelete("cascade"),
]);

export const webhookEndpoint = pgTable("webhook_endpoint", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedByDefaultAsIdentity({ name: "webhook_endpoint_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: "9223372036854775807", cache: 1 }),
	url: varchar({ length: 255 }).notNull(),
	secret: varchar({ length: 255 }).notNull(),
	enabled: boolean().default(true).notNull(),
	serialize: boolean().default(false),
	event: varchar({ length: 255 }).notNull(),
	lastTriggeredAt: timestamp("last_triggered_at", { mode: 'date' }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companyId: bigint("company_id", { mode: "number" }).notNull(),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	approved: boolean(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.companyId],
			foreignColumns: [company.id],
			name: "fk_webhook_endpoint_company"
		}).onDelete("cascade"),
]);

export const customField = pgTable("custom_field", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedByDefaultAsIdentity({ name: "company_custom_field_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: "9223372036854775807", cache: 1 }),
	label: varchar({ length: 255 }).notNull(),
	fieldType: varchar("field_type", { length: 50 }).notNull(),
	entityType: varchar("entity_type", { length: 50 }).notNull(),
	required: boolean().default(false).notNull(),
	copyOnRepeat: boolean("copy_on_repeat").default(false).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companySettingsId: bigint("company_settings_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	createdAt: timestamp("created_at", { mode: 'date' }).$defaultFn(() => new Date()).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { mode: 'date' }).$defaultFn(() => new Date()).$onUpdate(() => new Date()).defaultNow().notNull(),
	fieldOrder: integer("field_order").default(0).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_company_custom_field_entity_type").using("btree", table.entityType.asc().nullsLast().op("text_ops")),
	index("idx_company_custom_field_settings").using("btree", table.companySettingsId.asc().nullsLast().op("int8_ops")),
	index("idx_company_custom_field_type").using("btree", table.fieldType.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.companySettingsId],
			foreignColumns: [companySettings.id],
			name: "fk_company_custom_field_settings"
		}).onDelete("cascade"),
]);

export const companyCustomFieldOptions = pgTable("company_custom_field_options", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	fieldId: bigint("field_id", { mode: "number" }).notNull(),
	optionValue: varchar("option_value", { length: 255 }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_field_options_field_id").using("btree", table.fieldId.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.fieldId],
			foreignColumns: [customField.id],
			name: "fk_field_options_field"
		}).onDelete("cascade"),
]);

export const shiftConfiguration = pgTable("shift_configuration", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedByDefaultAsIdentity({ name: "shift_configuration_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: "9223372036854775807", cache: 1 }),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	enabled: boolean().notNull(),
});

export const customFieldValue = pgTable("custom_field_value", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedByDefaultAsIdentity({ name: "custom_field_value_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: "9223372036854775807", cache: 1 }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	customFieldId: bigint("custom_field_id", { mode: "number" }).notNull(),
	value: text(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	workOrderId: bigint("work_order_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	assetId: bigint("asset_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	locationId: bigint("location_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	customerId: bigint("customer_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	vendorId: bigint("vendor_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	partId: bigint("part_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	meterId: bigint("meter_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	createdAt: timestamp("created_at", { mode: 'date' }).$defaultFn(() => new Date()).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { mode: 'date' }).$defaultFn(() => new Date()).$onUpdate(() => new Date()).defaultNow().notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	preventiveMaintenanceId: bigint("preventive_maintenance_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	requestId: bigint("request_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	workOrderMeterTriggerId: bigint("work_order_meter_trigger_id", { mode: "number" }),
}, (table): PgTableExtraConfigValue[] => [
	index("idx_custom_field_value_asset").using("btree", table.assetId.asc().nullsLast().op("int8_ops")),
	index("idx_custom_field_value_customer").using("btree", table.customerId.asc().nullsLast().op("int8_ops")),
	index("idx_custom_field_value_location").using("btree", table.locationId.asc().nullsLast().op("int8_ops")),
	index("idx_custom_field_value_meter").using("btree", table.meterId.asc().nullsLast().op("int8_ops")),
	index("idx_custom_field_value_part").using("btree", table.partId.asc().nullsLast().op("int8_ops")),
	index("idx_custom_field_value_preventive_maintenance").using("btree", table.preventiveMaintenanceId.asc().nullsLast().op("int8_ops")),
	index("idx_custom_field_value_request").using("btree", table.requestId.asc().nullsLast().op("int8_ops")),
	index("idx_custom_field_value_vendor").using("btree", table.vendorId.asc().nullsLast().op("int8_ops")),
	index("idx_custom_field_value_work_order").using("btree", table.workOrderId.asc().nullsLast().op("int8_ops")),
	index("idx_custom_field_value_work_order_meter_trigger").using("btree", table.workOrderMeterTriggerId.asc().nullsLast().op("int8_ops")),
	foreignKey({
			columns: [table.meterId],
			foreignColumns: [meter.id],
			name: "fk_custom_field_value_meter"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.partId],
			foreignColumns: [part.id],
			name: "fk_custom_field_value_part"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.assetId],
			foreignColumns: [asset.id],
			name: "fk_custom_field_value_asset"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.customerId],
			foreignColumns: [customer.id],
			name: "fk_custom_field_value_customer"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.customFieldId],
			foreignColumns: [customField.id],
			name: "fk_custom_field_value_field"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.workOrderId],
			foreignColumns: [workOrder.id],
			name: "fk_custom_field_value_work_order"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.vendorId],
			foreignColumns: [vendor.id],
			name: "fk_custom_field_value_vendor"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.locationId],
			foreignColumns: [location.id],
			name: "fk_custom_field_value_location"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.preventiveMaintenanceId],
			foreignColumns: [preventiveMaintenance.id],
			name: "fk_custom_field_value_preventive_maintenance"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.requestId],
			foreignColumns: [request.id],
			name: "fk_custom_field_value_request"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.workOrderMeterTriggerId],
			foreignColumns: [workOrderMeterTrigger.id],
			name: "fk_custom_field_value_work_order_meter_trigger"
		}).onDelete("cascade"),
]);

export const keygenRequestTracker = pgTable("keygen_request_tracker", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedByDefaultAsIdentity({ name: "keygen_request_tracker_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: "9223372036854775807", cache: 1 }),
	requestDate: date("request_date").notNull(),
	requestCount: integer("request_count").notNull(),
}, (table): PgTableExtraConfigValue[] => [
	unique("keygen_request_tracker_request_date_key").on(table.requestDate),
]);

export const shiftConfigurationDays = pgTable("shift_configuration_days", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	shiftConfigurationId: bigint("shift_configuration_id", { mode: "number" }).notNull(),
	dayOfWeek: varchar("day_of_week", { length: 20 }).notNull(),
	availabilityMinutes: integer("availability_minutes").notNull(),
	enabled: boolean().notNull(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.shiftConfigurationId],
			foreignColumns: [shiftConfiguration.id],
			name: "fk_shift_config_days_config"
		}).onDelete("cascade"),
]);

export const shiftConfigurationExceptions = pgTable("shift_configuration_exceptions", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	shiftConfigurationId: bigint("shift_configuration_id", { mode: "number" }).notNull(),
	exceptionDate: date("exception_date").notNull(),
	availabilityMinutes: integer("availability_minutes").notNull(),
	enabled: boolean().notNull(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.shiftConfigurationId],
			foreignColumns: [shiftConfiguration.id],
			name: "fk_shift_config_exceptions_config"
		}).onDelete("cascade"),
]);

export const userAppStats = pgTable("user_app_stats", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().notNull().default(sql`nextval('user_app_stats_seq')`),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	completedWorkOrders: integer("completed_work_orders").default(0).notNull(),
	appSessions: integer("app_sessions").default(0).notNull(),
	lastReviewPromptAt: timestamp("last_review_prompt_at", { mode: 'date' }),
	reviewPromptShownCount: integer("review_prompt_shown_count").default(0).notNull(),
	reviewClickCount: integer("review_click_count").default(0).notNull(),
	hasRatedApp: boolean("has_rated_app").default(false).notNull(),
	feedback: text(),
});

export const refreshToken = pgTable("refresh_token", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedByDefaultAsIdentity({ name: "refresh_token_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: "9223372036854775807", cache: 1 }),
	tokenHash: varchar("token_hash", { length: 255 }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	userId: bigint("user_id", { mode: "number" }).notNull(),
	expiresAt: timestamp("expires_at", { mode: 'date' }),
	createdAt: timestamp("created_at", { mode: 'date' }).$defaultFn(() => new Date()),
	revoked: boolean(),
	replacedByTokenHash: varchar("replaced_by_token_hash", { length: 255 }),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.userId],
			foreignColumns: [ownUser.id],
			name: "fk_refresh_token_user"
		}).onDelete("cascade"),
	unique("refresh_token_token_hash_key").on(table.tokenHash),
]);

export const apiKey = pgTable("api_key", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).primaryKey().generatedByDefaultAsIdentity({ name: "api_key_id_seq", startWith: 1, increment: 1, minValue: 1, maxValue: "9223372036854775807", cache: 1 }),
	label: varchar({ length: 255 }).notNull(),
	code: varchar({ length: 500 }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	userId: bigint("user_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companyId: bigint("company_id", { mode: "number" }).notNull(),
	lastUsed: timestamp("last_used", { mode: 'date' }),
	createdAt: timestamp("created_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()),
	updatedAt: timestamp("updated_at", { mode: 'date' }).notNull().$defaultFn(() => new Date()).$onUpdate(() => new Date()),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	createdBy: bigint("created_by", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	updatedBy: bigint("updated_by", { mode: "number" }),
	expiresAt: timestamp("expires_at", { mode: 'date' }),
	revokedAt: timestamp("revoked_at", { mode: 'date' }),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.userId],
			foreignColumns: [ownUser.id],
			name: "fk_api_key_user"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.companyId],
			foreignColumns: [company.id],
			name: "fk_api_key_company"
		}).onDelete("cascade"),
]);

export const commentFiles = pgTable("comment_files", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	commentId: bigint("comment_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	filesId: bigint("files_id", { mode: "number" }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.commentId],
			foreignColumns: [comment.id],
			name: "fk_comment_file_comment"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.filesId],
			foreignColumns: [file.id],
			name: "fk_comment_file_file"
		}).onDelete("cascade"),
	primaryKey({ columns: [table.commentId, table.filesId], name: "pk_comment_file"}),
]);

export const mobileOfflineDevice = pgTable("mobile_offline_device", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companyId: bigint("company_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	userId: bigint("user_id", { mode: "number" }).notNull(),
	deviceId: uuid("device_id").notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	revision: bigint({ mode: "number" }).default(0).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	primaryKey({ columns: [table.companyId, table.userId, table.deviceId], name: "mobile_offline_device_pkey"}),
]);

export const mobileOfflinePreparation = pgTable("mobile_offline_preparation", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companyId: bigint("company_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	userId: bigint("user_id", { mode: "number" }).notNull(),
	deviceId: uuid("device_id").notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	workOrderId: bigint("work_order_id", { mode: "number" }).notNull(),
	preparedAt: timestamp("prepared_at", { withTimezone: true, mode: 'date' }).notNull(),
}, (table): PgTableExtraConfigValue[] => [
	primaryKey({ columns: [table.companyId, table.userId, table.deviceId, table.workOrderId], name: "mobile_offline_preparation_pkey"}),
]);

export const mobileOfflineReceipt = pgTable("mobile_offline_receipt", {
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	companyId: bigint("company_id", { mode: "number" }).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	userId: bigint("user_id", { mode: "number" }).notNull(),
	operationId: uuid("operation_id").notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	workOrderId: bigint("work_order_id", { mode: "number" }),
	payloadHash: varchar("payload_hash", { length: 64 }).notNull(),
	receivedAt: timestamp("received_at", { withTimezone: true, mode: 'date' }).notNull(),
	resultJson: text("result_json"),
}, (table): PgTableExtraConfigValue[] => [
	primaryKey({ columns: [table.companyId, table.userId, table.operationId], name: "mobile_offline_receipt_pkey"}),
]);

export const workOrderAud = pgTable("work_order_aud", {
	rev: integer().generatedByDefaultAsIdentity({ name: "work_order_AUD_rev_seq", startWith: 1, increment: 1, minValue: 1, maxValue: 2147483647 }),
	revtype: integer(),
	dueDate: timestamp("due_date", { mode: 'date' }),
	priority: smallint(),
	estimatedDuration: doublePrecision("estimated_duration"),
	description: text(),
	title: varchar({ length: 255 }),
	requiredSignature: boolean("required_signature"),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	imageId: bigint("image_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	categoryId: bigint("category_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	locationId: bigint("location_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	teamId: bigint("team_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	primaryUserId: bigint("primary_user_id", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	completedById: bigint("completed_by_id", { mode: "number" }),
	completedOn: timestamp("completed_on", { mode: 'date' }),
	status: smallint(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	signatureId: bigint("signature_id", { mode: "number" }),
	archived: boolean(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	parentRequestId: bigint("parent_request_id", { mode: "number" }),
	feedback: text(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	parentPreventiveMaintenanceId: bigint("parent_preventive_maintenance_id", { mode: "number" }),
	dueDateMod: boolean("due_date_mod"),
	priorityMod: boolean("priority_mod"),
	estimatedDurationMod: boolean("estimated_duration_mod"),
	descriptionMod: boolean("description_mod"),
	titleMod: boolean("title_mod"),
	requiredSignatureMod: boolean("required_signature_mod"),
	imageMod: boolean("image_mod"),
	categoryMod: boolean("category_mod"),
	locationMod: boolean("location_mod"),
	teamMod: boolean("team_mod"),
	primaryUserMod: boolean("primary_user_mod"),
	completedByMod: boolean("completed_by_mod"),
	completedOnMod: boolean("completed_on_mod"),
	statusMod: boolean("status_mod"),
	signatureMod: boolean("signature_mod"),
	archivedMod: boolean("archived_mod"),
	parentRequestMod: boolean("parent_request_mod"),
	feedbackMod: boolean("feedback_mod"),
	parentPreventiveMaintenanceMod: boolean("parent_preventive_maintenance_mod"),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	assetId: bigint("asset_id", { mode: "number" }),
	assetMod: boolean("asset_mod"),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	id: bigint({ mode: "number" }).notNull(),
	estimatedStartDate: timestamp("estimated_start_date", { mode: 'date' }),
	estimatedStartDateMod: boolean("estimated_start_date_mod"),
	customId: varchar("custom_id", { length: 255 }),
	customIdMod: boolean("custom_id_mod").default(false),
	signature: text(),
	isDemo: boolean("is_demo"),
	isDemoMod: boolean("is_demo_mod"),
}, (table): PgTableExtraConfigValue[] => [
	foreignKey({
			columns: [table.imageId],
			foreignColumns: [file.id],
			name: "FK_work_order_AUD_image_id"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.categoryId],
			foreignColumns: [workOrderCategory.id],
			name: "FK_work_order_AUD_category_id"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.locationId],
			foreignColumns: [location.id],
			name: "FK_work_order_AUD_location_id"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.teamId],
			foreignColumns: [team.id],
			name: "FK_work_order_AUD_team_id"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.primaryUserId],
			foreignColumns: [ownUser.id],
			name: "FK_work_order_AUD_primaryUser_id"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.completedById],
			foreignColumns: [ownUser.id],
			name: "FK_work_order_AUD_completedBy_id"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.signatureId],
			foreignColumns: [file.id],
			name: "FK_work_order_AUD_signature_id"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.parentRequestId],
			foreignColumns: [request.id],
			name: "FK_work_order_AUD_parentRequest_id"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.parentPreventiveMaintenanceId],
			foreignColumns: [preventiveMaintenance.id],
			name: "FK_work_order_AUD_parentPreventiveMaintenance_id"
		}).onDelete("set null"),
	primaryKey({ columns: [table.rev, table.id], name: "PK_work_order_aud"}),
]);

/** How far each recurring schedule has fired, so an occurrence is never created twice. */
export const scheduleState = pgTable("schedule_state", {
	scheduleId: bigint("schedule_id", { mode: "number" }).primaryKey().notNull().references(() => schedule.id, { onDelete: "cascade" }),
	firedUpTo: timestamp("fired_up_to", { mode: "date" }),
	notifiedUpTo: timestamp("notified_up_to", { mode: "date" }),
});
