import { relations } from "drizzle-orm/relations";
import { multiParts, tMultiPartsPartAssociations, part, team, tTeamUserAssociations, ownUser, tPartCustomerAssociations, customer, tAssetTeamAssociations, asset, tAssetFileAssociations, file, partQuantity, purchaseOrder, workOrder, company, tLocationCustomerAssociations, location, tLocationUserAssociations, task, tPartUserAssociations, tPartVendorAssociations, vendor, meter, tMeterUserAssociations, tLocationVendorAssociations, tPartTeamAssociations, verificationToken, checklist, checklistTaskBases, taskBase, tWorkOrderFileAssociations, tLocationFileAssociations, request, tRequestFileAssociations, tAssetCustomerAssociations, tAssetUserAssociations, tLocationTeamAssociations, tAssetPartAssociations, tPartFileAssociations, tAssetVendorAssociations, pushNotificationToken, workflow, workflowSecondaryConditions, workflowCondition, companySettings, workOrderRequestConfiguration, generalPreferences, workOrderConfiguration, uiConfiguration, subscription, assetCategory, assetDowntime, additionalCost, costCategory, floorPlan, deprecation, currency, partPreventiveMaintenances, preventiveMaintenance, purchaseOrderCategory, notification, requestCustomers, preventiveMaintenanceFiles, preventiveMaintenanceAssignedTo, schedule, workOrderCategory, ownUserWorkOrders, ownUserPreventiveMaintenances, requestFiles, preventiveMaintenanceCustomers, meterCategory, relation, reading, requestPortal, partCategory, role, userInvitation, workOrderAssignedTo, taskOption, roleCreatePermissions, timeCategory, subscriptionPlan, roleEditOtherPermissions, roleViewPermissions, roleDeleteOtherPermissions, subscriptionPlanFeatures, workOrderMeterTrigger, workOrderMeterTriggerCustomers, workOrderMeterTriggerAssignedTo, workOrderMeterTriggerFiles, roleViewOtherPermissions, workOrderCustomers, workOrderFiles, requestAssignedTo, workOrderHistory, superAccountRelation, subscriptionChangeRequest, customSequence, partTransaction, scheduleDaysOfWeek, userSettings, userAppStats, shiftConfiguration, workflowAction, fieldConfiguration, labor, requestPortalField, comment, webhookEndpoint, webhookEndpointAssetStatuses, webhookEndpointWorkOrderStatuses, webhookEndpointWorkOrderCategories, webhookEndpointWoFields, webhookEndpointPartFields, customField, companyCustomFieldOptions, customFieldValue, shiftConfigurationDays, shiftConfigurationExceptions, refreshToken, apiKey, commentFiles, workOrderAud } from "./schema";

export const tMultiPartsPartAssociationsRelations = relations(tMultiPartsPartAssociations, ({one}) => ({
	multiPart: one(multiParts, {
		fields: [tMultiPartsPartAssociations.idMultiParts],
		references: [multiParts.id]
	}),
	part: one(part, {
		fields: [tMultiPartsPartAssociations.idPart],
		references: [part.id]
	}),
}));

export const multiPartsRelations = relations(multiParts, ({one, many}) => ({
	tMultiPartsPartAssociations: many(tMultiPartsPartAssociations),
	company: one(company, {
		fields: [multiParts.companyId],
		references: [company.id]
	}),
}));

export const partRelations = relations(part, ({one, many}) => ({
	tMultiPartsPartAssociations: many(tMultiPartsPartAssociations),
	tPartCustomerAssociations: many(tPartCustomerAssociations),
	partQuantities: many(partQuantity),
	tPartUserAssociations: many(tPartUserAssociations),
	tPartVendorAssociations: many(tPartVendorAssociations),
	tPartTeamAssociations: many(tPartTeamAssociations),
	tAssetPartAssociations: many(tAssetPartAssociations),
	tPartFileAssociations: many(tPartFileAssociations),
	partPreventiveMaintenances: many(partPreventiveMaintenances),
	file: one(file, {
		fields: [part.imageId],
		references: [file.id]
	}),
	partCategory: one(partCategory, {
		fields: [part.categoryId],
		references: [partCategory.id]
	}),
	company: one(company, {
		fields: [part.companyId],
		references: [company.id]
	}),
	partTransactions: many(partTransaction),
	workflowConditions: many(workflowCondition),
	customFieldValues: many(customFieldValue),
}));

export const tTeamUserAssociationsRelations = relations(tTeamUserAssociations, ({one}) => ({
	team: one(team, {
		fields: [tTeamUserAssociations.idTeam],
		references: [team.id]
	}),
	ownUser: one(ownUser, {
		fields: [tTeamUserAssociations.idUser],
		references: [ownUser.id]
	}),
}));

export const teamRelations = relations(team, ({one, many}) => ({
	tTeamUserAssociations: many(tTeamUserAssociations),
	tAssetTeamAssociations: many(tAssetTeamAssociations),
	tPartTeamAssociations: many(tPartTeamAssociations),
	tLocationTeamAssociations: many(tLocationTeamAssociations),
	preventiveMaintenances: many(preventiveMaintenance),
	requests: many(request),
	workOrders: many(workOrder),
	workOrderMeterTriggers: many(workOrderMeterTrigger),
	company: one(company, {
		fields: [team.companyId],
		references: [company.id]
	}),
	workflowConditions: many(workflowCondition),
	workflowActions: many(workflowAction),
	workOrderAuds: many(workOrderAud),
}));

export const ownUserRelations = relations(ownUser, ({one, many}) => ({
	tTeamUserAssociations: many(tTeamUserAssociations),
	tLocationUserAssociations: many(tLocationUserAssociations),
	tPartUserAssociations: many(tPartUserAssociations),
	tMeterUserAssociations: many(tMeterUserAssociations),
	verificationTokens: many(verificationToken),
	tAssetUserAssociations: many(tAssetUserAssociations),
	pushNotificationTokens: many(pushNotificationToken),
	additionalCosts: many(additionalCost),
	notifications: many(notification),
	preventiveMaintenanceAssignedTos: many(preventiveMaintenanceAssignedTo),
	preventiveMaintenances: many(preventiveMaintenance),
	ownUserWorkOrders: many(ownUserWorkOrders),
	ownUserPreventiveMaintenances: many(ownUserPreventiveMaintenances),
	requests: many(request),
	workOrderAssignedTos: many(workOrderAssignedTo),
	workOrders_completedById: many(workOrder, {
		relationName: "workOrder_completedById_ownUser_id"
	}),
	workOrders_primaryUserId: many(workOrder, {
		relationName: "workOrder_primaryUserId_ownUser_id"
	}),
	taskBases: many(taskBase),
	workOrderMeterTriggers: many(workOrderMeterTrigger),
	workOrderMeterTriggerAssignedTos: many(workOrderMeterTriggerAssignedTo),
	requestAssignedTos: many(requestAssignedTo),
	workOrderHistories: many(workOrderHistory),
	superAccountRelations_superUserId: many(superAccountRelation, {
		relationName: "superAccountRelation_superUserId_ownUser_id"
	}),
	superAccountRelations_childUserId: many(superAccountRelation, {
		relationName: "superAccountRelation_childUserId_ownUser_id"
	}),
	assets: many(asset),
	file: one(file, {
		fields: [ownUser.imageId],
		references: [file.id]
	}),
	userSetting: one(userSettings, {
		fields: [ownUser.userSettingsId],
		references: [userSettings.id]
	}),
	location: one(location, {
		fields: [ownUser.locationId],
		references: [location.id]
	}),
	company: one(company, {
		fields: [ownUser.companyId],
		references: [company.id]
	}),
	role: one(role, {
		fields: [ownUser.roleId],
		references: [role.id]
	}),
	userAppStat: one(userAppStats, {
		fields: [ownUser.appStatsId],
		references: [userAppStats.id]
	}),
	shiftConfiguration: one(shiftConfiguration, {
		fields: [ownUser.shiftConfigurationId],
		references: [shiftConfiguration.id]
	}),
	workflowConditions: many(workflowCondition),
	workflowActions: many(workflowAction),
	labors: many(labor),
	comments: many(comment),
	refreshTokens: many(refreshToken),
	apiKeys: many(apiKey),
	workOrderAuds_primaryUserId: many(workOrderAud, {
		relationName: "workOrderAud_primaryUserId_ownUser_id"
	}),
	workOrderAuds_completedById: many(workOrderAud, {
		relationName: "workOrderAud_completedById_ownUser_id"
	}),
}));

export const tPartCustomerAssociationsRelations = relations(tPartCustomerAssociations, ({one}) => ({
	part: one(part, {
		fields: [tPartCustomerAssociations.idPart],
		references: [part.id]
	}),
	customer: one(customer, {
		fields: [tPartCustomerAssociations.idCustomer],
		references: [customer.id]
	}),
}));

export const customerRelations = relations(customer, ({one, many}) => ({
	tPartCustomerAssociations: many(tPartCustomerAssociations),
	tLocationCustomerAssociations: many(tLocationCustomerAssociations),
	tAssetCustomerAssociations: many(tAssetCustomerAssociations),
	currency: one(currency, {
		fields: [customer.billingCurrencyId],
		references: [currency.id]
	}),
	company: one(company, {
		fields: [customer.companyId],
		references: [company.id]
	}),
	requestCustomers: many(requestCustomers),
	preventiveMaintenanceCustomers: many(preventiveMaintenanceCustomers),
	workOrderMeterTriggerCustomers: many(workOrderMeterTriggerCustomers),
	workOrderCustomers: many(workOrderCustomers),
	customFieldValues: many(customFieldValue),
}));

export const tAssetTeamAssociationsRelations = relations(tAssetTeamAssociations, ({one}) => ({
	team: one(team, {
		fields: [tAssetTeamAssociations.idTeam],
		references: [team.id]
	}),
	asset: one(asset, {
		fields: [tAssetTeamAssociations.idAsset],
		references: [asset.id]
	}),
}));

export const assetRelations = relations(asset, ({one, many}) => ({
	tAssetTeamAssociations: many(tAssetTeamAssociations),
	tAssetFileAssociations: many(tAssetFileAssociations),
	tAssetCustomerAssociations: many(tAssetCustomerAssociations),
	tAssetUserAssociations: many(tAssetUserAssociations),
	tAssetPartAssociations: many(tAssetPartAssociations),
	tAssetVendorAssociations: many(tAssetVendorAssociations),
	assetDowntimes: many(assetDowntime),
	preventiveMaintenances: many(preventiveMaintenance),
	meters: many(meter),
	requests: many(request),
	workOrders: many(workOrder),
	taskBases: many(taskBase),
	workOrderMeterTriggers: many(workOrderMeterTrigger),
	asset: one(asset, {
		fields: [asset.parentAssetId],
		references: [asset.id],
		relationName: "asset_parentAssetId_asset_id"
	}),
	assets: many(asset, {
		relationName: "asset_parentAssetId_asset_id"
	}),
	deprecation: one(deprecation, {
		fields: [asset.deprecationId],
		references: [deprecation.id]
	}),
	file: one(file, {
		fields: [asset.imageId],
		references: [file.id]
	}),
	assetCategory: one(assetCategory, {
		fields: [asset.categoryId],
		references: [assetCategory.id]
	}),
	location: one(location, {
		fields: [asset.locationId],
		references: [location.id]
	}),
	company: one(company, {
		fields: [asset.companyId],
		references: [company.id]
	}),
	ownUser: one(ownUser, {
		fields: [asset.primaryUserId],
		references: [ownUser.id]
	}),
	workflowConditions: many(workflowCondition),
	workflowActions: many(workflowAction),
	requestPortalFields: many(requestPortalField),
	customFieldValues: many(customFieldValue),
}));

export const tAssetFileAssociationsRelations = relations(tAssetFileAssociations, ({one}) => ({
	asset: one(asset, {
		fields: [tAssetFileAssociations.idAsset],
		references: [asset.id]
	}),
	file: one(file, {
		fields: [tAssetFileAssociations.idFile],
		references: [file.id]
	}),
}));

export const fileRelations = relations(file, ({one, many}) => ({
	tAssetFileAssociations: many(tAssetFileAssociations),
	task: one(task, {
		fields: [file.taskId],
		references: [task.id]
	}),
	company: one(company, {
		fields: [file.companyId],
		references: [company.id],
		relationName: "file_companyId_company_id"
	}),
	tWorkOrderFileAssociations: many(tWorkOrderFileAssociations),
	tLocationFileAssociations: many(tLocationFileAssociations),
	tRequestFileAssociations: many(tRequestFileAssociations),
	tPartFileAssociations: many(tPartFileAssociations),
	companies: many(company, {
		relationName: "company_logoId_file_id"
	}),
	floorPlans: many(floorPlan),
	preventiveMaintenanceFiles: many(preventiveMaintenanceFiles),
	preventiveMaintenances: many(preventiveMaintenance),
	requestFiles: many(requestFiles),
	meters: many(meter),
	locations: many(location),
	requests_imageId: many(request, {
		relationName: "request_imageId_file_id"
	}),
	requests_audioDescriptionId: many(request, {
		relationName: "request_audioDescriptionId_file_id"
	}),
	parts: many(part),
	workOrders_imageId: many(workOrder, {
		relationName: "workOrder_imageId_file_id"
	}),
	workOrders_signatureId: many(workOrder, {
		relationName: "workOrder_signatureId_file_id"
	}),
	workOrderMeterTriggers: many(workOrderMeterTrigger),
	workOrderMeterTriggerFiles: many(workOrderMeterTriggerFiles),
	workOrderFiles: many(workOrderFiles),
	assets: many(asset),
	ownUsers: many(ownUser),
	commentFiles: many(commentFiles),
	workOrderAuds_imageId: many(workOrderAud, {
		relationName: "workOrderAud_imageId_file_id"
	}),
	workOrderAuds_signatureId: many(workOrderAud, {
		relationName: "workOrderAud_signatureId_file_id"
	}),
}));

export const partQuantityRelations = relations(partQuantity, ({one}) => ({
	part: one(part, {
		fields: [partQuantity.partId],
		references: [part.id]
	}),
	purchaseOrder: one(purchaseOrder, {
		fields: [partQuantity.purchaseOrderId],
		references: [purchaseOrder.id]
	}),
	workOrder: one(workOrder, {
		fields: [partQuantity.workOrderId],
		references: [workOrder.id]
	}),
	company: one(company, {
		fields: [partQuantity.companyId],
		references: [company.id]
	}),
}));

export const purchaseOrderRelations = relations(purchaseOrder, ({one, many}) => ({
	partQuantities: many(partQuantity),
	vendor: one(vendor, {
		fields: [purchaseOrder.vendorId],
		references: [vendor.id]
	}),
	purchaseOrderCategory: one(purchaseOrderCategory, {
		fields: [purchaseOrder.categoryId],
		references: [purchaseOrderCategory.id]
	}),
	company: one(company, {
		fields: [purchaseOrder.companyId],
		references: [company.id]
	}),
}));

export const workOrderRelations = relations(workOrder, ({one, many}) => ({
	partQuantities: many(partQuantity),
	tWorkOrderFileAssociations: many(tWorkOrderFileAssociations),
	additionalCosts: many(additionalCost),
	ownUserWorkOrders: many(ownUserWorkOrders),
	relations_childId: many(relation, {
		relationName: "relation_childId_workOrder_id"
	}),
	relations_parentId: many(relation, {
		relationName: "relation_parentId_workOrder_id"
	}),
	requests: many(request, {
		relationName: "request_workOrderId_workOrder_id"
	}),
	workOrderAssignedTos: many(workOrderAssignedTo),
	file_imageId: one(file, {
		fields: [workOrder.imageId],
		references: [file.id],
		relationName: "workOrder_imageId_file_id"
	}),
	workOrderCategory: one(workOrderCategory, {
		fields: [workOrder.categoryId],
		references: [workOrderCategory.id]
	}),
	preventiveMaintenance: one(preventiveMaintenance, {
		fields: [workOrder.parentPreventiveMaintenanceId],
		references: [preventiveMaintenance.id]
	}),
	team: one(team, {
		fields: [workOrder.teamId],
		references: [team.id]
	}),
	location: one(location, {
		fields: [workOrder.locationId],
		references: [location.id]
	}),
	request: one(request, {
		fields: [workOrder.parentRequestId],
		references: [request.id],
		relationName: "workOrder_parentRequestId_request_id"
	}),
	asset: one(asset, {
		fields: [workOrder.assetId],
		references: [asset.id]
	}),
	file_signatureId: one(file, {
		fields: [workOrder.signatureId],
		references: [file.id],
		relationName: "workOrder_signatureId_file_id"
	}),
	company: one(company, {
		fields: [workOrder.companyId],
		references: [company.id]
	}),
	ownUser_completedById: one(ownUser, {
		fields: [workOrder.completedById],
		references: [ownUser.id],
		relationName: "workOrder_completedById_ownUser_id"
	}),
	ownUser_primaryUserId: one(ownUser, {
		fields: [workOrder.primaryUserId],
		references: [ownUser.id],
		relationName: "workOrder_primaryUserId_ownUser_id"
	}),
	tasks: many(task),
	workOrderCustomers: many(workOrderCustomers),
	workOrderFiles: many(workOrderFiles),
	workOrderHistories: many(workOrderHistory),
	partTransactions: many(partTransaction),
	labors: many(labor),
	comments: many(comment),
	customFieldValues: many(customFieldValue),
}));

export const companyRelations = relations(company, ({one, many}) => ({
	partQuantities: many(partQuantity),
	files: many(file, {
		relationName: "file_companyId_company_id"
	}),
	companySettings: many(companySettings, {
		relationName: "companySettings_companyId_company_id"
	}),
	file: one(file, {
		fields: [company.logoId],
		references: [file.id],
		relationName: "company_logoId_file_id"
	}),
	subscription: one(subscription, {
		fields: [company.subscriptionId],
		references: [subscription.id]
	}),
	companySetting: one(companySettings, {
		fields: [company.companySettingsId],
		references: [companySettings.id],
		relationName: "company_companySettingsId_companySettings_id"
	}),
	assetDowntimes: many(assetDowntime),
	deprecations: many(deprecation),
	customers: many(customer),
	purchaseOrders: many(purchaseOrder),
	multiParts: many(multiParts),
	preventiveMaintenances: many(preventiveMaintenance),
	meters: many(meter),
	relations: many(relation),
	locations: many(location),
	requests: many(request),
	parts: many(part),
	workOrders: many(workOrder),
	vendors: many(vendor),
	taskBases: many(taskBase),
	taskOptions: many(taskOption),
	tasks: many(task),
	workOrderMeterTriggers: many(workOrderMeterTrigger),
	teams: many(team),
	assets: many(asset),
	subscriptionChangeRequests: many(subscriptionChangeRequest),
	customSequences: many(customSequence),
	partTransactions: many(partTransaction),
	ownUsers: many(ownUser),
	workflowConditions: many(workflowCondition),
	workflowActions: many(workflowAction),
	workflows: many(workflow),
	labors: many(labor),
	requestPortals: many(requestPortal),
	requestPortalFields: many(requestPortalField),
	comments: many(comment),
	webhookEndpoints: many(webhookEndpoint),
	apiKeys: many(apiKey),
}));

export const tLocationCustomerAssociationsRelations = relations(tLocationCustomerAssociations, ({one}) => ({
	customer: one(customer, {
		fields: [tLocationCustomerAssociations.idCustomer],
		references: [customer.id]
	}),
	location: one(location, {
		fields: [tLocationCustomerAssociations.idLocation],
		references: [location.id]
	}),
}));

export const locationRelations = relations(location, ({one, many}) => ({
	tLocationCustomerAssociations: many(tLocationCustomerAssociations),
	tLocationUserAssociations: many(tLocationUserAssociations),
	tLocationVendorAssociations: many(tLocationVendorAssociations),
	tLocationFileAssociations: many(tLocationFileAssociations),
	tLocationTeamAssociations: many(tLocationTeamAssociations),
	floorPlans: many(floorPlan),
	preventiveMaintenances: many(preventiveMaintenance),
	meters: many(meter),
	location: one(location, {
		fields: [location.parentLocationId],
		references: [location.id],
		relationName: "location_parentLocationId_location_id"
	}),
	locations: many(location, {
		relationName: "location_parentLocationId_location_id"
	}),
	file: one(file, {
		fields: [location.imageId],
		references: [file.id]
	}),
	company: one(company, {
		fields: [location.companyId],
		references: [company.id]
	}),
	requests: many(request),
	workOrders: many(workOrder),
	workOrderMeterTriggers: many(workOrderMeterTrigger),
	assets: many(asset),
	ownUsers: many(ownUser),
	workflowConditions: many(workflowCondition),
	workflowActions: many(workflowAction),
	requestPortalFields: many(requestPortalField),
	customFieldValues: many(customFieldValue),
	workOrderAuds: many(workOrderAud),
}));

export const tLocationUserAssociationsRelations = relations(tLocationUserAssociations, ({one}) => ({
	location: one(location, {
		fields: [tLocationUserAssociations.idLocation],
		references: [location.id]
	}),
	ownUser: one(ownUser, {
		fields: [tLocationUserAssociations.idUser],
		references: [ownUser.id]
	}),
}));

export const taskRelations = relations(task, ({one, many}) => ({
	files: many(file),
	workOrder: one(workOrder, {
		fields: [task.workOrderId],
		references: [workOrder.id]
	}),
	preventiveMaintenance: one(preventiveMaintenance, {
		fields: [task.preventiveMaintenanceId],
		references: [preventiveMaintenance.id]
	}),
	company: one(company, {
		fields: [task.companyId],
		references: [company.id]
	}),
	taskBase: one(taskBase, {
		fields: [task.taskBaseId],
		references: [taskBase.id]
	}),
}));

export const tPartUserAssociationsRelations = relations(tPartUserAssociations, ({one}) => ({
	part: one(part, {
		fields: [tPartUserAssociations.idPart],
		references: [part.id]
	}),
	ownUser: one(ownUser, {
		fields: [tPartUserAssociations.idUser],
		references: [ownUser.id]
	}),
}));

export const tPartVendorAssociationsRelations = relations(tPartVendorAssociations, ({one}) => ({
	part: one(part, {
		fields: [tPartVendorAssociations.idPart],
		references: [part.id]
	}),
	vendor: one(vendor, {
		fields: [tPartVendorAssociations.idVendor],
		references: [vendor.id]
	}),
}));

export const vendorRelations = relations(vendor, ({one, many}) => ({
	tPartVendorAssociations: many(tPartVendorAssociations),
	tLocationVendorAssociations: many(tLocationVendorAssociations),
	tAssetVendorAssociations: many(tAssetVendorAssociations),
	purchaseOrders: many(purchaseOrder),
	company: one(company, {
		fields: [vendor.companyId],
		references: [company.id]
	}),
	workflowConditions: many(workflowCondition),
	workflowActions: many(workflowAction),
	customFieldValues: many(customFieldValue),
}));

export const tMeterUserAssociationsRelations = relations(tMeterUserAssociations, ({one}) => ({
	meter: one(meter, {
		fields: [tMeterUserAssociations.idMeter],
		references: [meter.id]
	}),
	ownUser: one(ownUser, {
		fields: [tMeterUserAssociations.idUser],
		references: [ownUser.id]
	}),
}));

export const meterRelations = relations(meter, ({one, many}) => ({
	tMeterUserAssociations: many(tMeterUserAssociations),
	asset: one(asset, {
		fields: [meter.assetId],
		references: [asset.id]
	}),
	file: one(file, {
		fields: [meter.imageId],
		references: [file.id]
	}),
	location: one(location, {
		fields: [meter.locationId],
		references: [location.id]
	}),
	meterCategory: one(meterCategory, {
		fields: [meter.meterCategoryId],
		references: [meterCategory.id]
	}),
	company: one(company, {
		fields: [meter.companyId],
		references: [company.id]
	}),
	readings: many(reading),
	taskBases: many(taskBase),
	workOrderMeterTriggers: many(workOrderMeterTrigger),
	customFieldValues: many(customFieldValue),
}));

export const tLocationVendorAssociationsRelations = relations(tLocationVendorAssociations, ({one}) => ({
	vendor: one(vendor, {
		fields: [tLocationVendorAssociations.idVendor],
		references: [vendor.id]
	}),
	location: one(location, {
		fields: [tLocationVendorAssociations.idLocation],
		references: [location.id]
	}),
}));

export const tPartTeamAssociationsRelations = relations(tPartTeamAssociations, ({one}) => ({
	team: one(team, {
		fields: [tPartTeamAssociations.idTeam],
		references: [team.id]
	}),
	part: one(part, {
		fields: [tPartTeamAssociations.idPart],
		references: [part.id]
	}),
}));

export const verificationTokenRelations = relations(verificationToken, ({one}) => ({
	ownUser: one(ownUser, {
		fields: [verificationToken.userId],
		references: [ownUser.id]
	}),
}));

export const checklistTaskBasesRelations = relations(checklistTaskBases, ({one}) => ({
	checklist: one(checklist, {
		fields: [checklistTaskBases.checklistId],
		references: [checklist.id]
	}),
	taskBase: one(taskBase, {
		fields: [checklistTaskBases.taskBasesId],
		references: [taskBase.id]
	}),
}));

export const checklistRelations = relations(checklist, ({one, many}) => ({
	checklistTaskBases: many(checklistTaskBases),
	companySetting: one(companySettings, {
		fields: [checklist.companySettingsId],
		references: [companySettings.id]
	}),
	workflowActions: many(workflowAction),
}));

export const taskBaseRelations = relations(taskBase, ({one, many}) => ({
	checklistTaskBases: many(checklistTaskBases),
	asset: one(asset, {
		fields: [taskBase.assetId],
		references: [asset.id]
	}),
	meter: one(meter, {
		fields: [taskBase.meterId],
		references: [meter.id]
	}),
	company: one(company, {
		fields: [taskBase.companyId],
		references: [company.id]
	}),
	ownUser: one(ownUser, {
		fields: [taskBase.userId],
		references: [ownUser.id]
	}),
	taskOptions: many(taskOption),
	tasks: many(task),
}));

export const tWorkOrderFileAssociationsRelations = relations(tWorkOrderFileAssociations, ({one}) => ({
	file: one(file, {
		fields: [tWorkOrderFileAssociations.idFile],
		references: [file.id]
	}),
	workOrder: one(workOrder, {
		fields: [tWorkOrderFileAssociations.idWorkOrder],
		references: [workOrder.id]
	}),
}));

export const tLocationFileAssociationsRelations = relations(tLocationFileAssociations, ({one}) => ({
	file: one(file, {
		fields: [tLocationFileAssociations.idFile],
		references: [file.id]
	}),
	location: one(location, {
		fields: [tLocationFileAssociations.idLocation],
		references: [location.id]
	}),
}));

export const tRequestFileAssociationsRelations = relations(tRequestFileAssociations, ({one}) => ({
	request: one(request, {
		fields: [tRequestFileAssociations.idRequest],
		references: [request.id]
	}),
	file: one(file, {
		fields: [tRequestFileAssociations.idFile],
		references: [file.id]
	}),
}));

export const requestRelations = relations(request, ({one, many}) => ({
	tRequestFileAssociations: many(tRequestFileAssociations),
	requestCustomers: many(requestCustomers),
	requestFiles: many(requestFiles),
	file_imageId: one(file, {
		fields: [request.imageId],
		references: [file.id],
		relationName: "request_imageId_file_id"
	}),
	workOrderCategory: one(workOrderCategory, {
		fields: [request.categoryId],
		references: [workOrderCategory.id]
	}),
	location: one(location, {
		fields: [request.locationId],
		references: [location.id]
	}),
	asset: one(asset, {
		fields: [request.assetId],
		references: [asset.id]
	}),
	ownUser: one(ownUser, {
		fields: [request.primaryUserId],
		references: [ownUser.id]
	}),
	workOrder: one(workOrder, {
		fields: [request.workOrderId],
		references: [workOrder.id],
		relationName: "request_workOrderId_workOrder_id"
	}),
	team: one(team, {
		fields: [request.teamId],
		references: [team.id]
	}),
	file_audioDescriptionId: one(file, {
		fields: [request.audioDescriptionId],
		references: [file.id],
		relationName: "request_audioDescriptionId_file_id"
	}),
	company: one(company, {
		fields: [request.companyId],
		references: [company.id]
	}),
	requestPortal: one(requestPortal, {
		fields: [request.requestPortalId],
		references: [requestPortal.id]
	}),
	workOrders: many(workOrder, {
		relationName: "workOrder_parentRequestId_request_id"
	}),
	requestAssignedTos: many(requestAssignedTo),
	customFieldValues: many(customFieldValue),
	workOrderAuds: many(workOrderAud),
}));

export const tAssetCustomerAssociationsRelations = relations(tAssetCustomerAssociations, ({one}) => ({
	asset: one(asset, {
		fields: [tAssetCustomerAssociations.idAsset],
		references: [asset.id]
	}),
	customer: one(customer, {
		fields: [tAssetCustomerAssociations.idCustomer],
		references: [customer.id]
	}),
}));

export const tAssetUserAssociationsRelations = relations(tAssetUserAssociations, ({one}) => ({
	asset: one(asset, {
		fields: [tAssetUserAssociations.idAsset],
		references: [asset.id]
	}),
	ownUser: one(ownUser, {
		fields: [tAssetUserAssociations.idUser],
		references: [ownUser.id]
	}),
}));

export const tLocationTeamAssociationsRelations = relations(tLocationTeamAssociations, ({one}) => ({
	location: one(location, {
		fields: [tLocationTeamAssociations.idLocation],
		references: [location.id]
	}),
	team: one(team, {
		fields: [tLocationTeamAssociations.idTeam],
		references: [team.id]
	}),
}));

export const tAssetPartAssociationsRelations = relations(tAssetPartAssociations, ({one}) => ({
	asset: one(asset, {
		fields: [tAssetPartAssociations.idAsset],
		references: [asset.id]
	}),
	part: one(part, {
		fields: [tAssetPartAssociations.idPart],
		references: [part.id]
	}),
}));

export const tPartFileAssociationsRelations = relations(tPartFileAssociations, ({one}) => ({
	part: one(part, {
		fields: [tPartFileAssociations.idPart],
		references: [part.id]
	}),
	file: one(file, {
		fields: [tPartFileAssociations.idFile],
		references: [file.id]
	}),
}));

export const tAssetVendorAssociationsRelations = relations(tAssetVendorAssociations, ({one}) => ({
	asset: one(asset, {
		fields: [tAssetVendorAssociations.idAsset],
		references: [asset.id]
	}),
	vendor: one(vendor, {
		fields: [tAssetVendorAssociations.idVendor],
		references: [vendor.id]
	}),
}));

export const pushNotificationTokenRelations = relations(pushNotificationToken, ({one}) => ({
	ownUser: one(ownUser, {
		fields: [pushNotificationToken.userId],
		references: [ownUser.id]
	}),
}));

export const workflowSecondaryConditionsRelations = relations(workflowSecondaryConditions, ({one}) => ({
	workflow: one(workflow, {
		fields: [workflowSecondaryConditions.workflowId],
		references: [workflow.id]
	}),
	workflowCondition: one(workflowCondition, {
		fields: [workflowSecondaryConditions.secondaryConditionsId],
		references: [workflowCondition.id]
	}),
}));

export const workflowRelations = relations(workflow, ({one, many}) => ({
	workflowSecondaryConditions: many(workflowSecondaryConditions),
	company: one(company, {
		fields: [workflow.companyId],
		references: [company.id]
	}),
	workflowAction: one(workflowAction, {
		fields: [workflow.actionId],
		references: [workflowAction.id]
	}),
}));

export const workflowConditionRelations = relations(workflowCondition, ({one, many}) => ({
	workflowSecondaryConditions: many(workflowSecondaryConditions),
	team: one(team, {
		fields: [workflowCondition.teamId],
		references: [team.id]
	}),
	part: one(part, {
		fields: [workflowCondition.partId],
		references: [part.id]
	}),
	vendor: one(vendor, {
		fields: [workflowCondition.vendorId],
		references: [vendor.id]
	}),
	asset: one(asset, {
		fields: [workflowCondition.assetId],
		references: [asset.id]
	}),
	location: one(location, {
		fields: [workflowCondition.locationId],
		references: [location.id]
	}),
	purchaseOrderCategory: one(purchaseOrderCategory, {
		fields: [workflowCondition.purchaseOrderCategoryId],
		references: [purchaseOrderCategory.id]
	}),
	ownUser: one(ownUser, {
		fields: [workflowCondition.userId],
		references: [ownUser.id]
	}),
	workOrderCategory: one(workOrderCategory, {
		fields: [workflowCondition.workOrderCategoryId],
		references: [workOrderCategory.id]
	}),
	company: one(company, {
		fields: [workflowCondition.companyId],
		references: [company.id]
	}),
}));

export const companySettingsRelations = relations(companySettings, ({one, many}) => ({
	checklists: many(checklist),
	workOrderRequestConfiguration: one(workOrderRequestConfiguration, {
		fields: [companySettings.workOrderRequestConfigurationId],
		references: [workOrderRequestConfiguration.id],
		relationName: "companySettings_workOrderRequestConfigurationId_workOrderRequestConfiguration_id"
	}),
	generalPreference: one(generalPreferences, {
		fields: [companySettings.generalPreferencesId],
		references: [generalPreferences.id],
		relationName: "companySettings_generalPreferencesId_generalPreferences_id"
	}),
	workOrderConfiguration: one(workOrderConfiguration, {
		fields: [companySettings.workOrderConfigurationId],
		references: [workOrderConfiguration.id],
		relationName: "companySettings_workOrderConfigurationId_workOrderConfiguration_id"
	}),
	uiConfiguration: one(uiConfiguration, {
		fields: [companySettings.uiConfigurationId],
		references: [uiConfiguration.id],
		relationName: "companySettings_uiConfigurationId_uiConfiguration_id"
	}),
	company: one(company, {
		fields: [companySettings.companyId],
		references: [company.id],
		relationName: "companySettings_companyId_company_id"
	}),
	companies: many(company, {
		relationName: "company_companySettingsId_companySettings_id"
	}),
	assetCategories: many(assetCategory),
	costCategories: many(costCategory),
	workOrderCategories: many(workOrderCategory),
	timeCategories: many(timeCategory),
	roles: many(role),
	workOrderConfigurations: many(workOrderConfiguration, {
		relationName: "workOrderConfiguration_companySettingsId_companySettings_id"
	}),
	workOrderRequestConfigurations: many(workOrderRequestConfiguration, {
		relationName: "workOrderRequestConfiguration_companySettingsId_companySettings_id"
	}),
	purchaseOrderCategories: many(purchaseOrderCategory),
	uiConfigurations: many(uiConfiguration, {
		relationName: "uiConfiguration_companySettingsId_companySettings_id"
	}),
	partCategories: many(partCategory),
	meterCategories: many(meterCategory),
	generalPreferences: many(generalPreferences, {
		relationName: "generalPreferences_companySettingsId_companySettings_id"
	}),
	customFields: many(customField),
}));

export const workOrderRequestConfigurationRelations = relations(workOrderRequestConfiguration, ({one, many}) => ({
	companySettings: many(companySettings, {
		relationName: "companySettings_workOrderRequestConfigurationId_workOrderRequestConfiguration_id"
	}),
	companySetting: one(companySettings, {
		fields: [workOrderRequestConfiguration.companySettingsId],
		references: [companySettings.id],
		relationName: "workOrderRequestConfiguration_companySettingsId_companySettings_id"
	}),
	fieldConfigurations: many(fieldConfiguration),
}));

export const generalPreferencesRelations = relations(generalPreferences, ({one, many}) => ({
	companySettings: many(companySettings, {
		relationName: "companySettings_generalPreferencesId_generalPreferences_id"
	}),
	currency: one(currency, {
		fields: [generalPreferences.currencyId],
		references: [currency.id]
	}),
	companySetting: one(companySettings, {
		fields: [generalPreferences.companySettingsId],
		references: [companySettings.id],
		relationName: "generalPreferences_companySettingsId_companySettings_id"
	}),
}));

export const workOrderConfigurationRelations = relations(workOrderConfiguration, ({one, many}) => ({
	companySettings: many(companySettings, {
		relationName: "companySettings_workOrderConfigurationId_workOrderConfiguration_id"
	}),
	companySetting: one(companySettings, {
		fields: [workOrderConfiguration.companySettingsId],
		references: [companySettings.id],
		relationName: "workOrderConfiguration_companySettingsId_companySettings_id"
	}),
	fieldConfigurations: many(fieldConfiguration),
}));

export const uiConfigurationRelations = relations(uiConfiguration, ({one, many}) => ({
	companySettings: many(companySettings, {
		relationName: "companySettings_uiConfigurationId_uiConfiguration_id"
	}),
	companySetting: one(companySettings, {
		fields: [uiConfiguration.companySettingsId],
		references: [companySettings.id],
		relationName: "uiConfiguration_companySettingsId_companySettings_id"
	}),
}));

export const subscriptionRelations = relations(subscription, ({one, many}) => ({
	companies: many(company),
	subscriptionPlan: one(subscriptionPlan, {
		fields: [subscription.subscriptionPlanId],
		references: [subscriptionPlan.id]
	}),
}));

export const assetCategoryRelations = relations(assetCategory, ({one, many}) => ({
	companySetting: one(companySettings, {
		fields: [assetCategory.companySettingsId],
		references: [companySettings.id]
	}),
	assets: many(asset),
}));

export const assetDowntimeRelations = relations(assetDowntime, ({one}) => ({
	asset: one(asset, {
		fields: [assetDowntime.assetId],
		references: [asset.id]
	}),
	company: one(company, {
		fields: [assetDowntime.companyId],
		references: [company.id]
	}),
}));

export const additionalCostRelations = relations(additionalCost, ({one}) => ({
	workOrder: one(workOrder, {
		fields: [additionalCost.workOrderId],
		references: [workOrder.id]
	}),
	costCategory: one(costCategory, {
		fields: [additionalCost.categoryId],
		references: [costCategory.id]
	}),
	ownUser: one(ownUser, {
		fields: [additionalCost.assignedToId],
		references: [ownUser.id]
	}),
}));

export const costCategoryRelations = relations(costCategory, ({one, many}) => ({
	additionalCosts: many(additionalCost),
	companySetting: one(companySettings, {
		fields: [costCategory.companySettingsId],
		references: [companySettings.id]
	}),
}));

export const floorPlanRelations = relations(floorPlan, ({one}) => ({
	location: one(location, {
		fields: [floorPlan.locationId],
		references: [location.id]
	}),
	file: one(file, {
		fields: [floorPlan.imageId],
		references: [file.id]
	}),
}));

export const deprecationRelations = relations(deprecation, ({one, many}) => ({
	company: one(company, {
		fields: [deprecation.companyId],
		references: [company.id]
	}),
	assets: many(asset),
}));

export const currencyRelations = relations(currency, ({many}) => ({
	customers: many(customer),
	generalPreferences: many(generalPreferences),
}));

export const partPreventiveMaintenancesRelations = relations(partPreventiveMaintenances, ({one}) => ({
	part: one(part, {
		fields: [partPreventiveMaintenances.partId],
		references: [part.id]
	}),
	preventiveMaintenance: one(preventiveMaintenance, {
		fields: [partPreventiveMaintenances.preventiveMaintenancesId],
		references: [preventiveMaintenance.id]
	}),
}));

export const preventiveMaintenanceRelations = relations(preventiveMaintenance, ({one, many}) => ({
	partPreventiveMaintenances: many(partPreventiveMaintenances),
	preventiveMaintenanceFiles: many(preventiveMaintenanceFiles),
	preventiveMaintenanceAssignedTos: many(preventiveMaintenanceAssignedTo),
	asset: one(asset, {
		fields: [preventiveMaintenance.assetId],
		references: [asset.id]
	}),
	schedule: one(schedule, {
		fields: [preventiveMaintenance.scheduleId],
		references: [schedule.id],
		relationName: "preventiveMaintenance_scheduleId_schedule_id"
	}),
	location: one(location, {
		fields: [preventiveMaintenance.locationId],
		references: [location.id]
	}),
	file: one(file, {
		fields: [preventiveMaintenance.imageId],
		references: [file.id]
	}),
	team: one(team, {
		fields: [preventiveMaintenance.teamId],
		references: [team.id]
	}),
	workOrderCategory: one(workOrderCategory, {
		fields: [preventiveMaintenance.categoryId],
		references: [workOrderCategory.id]
	}),
	ownUser: one(ownUser, {
		fields: [preventiveMaintenance.primaryUserId],
		references: [ownUser.id]
	}),
	company: one(company, {
		fields: [preventiveMaintenance.companyId],
		references: [company.id]
	}),
	ownUserPreventiveMaintenances: many(ownUserPreventiveMaintenances),
	preventiveMaintenanceCustomers: many(preventiveMaintenanceCustomers),
	workOrders: many(workOrder),
	tasks: many(task),
	schedules: many(schedule, {
		relationName: "schedule_preventiveMaintenanceId_preventiveMaintenance_id"
	}),
	customFieldValues: many(customFieldValue),
	workOrderAuds: many(workOrderAud),
}));

export const purchaseOrderCategoryRelations = relations(purchaseOrderCategory, ({one, many}) => ({
	purchaseOrders: many(purchaseOrder),
	companySetting: one(companySettings, {
		fields: [purchaseOrderCategory.companySettingsId],
		references: [companySettings.id]
	}),
	workflowConditions: many(workflowCondition),
	workflowActions: many(workflowAction),
}));

export const notificationRelations = relations(notification, ({one}) => ({
	ownUser: one(ownUser, {
		fields: [notification.userId],
		references: [ownUser.id]
	}),
}));

export const requestCustomersRelations = relations(requestCustomers, ({one}) => ({
	request: one(request, {
		fields: [requestCustomers.requestId],
		references: [request.id]
	}),
	customer: one(customer, {
		fields: [requestCustomers.customersId],
		references: [customer.id]
	}),
}));

export const preventiveMaintenanceFilesRelations = relations(preventiveMaintenanceFiles, ({one}) => ({
	preventiveMaintenance: one(preventiveMaintenance, {
		fields: [preventiveMaintenanceFiles.preventiveMaintenanceId],
		references: [preventiveMaintenance.id]
	}),
	file: one(file, {
		fields: [preventiveMaintenanceFiles.filesId],
		references: [file.id]
	}),
}));

export const preventiveMaintenanceAssignedToRelations = relations(preventiveMaintenanceAssignedTo, ({one}) => ({
	preventiveMaintenance: one(preventiveMaintenance, {
		fields: [preventiveMaintenanceAssignedTo.preventiveMaintenanceId],
		references: [preventiveMaintenance.id]
	}),
	ownUser: one(ownUser, {
		fields: [preventiveMaintenanceAssignedTo.assignedToId],
		references: [ownUser.id]
	}),
}));

export const scheduleRelations = relations(schedule, ({one, many}) => ({
	preventiveMaintenances: many(preventiveMaintenance, {
		relationName: "preventiveMaintenance_scheduleId_schedule_id"
	}),
	preventiveMaintenance: one(preventiveMaintenance, {
		fields: [schedule.preventiveMaintenanceId],
		references: [preventiveMaintenance.id],
		relationName: "schedule_preventiveMaintenanceId_preventiveMaintenance_id"
	}),
	scheduleDaysOfWeeks: many(scheduleDaysOfWeek),
}));

export const workOrderCategoryRelations = relations(workOrderCategory, ({one, many}) => ({
	preventiveMaintenances: many(preventiveMaintenance),
	requests: many(request),
	companySetting: one(companySettings, {
		fields: [workOrderCategory.companySettingsId],
		references: [companySettings.id]
	}),
	workOrders: many(workOrder),
	workOrderMeterTriggers: many(workOrderMeterTrigger),
	workflowConditions: many(workflowCondition),
	workflowActions: many(workflowAction),
	webhookEndpointWorkOrderCategories: many(webhookEndpointWorkOrderCategories),
	workOrderAuds: many(workOrderAud),
}));

export const ownUserWorkOrdersRelations = relations(ownUserWorkOrders, ({one}) => ({
	ownUser: one(ownUser, {
		fields: [ownUserWorkOrders.ownUserId],
		references: [ownUser.id]
	}),
	workOrder: one(workOrder, {
		fields: [ownUserWorkOrders.workOrdersId],
		references: [workOrder.id]
	}),
}));

export const ownUserPreventiveMaintenancesRelations = relations(ownUserPreventiveMaintenances, ({one}) => ({
	ownUser: one(ownUser, {
		fields: [ownUserPreventiveMaintenances.ownUserId],
		references: [ownUser.id]
	}),
	preventiveMaintenance: one(preventiveMaintenance, {
		fields: [ownUserPreventiveMaintenances.preventiveMaintenancesId],
		references: [preventiveMaintenance.id]
	}),
}));

export const requestFilesRelations = relations(requestFiles, ({one}) => ({
	request: one(request, {
		fields: [requestFiles.requestId],
		references: [request.id]
	}),
	file: one(file, {
		fields: [requestFiles.filesId],
		references: [file.id]
	}),
}));

export const preventiveMaintenanceCustomersRelations = relations(preventiveMaintenanceCustomers, ({one}) => ({
	preventiveMaintenance: one(preventiveMaintenance, {
		fields: [preventiveMaintenanceCustomers.preventiveMaintenanceId],
		references: [preventiveMaintenance.id]
	}),
	customer: one(customer, {
		fields: [preventiveMaintenanceCustomers.customersId],
		references: [customer.id]
	}),
}));

export const meterCategoryRelations = relations(meterCategory, ({one, many}) => ({
	meters: many(meter),
	companySetting: one(companySettings, {
		fields: [meterCategory.companySettingsId],
		references: [companySettings.id]
	}),
}));

export const relationRelations = relations(relation, ({one}) => ({
	company: one(company, {
		fields: [relation.companyId],
		references: [company.id]
	}),
	workOrder_childId: one(workOrder, {
		fields: [relation.childId],
		references: [workOrder.id],
		relationName: "relation_childId_workOrder_id"
	}),
	workOrder_parentId: one(workOrder, {
		fields: [relation.parentId],
		references: [workOrder.id],
		relationName: "relation_parentId_workOrder_id"
	}),
}));

export const readingRelations = relations(reading, ({one}) => ({
	meter: one(meter, {
		fields: [reading.meterId],
		references: [meter.id]
	}),
}));

export const requestPortalRelations = relations(requestPortal, ({one, many}) => ({
	requests: many(request),
	company: one(company, {
		fields: [requestPortal.companyId],
		references: [company.id]
	}),
	requestPortalFields: many(requestPortalField),
}));

export const partCategoryRelations = relations(partCategory, ({one, many}) => ({
	parts: many(part),
	companySetting: one(companySettings, {
		fields: [partCategory.companySettingsId],
		references: [companySettings.id]
	}),
}));

export const userInvitationRelations = relations(userInvitation, ({one}) => ({
	role: one(role, {
		fields: [userInvitation.roleId],
		references: [role.id]
	}),
}));

export const roleRelations = relations(role, ({one, many}) => ({
	userInvitations: many(userInvitation),
	roleCreatePermissions: many(roleCreatePermissions),
	companySetting: one(companySettings, {
		fields: [role.companySettingsId],
		references: [companySettings.id]
	}),
	roleEditOtherPermissions: many(roleEditOtherPermissions),
	roleViewPermissions: many(roleViewPermissions),
	roleDeleteOtherPermissions: many(roleDeleteOtherPermissions),
	roleViewOtherPermissions: many(roleViewOtherPermissions),
	ownUsers: many(ownUser),
}));

export const workOrderAssignedToRelations = relations(workOrderAssignedTo, ({one}) => ({
	workOrder: one(workOrder, {
		fields: [workOrderAssignedTo.workOrderId],
		references: [workOrder.id]
	}),
	ownUser: one(ownUser, {
		fields: [workOrderAssignedTo.assignedToId],
		references: [ownUser.id]
	}),
}));

export const taskOptionRelations = relations(taskOption, ({one}) => ({
	taskBase: one(taskBase, {
		fields: [taskOption.taskBaseId],
		references: [taskBase.id]
	}),
	company: one(company, {
		fields: [taskOption.companyId],
		references: [company.id]
	}),
}));

export const roleCreatePermissionsRelations = relations(roleCreatePermissions, ({one}) => ({
	role: one(role, {
		fields: [roleCreatePermissions.roleId],
		references: [role.id]
	}),
}));

export const timeCategoryRelations = relations(timeCategory, ({one, many}) => ({
	companySetting: one(companySettings, {
		fields: [timeCategory.companySettingsId],
		references: [companySettings.id]
	}),
	labors: many(labor),
}));

export const subscriptionPlanRelations = relations(subscriptionPlan, ({many}) => ({
	subscriptions: many(subscription),
	subscriptionPlanFeatures: many(subscriptionPlanFeatures),
}));

export const roleEditOtherPermissionsRelations = relations(roleEditOtherPermissions, ({one}) => ({
	role: one(role, {
		fields: [roleEditOtherPermissions.roleId],
		references: [role.id]
	}),
}));

export const roleViewPermissionsRelations = relations(roleViewPermissions, ({one}) => ({
	role: one(role, {
		fields: [roleViewPermissions.roleId],
		references: [role.id]
	}),
}));

export const roleDeleteOtherPermissionsRelations = relations(roleDeleteOtherPermissions, ({one}) => ({
	role: one(role, {
		fields: [roleDeleteOtherPermissions.roleId],
		references: [role.id]
	}),
}));

export const subscriptionPlanFeaturesRelations = relations(subscriptionPlanFeatures, ({one}) => ({
	subscriptionPlan: one(subscriptionPlan, {
		fields: [subscriptionPlanFeatures.subscriptionPlanId],
		references: [subscriptionPlan.id]
	}),
}));

export const workOrderMeterTriggerCustomersRelations = relations(workOrderMeterTriggerCustomers, ({one}) => ({
	workOrderMeterTrigger: one(workOrderMeterTrigger, {
		fields: [workOrderMeterTriggerCustomers.workOrderMeterTriggerId],
		references: [workOrderMeterTrigger.id]
	}),
	customer: one(customer, {
		fields: [workOrderMeterTriggerCustomers.customersId],
		references: [customer.id]
	}),
}));

export const workOrderMeterTriggerRelations = relations(workOrderMeterTrigger, ({one, many}) => ({
	workOrderMeterTriggerCustomers: many(workOrderMeterTriggerCustomers),
	meter: one(meter, {
		fields: [workOrderMeterTrigger.meterId],
		references: [meter.id]
	}),
	team: one(team, {
		fields: [workOrderMeterTrigger.teamId],
		references: [team.id]
	}),
	file: one(file, {
		fields: [workOrderMeterTrigger.imageId],
		references: [file.id]
	}),
	asset: one(asset, {
		fields: [workOrderMeterTrigger.assetId],
		references: [asset.id]
	}),
	location: one(location, {
		fields: [workOrderMeterTrigger.locationId],
		references: [location.id]
	}),
	ownUser: one(ownUser, {
		fields: [workOrderMeterTrigger.primaryUserId],
		references: [ownUser.id]
	}),
	workOrderCategory: one(workOrderCategory, {
		fields: [workOrderMeterTrigger.categoryId],
		references: [workOrderCategory.id]
	}),
	company: one(company, {
		fields: [workOrderMeterTrigger.companyId],
		references: [company.id]
	}),
	workOrderMeterTriggerAssignedTos: many(workOrderMeterTriggerAssignedTo),
	workOrderMeterTriggerFiles: many(workOrderMeterTriggerFiles),
	customFieldValues: many(customFieldValue),
}));

export const workOrderMeterTriggerAssignedToRelations = relations(workOrderMeterTriggerAssignedTo, ({one}) => ({
	workOrderMeterTrigger: one(workOrderMeterTrigger, {
		fields: [workOrderMeterTriggerAssignedTo.workOrderMeterTriggerId],
		references: [workOrderMeterTrigger.id]
	}),
	ownUser: one(ownUser, {
		fields: [workOrderMeterTriggerAssignedTo.assignedToId],
		references: [ownUser.id]
	}),
}));

export const workOrderMeterTriggerFilesRelations = relations(workOrderMeterTriggerFiles, ({one}) => ({
	workOrderMeterTrigger: one(workOrderMeterTrigger, {
		fields: [workOrderMeterTriggerFiles.workOrderMeterTriggerId],
		references: [workOrderMeterTrigger.id]
	}),
	file: one(file, {
		fields: [workOrderMeterTriggerFiles.filesId],
		references: [file.id]
	}),
}));

export const roleViewOtherPermissionsRelations = relations(roleViewOtherPermissions, ({one}) => ({
	role: one(role, {
		fields: [roleViewOtherPermissions.roleId],
		references: [role.id]
	}),
}));

export const workOrderCustomersRelations = relations(workOrderCustomers, ({one}) => ({
	workOrder: one(workOrder, {
		fields: [workOrderCustomers.workOrderId],
		references: [workOrder.id]
	}),
	customer: one(customer, {
		fields: [workOrderCustomers.customersId],
		references: [customer.id]
	}),
}));

export const workOrderFilesRelations = relations(workOrderFiles, ({one}) => ({
	workOrder: one(workOrder, {
		fields: [workOrderFiles.workOrderId],
		references: [workOrder.id]
	}),
	file: one(file, {
		fields: [workOrderFiles.filesId],
		references: [file.id]
	}),
}));

export const requestAssignedToRelations = relations(requestAssignedTo, ({one}) => ({
	request: one(request, {
		fields: [requestAssignedTo.requestId],
		references: [request.id]
	}),
	ownUser: one(ownUser, {
		fields: [requestAssignedTo.assignedToId],
		references: [ownUser.id]
	}),
}));

export const workOrderHistoryRelations = relations(workOrderHistory, ({one}) => ({
	workOrder: one(workOrder, {
		fields: [workOrderHistory.workOrderId],
		references: [workOrder.id]
	}),
	ownUser: one(ownUser, {
		fields: [workOrderHistory.userId],
		references: [ownUser.id]
	}),
}));

export const superAccountRelationRelations = relations(superAccountRelation, ({one}) => ({
	ownUser_superUserId: one(ownUser, {
		fields: [superAccountRelation.superUserId],
		references: [ownUser.id],
		relationName: "superAccountRelation_superUserId_ownUser_id"
	}),
	ownUser_childUserId: one(ownUser, {
		fields: [superAccountRelation.childUserId],
		references: [ownUser.id],
		relationName: "superAccountRelation_childUserId_ownUser_id"
	}),
}));

export const subscriptionChangeRequestRelations = relations(subscriptionChangeRequest, ({one}) => ({
	company: one(company, {
		fields: [subscriptionChangeRequest.companyId],
		references: [company.id]
	}),
}));

export const customSequenceRelations = relations(customSequence, ({one}) => ({
	company: one(company, {
		fields: [customSequence.companyId],
		references: [company.id]
	}),
}));

export const partTransactionRelations = relations(partTransaction, ({one}) => ({
	part: one(part, {
		fields: [partTransaction.partId],
		references: [part.id]
	}),
	workOrder: one(workOrder, {
		fields: [partTransaction.workOrderId],
		references: [workOrder.id]
	}),
	company: one(company, {
		fields: [partTransaction.companyId],
		references: [company.id]
	}),
}));

export const scheduleDaysOfWeekRelations = relations(scheduleDaysOfWeek, ({one}) => ({
	schedule: one(schedule, {
		fields: [scheduleDaysOfWeek.scheduleId],
		references: [schedule.id]
	}),
}));

export const userSettingsRelations = relations(userSettings, ({many}) => ({
	ownUsers: many(ownUser),
}));

export const userAppStatsRelations = relations(userAppStats, ({many}) => ({
	ownUsers: many(ownUser),
}));

export const shiftConfigurationRelations = relations(shiftConfiguration, ({many}) => ({
	ownUsers: many(ownUser),
	shiftConfigurationDays: many(shiftConfigurationDays),
	shiftConfigurationExceptions: many(shiftConfigurationExceptions),
}));

export const workflowActionRelations = relations(workflowAction, ({one, many}) => ({
	location: one(location, {
		fields: [workflowAction.locationId],
		references: [location.id]
	}),
	checklist: one(checklist, {
		fields: [workflowAction.checklistId],
		references: [checklist.id]
	}),
	purchaseOrderCategory: one(purchaseOrderCategory, {
		fields: [workflowAction.purchaseOrderCategoryId],
		references: [purchaseOrderCategory.id]
	}),
	workOrderCategory: one(workOrderCategory, {
		fields: [workflowAction.workOrderCategoryId],
		references: [workOrderCategory.id]
	}),
	vendor: one(vendor, {
		fields: [workflowAction.vendorId],
		references: [vendor.id]
	}),
	team: one(team, {
		fields: [workflowAction.teamId],
		references: [team.id]
	}),
	asset: one(asset, {
		fields: [workflowAction.assetId],
		references: [asset.id]
	}),
	company: one(company, {
		fields: [workflowAction.companyId],
		references: [company.id]
	}),
	ownUser: one(ownUser, {
		fields: [workflowAction.userId],
		references: [ownUser.id]
	}),
	workflows: many(workflow),
}));

export const fieldConfigurationRelations = relations(fieldConfiguration, ({one}) => ({
	workOrderConfiguration: one(workOrderConfiguration, {
		fields: [fieldConfiguration.workOrderConfigurationId],
		references: [workOrderConfiguration.id]
	}),
	workOrderRequestConfiguration: one(workOrderRequestConfiguration, {
		fields: [fieldConfiguration.workOrderRequestConfigurationId],
		references: [workOrderRequestConfiguration.id]
	}),
}));

export const laborRelations = relations(labor, ({one}) => ({
	workOrder: one(workOrder, {
		fields: [labor.workOrderId],
		references: [workOrder.id]
	}),
	timeCategory: one(timeCategory, {
		fields: [labor.timeCategoryId],
		references: [timeCategory.id]
	}),
	company: one(company, {
		fields: [labor.companyId],
		references: [company.id]
	}),
	ownUser: one(ownUser, {
		fields: [labor.assignedToId],
		references: [ownUser.id]
	}),
}));

export const requestPortalFieldRelations = relations(requestPortalField, ({one}) => ({
	asset: one(asset, {
		fields: [requestPortalField.assetId],
		references: [asset.id]
	}),
	location: one(location, {
		fields: [requestPortalField.locationId],
		references: [location.id]
	}),
	requestPortal: one(requestPortal, {
		fields: [requestPortalField.requestPortalId],
		references: [requestPortal.id]
	}),
	company: one(company, {
		fields: [requestPortalField.companyId],
		references: [company.id]
	}),
}));

export const commentRelations = relations(comment, ({one, many}) => ({
	workOrder: one(workOrder, {
		fields: [comment.workOrderId],
		references: [workOrder.id]
	}),
	ownUser: one(ownUser, {
		fields: [comment.userId],
		references: [ownUser.id]
	}),
	company: one(company, {
		fields: [comment.companyId],
		references: [company.id]
	}),
	commentFiles: many(commentFiles),
}));

export const webhookEndpointAssetStatusesRelations = relations(webhookEndpointAssetStatuses, ({one}) => ({
	webhookEndpoint: one(webhookEndpoint, {
		fields: [webhookEndpointAssetStatuses.webhookEndpointId],
		references: [webhookEndpoint.id]
	}),
}));

export const webhookEndpointRelations = relations(webhookEndpoint, ({one, many}) => ({
	webhookEndpointAssetStatuses: many(webhookEndpointAssetStatuses),
	webhookEndpointWorkOrderStatuses: many(webhookEndpointWorkOrderStatuses),
	webhookEndpointWorkOrderCategories: many(webhookEndpointWorkOrderCategories),
	webhookEndpointWoFields: many(webhookEndpointWoFields),
	webhookEndpointPartFields: many(webhookEndpointPartFields),
	company: one(company, {
		fields: [webhookEndpoint.companyId],
		references: [company.id]
	}),
}));

export const webhookEndpointWorkOrderStatusesRelations = relations(webhookEndpointWorkOrderStatuses, ({one}) => ({
	webhookEndpoint: one(webhookEndpoint, {
		fields: [webhookEndpointWorkOrderStatuses.webhookEndpointId],
		references: [webhookEndpoint.id]
	}),
}));

export const webhookEndpointWorkOrderCategoriesRelations = relations(webhookEndpointWorkOrderCategories, ({one}) => ({
	webhookEndpoint: one(webhookEndpoint, {
		fields: [webhookEndpointWorkOrderCategories.webhookEndpointId],
		references: [webhookEndpoint.id]
	}),
	workOrderCategory: one(workOrderCategory, {
		fields: [webhookEndpointWorkOrderCategories.workOrderCategoriesId],
		references: [workOrderCategory.id]
	}),
}));

export const webhookEndpointWoFieldsRelations = relations(webhookEndpointWoFields, ({one}) => ({
	webhookEndpoint: one(webhookEndpoint, {
		fields: [webhookEndpointWoFields.webhookEndpointId],
		references: [webhookEndpoint.id]
	}),
}));

export const webhookEndpointPartFieldsRelations = relations(webhookEndpointPartFields, ({one}) => ({
	webhookEndpoint: one(webhookEndpoint, {
		fields: [webhookEndpointPartFields.webhookEndpointId],
		references: [webhookEndpoint.id]
	}),
}));

export const customFieldRelations = relations(customField, ({one, many}) => ({
	companySetting: one(companySettings, {
		fields: [customField.companySettingsId],
		references: [companySettings.id]
	}),
	companyCustomFieldOptions: many(companyCustomFieldOptions),
	customFieldValues: many(customFieldValue),
}));

export const companyCustomFieldOptionsRelations = relations(companyCustomFieldOptions, ({one}) => ({
	customField: one(customField, {
		fields: [companyCustomFieldOptions.fieldId],
		references: [customField.id]
	}),
}));

export const customFieldValueRelations = relations(customFieldValue, ({one}) => ({
	meter: one(meter, {
		fields: [customFieldValue.meterId],
		references: [meter.id]
	}),
	part: one(part, {
		fields: [customFieldValue.partId],
		references: [part.id]
	}),
	asset: one(asset, {
		fields: [customFieldValue.assetId],
		references: [asset.id]
	}),
	customer: one(customer, {
		fields: [customFieldValue.customerId],
		references: [customer.id]
	}),
	customField: one(customField, {
		fields: [customFieldValue.customFieldId],
		references: [customField.id]
	}),
	workOrder: one(workOrder, {
		fields: [customFieldValue.workOrderId],
		references: [workOrder.id]
	}),
	vendor: one(vendor, {
		fields: [customFieldValue.vendorId],
		references: [vendor.id]
	}),
	location: one(location, {
		fields: [customFieldValue.locationId],
		references: [location.id]
	}),
	preventiveMaintenance: one(preventiveMaintenance, {
		fields: [customFieldValue.preventiveMaintenanceId],
		references: [preventiveMaintenance.id]
	}),
	request: one(request, {
		fields: [customFieldValue.requestId],
		references: [request.id]
	}),
	workOrderMeterTrigger: one(workOrderMeterTrigger, {
		fields: [customFieldValue.workOrderMeterTriggerId],
		references: [workOrderMeterTrigger.id]
	}),
}));

export const shiftConfigurationDaysRelations = relations(shiftConfigurationDays, ({one}) => ({
	shiftConfiguration: one(shiftConfiguration, {
		fields: [shiftConfigurationDays.shiftConfigurationId],
		references: [shiftConfiguration.id]
	}),
}));

export const shiftConfigurationExceptionsRelations = relations(shiftConfigurationExceptions, ({one}) => ({
	shiftConfiguration: one(shiftConfiguration, {
		fields: [shiftConfigurationExceptions.shiftConfigurationId],
		references: [shiftConfiguration.id]
	}),
}));

export const refreshTokenRelations = relations(refreshToken, ({one}) => ({
	ownUser: one(ownUser, {
		fields: [refreshToken.userId],
		references: [ownUser.id]
	}),
}));

export const apiKeyRelations = relations(apiKey, ({one}) => ({
	ownUser: one(ownUser, {
		fields: [apiKey.userId],
		references: [ownUser.id]
	}),
	company: one(company, {
		fields: [apiKey.companyId],
		references: [company.id]
	}),
}));

export const commentFilesRelations = relations(commentFiles, ({one}) => ({
	comment: one(comment, {
		fields: [commentFiles.commentId],
		references: [comment.id]
	}),
	file: one(file, {
		fields: [commentFiles.filesId],
		references: [file.id]
	}),
}));

export const workOrderAudRelations = relations(workOrderAud, ({one}) => ({
	file_imageId: one(file, {
		fields: [workOrderAud.imageId],
		references: [file.id],
		relationName: "workOrderAud_imageId_file_id"
	}),
	workOrderCategory: one(workOrderCategory, {
		fields: [workOrderAud.categoryId],
		references: [workOrderCategory.id]
	}),
	location: one(location, {
		fields: [workOrderAud.locationId],
		references: [location.id]
	}),
	team: one(team, {
		fields: [workOrderAud.teamId],
		references: [team.id]
	}),
	ownUser_primaryUserId: one(ownUser, {
		fields: [workOrderAud.primaryUserId],
		references: [ownUser.id],
		relationName: "workOrderAud_primaryUserId_ownUser_id"
	}),
	ownUser_completedById: one(ownUser, {
		fields: [workOrderAud.completedById],
		references: [ownUser.id],
		relationName: "workOrderAud_completedById_ownUser_id"
	}),
	file_signatureId: one(file, {
		fields: [workOrderAud.signatureId],
		references: [file.id],
		relationName: "workOrderAud_signatureId_file_id"
	}),
	request: one(request, {
		fields: [workOrderAud.parentRequestId],
		references: [request.id]
	}),
	preventiveMaintenance: one(preventiveMaintenance, {
		fields: [workOrderAud.parentPreventiveMaintenanceId],
		references: [preventiveMaintenance.id]
	}),
}));