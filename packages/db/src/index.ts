// Deliberately no API integration or production connection factory in OA-010B.
export { recordFoundationPosting, PostingConflict, type FoundationPostingInput, type FoundationPostingResult } from './posting.js';
export { sql, type SqlStatement } from './sql.js';
export { fieldBigInt, isUniqueViolation, type Database, type Transaction, type Dialect } from './connection.js';
export { ACTION_CODES, ROLE_CODES, definition, type ActionCode, type RoleCode } from './role-catalog.js';
export { authorize, requireAccess, narrowAccess, loadEnabledSubject, projectAuthorizedRecord, AuthorizationDenied, type AuthenticatedSubject, type AccessRequest, type AccessGrant } from './authorization.js';
export { readAuthorizedHeader, listAuthorizedHeaders, type DocumentKind } from './authorized-documents.js';
export { AuthSessions, SessionUnauthorized, type SessionChannel, type LoginInput, type RequestContext } from './session.js';
export { executeMasterCommand,MasterError,readMasterProject,listMasterProjects,listMasterCustomers,listProjectCustomers,readProjectCustomer,listMasterProjectLinks,readMasterProjectLink,type MasterOperation } from './core/project-customer.js';
export { executeSkuCommand,listOwnedSkus,readOwnedSku,listOwnedUnits,readOwnedUnit,listOwnedUnitVersions,readOwnedUnitVersion,listOwnedSkuLinks,readOwnedSkuLink,listProjectSkus,readProjectSku,listProjectUnits,readProjectUnit,convertProjectQuantity,type SkuOperation } from './core/sku-unit.js';
export { executePartyCommand,listOwnedParties,readOwnedParty,listOwnedProjectSuppliers,readOwnedProjectSupplier,listOwnedManufacturerLinks,readOwnedManufacturerLink,listProjectSuppliers,readProjectSupplier,listScopedManufacturers,readScopedManufacturer,type PartyOperation,type PartyKind } from './core/supplier-manufacturer.js';
export { executeWarehouseCommand,listOwnedWarehouses,readOwnedWarehouse,listOwnedWarehouseLinks,readOwnedWarehouseLink,listProjectWarehouses,readProjectWarehouse,type WarehouseOperation } from './core/warehouse-master.js';
export { EvidenceAttachments,buildEvidenceManifest,reconcileEvidenceFixture,restoreEvidenceFixture,type EvidenceSession,type EvidenceManifest } from './core/evidence-attachment.js';
export { EVIDENCE_LIMIT,EVIDENCE_MIMES,EvidenceError,isEvidenceMime,type EvidenceMime,type EvidenceFixtureStore } from './core/evidence-storage.js';
export { EvidenceRegister,EVIDENCE_TYPES,EVIDENCE_SCOPES,EVIDENCE_REJECT_REASONS,EVIDENCE_REVOKE_REASONS,type EvidenceRegisterOperation } from './core/evidence-register.js';

export {PurchaseOrders,PurchaseError,PURCHASE_REJECT_REASONS,type PurchaseOperation,type PurchaseSession} from "./core/purchase-order.js";

export {FeatureConfiguration,FeatureConfigError,FEATURE_REJECT_REASONS,type FeatureOperation,type FeatureSession} from "./core/feature-configuration.js";

export {ReceiptArrivals,ReceiptArrivalError,ARRIVAL_REJECTION_REASONS,ARRIVAL_REVIEW_RETURN_REASONS,ARRIVAL_REPORT_TYPES,type ReceiptArrivalOperation,type ReceiptArrivalSession} from './core/receipt-arrival.js';

export {ComplianceRules,D2Error,POLICY_COST_BASES,POLICY_REJECT_REASONS,POLICY_SLOTS,type D2Session,type ComplianceOperation} from './core/compliance-rule.js';
export {ReceiptDispositions,DISPOSITION_TARGETS,DISPOSITION_REASONS,TITLE_PROOF_KINDS,PHYSICAL_CHECK,type DispositionOperation} from './core/receipt-disposition.js';

export {GoodsReceiptPosting} from './core/goods-receipt-posting.js';

export {CustomerGrades,CustomerGradeError,GRADE_REJECT_REASONS,type GradeOperation,type GradeSession} from './core/customer-grade.js';

export {FefoCandidates} from './core/fefo-candidate.js';
export {SalesOrders,SalesError,SALES_BASIS_PATTERN,SALES_REJECT_REASONS,type SalesOperation,type SalesSession} from "./core/sales-order.js";
export {ReservationPolicies} from './core/reservation-policy.js';
export {StockDispatches} from './core/stock-dispatch.js';
export {StockDispatchReader} from './core/dispatch-read.js';
export {DeliverySignatures} from './core/signature-write.js';
export {SignatureReads} from './core/signature-read.js';
export {DeliveryOutcomes} from './core/outcome-write.js';
export {DeliveryOutcomeReads} from './core/outcome-read.js';
export {ReturnInventoryReads} from './core/return-inventory.js';
export {StockReservations} from './core/stock-reservation.js';
export {SignedReturns} from './core/signed-returns/service.js';

export {CashRecords} from './core/cash-allocation/records.js';
export {CashAllocations} from './core/cash-allocation/allocations.js';
export {openItemFacts,netCashAllocated,hasCashSchema,type OpenItemFacts,type Scope,type ItemRef} from './core/cash-allocation/balances.js';
export {lockOpenItems,advanceOpenItems,type GuardLock} from './core/cash-allocation/guards.js';

export {PaperInvoices} from './core/invoice-reconcile/register.js';
export {FinanceCounterparties} from './core/finance-counterparties.js';
export {InvoiceMatches} from './core/invoice-reconcile/matches.js';
export {ProjectInvoiceLedger} from './core/invoice-reconcile/ledger.js';
export {hasInvoiceSchema,activeInvoiceMatched,matchedForItem} from './core/invoice-reconcile/facts.js';
export type {InvoiceFinanceSources} from './core/invoice-reconcile/finance.js';
export {invoiceFinanceSources} from './core/invoice-reconcile/adapter.js';

// Local domain-service integration. HTTP registration still requires explicit fixture sessions.
export {DeliveryTerms,type ProposedTerms} from './delivery/order-draft/price-store.js';
export {ProxyDrafts} from './delivery/order-draft/proxy-store.js';
export {DraftAccessError} from './delivery/order-draft/capability.js';
export {type Selection} from './delivery/order-draft/scoped-plan.js';

export {DraftRuleError} from '@xph/domain';

export {DeliveryPriceLifecycle} from './delivery/order-draft/price-lifecycle.js';
export {DraftFrontContract} from './delivery/order-draft/front-contract.js';

export {TextIntakeCapture} from './smart/intake-confirm/text-store.js';
export {TextOrderConfirmation,type TextReviewInput} from './smart/intake-confirm/text-confirm.js';
export {ApprovedAliases,type AliasEdit} from './smart/intake-confirm/alias-store.js';
export {QuarantineRechecks} from './core/quarantine-recheck/service.js';
export {kinds as recheckKinds,physicalResults as recheckPhysicalResults,reasons as recheckReasons} from './core/quarantine-recheck/facts.js';

export { InventoryCounts } from './core/inventory-count/service.js';

export {MediaDraftIntake,type Decision as MediaDecision,type ReviewBody as MediaReview,type Confirmation as MediaConfirmation} from './delivery/file-intake/store.js';
export type {CaptureBody as MediaCapture,Kind as MediaKind} from './delivery/file-intake/candidate.js';
export {PickingTasks,InternalTrips} from './delivery/fulfillment/service.js';
