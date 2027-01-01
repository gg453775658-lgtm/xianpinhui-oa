import { fieldBigInt, type Transaction } from './connection.js';
import { sql } from './sql.js';
import { parseInt64, formatInt64 } from '@xph/contracts';
import {normalizeFeatureRoles} from '@xph/domain';
import { definition, isRoleCode, type ActionCode, type RoleCode } from './role-catalog.js';

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
function validId(value: unknown): value is string { return typeof value==='string' && value.length===36 && UUID.test(value); }
const MAX_TARGETS=32;
function scopeIds(value: readonly string[] | undefined): readonly string[] | null {
  if (value===undefined) return [];
  if (!Array.isArray(value) || value.length>MAX_TARGETS) return null;
  const ids=[...value];
  if(ids.some(x=>!validId(x))||new Set(ids).size!==ids.length) return null;
  return ids;
}

/** Internal server principal after credential/session verification. Never construct from an HTTP body. */
export interface AuthenticatedSubject {
  readonly orgId: string;
  readonly userId: string;
  readonly authVersion: bigint;
}
/** Scope and identities must be resolved from authoritative resource rows within tx. */
export interface AccessRequest {
  readonly action: ActionCode;
  readonly orgId: string;
  readonly projectIds?: readonly string[];
  readonly warehouseIds?: readonly string[];
  readonly makerId?: string;
  readonly approverId?: string;
  readonly targetUserId?: string;
}
/** Opaque grant bound to a single transaction and its authoritative resource scope. */
export interface AccessGrant {
  readonly action: ActionCode;
  readonly orgId: string;
  readonly projectIds: readonly string[];
  readonly warehouseIds: readonly string[];
  readonly roles: readonly RoleCode[];
}
interface InternalGrant {
  readonly tx: Transaction;
  readonly fields: ReadonlySet<string>;
  readonly profile: string;
  readonly ownMaker: string | undefined;
}
const grants=new WeakMap<AccessGrant,InternalGrant>();
const issuedSubjects=new WeakSet<AuthenticatedSubject>();
export class AuthorizationDenied extends Error {
  readonly statusCode=403;
  readonly code='FORBIDDEN';
  constructor() { super('Forbidden'); }
}

async function employeeExists(tx:Transaction,orgId:string,userId:string):Promise<boolean> {
  const rows=await tx.query(sql`SELECT id FROM app_user WHERE org_id=${orgId} AND id=${userId}`);
  return rows.length===1;
}
/** Only credential verification/session service may call this to mint a fresh internal subject.
 * Merely finding an enabled employee does NOT authenticate a user. Not an HTTP lookup endpoint.
 */
export async function loadEnabledSubject(tx: Transaction,orgId:string,userId:string):Promise<AuthenticatedSubject|null> {
  if(!validId(orgId)||!validId(userId)) return null;
  const rows=await tx.query(sql`SELECT enabled,auth_version FROM app_user WHERE org_id=${orgId} AND id=${userId}`);
  const row=rows[0];
  if(rows.length!==1||!row||fieldBigInt(row.enabled)!==1n) return null;
  const subject=Object.freeze({orgId,userId,authVersion:fieldBigInt(row.auth_version)});
  issuedSubjects.add(subject);
  return subject;
}
function grantsAll(rows:ReadonlyArray<Record<string,unknown>>,column:string,ids:readonly string[]):boolean {
  const values=new Set(rows.map(row=>row[column]));
  return ids.every(id=>values.has(id));
}

function fieldsFor(profile:string,roles:readonly RoleCode[]):ReadonlySet<string> {
  const financial=roles.includes('OWNER')||roles.includes('FINANCE');
  const purchasing=financial||roles.includes('PURCHASER');
  const base=['id','orgId','projectId','warehouseId','docNo','status','version'];
  const outcomeFields=['rejectedBaseQtyE3','returnedBaseQtyE3','rejectedPendingReturnBaseQtyE3','unresolvedBaseQtyE3','remainingInTransitBaseQtyE3','deliveryOutcomeStatus','returnStatus','outcomeVersion','resolutionVersion','pendingRefusals','pendingReturns','approvedReturns','pendingSignatureRequests','approvedSignatureRequests','expectedResolutionVersion'] as const;
  const refusalFields=[...base,...outcomeFields,'dispatchId','refusalId','refusalLineId','reservationId','saleId','saleLineId','customerId','skuId','baseUnitId','baseUnitVersion','dispatchBusinessDay','plannedDeliveryDate','transitLineId','position','lotId','outMoveId','dispatchedBaseQtyE3','signedBaseQtyE3','dispatchSettlementVersion','expectedSettlementVersion','proofKind','proofReference','actualRefusalDate','makerId','reviewerId','requestedAt','confirmedAt','lastOperation','reason','eligibleForConfirmation','canConfirm','canPost','currentReadinessEvaluated','workflowState','refusedBaseQtyE3','refusalReturnedBaseQtyE3','remainingReturnBaseQtyE3'];
  const allowed:Record<string,readonly string[]>={
    NONE:[],
    SHELF_POLICY:[...base,'customerId','skuId','state','policyVersion','expectedVersion','minimumRemainingDays','maxHoldMinutes','validUntilExclusive','basisReference','requestedAt','decidedAt','decision','decisionId','reason','current'],
    STOCK_DISPATCH:[...base,...outcomeFields,'policyVersion','currentPolicyVersion','policyState','minimumRemainingDays','reservationId','dispatchId','dispatchVersion','reservationVersion','saleId','saleLineId','plannedDeliveryDate','skuId','baseUnitId','baseUnitVersion','confirmedBaseQtyE3','dispatchedBaseQtyE3','heldBaseQtyE3','releasedBaseQtyE3','position','layerId','lotId','transitLineId','baseQtyE3','expiryExclusive','postedAt','expiresAt','notSigned','notRevenueOrReceivable','requiresRecheck','signedBaseQtyE3','remainingInTransitBaseQtyE3','settlementVersion','recognitionState'],
    RESERVATION:[...base,'dispatchedBaseQtyE3','releasedBaseQtyE3','dispatchVersion','confirmedBaseQtyE3','skuId','saleId','saleLineId','saleApprovalVersion','saleContentVersion','baseUnitId','baseUnitVersion','plannedDeliveryDate','approvedBaseQtyE3','requestedBaseQtyE3','heldBaseQtyE3','remainingBaseQtyE3','policyState','policyVersion','minimumRemainingDays','maxHoldMinutes','operation','reason','requestedAt','confirmedAt','expiresAt','terminalAt','expiredPendingRelease','layerId','lotId','baseQtyE3','position'],
    MASTER_PROJECT:['id','orgId','code','name','kind','status','validFrom','validUntilExclusive','version'],
    MASTER_PROJECT_ADMIN:['id','orgId','code','name','kind','status','validFrom','validUntilExclusive','version'],
    MASTER_CUSTOMER:['id','orgId','projectId','code','name','status','version','linkStatus','linkVersion','linkValidFrom','linkValidUntilExclusive'],
    GRADE_CATALOG:['id','orgId','gradeId','code','label','status','state','version','currentVersion','approvedAt','effectiveDay','gradeRequestId','approvalRequestId','decisionId','makerId','reviewerId','expectedVersion','requestedAt','resultVersion','decision','decidedAt','reason'],
    GRADE_ASSIGNMENT:['orgId','projectId','customerId','state','reason','gradeId','code','label','gradeVersion','assignmentVersion','linkVersion','projectVersion','customerVersion','businessDate','validUntilExclusive','effectiveDay',...(roles.includes('OWNER')?['id','version','currentVersion','status','projectStatus','customerStatus','linkStatus','projectValidFrom','projectValidUntilExclusive','linkValidFrom','linkValidUntilExclusive','gradeRequestId','approvalRequestId','decisionId','makerId','reviewerId','expectedVersion','expectedProjectVersion','expectedCustomerVersion','expectedLinkVersion','expectedGradeVersion','requestedAt','resultVersion','decision','decidedAt','approvedAt']:[])],
    MASTER_CUSTOMER_ADMIN:['id','orgId','code','name','status','version'],
    MASTER_SKU:['id','orgId','projectId','projectKind','skuId','code','name','spec','status','version','baseUnitId','baseUnitVersion','linkStatus','linkVersion','linkValidFrom','linkValidUntilExclusive','unitId','identityVersion','isBaseUnit','unitVersion','effectiveFrom','numerator','denominator','qtyE3','baseQtyE3'],
    MASTER_SKU_ADMIN:['id','orgId','skuId','code','name','spec','status','version','baseUnitId','baseUnitVersion','unitId','identityVersion','isBaseUnit','unitVersion','effectiveFrom','numerator','denominator'],
    STAFF:['id','orgId','login','enabled','departmentId'],
    AUDIT:['id','orgId','projectId','warehouseId','actorId','eventCode','outcome','requestId','occurredAt','channel','beforeState','afterState','scopeProjectId'],
    MASTER_PARTY_ADMIN:['id','orgId','supplierId','manufacturerId','code','name','status','version','channelStatus','channelVersion','channelValidFrom','channelValidUntilExclusive'],
    MASTER_WAREHOUSE:['id','orgId','warehouseId','projectId','projectKind','code','name','status','validFrom','validUntilExclusive','version','linkStatus','linkVersion','linkValidFrom','linkValidUntilExclusive'],
    MASTER_WAREHOUSE_ADMIN:['id','orgId','code','name','status','validFrom','validUntilExclusive','version'],
    COMPLIANCE_RULE:[...base,'skuId','state','policyVersion','effectiveAt','validUntilExclusive','minimumRemainingDays','allowOwnedQuarantine','costBasis','policyCurrent','makerId','reviewerId','decision','requestedAt','decidedAt','resultVersion','expectedVersion','reason','isConfigured'],
    RECEIPT_DISPOSITION:[...base,'receiptId','contentVersion','splitId','skuId','lotId','baseUnitId','baseUnitVersion','supplierId','target','qtyE3','policyVersion','makerId','qualityReviewerId','financeReviewerId','ownerReviewerId','rejectionReason','reason','lastEvent','createdAt','decidedAt','physicalCheck','holdBatchReport','holdRemainingDays','titleAndCostConfirmed','costBasis',...(roles.includes('OWNER')?['titleAttachmentId']:[]),'slot','outcome','currentReadinessNotEvaluated','notInventory','notPosted','notFoodSafetyCertification','temporaryCustodyBaseQtyE3','approvedRejectedBaseQtyE3','approvedQuarantineBaseQtyE3','approvedQualifiedBaseQtyE3','remainingTemporaryBaseQtyE3','dispositionId','approvalVersion','postingId','layerId','bucket','actualPostedAt','approvedQtyE3','postedQtyE3','remainingQtyE3'],
    FEATURE_CONFIG:['key','zone','registryStatus','state','configVersion','configurable','canEnable','newEntryCandidate','actualAccess','completion','impact','explicitConfiguration','requestId','id','expectedVersion','makerId','requestedAt','decisionId','reviewerId','decidedAt','decision','reason','resultVersion'],
    EVIDENCE_RECORD:['id','projectId','scopeKind','type','supplierId','manufacturerId','skuId','batchNo','productionDate','version','revision','isLatestVersion','reviewState','dateState','documentNo','issuer','issuedOn','validFrom','endDate','endBoundary','endExclusive','applicableScope','attachmentId','attachmentMime','attachmentByteLength','attachmentSha256','makerId','createdAt','decidedBy','decidedAt','decisionReason','physicalIntegrityNotRechecked','notFoodSafetyApproval'],
    EVIDENCE_ATTACHMENT:['id','projectId','mime','byteLength','sha256','storedAt','status'],
    SUPPLIER:[...base,'supplierCode','supplierName','supplierId','manufacturerId','code','name','projectKind','linkStatus','linkVersion','linkValidFrom','linkValidUntilExclusive','channelStatus','channelVersion','channelValidFrom','channelValidUntilExclusive'],
    PURCHASE:[...base,'skuId','quantityE3','supplierId','makerId','headerVersion','contentVersion','createdHeaderVersion','isLatestContentVersion',
      'lastEvent','lastRejectReason','approvedBy','currentStatus','currentHeaderVersion','currentLastEvent','currentLastRejectReason','currentApprovedBy',
      'projectKind','projectName','projectVersion','supplierName','supplierVersion','supplierLinkVersion','plannedWarehouseId','warehouseName','warehouseVersion','warehouseLinkVersion',
      'plannedDeliveryDate','lineCount','lineId','lineNo','position','skuName','skuVersion','skuLinkVersion','unitId','unitName','unitIdentityVersion','unitVersion',
      'baseUnitId','baseUnitName','baseUnitVersion','numerator','denominator','expectedManufacturerId','expectedManufacturerName','manufacturerVersion','manufacturerChannelVersion',
      'qtyE3','baseQtyE3','notReceipt','notFoodSafetyApproval',...(purchasing?['purchasePriceE4','totalCents','taxRateBps','grossCents','netCents','taxCents']:[])],
    PAYABLE_PROGRESS:[...base,'apStatus','outstandingCents'],
    RECEIPT:[...base,'skuId','quantityE3','lotId','productionDate','receivedDate','expiryDate','qualityState',
      'makerId','poId','approvedContentVersion','poApprovalVersion','sourceLineId','baseUnitId','baseUnitVersion','baseUnitName','skuName','supplierId','supplierName','warehouseName','expectedManufacturerId','expectedManufacturerName','allowedBaseQtyE3','confirmedArrivalBaseQtyE3','confirmedCustodyBaseQtyE3','confirmedRejectedBaseQtyE3','remainingBaseQtyE3','splitId','lineNo','position','arrivedBaseQtyE3','temporaryCustodyBaseQtyE3','immediateRejectedBaseQtyE3','rejectionReason','actualManufacturerId','batchNo','labelEndDate','labelEndBoundary','normalizedExclusiveExpiry','lotIdentityState','expiryAtArrival','reportCount','recordId','type','recordedReviewState','physicalIntegrityNotRechecked','notFoodSafetyApproval','notOwnershipConfirmation','notInventoryPosting','captureDay','capturedAt','headerVersion','contentVersion','createdHeaderVersion','isLatestContentVersion','lastEvent','lastReviewReturnReason','approvedBy','recorderEligibilityChanged','currentStatus','currentHeaderVersion','currentLastEvent','currentLastReviewReturnReason','currentApprovedBy','currentRecorderEligibilityChanged','correctionReason','revisionDay','lineCount',...(purchasing?['purchasePriceE4','totalCents']:[])],
    INVENTORY:[...base,'originalQualifiedBucketOnHandBaseQtyE3','originalQuarantineBucketOnHandBaseQtyE3','returnedQuarantineOnHandBaseQtyE3','heldBaseQtyE3','currentEligibilityEvaluated','returnedLayerId','originalLayerId','goodsReceiptId','dispatchId','refusalId','refusalLineId','returnRequestId','transitLineId','outMoveId','actualReturnDate','returnProofReference','postedAt','isSellable','movementKind','returnedBaseQtyE3','dispatchedBaseQtyE3','onHandBaseQtyE3','reservedBaseQtyE3','availableBaseQtyE3','skuId','lotId','quantityE3','productionDate','expiryDate','qualityState','receiptId','postingId','baseUnitId','baseUnitVersion','bucket','actualPostedAt','receivedDate','currentSellabilityNotEvaluated','notFoodSafetyCertification','projectKind','historicalBucket','eligibility','reason','expiryExclusive','captureDay','checkedAtUTC','businessDay','snapshotOnly','notReservation','notDispatch','noNewPosting','customerShelfLifeNotEvaluated','requestedBaseQtyE3','allocatedBaseQtyE3','shortageBaseQtyE3','layerId','baseQtyE3',...(financial?['costCents','costPriceE4','originalQualifiedBucketOnHandCostCents','originalQuarantineBucketOnHandCostCents','returnedQuarantineOnHandCostCents','onHandCostCents']:[])],
    SALES:[...base,'skuId','customerId','quantityE3','salesPriceE4','totalCents','makerId','headerVersion','contentVersion','createdHeaderVersion','isLatestContentVersion','lastEvent','lastRejectReason','approvedBy','currentStatus','currentHeaderVersion','currentLastEvent','currentLastRejectReason','currentApprovedBy','projectKind','projectName','projectVersion','customerName','customerVersion','customerLinkVersion','plannedWarehouseId','warehouseName','warehouseVersion','warehouseLinkVersion','channel','source','plannedDeliveryDate','basisType','basisReference','lineCount','lineId','lineNo','position','skuName','skuVersion','skuLinkVersion','unitId','unitName','unitIdentityVersion','unitVersion','unitEffectiveFrom','baseUnitId','baseUnitName','baseUnitVersion','numerator','denominator','qtyE3','baseQtyE3','taxRateBps','grossCents','netCents','taxCents','notReserved','notDispatched','notPosted'],
    DELIVERY_SIGNATURE:[...base,...outcomeFields,'dispatchId','signatureId','saleId','saleLineId','reservationId','customerId','skuId','baseUnitId','baseUnitVersion','transitLineId','outMoveId','lotId','position','dispatchedBaseQtyE3','signedBaseQtyE3','remainingInTransitBaseQtyE3','acceptedBaseQtyE3','dispatchSettlementVersion','saleRecognitionVersion','expectedSettlementVersion','dispatchBusinessDay','plannedDeliveryDate','actualReceiptDate','proofKind','proofReference','makerId','reviewerId','postedAt','businessDay','requestedAt','lastOperation','reason','pendingRequests','receivableCreated','recognitionState','receivableId','notSigned','notRevenueOrReceivable'],
    DELIVERY_REFUSAL:refusalFields,
    REJECTED_RETURN:[...refusalFields,'returnRequestId','returnedLayerId','actualReturnDate','returnProofReference','receivedBaseQtyE3','postedAt','postingId','businessDay','qualityState','isSellable','originalLayerId','goodsReceiptId'],
    DELIVERY:[...base,'customerId','skuId','quantityE3','salesPriceE4','totalCents','taxCents','lotId','signedDate'],
    RECEIVABLE:[...base,'customerId','receivableCents','receivedCents','outstandingCents','invoicedCents','uninvoicedCents','signatureId','dispatchId','physicalReturnGrossCents','valueCorrectionGrossCents','recognizedNetCents','cashAllocatedCents','originalGrossCents','direction','currency','dueDate','dueDateState','settlementCapability','cashAllocationCapability','actualReceiptDate','businessDay','postedAt'],
    PAYABLE:[...base,'supplierId','payableCents','paidCents','outstandingCents','invoicedCents','postingId','receiptId','originalGrossCents','dueDate','dueDateState','currency','direction','actualPostedAt'],
    INVOICE:[...base,'invoiceNo','totalCents','taxCents','matchedCents','unmatchedCents'],
    LEDGER:[...base,'revenueCents','costCents','grossProfitCents','receivableCents','receivedCents','outstandingCents','invoicedCents','uninvoicedCents'],
  };
  return new Set(allowed[profile]??[]);
}

/** Read live identity, role assignment, catalogue, and per-role scopes.
 * Call inside the SAME transaction as the resource resolution and actual operation. Never cache.
 */
export async function authorize(tx: Transaction,subject: AuthenticatedSubject,request: AccessRequest):Promise<AccessGrant|null> {
  if(!subject||!issuedSubjects.has(subject)||!request||!validId(subject.orgId)||!validId(subject.userId)||
     typeof subject.authVersion!=='bigint'||subject.authVersion<1n||subject.orgId!==request.orgId) return null;
  const policy=definition(request.action);
  if(!policy) return null;
  const projects=scopeIds(request.projectIds), warehouses=scopeIds(request.warehouseIds);
  if(!projects||!warehouses) return null;
  if(policy.scope==='ORG'&&(projects.length!==0||warehouses.length!==0)) return null;
  if(policy.scope==='PROJECT'&&(projects.length===0||warehouses.length!==0)) return null;
  if(policy.scope==='PROJECT_WAREHOUSE'&&(projects.length===0||warehouses.length===0)) return null;
  if(request.action==='stock.transfer'&&warehouses.length!==2) return null;
  const current=await loadEnabledSubject(tx,subject.orgId,subject.userId);
  if(!current||current.authVersion!==subject.authVersion) return null;
  // OWNER is company-wide, NOT cross-company and NOT permission to use a fabricated scope.
  for(const projectId of projects) {
    if((await tx.query(sql`SELECT id FROM project WHERE org_id=${subject.orgId} AND id=${projectId}`)).length!==1) return null;
  }
  for(const warehouseId of warehouses) {
    if((await tx.query(sql`SELECT id FROM warehouse WHERE org_id=${subject.orgId} AND id=${warehouseId}`)).length!==1) return null;
  }
  if(policy.own&&request.makerId!==subject.userId) return null;
  if(policy.separation!=='NONE') {
    if(!validId(request.makerId)||request.makerId===subject.userId||!await employeeExists(tx,subject.orgId,request.makerId)) return null;
  }
  if(policy.separation==='POST') {
    if(!validId(request.approverId)||request.approverId===subject.userId||request.approverId===request.makerId||
       !await employeeExists(tx,subject.orgId,request.approverId)) return null;
  }
  if(request.action==='role.grant.request'||request.action==='role.grant.approve') {
    if(!validId(request.targetUserId)||request.targetUserId===subject.userId||request.targetUserId===request.makerId||!await loadEnabledSubject(tx,subject.orgId,request.targetUserId)) return null;
  }

  const rows=await tx.query(sql`SELECT ur.role_code FROM user_role ur
    JOIN role_permission rp ON rp.role_code=ur.role_code
    WHERE ur.org_id=${subject.orgId} AND ur.user_id=${subject.userId} AND rp.permission_code=${request.action}`);
  const eligible:RoleCode[]=[];
  for(const row of rows) {
    const role=row.role_code;
    if(!isRoleCode(role)||!policy.roles.includes(role)) continue;
    // Scope is applied per eligible role, never unioned across unrelated roles.
    if(role!=='OWNER'&&projects.length>0) {
      const assigned=await tx.query(sql`SELECT project_id FROM project_member WHERE org_id=${subject.orgId} AND user_id=${subject.userId} AND role_code=${role}`);
      if(!grantsAll(assigned,'project_id',projects)) continue;
    }
    if(role!=='OWNER'&&warehouses.length>0) {
      const assigned=await tx.query(sql`SELECT warehouse_id FROM warehouse_member WHERE org_id=${subject.orgId} AND user_id=${subject.userId} AND role_code=${role}`);
      if(!grantsAll(assigned,'warehouse_id',warehouses)) continue;
    }
    eligible.push(role);
  }
  if(eligible.length===0) return null;
  const grant:AccessGrant=Object.freeze({
    action:request.action,orgId:subject.orgId,projectIds:Object.freeze([...projects]),
    warehouseIds:Object.freeze([...warehouses]),roles:Object.freeze(eligible.sort()),
  });
  grants.set(grant,{tx,profile:policy.profile,fields:fieldsFor(policy.profile,eligible),ownMaker:policy.own?subject.userId:undefined});
  return grant;
}
export async function requireAccess(tx:Transaction,subject:AuthenticatedSubject,request:AccessRequest):Promise<AccessGrant> {
  const grant=await authorize(tx,subject,request);
  if(!grant) throw new AuthorizationDenied();
  return grant;
}

/** Narrow a genuine same-transaction grant, never mint permissions from the
 * whitelist. No feature runtime routes invoke this helper in 01100. */
export function narrowAccess(tx:Transaction,grant:AccessGrant,allowedRoles:unknown):AccessGrant {
  const internal=grants.get(grant),allowed=normalizeFeatureRoles(allowedRoles);
  if(!internal||internal.tx!==tx||allowed===null)throw new AuthorizationDenied();
  const eligible=grant.roles.filter(role=>allowed.includes(role));
  if(!eligible.length)throw new AuthorizationDenied();
  const fields=new Set([...fieldsFor(internal.profile,eligible)].filter(field=>internal.fields.has(field)));
  const narrowed=Object.freeze({...grant,roles:Object.freeze(eligible)});
  grants.set(narrowed,{...internal,fields});
  return narrowed;
}

type Scalar=string|boolean|number|null;
/** Positive flat DTO contract. Nested/detail children each need their own scoped projection.
 * No raw SQL rows, spread objects, arbitrary metadata, credentials, or free text are copied.
 * The caller must resolve row ownership to the same request scope before projection.
 */
export function projectAuthorizedRecord(tx:Transaction,grant:AccessGrant,row:Readonly<Record<string,unknown>>):Readonly<Record<string,Scalar>> {
  const internal=grants.get(grant);
  if(!internal||internal.tx!==tx||internal.profile!==row.profile||row.orgId!==grant.orgId||
     (grant.projectIds.length>0&&(!validId(row.projectId)||!grant.projectIds.includes(row.projectId)))||
     (grant.warehouseIds.length>0&&(!validId(row.warehouseId)||!grant.warehouseIds.includes(row.warehouseId)))||
     (grant.projectIds.length===0&&row.projectId!=null)||
     (grant.warehouseIds.length===0&&row.warehouseId!=null)||
     (internal.ownMaker!==undefined&&row.makerId!==internal.ownMaker)) throw new AuthorizationDenied();
  const result:Record<string,Scalar>={};
  for(const field of internal.fields) {
    if(!Object.hasOwn(row,field)) continue;
    const value=row[field];
    // Decimal quantities and monetary values have one exact API encoding.
    if(/(?:Cents|PriceE4|QuantityE3)$/.test(field)||field==='quantityE3'||field==='version') {
      if(value===null) result[field]=null;
      else if(typeof value==='bigint') result[field]=formatInt64(value);
      else if(typeof value==='string') result[field]=formatInt64(parseInt64(value));
      else if(typeof value==='number'&&Number.isSafeInteger(value)) result[field]=formatInt64(BigInt(value));
      else throw new TypeError('Invalid integer DTO field');
    } else if(typeof value==='bigint') result[field]=formatInt64(value);
    else if(value===null||typeof value==='boolean'||typeof value==='string'||(typeof value==='number'&&Number.isSafeInteger(value))) result[field]=value;
  }
  return Object.freeze(result);
}
