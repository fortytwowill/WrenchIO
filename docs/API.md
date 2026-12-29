# WrenchIO HTTP API

## Authentication

Every path below is under `/api` unless noted. Send either the session cookie set by `POST /api/auth/sign-in/email` `{"email","password"}` (browser requests also need an `Origin` the server trusts) or an API key in the `x-api-key` header. `x-locale` (or `Accept-Language`) picks the language of messages: `en-CA`, `fr-CA`, `es-419`. `x-acting-user` (optional) names the person a request is from by id; when the session or key is someone else's, the reply is 409. Errors are `{"success": false, "message": "..."}` with the HTTP status. Each person is rate limited; over the limit the reply is 429.

A `SearchCriteria` holds up to 50 `filterFields` with up to 20 `alternatives` each, and up to 100 conditions and 5 000 `values` in all. Alternatives have no alternatives of their own, and a text value has up to 1 000 characters. Beyond that the reply is 400.

| Method | Path | Notes |
|---|---|---|
| POST | `/api/auth/sign-in/email` | Better Auth sign-in, sets the cookie |
| POST | `/api/auth/sign-out` | |
| POST | `/api/auth/sign-in/social` | single sign-on, only when configured; see `GET /api/auth/providers` |
| GET | `/api/auth/me` | |
| POST | `/api/auth/updatepwd` | `{"oldPassword", "newPassword", "revokeApiKeys"?}`; API keys keep working unless `revokeApiKeys` is true |
| POST | `/api/auth/logout-all` | ends every session and API key of the person |
| POST | `/api/auth/switch-account` | `?id=`: the linked account |
| POST | `/api/auth/delete-account-request` | |
| GET | `/api/auth/:username` | |
| DELETE | `/api/auth/:username` | platform operator; refused with 406 for a company's owner |
| GET | `/api/auth/providers` | |
| POST | `/api/auth/signup` | |
| POST | `/api/auth/signin-ldap` | |
| POST | `/api/auth/activate-account` | `{"token"}` from the e-mailed link |
| POST | `/api/auth/delete-account-confirm` | `{"token"}` from the e-mailed link |
| GET | `/api/auth/activate-account`, `/api/auth/delete-account-confirm`, `/api/auth/resetpwd` | change nothing; forward to the page that asks |
| POST | `/api/auth/resetpwd` | |

## Additional Costs

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| GET | `/api/additional-costs/{id}` | signed in |  |  |
| GET | `/api/additional-costs/work-order/{id}` | signed in |  |  |
| POST | `/api/additional-costs` | signed in (client) |  | `AdditionalCost` |
| PATCH | `/api/additional-costs/{id}` | signed in (client) |  | `AdditionalCostPatchDTO` |
| DELETE | `/api/additional-costs/{id}` | signed in (client) |  |  |

## Api Key

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| POST | `/api/api-keys/search` | signed in (client) | page?, size?, sort? | `ApiKeyCriteria` |
| POST | `/api/api-keys` | signed in (client) |  | `ApiKeyPostDTO` |
| GET | `/api/api-keys/{id}` | signed in (client) |  |  |
| POST | `/api/api-keys/{id}/rotate` | signed in (client) |  |  |
| DELETE | `/api/api-keys/{id}` | signed in (client) |  |  |

## Asset Analytics

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| POST | `/api/analytics/assets/time-cost` | signed in (client) | companyId? | `DateRange` |
| POST | `/api/analytics/assets/overview` | signed in (client) | companyId? | `DateRange` |
| POST | `/api/analytics/assets/downtimes` | signed in (client) | companyId? | `DateRange` |
| POST | `/api/analytics/assets/mtbf` | signed in (client) | companyId? | `DateRange` |
| POST | `/api/analytics/assets/meantimes` | signed in (client) | companyId? | `DateRange` |
| POST | `/api/analytics/assets/repair-times` | signed in (client) | companyId? | `DateRange` |
| POST | `/api/analytics/assets/downtimes/meantime/date` | signed in (client) | companyId? | `DateRange` |
| POST | `/api/analytics/assets/costs/overview` | signed in (client) | companyId? | `DateRange` |
| POST | `/api/analytics/assets/downtimes/costs` | signed in (client) | companyId? | `DateRange` |
| POST | `/api/analytics/assets/downtimes/costs/date` | signed in (client) | companyId? | `DateRange` |
| POST | `/api/analytics/assets/{id}/overview` | signed in (client) |  | `DateRange` |

## Asset Categories

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| GET | `/api/asset-categories` | signed in |  |  |
| GET | `/api/asset-categories/{id}` | signed in |  |  |
| POST | `/api/asset-categories` | signed in (client) |  | `AssetCategory` |
| PATCH | `/api/asset-categories/{id}` | signed in (client) |  | `CategoryPatchDTO` |
| DELETE | `/api/asset-categories/{id}` | signed in (client) |  |  |

## Asset Downtime

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| GET | `/api/asset-downtimes/{id}` | signed in |  |  |
| POST | `/api/asset-downtimes` | signed in (client) |  | `AssetDowntime` |
| GET | `/api/asset-downtimes/asset/{id}` | signed in |  |  |
| PATCH | `/api/asset-downtimes/{id}` | signed in (client) |  | `AssetDowntimePatchDTO` |
| DELETE | `/api/asset-downtimes/{id}` | signed in (client) |  |  |

## Assets

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| POST | `/api/assets/search` | signed in |  | `SearchCriteria` |
| GET | `/api/assets/nfc` | signed in | nfcId |  |
| GET | `/api/assets/barcode` | signed in | data |  |
| GET | `/api/assets/{id}` | signed in |  |  |
| GET | `/api/assets/location/{id}` | signed in |  |  |
| GET | `/api/assets/part/{id}` | signed in |  |  |
| GET | `/api/assets/children/{id}` | signed in |  |  |
| GET | `/api/assets/children/{id}/paginated` | signed in | page?, size?, sort? |  |
| POST | `/api/assets` | signed in (client) |  | `AssetPostDTO` |
| PATCH | `/api/assets/{id}` | signed in (client) |  | `AssetPatchDTO` |
| GET | `/api/assets/mini` | signed in (client) | locationId? |  |
| GET | `/api/assets/public/mini/{portalUUID}` | public | locationId? |  |
| DELETE | `/api/assets/{id}` | signed in (client) |  |  |

Deleting an asset answers 409 when it, or an asset below it, [has history](planning/BACKEND-SCHEMA.md#when-things-are-deleted). Archive it with `PATCH`.

## Checklists

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| GET | `/api/checklists` | signed in |  |  |
| GET | `/api/checklists/{id}` | signed in |  |  |
| POST | `/api/checklists` | signed in (client) |  | `ChecklistPostDTO` |
| PATCH | `/api/checklists/{id}` | signed in (client) |  | `ChecklistPatchDTO` |
| DELETE | `/api/checklists/{id}` | signed in (client) |  |  |

## Comment

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| POST | `/api/comments/search/{workOrderId}` | signed in (client) |  |  |
| POST | `/api/comments` | signed in (client) |  | `CommentPostDTO` |
| GET | `/api/comments/{id}` | signed in (client) |  |  |
| PATCH | `/api/comments/{id}` | signed in (client) |  | `CommentPatchDTO` |
| DELETE | `/api/comments/{id}` | signed in (client) |  |  |
| GET | `/api/comments/count/{workOrderId}` | signed in (client) |  |  |

## Companies

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| GET | `/api/companies/{id}` | signed in |  |  |
| PATCH | `/api/companies/{id}` | signed in (client) |  | `CompanyPatchDTO` |

## Company Custom Fields

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| GET | `/api/custom-fields` | signed in |  |  |
| GET | `/api/custom-fields/{id}` | signed in |  |  |
| POST | `/api/custom-fields` | signed in (client) |  | `CustomFieldPostDTO` |
| PATCH | `/api/custom-fields/{id}` | signed in (client) |  | `CustomFieldPatchDTO` |
| DELETE | `/api/custom-fields/{id}` | signed in (client) |  |  |
| PATCH | `/api/custom-fields/reorder` | signed in (client) |  | `List<Long>` |

A company can have 50 fields per entity type. A field can have 500 options, 10 000 characters in all. The `customFieldValues` of a record name their field without its `options`; read those here.

## Company Settings

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| GET | `/api/company-settings/{id}` | signed in |  |  |

## Cost Categories

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| GET | `/api/cost-categories` | signed in |  |  |
| GET | `/api/cost-categories/{id}` | signed in |  |  |
| POST | `/api/cost-categories` | signed in (client) |  | `CostCategory` |
| PATCH | `/api/cost-categories/{id}` | signed in (client) |  | `CategoryPatchDTO` |
| DELETE | `/api/cost-categories/{id}` | signed in (client) |  |  |

## Currencies

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| GET | `/api/currencies` | signed in |  |  |
| GET | `/api/currencies/{id}` | signed in |  |  |
| POST | `/api/currencies` | super admin |  | `Currency` |
| PATCH | `/api/currencies/{id}` | super admin |  | `CurrencyPatchDTO` |
| DELETE | `/api/currencies/{id}` | super admin |  |  |

## Customers

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| POST | `/api/customers/search` | signed in |  | `SearchCriteria` |
| GET | `/api/customers/mini` | signed in (client) |  |  |
| GET | `/api/customers/{id}` | signed in |  |  |
| POST | `/api/customers` | signed in (client) |  | `CustomerPostDTO` |
| PATCH | `/api/customers/{id}` | signed in (client) |  | `CustomerPatchDTO` |
| DELETE | `/api/customers/{id}` | signed in (client) |  |  |

## Export

Returns `{"success": true, "message": "<signed download URL>"}` (the file link, valid 3 hours). Java answered with a job id and pushed the link over a websocket; there is no job id any more. CSV is UTF-8 with BOM, uses the company's separator, headers and values in the caller's language, and cells starting with `=`, `+`, `-`, `@`, tab or CR are prefixed with `'`.

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| GET | `/api/export/work-orders` | signed in (client) |  |  |
| GET | `/api/export/assets` | signed in (client) |  |  |
| GET | `/api/export/locations` | signed in (client) |  |  |
| GET | `/api/export/parts` | signed in (client) |  |  |
| GET | `/api/export/part-transactions` | signed in (client) |  |  |
| GET | `/api/export/meters` | signed in (client) |  |  |
| GET | `/api/export/preventive-maintenances` | signed in (client) |  |  |
| GET | `/api/export/costs-times` | signed in (client) |  |  |

## Field Configuration

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| PATCH | `/api/field-configurations/{id}` | signed in (client) |  | `FieldConfigurationPatchDTO` |

## Files

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| POST | `/api/files/upload` | signed in | files, hidden, type, bypass, taskId?; `bypass` and its `taskId` in the address only | `multipart` |
| POST | `/api/files/upload/request-portal/{uuid}` | public | files, type | `multipart` |
| POST | `/api/files/search` | signed in |  | `SearchCriteria` |
| GET | `/api/files/{id}` | signed in |  |  |
| PATCH | `/api/files/{id}` | signed in (client) |  | `FilePatchDTO` |
| DELETE | `/api/files/{id}` | signed in (client) |  |  |

## Floor Plans

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| GET | `/api/floor-plans/{id}` | signed in |  |  |
| GET | `/api/floor-plans/location/{id}` | signed in |  |  |
| POST | `/api/floor-plans` | signed in (client) |  | `FloorPlan` |
| PATCH | `/api/floor-plans/{id}` | signed in (client) |  | `FloorPlanPatchDTO` |
| DELETE | `/api/floor-plans/{id}` | signed in (client) |  |  |

## General Preferences

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| GET | `/api/general-preferences` | signed in |  |  |
| GET | `/api/general-preferences/{id}` | signed in |  |  |
| PATCH | `/api/general-preferences/{id}` | signed in (client) |  | `GeneralPreferencesPatchDTO` |

## Import

`POST /api/import/<entity>` accepts either a JSON array of rows (the former request body; `spreadsheetRow` optional) or `multipart/form-data` with `file` (CSV, up to 5 MB, 10 000 rows and 500 columns) and optional `mapping`, a JSON object `{"<CSV header>": "<field>" | "customField_<id>"}`. With a mapping, unmapped columns are ignored; without one, the English, French and Spanish template and export headers are recognised. A row with the `id` of one of your records updates it, any other row creates one. The reply is `{"created": n, "updated": n}`. Invalid input returns 400 `{"success": false, "message", "code": "invalid_data", "issues": [{"row","index","field","column","message","code","params"}]}` and nothing is saved; checking stops at 1 000 issues. A cell that lists names or emails holds up to 32 767 characters.

`GET /api/import/download-template?language=EN|FR|ES&importEntity=WORK_ORDER|ASSET|LOCATION|PART|METER|PREVENTIVE_MAINTENANCE` returns the CSV file.

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| POST | `/api/import/work-orders` | signed in (client) |  | `rows or CSV file (above)` |
| POST | `/api/import/assets` | signed in (client) |  | `rows or CSV file (above)` |
| POST | `/api/import/locations` | signed in (client) |  | `rows or CSV file (above)` |
| POST | `/api/import/meters` | signed in (client) |  | `rows or CSV file (above)` |
| POST | `/api/import/parts` | signed in (client) |  | `rows or CSV file (above)` |
| POST | `/api/import/preventive-maintenances` | signed in (client) |  | `rows or CSV file (above)` |
| GET | `/api/import/download-template` | signed in (client) | language, importEntity |  |

## Instance Config

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| GET | `/api/instance-config` | public |  |  |

## Labor

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| GET | `/api/labors/{id}` | signed in |  |  |
| GET | `/api/labors/work-order/{id}` | signed in |  |  |
| POST | `/api/labors/work-order/{id}` | signed in | start?, laborId?, timerRunId?, version? |  |
| POST | `/api/labors` | signed in (client) |  | `Labor` |
| PATCH | `/api/labors/{id}` | signed in (client) |  | `LaborPatchDTO` |
| DELETE | `/api/labors/{id}` | signed in (client) | version? |  |

## Locations

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| POST | `/api/locations/search` | signed in |  | `SearchCriteria` |
| GET | `/api/locations/children/{id}` | signed in |  |  |
| GET | `/api/locations/children/{id}/paginated` | signed in | page?, size?, sort? |  |
| GET | `/api/locations/mini` | signed in (client) |  |  |
| GET | `/api/locations/public/mini/{portalUUID}` | public |  |  |
| GET | `/api/locations/{id}` | signed in |  |  |
| POST | `/api/locations` | signed in (client) |  | `LocationPostDTO` |
| PATCH | `/api/locations/{id}` | signed in (client) |  | `LocationPatchDTO` |
| DELETE | `/api/locations/{id}` | signed in (client) |  |  |

## Meter Categories

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| GET | `/api/meter-categories` | signed in |  |  |
| GET | `/api/meter-categories/{id}` | signed in |  |  |
| POST | `/api/meter-categories` | signed in (client) |  | `MeterCategory` |
| PATCH | `/api/meter-categories/{id}` | signed in (client) |  | `CategoryPatchDTO` |
| DELETE | `/api/meter-categories/{id}` | signed in (client) |  |  |

## Meters

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| POST | `/api/meters/search` | signed in |  | `SearchCriteria` |
| GET | `/api/meters/mini` | signed in (client) |  |  |
| GET | `/api/meters/{id}` | signed in |  |  |
| POST | `/api/meters` | signed in (client) |  | `MeterPostDTO` |
| PATCH | `/api/meters/{id}` | signed in (client) |  | `MeterPatchDTO` |
| GET | `/api/meters/asset/{id}` | signed in |  |  |
| DELETE | `/api/meters/{id}` | signed in (client) |  |  |

Deleting a meter that has readings answers 409.

## Multi Parts

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| GET | `/api/multi-parts` | signed in |  |  |
| GET | `/api/multi-parts/{id}` | signed in |  |  |
| POST | `/api/multi-parts` | signed in (client) |  | `MultiParts` |
| PATCH | `/api/multi-parts/{id}` | signed in (client) |  | `MultiPartsPatchDTO` |
| GET | `/api/multi-parts/mini` | signed in (client) |  |  |
| DELETE | `/api/multi-parts/{id}` | signed in (client) |  |  |

## Notifications

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| GET | `/api/notifications` | signed in |  |  |
| POST | `/api/notifications/search` | signed in |  | `SearchCriteria` |
| POST | `/api/notifications/read-all` | signed in (client) |  |  |
| GET | `/api/notifications/{id}` | signed in |  |  |
| PATCH | `/api/notifications/{id}` | signed in (client) |  | `NotificationPatchDTO` |

## Part Analytics

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| POST | `/api/analytics/parts/consumptions/overview` | signed in (client) | companyId? | `DateRange` |
| POST | `/api/analytics/parts/consumptions/pareto` | signed in (client) | companyId? | `DateRange` |
| POST | `/api/analytics/parts/consumptions/assets` | signed in (client) | companyId? | `DateRange` |
| POST | `/api/analytics/parts/consumptions/parts-category` | signed in (client) | companyId? | `DateRange` |
| POST | `/api/analytics/parts/consumptions/work-order-category` | signed in (client) | companyId? | `DateRange` |
| POST | `/api/analytics/parts/consumptions/date` | signed in (client) | companyId? | `DateRange` |

## Part Categories

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| GET | `/api/part-categories` | signed in |  |  |
| GET | `/api/part-categories/{id}` | signed in |  |  |
| POST | `/api/part-categories` | signed in (client) |  | `PartCategory` |
| PATCH | `/api/part-categories/{id}` | signed in (client) |  | `CategoryPatchDTO` |
| DELETE | `/api/part-categories/{id}` | signed in (client) |  |  |

Deleting a category keeps its parts, without the category.

## Part Quantities

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| GET | `/api/part-quantities/work-order/{id}` | signed in |  |  |
| GET | `/api/part-quantities/purchase-order/{id}` | signed in |  |  |
| PATCH | `/api/part-quantities/work-order/{id}` | signed in (client) |  | `List<Long>` |
| PATCH | `/api/part-quantities/purchase-order/{id}` | signed in (client) |  | `List<PartQuantityCompletePatchDTO>` |
| GET | `/api/part-quantities/{id}` | signed in |  |  |
| POST | `/api/part-quantities` | signed in (client) |  | `PartQuantity` |
| PATCH | `/api/part-quantities/{id}` | signed in (client) |  | `PartQuantityPatchDTO` |
| DELETE | `/api/part-quantities/{id}` | signed in (client) |  |  |

## Parts

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| POST | `/api/parts/search` | signed in |  | `SearchCriteria` |
| GET | `/api/parts/{id}` | signed in |  |  |
| POST | `/api/parts` | signed in (client) |  | `PartPostDTO` |
| POST | `/api/parts/{id}/restock` | signed in (client) |  | `PartRestockDTO` |
| PATCH | `/api/parts/{id}` | signed in (client) |  | `PartPatchDTO` |
| GET | `/api/parts/mini` | signed in (client) |  |  |
| DELETE | `/api/parts/{id}` | signed in (client) |  |  |

`PATCH /parts/{id}` leaves the stock as it is when `quantity` is left out. Send `expectedQuantity`, the
stock you read, along with a new `quantity`: the reply is 409 when it has moved since. A `quantity`
without it is stored as given.

Deleting a part that [has history](planning/BACKEND-SCHEMA.md#when-things-are-deleted) answers 409.

## Preventive Maintenances

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| POST | `/api/preventive-maintenances/search` | signed in |  | `SearchCriteria` |
| GET | `/api/preventive-maintenances/{id}` | signed in |  |  |
| GET | `/api/preventive-maintenances/{id}/recent-work-orders` | signed in |  |  |
| POST | `/api/preventive-maintenances/{id}/trigger-work-order` | signed in (client) |  |  |
| POST | `/api/preventive-maintenances` | signed in (client) |  | `PreventiveMaintenancePostDTO` |
| PATCH | `/api/preventive-maintenances/{id}` | signed in (client) |  | `PreventiveMaintenancePatchDTO` |
| DELETE | `/api/preventive-maintenances/{id}` | signed in (client) |  |  |

## Purchase Order Categories

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| GET | `/api/purchase-order-categories` | signed in |  |  |
| GET | `/api/purchase-order-categories/{id}` | signed in |  |  |
| POST | `/api/purchase-order-categories` | signed in (client) |  | `PurchaseOrderCategory` |
| PATCH | `/api/purchase-order-categories/{id}` | signed in (client) |  | `CategoryPatchDTO` |
| DELETE | `/api/purchase-order-categories/{id}` | signed in (client) |  |  |

## Purchase Orders

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| POST | `/api/purchase-orders/search` | signed in |  | `SearchCriteria` |
| GET | `/api/purchase-orders/{id}` | signed in |  |  |
| POST | `/api/purchase-orders` | signed in (client) |  | `PurchaseOrder` |
| PATCH | `/api/purchase-orders/{id}` | signed in (client) |  | `PurchaseOrderPatchDTO` |
| PATCH | `/api/purchase-orders/{id}/respond` | signed in (client) | approved, revision? |  |
| DELETE | `/api/purchase-orders/{id}` | signed in (client) |  |  |
| GET | `/api/purchase-orders/{id}/work-orders` | signed in (client) |  | `[{ id, title, canUnlink }]`: the work orders the person may view |
| PUT | `/api/purchase-orders/{id}/work-orders/{woId}` | signed in (client) |  |  |
| DELETE | `/api/purchase-orders/{id}/work-orders/{woId}` | signed in (client) |  |  |
| GET | `/api/work-orders/{id}/purchase-orders` | signed in (client) |  | `[{ id, name, canUnlink }]`: the orders the person may view |
| GET | `/api/purchase-orders/{id}/pdf` | signed in (client) |  | PDF: the order, its lines at the parts' current costs, custom values and signature lines |

A purchase order and a work order can be linked up to 100 times each, and only while the order is pending; otherwise the
answer is 409. Both must be editable by the person, and in the same company.

An order carries a `revision` that changes with its terms, custom values and lines. Send the one you decided on to
`respond`: if the order has changed since, the answer is 409 and nothing is decided. Without it, the
order is decided as it stands.

`customFields` on the order body takes the same `{ id, value }` list as the other records; the field must be a
purchase order field of the company (`PURCHASE_REQUEST` in `custom-fields`).

## Readings

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| GET | `/api/readings/meter/{id}` | signed in |  |  |
| POST | `/api/readings/meter/{id}/histogram` | signed in |  | `DateRange` |
| POST | `/api/readings` | signed in (client) |  | `Reading` |
| PATCH | `/api/readings/{id}` | signed in (client) |  | `ReadingPatchDTO` |
| DELETE | `/api/readings/{id}` | signed in (client) |  |  |

## Relations

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| GET | `/api/relations/work-order/{id}` | signed in |  |  |
| POST | `/api/relations` | signed in (client) |  | `RelationPostDTO` |
| PATCH | `/api/relations/{id}` | signed in (client) |  | `RelationPatchDTO` |
| DELETE | `/api/relations/{id}` | signed in (client) |  |  |

## Request Analytics

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| POST | `/api/analytics/requests/overview` | signed in (client) | companyId? | `DateRange` |
| POST | `/api/analytics/requests/priority` | signed in (client) | companyId? | `DateRange` |
| POST | `/api/analytics/requests/cycle-time/date` | signed in (client) | companyId? | `DateRange` |
| POST | `/api/analytics/requests/counts/category` | signed in (client) | companyId? | `DateRange` |
| POST | `/api/analytics/requests/received-and-resolved` | signed in (client) | companyId | `DateRange` |

## Request portals

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| POST | `/api/request-portals/search` | signed in (client) |  | `SearchCriteria` |
| POST | `/api/request-portals` | signed in (client) |  | `RequestPortalPostDTO` |
| GET | `/api/request-portals/{id}` | signed in (client) |  |  |
| GET | `/api/request-portals/public/{uuid}` | public |  |  |
| PATCH | `/api/request-portals/{id}` | signed in (client) |  | `RequestPortalPatchDTO` |
| DELETE | `/api/request-portals/{id}` | signed in (client) |  |  |

## Requests

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| POST | `/api/requests/search` | signed in |  | `SearchCriteria` |
| GET | `/api/requests/pending` | signed in |  |  |
| GET | `/api/requests/{id}` | signed in |  |  |
| POST | `/api/requests` | signed in (client) |  | `RequestPostDTO` |
| POST | `/api/requests/portal/{requestPortalUuid}` | public | recaptchaToken? | `Request` |
| PATCH | `/api/requests/{id}` | signed in (client) |  | `RequestPatchDTO` |
| PATCH | `/api/requests/{id}/approve` | signed in (client) |  | `RequestApproveDTO` |
| PATCH | `/api/requests/{id}/cancel` | signed in (client) | reason |  |
| DELETE | `/api/requests/{id}` | signed in (client) |  |  |

`approve` also takes the `updatedAt` of the request you decided on: if it has changed since, the answer is 409
and nothing is approved. Without it, the request is approved as it stands.

## Roles

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| GET | `/api/roles` | signed in |  |  |
| GET | `/api/roles/{id}` | signed in |  |  |
| POST | `/api/roles` | signed in (client) |  | `Role` |
| PATCH | `/api/roles/{id}` | signed in (client) |  | `RolePatchDTO` |
| DELETE | `/api/roles/{id}` | signed in (client) |  |  |

Deleting a role that people still have answers 409. Give them another role first.

## Schedules

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| GET | `/api/schedules/{id}` | signed in |  |  |
| PATCH | `/api/schedules/{id}` | signed in (client) |  | `SchedulePatchDTO` |
| DELETE | `/api/schedules/{id}` | signed in (client) |  |  |

## ShiftConfiguration

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| GET | `/api/shift-configurations/users` | signed in (client) | userIds? |  |
| PATCH | `/api/shift-configurations/user/{userId}` | signed in (client) |  | `ShiftConfigurationPatchDTO` |

## Tasks

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| GET | `/api/tasks/{id}` | signed in |  |  |
| GET | `/api/tasks/work-order/{id}` | signed in |  |  |
| GET | `/api/tasks/preventive-maintenance/{id}` | signed in |  |  |
| PATCH | `/api/tasks/preventive-maintenance/{id}` | signed in (client) |  | `Collection<TaskBaseDTO>` |
| PATCH | `/api/tasks/work-order/{id}` | signed in (client) |  | `List<TaskBaseDTO>` |
| PATCH | `/api/tasks/{id}` | signed in (client) |  | `TaskPatchDTO` |
| DELETE | `/api/tasks/{id}` | signed in (client) |  |  |

## Teams

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| POST | `/api/teams/search` | signed in |  | `SearchCriteria` |
| GET | `/api/teams/mini` | signed in (client) |  |  |
| GET | `/api/teams/{id}` | signed in |  |  |
| POST | `/api/teams` | signed in (client) |  | `Team` |
| PATCH | `/api/teams/{id}` | signed in (client) |  | `TeamPatchDTO` |
| DELETE | `/api/teams/{id}` | signed in (client) |  |  |

## Time Categories

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| GET | `/api/time-categories` | signed in |  |  |
| GET | `/api/time-categories/{id}` | signed in |  |  |
| POST | `/api/time-categories` | signed in (client) |  | `TimeCategory` |
| PATCH | `/api/time-categories/{id}` | signed in (client) |  | `CategoryPatchDTO` |
| DELETE | `/api/time-categories/{id}` | signed in (client) |  |  |

## UI Configuration

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| PATCH | `/api/ui-configurations` | signed in (client) |  | `UiConfigurationPatchDTO` |

## User Analytics

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| GET | `/api/analytics/users/me/work-orders/overview` | signed in (client) |  |  |
| GET | `/api/analytics/users/two-weeks/work-orders/{id}` | signed in (client) |  |  |

## User Settings

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| GET | `/api/user-settings/{id}` | signed in |  |  |
| PATCH | `/api/user-settings/{id}` | signed in (client) |  | `UserSettings` |

## Users

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| POST | `/api/users/search` | signed in | enabledOnly? | `SearchCriteria` |
| POST | `/api/users/invite` | signed in |  | `UserInvitationDTO` |
| GET | `/api/users/invitations/last-week` | signed in (client) |  |  |
| GET | `/api/users/mini` | signed in (client) | withRequesters? |  |
| GET | `/api/users/mini/disabled` | signed in (client) |  |  |
| PATCH | `/api/users/{id}` | signed in (client) |  | `UserPatchDTO` |
| GET | `/api/users/{id}` | signed in |  |  |
| PATCH | `/api/users/{id}/role` | signed in (client) | role |  |
| PATCH | `/api/users/{id}/disable` | signed in (client) |  |  |
| PATCH | `/api/users/{id}/enable` | signed in (client) |  |  |
| PATCH | `/api/users/soft-delete/{id}` | signed in (client) |  |  |

## Vendors

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| POST | `/api/vendors/search` | signed in |  | `SearchCriteria` |
| GET | `/api/vendors/{id}` | signed in |  |  |
| GET | `/api/vendors/mini` | signed in (client) |  |  |
| POST | `/api/vendors` | signed in (client) |  | `VendorPostDTO` |
| PATCH | `/api/vendors/{id}` | signed in (client) |  | `VendorPatchDTO` |
| DELETE | `/api/vendors/{id}` | signed in (client) |  |  |

## Webhook Subscriptions

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| POST | `/api/webhook-endpoints` | signed in (client) |  | `WebhookEndpointPostDTO` |
| GET | `/api/webhook-endpoints` | signed in (client) |  |  |
| PATCH | `/api/webhook-endpoints/{id}` | signed in (client) |  | `.swagger.v3.oas.annotations.parameters.RequestBody(                     description = "Webhook fields to update",                     content = ) WebhookEndpointPatchDTO` |
| DELETE | `/api/webhook-endpoints/{id}` | signed in (client) |  |  |
| PATCH | `/api/webhook-endpoints/{id}/rotate-secret` | signed in (client) |  |  |

Each delivery carries `x-webhook-timestamp` (milliseconds), `x-webhook-id`, `x-webhook-event` and two
signatures, each the hex HMAC-SHA256 with the webhook's secret:

- `x-webhook-signature-v2`, of `<timestamp>.<id>.<event>.<body>`. Check this one, refuse an old timestamp and
  ignore an id seen before: a retry keeps its id and gets a new timestamp.
- `x-webhook-signature`, of the body alone. It does not show whether the other headers were changed.

## Work Order Analytics

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| POST | `/api/analytics/work-orders/complete/overview` | signed in (client) | companyId? | `DateRange` |
| GET | `/api/analytics/work-orders/mobile/overview` | signed in (client) | assignedToMe |  |
| GET | `/api/analytics/work-orders/mobile/complete-compliant` | signed in (client) |  |  |
| POST | `/api/analytics/work-orders/incomplete/overview` | signed in (client) | companyId? | `DateRange` |
| POST | `/api/analytics/work-orders/incomplete/priority` | signed in (client) | companyId? | `DateRange` |
| POST | `/api/analytics/work-orders/incomplete/statuses` | signed in (client) | companyId? | `DateRange` |
| POST | `/api/analytics/work-orders/incomplete/age/assets` | signed in (client) | companyId? | `DateRange` |
| POST | `/api/analytics/work-orders/incomplete/age/users` | signed in (client) | companyId? | `DateRange` |
| POST | `/api/analytics/work-orders/hours` | signed in (client) | companyId? | `DateRange` |
| POST | `/api/analytics/work-orders/complete/counts/primaryUser` | signed in (client) | companyId? | `DateRange` |
| POST | `/api/analytics/work-orders/complete/counts/completedBy` | signed in (client) | companyId? | `DateRange` |
| POST | `/api/analytics/work-orders/complete/counts/priority` | signed in (client) | companyId? | `DateRange` |
| POST | `/api/analytics/work-orders/complete/counts/category` | signed in (client) | companyId? | `DateRange` |
| GET | `/api/analytics/work-orders/complete/counts/week` | signed in (client) | companyId? |  |
| GET | `/api/analytics/work-orders/complete/time/week` | signed in (client) | companyId? |  |
| POST | `/api/analytics/work-orders/complete/costs-time` | signed in (client) | companyId? | `DateRange` |
| POST | `/api/analytics/work-orders/complete/costs/date` | signed in (client) | companyId? | `DateRange` |
| POST | `/api/analytics/work-orders/statuses` | signed in (client) | companyId? | `DateRange` |

## Work Order Categories

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| GET | `/api/work-order-categories` | signed in |  |  |
| GET | `/api/work-order-categories/{id}` | signed in |  |  |
| POST | `/api/work-order-categories` | signed in (client) |  | `WorkOrderCategory` |
| PATCH | `/api/work-order-categories/{id}` | signed in (client) |  | `CategoryPatchDTO` |
| DELETE | `/api/work-order-categories/{id}` | signed in (client) |  |  |

## Work Order Configuration

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| GET | `/api/work-order-configurations/{id}` | signed in |  |  |

## Work Order History

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| GET | `/api/work-order-histories/{id}` | signed in |  |  |
| GET | `/api/work-order-histories/work-order/{id}` | signed in |  |  |

## Work Order Meter Triggers

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| GET | `/api/work-order-meter-triggers/{id}` | signed in |  |  |
| POST | `/api/work-order-meter-triggers` | signed in (client) |  | `WorkOrderMeterTriggerPostDTO` |
| GET | `/api/work-order-meter-triggers/meter/{id}` | signed in |  |  |
| PATCH | `/api/work-order-meter-triggers/{id}` | signed in (client) |  | `WorkOrderMeterTriggerPatchDTO` |
| DELETE | `/api/work-order-meter-triggers/{id}` | signed in (client) |  |  |

## Work Order Request Configuration

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| GET | `/api/work-order-request-configurations/{id}` | signed in |  |  |

## Work Orders

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| POST | `/api/work-orders/search` | signed in |  | `SearchCriteria` |
| POST | `/api/work-orders/search/mini` | signed in |  | `SearchCriteria` |
| GET | `/api/work-orders/saved-views` | signed in (client) |  | `[{ id, name, configuration }]`: your own views, by name |
| POST | `/api/work-orders/saved-views` | signed in (client) |  | `{ name, configuration: { version: 1, params } }`: 50 views per person at most |
| PATCH | `/api/work-orders/saved-views/{id}` | signed in (client) |  | `{ name }` |
| DELETE | `/api/work-orders/saved-views/{id}` | signed in (client) |  |  |
| POST | `/api/work-orders/events` | signed in (client) | companyId | `DateRange` |
| GET | `/api/work-orders/asset/{id}` | signed in |  |  |
| GET | `/api/work-orders/location/{id}` | signed in |  |  |
| GET | `/api/work-orders/{id}` | signed in |  |  |
| POST | `/api/work-orders` | signed in (client) |  | `WorkOrderPostDTO` |
| GET | `/api/work-orders/part/{id}` | signed in |  |  |
| PATCH | `/api/work-orders/{id}` | signed in (client) | attachmentsOnly? | `WorkOrderPatchDTO` |
| PATCH | `/api/work-orders/{id}/change-status` | signed in (client) |  | `WorkOrderChangeStatusDTO` |
| DELETE | `/api/work-orders/{id}` | signed in (client) |  |  |
| GET | `/api/work-orders/report/{id}` | signed in (client) |  |  |
| POST | `/api/work-orders/report/{id}` | signed in (client) |  | `ReportConfig` |
| POST | `/api/work-orders/report/{id}/stream` | signed in (client) |  | `ReportConfig` |
| POST | `/api/work-orders/{id}/report/send` | signed in (client) |  | `WorkOrderSendReportDTO`: up to 50 customers and 5,000 characters. A company sends 200 an hour, 10 to one address |
| GET | `/api/work-orders/urgent` | signed in |  |  |
| PATCH | `/api/work-orders/files/{id}/add` | signed in (client) |  | `List<File>` |
| DELETE | `/api/work-orders/files/{id}/{fileId}/remove` | signed in (client) |  |  |

Deleting a work order that [has history](planning/BACKEND-SCHEMA.md#when-things-are-deleted) answers 409. Archive it with `PATCH`.

## Workflows

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| GET | `/api/workflows` | signed in |  |  |
| POST | `/api/workflows` | signed in (client) |  | `WorkflowPostDTO` |
| GET | `/api/workflows/{id}` | signed in |  |  |
| PATCH | `/api/workflows/{id}` | signed in (client) |  | `WorkflowPostDTO` |
| DELETE | `/api/workflows/{id}` | signed in (client) |  |  |

## Workload

| Method | Path | Access | Query | Body |
|---|---|---|---|---|
| GET | `/api/workload/overview` | signed in (client) | startDate, endDate, userIds? |  |
| GET | `/api/workload/unscheduled` | signed in (client) | statuses? |  |
| PATCH | `/api/workload/work-orders/{id}/schedule` | signed in (client) |  | `WorkloadScheduleDTO` |

## Changes from the Java API

A `PATCH` changes only what it names: a key left out stays as it is, and null clears it. Some bodies take
more than their record, and are saved whole or not at all:

- `POST /work-orders` and `POST /preventive-maintenances`: `tasks`.
- `PATCH /preventive-maintenances/{id}`: `schedule`, with the fields of `PATCH /schedules/{id}`.
- `POST` and `PATCH /purchase-orders`: `partQuantities`. `POST` also takes `approve: true`, for people who may approve.
- `PATCH /users/{id}`: `role`, under the rules of `PATCH /users/{id}/role`.

`POST` and `PATCH /workflows` accept the rules in `server/lib/workflow-catalogue.ts`; older rules of other
kinds are still listed, but never run. `PATCH /workflows/{id}` keeps the id.

`POST /requests/portal/{uuid}` answers `{"id": …}` only. Its `image`, `audioDescription` and `files` name
uploads as `{"id": …, "claim": …}`, both from the reply of `POST /files/upload/request-portal/{uuid}`.

`PATCH /users/{id}` cannot set your own password; use `POST /auth/updatepwd`. See [MIGRATION.md](MIGRATION.md#behaviour-that-changed).

## Bug reports

| Method | Path | Access | Notes |
|---|---|---|---|
| GET | `/api/bug-reports/limits` | anyone | attachment limits and application version |
| POST | `/api/bug-reports` | anyone | multipart; rate limited by address |
| GET | `/api/bug-reports` | platform administrator | list reports |
