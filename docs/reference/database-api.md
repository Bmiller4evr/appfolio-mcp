# AppFolio Database API Reference

Source: Developer Space `GET /api/api_docs?api_type=database` (signed in as PPM, read 2026-12-26). Previous source: `database_api_March_1_2026.html`.

Gone from the 12/26 spec as served to PPM: `GET /mailing_letter`, `PATCH /mailing_letter/bulk_update`, `PATCH /mailing_letter/{mailingLetterId}`, `POST /bank_adjustments/bulk`, `POST /bank_statements/bulk`, `POST /prepayments/bulk`, `POST /security_deposits/bulk`, `POST /tenants/bulk`. `GET /mailing_letter` now returns 404 on PPM's credentials (checked 12/26), so these are treated as removed; the bulk POSTs were not probed (they write). `src/database/operations.generated.ts` (parameters and bodies) was regenerated from the same 12/26 spec: `npm run generate:catalog -- <spec.json> src/database/operations.generated.ts /tmp/database-api.md` now reads the JSON directly. Pass a scratch docs path as shown: the default docs path is this file, and the generator would overwrite its hand-written sections. Existing operations also gained parameters, for example `filters[WorkOrderStatus]` on `GET /work_orders`, `filters[LeadId]` on `GET /rental_applications`, and `WorkOrderStatus`, `CustomFields` and `PurchaseOrderIds` on `PATCH /work_orders/{workOrderId}`.

Webhooks (Developer Space "Webhooks Overview", 12/26): self-serve by a Developer Admin (Admin, Webhooks card; PPM has `has_access_to_webhooks: true`). Topics: bills, charges, connected_databases, delinquent_charges, gl_accounts, gl_details, inventories, journal_entries, leads, leases, owners, owner_groups, pending_charge_batches, properties, property_groups, recurring_charges, rental_applications, tenants, units, vendors, work_orders. Payload: client_id, event_id, topic, resource_id, event_type, event_timestamp, message_sent_at, database_id; signed with a detached JWS in `X-JWS-Signature` (keys at `https://api.appfolio.com/.well-known/jwks.json`); duplicates possible; the URL must be HTTPS on a domain the company owns.

Base URL: `https://api.appfolio.com/api/v0`

Total operations: 170

Tags: 47

The Class column is a simple lightweight classification for readability only: READ for GET, DESTRUCTIVE for DELETE or any operation whose id/path matches "bulk", WRITE for everything else. It is not the role-scoping used elsewhere in this project.

## GET list filters (confirmed against the real spec and live traffic)

Every GET list endpoint (`getWorkOrders`, `getVendors`, `getProperties`, etc.) refuses an unfiltered request with `400: This GET request must include a filter for [Id] or [LastUpdatedAtFrom]`. The filter is not a flat query param: AppFolio uses OpenAPI's `deepObject` style, so the actual query string key is bracketed, e.g. `filters[LastUpdatedAtFrom]=2026-08-01T00:00:00Z` or `filters[Id]=<uuid>,<uuid>`. A flat `LastUpdatedAtFrom=...` or `filter[LastUpdatedAtFrom]=...` (missing the trailing `s`) is silently treated as no filter at all and gets the same generic 400. `call_endpoint`'s `query` param is a flat string map, so pass the bracketed key itself as the map key, e.g. `{ "filters[LastUpdatedAtFrom]": "2026-08-01T00:00:00Z" }`.

Response bodies from these endpoints are `{ "data": [...] }`, not a bare array, and every field is PascalCase (`VendorId`, `PropertyId`, `WorkOrderNumber`), unlike the Reports API v2's snake_case (`vendor_id`, `property_id`). Code bridging the two (like `vendor_compliance`, the only composite that touches the Database API's read side) must unwrap `.data` and read PascalCase keys.

The same envelope carries pagination: alongside `data` sits `next_page_path`, either the full path of the follow-up request (`/api/v0/work_orders?page[number]=2`, using the same `deepObject` style as `filters`) or `null` on the last page. The default page size is 1000, so a real account runs to several pages (`getBills` against Perpetual Realty is 3+), and reading only the first response silently truncates the results. `call_endpoint` follows those pages itself and returns `{ data, count, truncated }` with every page's records joined into `data`; `truncated` is true only when the read stopped at its 100-page ceiling. Note that `next_page_path` is absolute against the host and repeats the `/api/v0` prefix already present in the base URL, so the prefix has to come off before it is handed to a client configured with that base.

## Database API v0 identifiers are UUIDs, not the Reports API's numeric ids

Every path param on a write operation (`WorkOrderId`, `PropertyId`, `VendorId`, `TenantId`, `UnitId`, etc.) is a UUID. The Reports API v2 (used by `run_report` and every composite) exposes a different, numeric id scheme for the same entities (e.g. a work order's `work_order_id: 4910` in a report row has no relation to the UUID its Database API record uses). There is no field in any Reports API report that carries the Database API UUID.

To write to a specific record known only by its Reports API id: `call_endpoint` the matching GET list operation with a `filters[LastUpdatedAtFrom]` filter wide enough to include it, then match the human-identifiable field both APIs share (e.g. a work order's `WorkOrderNumber` / `work_order_number`, "4865-1") to find the real UUID. This is a two-step read-then-write a caller has to know to do. `describe_endpoint` carries the request shape for each half (`pathParams`, `queryParams` under their bracketed `filters[...]` keys, `requestBody` properties, and a note naming the filter AppFolio requires without declaring it; see `RawOperation` in `catalogGen.ts`), but the pairing of a Reports API row to its Database API UUID is still the caller's to make. `list_endpoints` stays deliberately lightweight, carrying only `method`/`path`/`operationId`/`summary`/`tag`.

## Bank Accounts

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/bank_accounts` | `getBankAccounts` | List All Bank Accounts | READ |
| POST | `/bank_accounts/bulk` | `bulkCreateBankAccounts` | Bulk Create Bank Accounts | DESTRUCTIVE |

## Bills

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/bills` | `getBills` | List All Bills | READ |
| POST | `/bills` | `createBill` | Create Bill | WRITE |
| GET | `/bills/attachments` | `listBillAttachments` | List All Bill Attachments | READ |
| POST | `/bills/bulk` | `bulkCreateBill` | Bulk Create Bills | DESTRUCTIVE |
| POST | `/bills/bulk/async` | `bulkCreateBillAsync` | Bulk Create Bills (Async) | DESTRUCTIVE |
| POST | `/bills/{BillId}/attachments` | `createBillAttachment` | Create Bill Attachment | WRITE |
| PATCH | `/bills/{billId}` | `updateBill` | Update Bill | WRITE |

## Charges

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/charges` | `getCharges` | List All Charges | READ |
| POST | `/charges` | `createCharge` | Create Charges | WRITE |
| POST | `/charges/bulk` | `bulkCreateCharge` | Bulk Create Charges | DESTRUCTIVE |
| POST | `/charges/bulk/async` | `bulkCreateChargeAsync` | Bulk Create Charges (Async) | DESTRUCTIVE |
| POST | `/charges/{ChargeId}/attachments` | `createChargeAttachment` | Create Charge Attachment | WRITE |

## Community Association Bank Balances

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/ca/bank_balances` | `getCaBankBalances` | List All Community Association Bank Account Balances | READ |

## Community Association Board Members

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/ca/board_members` | `getCaBoardMembers` | List All Community Association Board Members | READ |

## Community Association Homeowner Ledgers

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/ca/homeowner_ledgers` | `getCaHomeownerLedgers` | List All Community Association Homeowner Ledgers | READ |

## Community Association Homeowners

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/ca/homeowners` | `getCaHomeowners` | List All Community Association Homeowners | READ |

## Community Association Renters

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/ca/renters` | `getCaRenters` | List All Community Association Renters | READ |

## Community Association Rules

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/ca/rules` | `getCaRules` | List All Community Association Rules | READ |

## Community Association Units

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/ca/units` | `getCaUnits` | List All Community Association Units | READ |

## Community Association Violations

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/ca/violations` | `getCaViolations` | List All Community Association Violations | READ |
| POST | `/ca/violations` | `createCaViolation` | Create Community Association Violations | WRITE |
| PATCH | `/ca/violations/{violationId}` | `updateCaViolation` | Update Community Association Violations | WRITE |
| POST | `/ca/violations/{violationId}/attachments` | `createCaViolationAttachment` | Create Community Association Violations Attachment | WRITE |

## Community Associations

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/ca/associations` | `getCommunityAssociations` | List All Community Associations | READ |

## Corporate Entities

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/corporate_entities` | `getCorporateEntities` | List All Corporate Entities | READ |
| GET | `/corporate_entities/attachments` | `listCorporateEntityAttachments` | List All Corporate Entity Attachments | READ |
| POST | `/corporate_entities/{CorporateEntityId}/attachments` | `createCorporateEntityAttachment` | Create Corporate Entity Attachment | WRITE |

## Corporate General Ledger Accounts

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| POST | `/corporate/gl_accounts/bulk` | `bulkCreateCorporateGlAccounts` | Bulk Create Corporate General Ledger Accounts | DESTRUCTIVE |

## Custom Fields

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/custom_fields` | `getCustomFields` | List All Custom Fields | READ |

## Delinquent Charges

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/delinquent_charges` | `getDelinquentCharges` | List All Delinquent Charges | READ |

## Folders

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/folders` | `getfolders` | List All Folders | READ |
| POST | `/folders/bulk` | `bulkCreateFolders` | Bulk Create Folders | DESTRUCTIVE |

## General Ledger Accounts

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/gl_accounts` | `getGlAccounts` | List All General Ledger Accounts | READ |
| POST | `/gl_accounts/bulk` | `bulkCreateGlAccounts` | Bulk Create General Ledger Accounts | DESTRUCTIVE |

## General Ledger Details

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/gl_details` | `getGlDetail` | List All General Ledger Details | READ |

## Inspections

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| POST | `/inspections` | `createInspection` | Create Inspection | WRITE |
| POST | `/inspections/bulk` | `bulkCreateInspections` | Bulk Create Inspections | DESTRUCTIVE |
| DELETE | `/inspections/{InspectionId}` | `deleteInspection` | Delete Inspection | DESTRUCTIVE |
| PATCH | `/inspections/{InspectionId}` | `updateInspection` | Update Inspection | WRITE |
| POST | `/inspections/{InspectionId}/attachments` | `createInspectionAttachment` | Create Inspection Attachment | WRITE |

## Inventories

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/inventories` | `getInventories` | List All Inventories | READ |
| POST | `/inventories` | `createInventory` | Create Inventory | WRITE |
| POST | `/inventories/bulk` | `bulkCreateInventories` | Bulk Create Inventories | DESTRUCTIVE |
| DELETE | `/inventories/{Id}` | `deleteInventory` | Delete Inventory | DESTRUCTIVE |
| PATCH | `/inventories/{Id}` | `updateInventory` | Update Inventory | WRITE |

## Inventory Locations

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/inventory_locations` | `getInventoryLocations` | List All Inventory Locations | READ |
| POST | `/inventory_locations` | `createInventoryLocation` | Create an Inventory Location | WRITE |
| POST | `/inventory_locations/bulk` | `bulkCreateInventoryLocations` | Bulk Create Inventory Locations | DESTRUCTIVE |
| PATCH | `/inventory_locations/{Id}` | `updateInventoryLocation` | Update Inventory Location | WRITE |

## Jobs

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/jobs` | `getjobs` | List All Jobs | READ |

## Journal Entries

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/journal_entries` | `getJournalEntries` | List All Journal Entries | READ |
| POST | `/journal_entries` | `createJournalEntry` | Create Journal Entries | WRITE |
| POST | `/journal_entries/bulk` | `bulkCreateJournalEntries` | Bulk Create Journal Entries | DESTRUCTIVE |
| PATCH | `/journal_entries/{JournalEntryId}` | `updateJournalEntry` | Update Journal Entries | WRITE |
| POST | `/journal_entries/{JournalEntryId}/attachments` | `createJournalEntryAttachment` | Create Journal Entry Attachment | WRITE |

## Late Fee Policies

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/late_fee_policies` | `getLateFeePolicies` | List All Late Fee Policies | READ |
| POST | `/late_fee_policies/bulk` | `bulkCreateLateFeePolicies` | Bulk Create Late Fee Policies | DESTRUCTIVE |

## Leads

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/leads` | `getLeads` | List All Leads | READ |
| POST | `/leads` | `createLead` | Create Leads | WRITE |
| GET | `/leads/notes` | `getLeadsNotes` | List All Leads Notes | READ |
| POST | `/leads/{GuestCardId}/notes` | `createLeadNote` | Create Lead Note | WRITE |
| PATCH | `/leads/{GuestCardId}/notes/{Id}` | `updateLeadNote` | Update Lead Note | WRITE |
| PATCH | `/leads/{leadId}` | `updateLead` | Update Lead | WRITE |

## Leases

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/leases` | `getLeases` | List All Leases | READ |
| GET | `/leases/renewal_pricings` | `getLeaseRenewalPricings` | List All Lease Renewal Pricings | READ |
| PUT | `/leases/renewal_pricings/bulk` | `putBulkLeaseRenewalPricings` | Bulk Put Lease Renewal Pricings | DESTRUCTIVE |
| PATCH | `/leases/{LeaseId}` | `updateLease` | Update Lease | WRITE |

## Listings

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/listings` | `getListings` | List All Listings | READ |

## Occupancies

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/occupancies/attachments` | `listOccupancyAttachments` | List All Occupancy Attachments | READ |
| GET | `/occupancies/documents` | `getOccupancyDocuments` | List All Occupancies Documents | READ |
| POST | `/occupancies/{OccupancyId}/attachments` | `createOccupancyAttachment` | Create Occupancy Attachment | WRITE |

## Owner Groups

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/owner_groups` | `getOwnerGroups` | List All Owner Groups | READ |
| POST | `/owner_groups` | `createOwnerGroup` | Create Owner Group | WRITE |
| PATCH | `/owner_groups/{id}` | `updateOwnerGroup` | Update Owner Group | WRITE |

## Owners

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/owners` | `getOwners` | List All Owners | READ |
| POST | `/owners` | `createOwner` | Create Owner | WRITE |
| GET | `/owners/attachments` | `listOwnerAttachments` | List All Owner Attachments | READ |
| POST | `/owners/bulk` | `bulkCreateOwners` | Bulk Create Owners | DESTRUCTIVE |
| GET | `/owners/notes` | `getOwnersNotes` | List All Owners Notes | READ |
| POST | `/owners/{OwnerId}/attachments` | `createOwnerAttachment` | Create Owner Attachment | WRITE |
| POST | `/owners/{OwnerId}/notes` | `createOwnerNote` | Create Owner Note | WRITE |
| PATCH | `/owners/{OwnerId}/notes/{Id}` | `updateOwnerNote` | Update Owner Note | WRITE |
| GET | `/owners/{ownerId}` | `getOwner` | Fetch an Owner by ID | READ |
| PATCH | `/owners/{ownerId}` | `updateOwner` | Update Owner | WRITE |

## Payables

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/payables` | `getPayables` | List All Payables | READ |

## Portfolios

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/portfolios` | `getPortfolios` | List All Portfolios | READ |
| PATCH | `/portfolios/{portfolioId}` | `updatePortfolio` | Update a Portfolio | WRITE |

## Properties

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/properties` | `getProperties` | List All Properties | READ |
| PUT | `/properties/amenity_pricings/bulk` | `bulkUpdateAmenityPricings` | Bulk Update Amenity Pricings | DESTRUCTIVE |
| GET | `/properties/attachments` | `listPropertyAttachments` | List All Property Attachments | READ |
| POST | `/properties/bulk` | `bulkCreateProperties` | Bulk Create Properties | DESTRUCTIVE |
| GET | `/properties/marketing_photos` | `getPropertiesMarketingPhotos` | List All Properties Marketing Photos | READ |
| GET | `/properties/notes` | `getPropertiesNotes` | List All Properties Notes | READ |
| GET | `/properties/photos` | `getPropertiesPhotos` | List All Properties Photos | READ |
| POST | `/properties/{PropertyId}/attachments` | `createPropertyAttachment` | Create Property Attachment | WRITE |
| POST | `/properties/{PropertyId}/marketing_photos` | `createPropertyMarketingPhoto` | Create Property Marketing Photo | WRITE |
| DELETE | `/properties/{PropertyId}/marketing_photos/{MarketingPhotoId}` | `deletePropertyMarketingPhoto` | Delete Property Marketing Photo | DESTRUCTIVE |
| PATCH | `/properties/{PropertyId}/marketing_photos/{MarketingPhotoId}` | `updatePropertyMarketingPhoto` | Update Property Marketing Photo | WRITE |
| POST | `/properties/{PropertyId}/notes` | `createpropertyNote` | Create Property Note | WRITE |
| PATCH | `/properties/{PropertyId}/notes/{Id}` | `updatepropertyNote` | Update Property Note | WRITE |
| POST | `/properties/{PropertyId}/photos` | `createPropertyPhoto` | Create Property Photo | WRITE |
| DELETE | `/properties/{PropertyId}/photos/{PhotoId}` | `deletePropertyPhoto` | Delete Property Photo | DESTRUCTIVE |
| PATCH | `/properties/{PropertyId}/photos/{PhotoId}` | `updatepropertyPhoto` | Update Property Photo | WRITE |
| PATCH | `/properties/{propertyId}` | `updateProperty` | Update Property | WRITE |

## Property Groups

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/property_groups` | `getPropertyGroups` | List All Property Groups | READ |
| PATCH | `/property_groups/{propertyGroupId}` | `updatePropertyGroup` | Update a Property Group | WRITE |

## Purchase Orders

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/purchase_orders` | `getPurchaseOrders` | List All Purchase Orders | READ |
| POST | `/purchase_orders` | `createPurchaseOrder` | Create Purchase Order | WRITE |
| PATCH | `/purchase_orders/{purchaseOrderId}` | `updatePurchaseOrder` | Update Purchase Order | WRITE |

## Recurring Charges

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/recurring_charges` | `getRecurringCharges` | List All Recurring Charges | READ |
| POST | `/recurring_charges` | `createRecurringCharges` | Create Recurring Charges | WRITE |
| POST | `/recurring_charges/bulk` | `bulkCreateRecurringCharges` | Bulk Create Recurring Charges | DESTRUCTIVE |
| PATCH | `/recurring_charges/{recurringChargeId}` | `updateRecurringCharge` | Update Recurring Charges | WRITE |

## Rental Application Statuses

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/rental_application_statuses` | `getRentalApplicationStatuses` | List All Rental Application Statuses | READ |

## Rental Applications

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/rental_applications` | `getRentalApplications` | List All Rental Applications | READ |
| GET | `/rental_applications/notes` | `getRentalApplicationsNotes` | List All Rental Applications Notes | READ |
| POST | `/rental_applications/{RentalApplicationId}/attachments` | `createRentalApplicationAttachment` | Create Rental Application Attachment | WRITE |
| POST | `/rental_applications/{RentalApplicationId}/notes` | `createRentalApplicationNote` | Create Rental Application Note | WRITE |
| PATCH | `/rental_applications/{RentalApplicationId}/notes/{Id}` | `updateRentalApplicationNote` | Update Rental Application Note | WRITE |
| PATCH | `/rental_applications/{rentalApplicationId}` | `updateRentalApplication` | Update Rental Application | WRITE |

## Showings

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/showings` | `getShowings` | List All Showings | READ |
| POST | `/showings` | `createShowing` | Create Showings | WRITE |
| PATCH | `/showings/{showingId}` | `updateShowing` | Update Showing | WRITE |

## Tenant Ledgers

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/tenant_ledgers` | `getTenantLedgers` | List All Tenant Ledgers | READ |

## Tenants

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/tenants` | `getTenants` | List All Tenants | READ |
| PATCH | `/tenants/bulk` | `bulkUpdateTenants` | Bulk Update Tenants | DESTRUCTIVE |
| GET | `/tenants/notes` | `getTenantsNotes` | List All Tenants Notes | READ |
| POST | `/tenants/{TenantId}/notes` | `createTenantNote` | Create Tenant Note | WRITE |
| PATCH | `/tenants/{TenantId}/notes/{Id}` | `updateTenantNote` | Update Tenant Note | WRITE |
| PATCH | `/tenants/{tenantId}` | `updateTenant` | Update Tenant | WRITE |

## Unit Types

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/unit_types` | `getUnitTypes` | List All Unit Types | READ |
| POST | `/unit_types/bulk` | `bulkCreateUnitTypes` | Bulk Create Unit Types | DESTRUCTIVE |
| GET | `/unit_types/marketing_photos` | `getUnitTypesMarketingPhotos` | List All Unit Types Marketing Photos | READ |
| GET | `/unit_types/photos` | `getUnitTypesPhotos` | List All Unit Types Photos | READ |
| PATCH | `/unit_types/{unitTypeId}` | `updateUnitType` | Update Unit Type | WRITE |

## Units

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/units` | `getUnits` | List All Units | READ |
| GET | `/units/attachments` | `listUnitAttachments` | List All Unit Attachments | READ |
| PATCH | `/units/bulk` | `bulkUpdateUnits` | Bulk Update Units | DESTRUCTIVE |
| POST | `/units/bulk` | `bulkCreateUnits` | Bulk Create Units | DESTRUCTIVE |
| GET | `/units/notes` | `getUnitsNotes` | List All Units Notes | READ |
| GET | `/units/photos` | `getUnitsPhotos` | List All Units Photos | READ |
| PUT | `/units/pricing_matrices/bulk` | `putBulkUnitPricingMatrix` | Bulk Put Unit Pricing Matrix | DESTRUCTIVE |
| PUT | `/units/pricing_matrices/bulk/async` | `putBulkUnitPricingMatrixAsync` | Bulk Put Unit Pricing Matrix (Async) | DESTRUCTIVE |
| POST | `/units/{UnitId}/attachments` | `createUnitAttachment` | Create Unit Attachment | WRITE |
| POST | `/units/{UnitId}/notes` | `createUnitNote` | Create Unit Note | WRITE |
| PATCH | `/units/{UnitId}/notes/{Id}` | `updateUnitNote` | Update Unit Note | WRITE |
| POST | `/units/{UnitId}/photos` | `createUnitPhoto` | Create Unit Photo | WRITE |
| DELETE | `/units/{UnitId}/photos/{PhotoId}` | `deleteUnitPhoto` | Delete Unit Photo | DESTRUCTIVE |
| PATCH | `/units/{UnitId}/photos/{PhotoId}` | `updateUnitPhoto` | Update Unit Photo | WRITE |
| PUT | `/units/{UnitId}/pricing_matrices` | `putUnitPricingMatrix` | Put Unit Pricing Matrix | WRITE |
| PATCH | `/units/{unitId}` | `updateUnit` | Update Unit | WRITE |

## Users

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/users` | `getUsers` | List All Users | READ |

## Vendors

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/vendors` | `getVendors` | List All Vendors | READ |
| POST | `/vendors` | `createVendor` | Create Vendor | WRITE |
| POST | `/vendors/bulk` | `bulkCreateVendors` | Bulk Create Vendors | DESTRUCTIVE |
| GET | `/vendors/notes` | `getVendorsNotes` | List All Vendors Notes | READ |
| POST | `/vendors/{VendorId}/notes` | `createVendorNote` | Create Vendor Note | WRITE |
| PATCH | `/vendors/{VendorId}/notes/{Id}` | `updateVendorNote` | Update Vendor Note | WRITE |
| PATCH | `/vendors/{vendorId}` | `updateVendor` | Update Vendor | WRITE |

## Work Orders

| Method | Path | Operation ID | Summary | Class |
|---|---|---|---|---|
| GET | `/work_orders` | `getWorkOrders` | List All Work Orders | READ |
| POST | `/work_orders` | `createWorkOrder` | Create Work Orders | WRITE |
| GET | `/work_orders/attachments` | `listWorkOrderAttachments` | List All Work Order Attachments | READ |
| GET | `/work_orders/notes` | `getWorkOrdersNotes` | List All Work Order Notes | READ |
| POST | `/work_orders/{WorkOrderId}/attachments` | `createWorkOrderAttachment` | Create Work Order Attachment | WRITE |
| DELETE | `/work_orders/{WorkOrderId}/attachments/{AttachmentId}` | `deleteWorkOrderAttachment` | Delete Work Order Attachment | DESTRUCTIVE |
| POST | `/work_orders/{WorkOrderId}/notes` | `createWorkOrderNote` | Create Work Order Note | WRITE |
| PATCH | `/work_orders/{WorkOrderId}/notes/{Id}` | `updateWorkOrderNote` | Update Work Order Note | WRITE |
| PATCH | `/work_orders/{workOrderId}` | `updateWorkOrder` | Update Work Order | WRITE |
