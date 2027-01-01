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
