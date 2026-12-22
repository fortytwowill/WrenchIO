# Atlas API endpoints (generated from api/src/main/java/com/grash/controller)

The web app calls these through `/api/`.

## AdditionalCostController
- GET /additional-costs/{id} -> AdditionalCost
- GET /additional-costs/work-order/{id} -> Collection<AdditionalCost>
- POST /additional-costs body=AdditionalCost -> AdditionalCost
- PATCH /additional-costs/{id} body=AdditionalCostPatchDTO -> AdditionalCost
- DELETE /additional-costs/{id} -> ResponseEntity

## ApiKeyController
- POST /api-keys/search body=ApiKeyCriteria -> Page<ApiKeyShowDTO>
- POST /api-keys body=ApiKeyPostDTO -> ApiKeyShowDTO
- GET /api-keys/{id} -> ApiKeyShowDTO
- POST /api-keys/{id}/rotate -> ApiKeyShowDTO
- DELETE /api-keys/{id} -> ResponseEntity<SuccessResponse>

## AssetCategoryController
- GET /asset-categories -> Collection<AssetCategory>
- GET /asset-categories/{id} -> AssetCategory
- POST /asset-categories body=AssetCategory -> AssetCategory
- PATCH /asset-categories/{id} body=CategoryPatchDTO -> AssetCategory
- DELETE /asset-categories/{id} -> ResponseEntity<SuccessResponse>

## AssetController
- POST /assets/search body=SearchCriteria -> ResponseEntity<Page<AssetShowDTO>>
- GET /assets/nfc -> AssetMiniDTO
- GET /assets/barcode -> AssetMiniDTO
- GET /assets/{id} -> AssetShowDTO
- GET /assets/location/{id} -> Collection<AssetShowDTO>
- GET /assets/part/{id} -> Collection<AssetShowDTO>
- GET /assets/children/{id} -> List<AssetShowDTO>
- GET /assets/children/{id}/paginated -> Page<AssetShowDTO>
- POST /assets body=AssetPostDTO -> AssetShowDTO
- PATCH /assets/{id} body=AssetPatchDTO -> AssetShowDTO
- GET /assets/mini -> Collection<AssetMiniDTO>
- GET /assets/public/mini/{portalUUID} -> Collection<AssetMiniDTO>
- DELETE /assets/{id} -> ResponseEntity<SuccessResponse>

## AssetDowntimeController
- GET /asset-downtimes/{id} -> AssetDowntime
- POST /asset-downtimes body=AssetDowntime
- GET /asset-downtimes/asset/{id} -> Collection<AssetDowntime>
- PATCH /asset-downtimes/{id} body=AssetDowntimePatchDTO -> AssetDowntime
- DELETE /asset-downtimes/{id} -> ResponseEntity<SuccessResponse>

## AuthController
- POST /auth/signin body=UserLoginRequest -> ResponseEntity<AuthResponse>
- POST /auth/signin-ldap body=LdapLoginRequest -> ResponseEntity<AuthResponse>
- POST /auth/signup body=UserSignupRequest -> SignupSuccessResponse<UserResponseDTO>
- POST /auth/sendMail body=UserSignupRequest -> void
- GET /auth/activate-account -> void
- GET /auth/reset-pwd-confirm -> void
- DELETE /auth/{username} -> String
- GET /auth/{username} -> UserResponseDTO
- GET /auth/me -> UserResponseDTO
- POST /auth/refresh body=RefreshTokenRequest -> AuthResponse
- POST /auth/logout -> SuccessResponse
- POST /auth/logout-all -> SuccessResponse
- GET /auth/resetpwd -> SuccessResponse
- POST /auth/updatepwd body=UpdatePasswordRequest -> AuthResponse
- GET /auth/switch-account -> AuthResponse
- POST /auth/delete-account-request -> SuccessResponse
- GET /auth/delete-account-confirm -> void

## ChecklistController
- GET /checklists -> Collection<Checklist>
- GET /checklists/{id} -> Checklist
- POST /checklists body=ChecklistPostDTO
- PATCH /checklists/{id} body=ChecklistPatchDTO -> Checklist
- DELETE /checklists/{id} -> ResponseEntity<SuccessResponse>

## CommentController
- POST /comments/search/{workOrderId} -> List<CommentShowDTO>
- POST /comments body=CommentPostDTO -> CommentShowDTO
- GET /comments/{id} -> CommentShowDTO
- PATCH /comments/{id} body=CommentPatchDTO -> CommentShowDTO
- DELETE /comments/{id} -> ResponseEntity<SuccessResponse>
- GET /comments/count/{workOrderId} -> CommentCount

## CompanyController
- GET /companies/{id} -> CompanyShowDTO
- PATCH /companies/{id} body=CompanyPatchDTO -> CompanyShowDTO

## CompanySettingsController
- GET /company-settings/{id} -> CompanySettings

## CostCategoryController
- GET /cost-categories -> Collection<CostCategory>
- GET /cost-categories/{id} -> CostCategory
- POST /cost-categories body=CostCategory -> CostCategory
- PATCH /cost-categories/{id} body=CategoryPatchDTO -> CostCategory
- DELETE /cost-categories/{id} -> ResponseEntity<SuccessResponse>

## CurrencyController
- GET /currencies -> Collection<Currency>
- GET /currencies/{id} -> Currency
- POST /currencies body=Currency
- PATCH /currencies/{id} body=CurrencyPatchDTO -> Currency
- DELETE /currencies/{id} -> ResponseEntity<SuccessResponse>

## CustomFieldController
- GET /custom-fields -> List<CustomFieldShowDTO>
- GET /custom-fields/{id} -> CustomFieldShowDTO
- POST /custom-fields body=CustomFieldPostDTO -> CustomFieldShowDTO
- PATCH /custom-fields/{id} body=CustomFieldPatchDTO -> CustomFieldShowDTO
- DELETE /custom-fields/{id} -> ResponseEntity<SuccessResponse>
- PATCH /custom-fields/reorder body=List<Long> -> SuccessResponse

## CustomerController
- POST /customers/search body=SearchCriteria -> ResponseEntity<Page<CustomerShowDTO>>
- GET /customers/mini -> Collection<CustomerMiniDTO>
- GET /customers/{id} -> CustomerShowDTO
- POST /customers body=CustomerPostDTO
- PATCH /customers/{id} body=CustomerPatchDTO -> CustomerShowDTO
- DELETE /customers/{id} -> ResponseEntity<SuccessResponse>

## DemoController
- GET /demo/generate-account -> SuccessResponse
- DELETE /demo/demo-data -> SuccessResponse

## DeprecationController
- GET /deprecations/{id} -> Deprecation
- POST /deprecations body=Deprecation
- PATCH /deprecations/{id} body=DeprecationPatchDTO -> Deprecation
- DELETE /deprecations/{id} -> ResponseEntity

## ExportController
- GET /export/work-orders -> ResponseEntity<SuccessResponse>
- GET /export/assets -> ResponseEntity<SuccessResponse>
- GET /export/locations -> ResponseEntity<SuccessResponse>
- GET /export/parts -> ResponseEntity<SuccessResponse>
- GET /export/part-transactions -> ResponseEntity<SuccessResponse>
- GET /export/meters -> ResponseEntity<SuccessResponse>
- GET /export/preventive-maintenances -> ResponseEntity<SuccessResponse>
- GET /export/costs-times -> ResponseEntity<SuccessResponse>

## FieldConfigurationController
- PATCH /field-configurations/{id} body=FieldConfigurationPatchDTO -> FieldConfiguration

## FileController
- POST /files/upload -> List<FileShowDTO>
- POST /files/upload/request-portal/{uuid} -> ResponseEntity<List<FileShowDTO>>
- POST /files/search body=SearchCriteria -> ResponseEntity<Page<FileShowDTO>>
- GET /files/{id} -> FileShowDTO
- PATCH /files/{id} body=FilePatchDTO -> FileShowDTO
- DELETE /files/{id} -> ResponseEntity<SuccessResponse>

## FloorPlanController
- GET /floor-plans/{id} -> FloorPlanShowDTO
- GET /floor-plans/location/{id} -> Collection<FloorPlanShowDTO>
- POST /floor-plans body=FloorPlan
- PATCH /floor-plans/{id} body=FloorPlanPatchDTO -> FloorPlanShowDTO
- DELETE /floor-plans/{id} -> ResponseEntity

## GeneralPreferencesController
- GET /general-preferences -> Collection<GeneralPreferences>
- GET /general-preferences/{id} -> GeneralPreferences
- PATCH /general-preferences/{id} body=GeneralPreferencesPatchDTO -> GeneralPreferences

## HealthCheckController
- GET /health-check -> ResponseEntity<SuccessResponse>

## ImportController
- POST /import/work-orders body=List<WorkOrderImportDTO> -> SuccessResponse
- POST /import/assets body=List<AssetImportDTO> -> SuccessResponse
- POST /import/locations body=List<LocationImportDTO> -> SuccessResponse
- POST /import/meters body=List<MeterImportDTO> -> SuccessResponse
- POST /import/parts body=List<PartImportDTO> -> SuccessResponse
- POST /import/preventive-maintenances body=List<PreventiveMaintenanceImportDTO> -> SuccessResponse
- GET /import/download-template -> byte[]

## InstanceConfigController
- GET /instance-config -> InstanceConfig

## LaborController
- GET /labors/{id} -> Labor
- GET /labors/work-order/{id} -> Collection<Labor>
- POST /labors/work-order/{id} -> Labor
- POST /labors body=Labor
- PATCH /labors/{id} body=LaborPatchDTO -> Labor
- DELETE /labors/{id} -> ResponseEntity

## LicenseController
- GET /license/state -> LicensingState

## LocationController
- POST /locations/search body=SearchCriteria -> ResponseEntity<Page<LocationShowDTO>>
- GET /locations/children/{id} -> Collection<LocationShowDTO>
- GET /locations/children/{id}/paginated -> Page<LocationShowDTO>
- GET /locations/mini -> Collection<LocationMiniDTO>
- GET /locations/public/mini/{portalUUID} -> Collection<LocationMiniDTO>
- GET /locations/{id} -> LocationShowDTO
- POST /locations body=LocationPostDTO
- PATCH /locations/{id} body=LocationPatchDTO -> LocationShowDTO
- DELETE /locations/{id} -> ResponseEntity<SuccessResponse>

## MeterCategoryController
- GET /meter-categories -> Collection<MeterCategory>
- GET /meter-categories/{id} -> MeterCategory
- POST /meter-categories body=MeterCategory -> MeterCategory
- PATCH /meter-categories/{id} body=CategoryPatchDTO -> MeterCategory
- DELETE /meter-categories/{id} -> ResponseEntity<SuccessResponse>

## MeterController
- POST /meters/search body=SearchCriteria -> ResponseEntity<Page<MeterShowDTO>>
- GET /meters/mini -> Collection<MeterMiniDTO>
- GET /meters/{id} -> MeterShowDTO
- POST /meters body=MeterPostDTO
- PATCH /meters/{id} body=MeterPatchDTO -> MeterShowDTO
- GET /meters/asset/{id} -> Collection<MeterShowDTO>
- DELETE /meters/{id} -> ResponseEntity<SuccessResponse>

## MobileOfflineController
- GET /mobile-offline/eligibility -> MobileOfflineEligibility
- GET /mobile-offline/work-order-options -> com.grash.service.MobileOfflineAccessService.CreationOptions
- GET /mobile-offline/work-order-creations/{operationId} -> MobileOfflineSnapshot
- POST /mobile-offline/preparations/{id} body=MobileOfflinePreparationRequest -> MobileOfflineSnapshot
- DELETE /mobile-offline/preparations/{id} -> SuccessResponse
- POST /mobile-offline/files/{transferId} -> MobileOfflineResult
- GET /mobile-offline/preparations/{workOrderId}/files/{fileId} -> MobileOfflineFileDownload
- POST /mobile-offline/operations body=MobileOfflineOperation -> MobileOfflineResult
- POST /mobile-offline/receipts body=MobileOfflineReceiptRequest -> MobileOfflineReceipts

## MultiPartsController
- GET /multi-parts -> Collection<MultiPartsShowDTO>
- GET /multi-parts/{id} -> MultiPartsShowDTO
- POST /multi-parts body=MultiParts
- PATCH /multi-parts/{id} body=MultiPartsPatchDTO -> MultiPartsShowDTO
- GET /multi-parts/mini -> Collection<MultiPartsMiniDTO>
- DELETE /multi-parts/{id} -> ResponseEntity<SuccessResponse>

## NotificationController
- GET /notifications -> Collection<Notification>
- POST /notifications/search body=SearchCriteria -> ResponseEntity<Page<Notification>>
- GET /notifications/read-all -> SuccessResponse
- GET /notifications/{id} -> Notification
- PATCH /notifications/{id} body=NotificationPatchDTO -> Notification
- POST /notifications/push-token body=PushTokenPayload -> SuccessResponse

## PaddleController
- GET /paddle/cancel -> SuccessResponse
- GET /paddle/resume -> SuccessResponse
- GET /paddle/customer-portal -> SuccessResponse
- POST /paddle/create-checkout-session body=CheckoutRequest -> CheckoutResponse
- PATCH /paddle/subscription body=UpdateSubscriptionRequest -> SuccessResponse

## PartCategoryController
- GET /part-categories -> Collection<PartCategory>
- GET /part-categories/{id} -> PartCategory
- POST /part-categories body=PartCategory -> PartCategory
- PATCH /part-categories/{id} body=CategoryPatchDTO -> PartCategory
- DELETE /part-categories/{id} -> ResponseEntity<SuccessResponse>

## PartController
- POST /parts/search body=SearchCriteria -> ResponseEntity<Page<PartShowDTO>>
- GET /parts/{id} -> PartShowDTO
- POST /parts body=PartPostDTO
- POST /parts/{id}/restock body=PartRestockDTO -> ResponseEntity<SuccessResponse>
- PATCH /parts/{id} body=PartPatchDTO -> PartShowDTO
- GET /parts/mini -> Collection<PartMiniDTO>
- DELETE /parts/{id} -> ResponseEntity<SuccessResponse>

## PartQuantityController
- GET /part-quantities/work-order/{id} -> Collection<PartQuantityShowDTO>
- GET /part-quantities/purchase-order/{id} -> Collection<PartQuantityShowDTO>
- PATCH /part-quantities/work-order/{id} body=List<Long> -> Collection<PartQuantityShowDTO>
- PATCH /part-quantities/purchase-order/{id} body=List<PartQuantityCompletePatchDTO> -> Collection<PartQuantityShowDTO>
- GET /part-quantities/{id} -> PartQuantityShowDTO
- POST /part-quantities body=PartQuantity
- PATCH /part-quantities/{id} body=PartQuantityPatchDTO -> PartQuantityShowDTO
- DELETE /part-quantities/{id} -> ResponseEntity<SuccessResponse>

## PreventiveMaintenanceController
- POST /preventive-maintenances/search body=SearchCriteria -> ResponseEntity<Page<PreventiveMaintenanceShowDTO>>
- GET /preventive-maintenances/{id} -> PreventiveMaintenanceShowDTO
- GET /preventive-maintenances/{id}/recent-work-orders -> List<WorkOrderMiniDTO>
- POST /preventive-maintenances/{id}/trigger-work-order -> WorkOrderMiniDTO
- POST /preventive-maintenances body=PreventiveMaintenancePostDTO
- PATCH /preventive-maintenances/{id} body=PreventiveMaintenancePatchDTO -> PreventiveMaintenanceShowDTO
- DELETE /preventive-maintenances/{id} -> ResponseEntity<SuccessResponse>

## PurchaseOrderCategoryController
- GET /purchase-order-categories -> Collection<PurchaseOrderCategory>
- GET /purchase-order-categories/{id} -> PurchaseOrderCategory
- POST /purchase-order-categories body=PurchaseOrderCategory -> PurchaseOrderCategory
- PATCH /purchase-order-categories/{id} body=CategoryPatchDTO -> PurchaseOrderCategory
- DELETE /purchase-order-categories/{id} -> ResponseEntity<SuccessResponse>

## PurchaseOrderController
- POST /purchase-orders/search body=SearchCriteria -> ResponseEntity<Page<PurchaseOrderShowDTO>>
- GET /purchase-orders/{id} -> PurchaseOrderShowDTO
- POST /purchase-orders body=PurchaseOrder
- PATCH /purchase-orders/{id} body=PurchaseOrderPatchDTO -> PurchaseOrderShowDTO
- PATCH /purchase-orders/{id}/respond -> PurchaseOrderShowDTO
- DELETE /purchase-orders/{id} -> ResponseEntity

## ReadingController
- GET /readings/meter/{id} -> Collection<Reading>
- POST /readings/meter/{id}/histogram body=DateRange -> List<ReadingHistogramDTO>
- POST /readings body=Reading
- PATCH /readings/{id} body=ReadingPatchDTO -> Reading
- DELETE /readings/{id} -> ResponseEntity<SuccessResponse>

## RelationController
- GET /relations/work-order/{id} -> Collection<RelationShowDTO>
- POST /relations body=RelationPostDTO
- PATCH /relations/{id} body=RelationPatchDTO -> RelationShowDTO
- DELETE /relations/{id} -> ResponseEntity<SuccessResponse>

## RequestController
- POST /requests/search body=SearchCriteria -> ResponseEntity<Page<RequestShowDTO>>
- GET /requests/pending -> SuccessResponse
- GET /requests/{id} -> RequestShowDTO
- POST /requests body=RequestPostDTO
- POST /requests/portal/{requestPortalUuid} body=Request
- PATCH /requests/{id} body=RequestPatchDTO -> RequestShowDTO
- PATCH /requests/{id}/approve body=RequestApproveDTO -> WorkOrderShowDTO
- PATCH /requests/{id}/cancel -> RequestShowDTO
- DELETE /requests/{id} -> ResponseEntity<SuccessResponse>

## RequestPortalController
- POST /request-portals/search body=SearchCriteria -> Page<RequestPortalShowDTO>
- POST /request-portals body=RequestPortalPostDTO -> RequestPortalShowDTO
- GET /request-portals/{id} -> RequestPortalShowDTO
- GET /request-portals/public/{uuid} -> RequestPortalPublicDTO
- PATCH /request-portals/{id} body=RequestPortalPatchDTO -> RequestPortalShowDTO
- DELETE /request-portals/{id} -> ResponseEntity<SuccessResponse>

## ReviewController
- GET /reviews/eligibility -> ResponseEntity<Map<String, Boolean>>
- POST /reviews/mark-shown -> ResponseEntity<SuccessResponse>
- POST /reviews/clicked -> ResponseEntity<SuccessResponse>
- POST /reviews/rated -> ResponseEntity<SuccessResponse>
- POST /reviews/session -> ResponseEntity<SuccessResponse>
- POST /reviews/feedback body=FeedbackDTO -> ResponseEntity<SuccessResponse>

## RoleController
- GET /roles -> Collection<Role>
- GET /roles/{id} -> Role
- POST /roles body=Role
- PATCH /roles/{id} body=RolePatchDTO -> Role
- DELETE /roles/{id} -> ResponseEntity<SuccessResponse>

## ScheduleController
- GET /schedules -> Collection<Schedule>
- GET /schedules/{id} -> Schedule
- PATCH /schedules/{id} body=SchedulePatchDTO -> Schedule
- DELETE /schedules/{id} -> ResponseEntity<SuccessResponse>

## ShiftConfigurationController
- GET /shift-configurations/users -> List<UserShiftDTO>
- PATCH /shift-configurations/user/{userId} body=ShiftConfigurationPatchDTO -> ShiftConfigurationShowDTO

## SubscriptionController
- POST /subscriptions/upgrade body=Collection<Long> -> SuccessResponse
- GET /subscriptions/downgrade -> SuccessResponse

## SubscriptionPlanController
- GET /subscription-plans -> Collection<SubscriptionPlan>
- GET /subscription-plans/{id} -> SubscriptionPlan
- POST /subscription-plans body=SubscriptionPlan
- PATCH /subscription-plans/{id} body=SubscriptionPlanPatchDTO -> SubscriptionPlan
- DELETE /subscription-plans/{id} -> ResponseEntity

## TaskController
- GET /tasks/{id} -> TaskShowDTO
- GET /tasks/work-order/{id} -> Collection<TaskShowDTO>
- GET /tasks/preventive-maintenance/{id} -> Collection<TaskShowDTO>
- PATCH /tasks/preventive-maintenance/{id} body=Collection<TaskBaseDTO> -> Collection<TaskShowDTO>
- PATCH /tasks/work-order/{id} body=List<TaskBaseDTO>
- PATCH /tasks/{id} body=TaskPatchDTO -> TaskShowDTO
- DELETE /tasks/{id} -> ResponseEntity<SuccessResponse>

## TeamController
- POST /teams/search body=SearchCriteria -> ResponseEntity<Page<TeamShowDTO>>
- GET /teams/mini -> Collection<TeamMiniDTO>
- GET /teams/{id} -> TeamShowDTO
- POST /teams body=Team
- PATCH /teams/{id} body=TeamPatchDTO -> TeamShowDTO
- DELETE /teams/{id} -> ResponseEntity<SuccessResponse>

## TimeCategoryController
- GET /time-categories -> Collection<TimeCategory>
- GET /time-categories/{id} -> TimeCategory
- POST /time-categories body=TimeCategory -> TimeCategory
- PATCH /time-categories/{id} body=CategoryPatchDTO -> TimeCategory
- DELETE /time-categories/{id} -> ResponseEntity<SuccessResponse>

## UiConfigurationController
- PATCH /ui-configurations body=UiConfigurationPatchDTO -> UiConfiguration

## UserController
- POST /users/search body=SearchCriteria -> ResponseEntity<Page<UserResponseDTO>>
- POST /users/invite body=UserInvitationDTO -> SuccessResponse
- GET /users/invitations/last-week -> Collection<UserInvitationMiniDTO>
- GET /users/mini -> Collection<UserMiniDTO>
- GET /users/mini/disabled -> Collection<UserMiniDTO>
- PATCH /users/{id} body=UserPatchDTO -> UserResponseDTO
- GET /users/{id} -> UserResponseDTO
- PATCH /users/{id}/role -> UserResponseDTO
- PATCH /users/{id}/disable -> UserResponseDTO
- PATCH /users/{id}/enable -> UserResponseDTO
- PATCH /users/soft-delete/{id} -> UserResponseDTO

## UserSettingsController
- GET /user-settings/{id} -> UserSettings
- PATCH /user-settings/{id} body=UserSettings -> UserSettings

## VendorController
- POST /vendors/search body=SearchCriteria -> ResponseEntity<Page<VendorShowDTO>>
- GET /vendors/{id} -> VendorShowDTO
- GET /vendors/mini -> Collection<VendorMiniDTO>
- POST /vendors body=VendorPostDTO
- PATCH /vendors/{id} body=VendorPatchDTO -> VendorShowDTO
- DELETE /vendors/{id} -> ResponseEntity<SuccessResponse>

## WebhookController
- POST /webhooks/paddle-webhook -> ResponseEntity<String>

## WebhookEndpointController
- POST /webhook-endpoints
- GET /webhook-endpoints
- PATCH /webhook-endpoints/{id}
- DELETE /webhook-endpoints/{id}
- PATCH /webhook-endpoints/{id}/rotate-secret

## WorkOrderCategoryController
- GET /work-order-categories -> Collection<WorkOrderCategory>
- GET /work-order-categories/{id} -> WorkOrderCategory
- POST /work-order-categories body=WorkOrderCategory -> WorkOrderCategory
- PATCH /work-order-categories/{id} body=CategoryPatchDTO -> WorkOrderCategory
- DELETE /work-order-categories/{id} -> ResponseEntity<SuccessResponse>

## WorkOrderConfigurationController
- GET /work-order-configurations/{id} -> WorkOrderConfiguration

## WorkOrderController
- POST /work-orders/search body=SearchCriteria -> ResponseEntity<Page<WorkOrderShowDTO>>
- POST /work-orders/search/mini body=SearchCriteria -> ResponseEntity<Page<WorkOrderBaseMiniDTO>>
- POST /work-orders/events body=DateRange -> Collection<CalendarEvent<WorkOrderBaseMiniDTO>>
- GET /work-orders/asset/{id} -> Collection<WorkOrderShowDTO>
- GET /work-orders/location/{id} -> Collection<WorkOrderShowDTO>
- GET /work-orders/{id} -> WorkOrderShowDTO
- POST /work-orders body=WorkOrderPostDTO
- GET /work-orders/part/{id} -> Collection<WorkOrderShowDTO>
- PATCH /work-orders/{id} body=WorkOrderPatchDTO -> WorkOrderShowDTO
- PATCH /work-orders/{id}/change-status body=WorkOrderChangeStatusDTO -> WorkOrderShowDTO
- DELETE /work-orders/{id} -> ResponseEntity<SuccessResponse>
- GET /work-orders/report/{id} -> ResponseEntity<SuccessResponse>
- POST /work-orders/report/{id} body=ReportConfig -> ResponseEntity<SuccessResponse>
- POST /work-orders/report/{id}/stream body=ReportConfig -> void
- POST /work-orders/{id}/report/send body=WorkOrderSendReportDTO -> ResponseEntity<SuccessResponse>
- GET /work-orders/urgent -> SuccessResponse
- PATCH /work-orders/files/{id}/add body=List<File> -> List<FileShowDTO>
- DELETE /work-orders/files/{id}/{fileId}/remove -> List<FileShowDTO>

## WorkOrderHistoryController
- GET /work-order-histories/{id} -> WorkOrderHistoryShowDTO
- GET /work-order-histories/work-order/{id} -> Collection<WorkOrderHistoryShowDTO>

## WorkOrderMeterTriggerController
- GET /work-order-meter-triggers/{id} -> WorkOrderMeterTriggerShowDTO
- POST /work-order-meter-triggers body=WorkOrderMeterTriggerPostDTO
- GET /work-order-meter-triggers/meter/{id} -> Collection<WorkOrderMeterTriggerShowDTO>
- PATCH /work-order-meter-triggers/{id} body=WorkOrderMeterTriggerPatchDTO -> WorkOrderMeterTriggerShowDTO
- DELETE /work-order-meter-triggers/{id} -> ResponseEntity

## WorkOrderRequestConfigurationController
- GET /work-order-request-configurations/{id} -> WorkOrderRequestConfiguration

## WorkflowController
- GET /workflows -> Collection<WorkflowShowDTO>
- POST /workflows body=WorkflowPostDTO -> WorkflowShowDTO
- GET /workflows/{id} -> WorkflowShowDTO
- PATCH /workflows/{id} body=WorkflowPostDTO -> WorkflowShowDTO
- DELETE /workflows/{id} -> ResponseEntity<SuccessResponse>

## WorkloadController
- GET /workload/overview -> WorkloadOverviewDTO
- GET /workload/unscheduled -> UnscheduledWorkOrdersDTO
- PATCH /workload/work-orders/{id}/schedule body=WorkloadScheduleDTO -> WorkOrderScheduleDTO

## AssetAnalyticsController
- POST /analytics/assets/time-cost body=DateRange -> ResponseEntity<Collection<TimeCostByAsset>>
- POST /analytics/assets/overview body=DateRange -> ResponseEntity<AssetStats>
- POST /analytics/assets/downtimes body=DateRange -> ResponseEntity<Collection<DowntimesByAsset>>
- POST /analytics/assets/mtbf body=DateRange -> ResponseEntity<Collection<MTBFByAsset>>
- POST /analytics/assets/meantimes body=DateRange -> ResponseEntity<Meantimes>
- POST /analytics/assets/repair-times body=DateRange -> ResponseEntity<Collection<RepairTimeByAsset>>
- POST /analytics/assets/downtimes/meantime/date body=DateRange -> ResponseEntity<List<DowntimesMeantimeByDate>>
- POST /analytics/assets/costs/overview body=DateRange -> ResponseEntity<AssetsCosts>
- POST /analytics/assets/downtimes/costs body=DateRange -> ResponseEntity<Collection<DowntimesAndCostsByAsset>>
- POST /analytics/assets/downtimes/costs/date body=DateRange -> ResponseEntity<List<DowntimesByDate>>
- POST /analytics/assets/{id}/overview body=DateRange -> ResponseEntity<AssetOverview>

## PartAnalyticsController
- POST /analytics/parts/consumptions/overview body=DateRange -> ResponseEntity<PartStats>
- POST /analytics/parts/consumptions/pareto body=DateRange -> ResponseEntity<List<PartConsumptionsByPart>>
- POST /analytics/parts/consumptions/assets body=DateRange -> ResponseEntity<Collection<PartConsumptionsByAsset>>
- POST /analytics/parts/consumptions/parts-category -> ResponseEntity<Collection<PartConsumptionByCategory>>
- POST /analytics/parts/consumptions/work-order-category -> ResponseEntity<Collection<PartConsumptionByWOCategory>>
- POST /analytics/parts/consumptions/date body=DateRange -> ResponseEntity<List<PartConsumptionsByMonth>>

## RequestAnalyticsController
- POST /analytics/requests/overview body=DateRange -> ResponseEntity<RequestStats>
- POST /analytics/requests/priority body=DateRange -> ResponseEntity<RequestStatsByPriority>
- POST /analytics/requests/cycle-time/date body=DateRange -> ResponseEntity<List<RequestsByMonth>>
- POST /analytics/requests/counts/category body=DateRange -> ResponseEntity<Collection<CountByCategory>>
- POST /analytics/requests/received-and-resolved -> ResponseEntity<List<RequestsResolvedByDate>>

## UserAnalyticsController
- GET /analytics/users/me/work-orders/overview -> ResponseEntity<UserWOStats>
- GET /analytics/users/two-weeks/work-orders/{id} -> ResponseEntity<List<WOStatsByDay>>

## WOAnalyticsController
- POST /analytics/work-orders/complete/overview body=DateRange -> ResponseEntity<WOStats>
- GET /analytics/work-orders/mobile/overview -> ResponseEntity<MobileWOStats>
- GET /analytics/work-orders/mobile/complete-compliant -> ResponseEntity<MobileWOStatsExtended>
- POST /analytics/work-orders/incomplete/overview body=DateRange -> ResponseEntity<WOIncompleteStats>
- POST /analytics/work-orders/incomplete/priority body=DateRange -> ResponseEntity<WOStatsByPriority>
- POST /analytics/work-orders/incomplete/statuses body=DateRange -> ResponseEntity<WOStatuses>
- POST /analytics/work-orders/incomplete/age/assets body=DateRange -> ResponseEntity<Collection<IncompleteWOByAsset>>
- POST /analytics/work-orders/incomplete/age/users body=DateRange -> ResponseEntity<Collection<IncompleteWOByUser>>
- POST /analytics/work-orders/hours body=DateRange -> ResponseEntity<WOHours>
- POST /analytics/work-orders/complete/counts/primaryUser body=DateRange -> ResponseEntity<Collection<WOCountByUser>>
- POST /analytics/work-orders/complete/counts/completedBy body=DateRange -> ResponseEntity<Collection<WOCountByUser>>
- POST /analytics/work-orders/complete/counts/priority body=DateRange -> ResponseEntity<Map<Priority, Integer>>
- POST /analytics/work-orders/complete/counts/category body=DateRange -> ResponseEntity<Collection<WOCountByCategory>>
- GET /analytics/work-orders/complete/counts/week -> ResponseEntity<List<WOCountByWeek>>
- GET /analytics/work-orders/complete/time/week -> ResponseEntity<List<WOTimeByWeek>>
- POST /analytics/work-orders/complete/costs-time body=DateRange -> ResponseEntity<WOCostsAndTime>
- POST /analytics/work-orders/complete/costs/date body=DateRange -> ResponseEntity<List<WOCostsByDate>>
- POST /analytics/work-orders/statuses body=DateRange -> ResponseEntity<List<WOStatusesByDate>>

## ZapierSampleController
- GET /zapier/samples/{eventType} -> ResponseEntity<List<Map<String, Object>>>
