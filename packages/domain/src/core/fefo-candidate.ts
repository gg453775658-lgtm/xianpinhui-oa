/**
 * [候选/未发布] OA-014-B pure FEFO planning only.
 * Caller MUST prove all source/scope/evaluation identities using authorized real
 * stock, policy, evidence and file checks. No route, authorization, quality
 * determination, inventory balance, reservation, dispatch, posting or sale here.
 * An incomplete source scan cannot establish global FEFO order.
 */
const MAX=9223372036854775807n;
export const FEFO_MAX_LAYERS=200;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
export class FefoCandidateError extends Error {
  constructor(readonly code:'INVALID_SCOPE'|'INVALID_QUANTITY'|'INVALID_DATE'|'DUPLICATE_LAYER'|'INVALID_INPUT'){super('Invalid isolated FEFO candidate input');}
}
type Identity={readonly orgId:string;readonly projectId:string;readonly warehouseId:string;readonly skuId:string;readonly baseUnitId:string;readonly baseUnitVersion:bigint};
export type FefoCandidateScope=Identity&{readonly projectKind:'BUSINESS'|'COMMON_POOL'};
export interface FefoCandidateLayer extends Identity {
  readonly stockProjectId:string;readonly layerId:string;readonly lotId:string;
  /** Already verified by the future trusted caller, not computed by this planner. */
  readonly candidateBaseQtyE3:bigint;
  readonly captureDay:string;
  readonly expiryExclusive:string|null;
  readonly historicalBucket:'QUALIFIED'|'QUARANTINE';
  /** Explicit trusted-input category; no user-supplied or inferred current approval. */
  readonly evaluation:'VERIFIED_ELIGIBLE'|'NOT_ELIGIBLE'|'UNVERIFIED';
  readonly evaluatedDay:string|null;
}
export interface FefoCandidateInput{
  readonly scope:FefoCandidateScope;
  readonly trustedDay:string;
  readonly requestedBaseQtyE3:bigint;
  readonly completeAuthorizedScan:boolean;
  readonly layers:readonly FefoCandidateLayer[];
}
export interface FefoCandidateAllocation{
  readonly layerId:string;readonly lotId:string;readonly baseQtyE3:bigint;
  readonly expiryExclusive:string;readonly captureDay:string;
}
export interface FefoCandidateResult{
  readonly status:'CANDIDATE_ONLY'|'INSUFFICIENT'|'INCOMPLETE';
  readonly requestedBaseQtyE3:bigint;readonly plannedBaseQtyE3:bigint|null;
  readonly unplannedBaseQtyE3:bigint|null;
  readonly allocations:readonly FefoCandidateAllocation[];
  readonly notReservation:true;readonly notDispatch:true;readonly notPosted:true;
  readonly notSaleEligibilityDecision:true;
}
function id(x:unknown):x is string{return typeof x==='string'&&x.length===36&&UUID.test(x);}
function amount(x:unknown,positive=false):x is bigint{return typeof x==='bigint'&&x>=0n&&x<=MAX&&(!positive||x>0n);}
function identity(x:Identity){
  if(!x||![x.orgId,x.projectId,x.warehouseId,x.skuId,x.baseUnitId].every(id)||!amount(x.baseUnitVersion,true))throw new FefoCandidateError('INVALID_SCOPE');
}
function day(s:unknown):s is string{
  if(typeof s!=='string'||s.length!==10||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;
  const year=Number(s.slice(0,4)),month=Number(s.slice(5,7)),d=Number(s.slice(8,10));
  if(year<1||month<1||month>12||d<1)return false;
  const leap=year%4===0&&(year%100!==0||year%400===0);
  const days=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31];
  return d<=days[month-1]!;
}
function same(a:Identity,b:Identity){return a.orgId===b.orgId&&a.projectId===b.projectId&&a.warehouseId===b.warehouseId&&a.skuId===b.skuId&&a.baseUnitId===b.baseUnitId&&a.baseUnitVersion===b.baseUnitVersion;}
function compare(a:string,b:string){return a===b?0:a<b?-1:1;}
function result(status:FefoCandidateResult['status'],requested:bigint,remaining:bigint,allocations:FefoCandidateAllocation[]):FefoCandidateResult{
  return Object.freeze({status,requestedBaseQtyE3:requested,plannedBaseQtyE3:status==='INCOMPLETE'?null:requested-remaining,unplannedBaseQtyE3:status==='INCOMPLETE'?null:remaining,allocations:Object.freeze(allocations.map(x=>Object.freeze(x))),notReservation:true,notDispatch:true,notPosted:true,notSaleEligibilityDecision:true});
}
/** Pure, deterministic internal stock planning. Never use for sale/dispatch or
 * expose client-supplied 'VERIFIED_ELIGIBLE' values at a future HTTP boundary. */
export function planFefoCandidate(input:FefoCandidateInput):FefoCandidateResult{
  if(!input||typeof input.completeAuthorizedScan!=='boolean'||!Array.isArray(input.layers))throw new FefoCandidateError('INVALID_INPUT');
  identity(input.scope);
  if(input.scope.projectKind!=='BUSINESS'&&input.scope.projectKind!=='COMMON_POOL')throw new FefoCandidateError('INVALID_SCOPE');
  if(!amount(input.requestedBaseQtyE3,true))throw new FefoCandidateError('INVALID_QUANTITY');
  if(!day(input.trustedDay))throw new FefoCandidateError('INVALID_DATE');
  const requested=input.requestedBaseQtyE3;
  // Never allocate from a truncated page or prefix of a larger candidate set.
  if(!input.completeAuthorizedScan||input.layers.length>FEFO_MAX_LAYERS)return result('INCOMPLETE',requested,requested,[]);
  const layerIds=new Set<string>();
  const candidates:({readonly expiryExclusive:string}&FefoCandidateLayer)[]=[];
  for(const l of input.layers){
    identity(l);
    if(!id(l.layerId)||!id(l.lotId)||!id(l.stockProjectId)||!same(input.scope,l)||l.stockProjectId!==input.scope.projectId)throw new FefoCandidateError('INVALID_SCOPE');
    if(layerIds.has(l.layerId))throw new FefoCandidateError('DUPLICATE_LAYER');
    layerIds.add(l.layerId);
    if(!amount(l.candidateBaseQtyE3))throw new FefoCandidateError('INVALID_QUANTITY');
    if(!day(l.captureDay)||l.expiryExclusive!==null&&!day(l.expiryExclusive)||l.evaluatedDay!==null&&!day(l.evaluatedDay))throw new FefoCandidateError('INVALID_DATE');
    if(l.historicalBucket!=='QUALIFIED'&&l.historicalBucket!=='QUARANTINE'||l.evaluation!=='VERIFIED_ELIGIBLE'&&l.evaluation!=='NOT_ELIGIBLE'&&l.evaluation!=='UNVERIFIED')throw new FefoCandidateError('INVALID_INPUT');
    // Historical quality is not current sale eligibility. A quarantined layer
    // cannot be upgraded by this planner, regardless of supplied evaluation.
    if(l.historicalBucket!=='QUALIFIED'||l.evaluation!=='VERIFIED_ELIGIBLE'||l.evaluatedDay!==input.trustedDay||l.captureDay>input.trustedDay||l.expiryExclusive===null||l.expiryExclusive<=input.trustedDay||l.candidateBaseQtyE3===0n)continue;
    candidates.push({...l,expiryExclusive:l.expiryExclusive});
  }
  // ISO civil dates and canonical lower-case UUIDs sort in byte order.
  // Do not use locale-dependent comparisons or reorder the caller's input.
  candidates.sort((a,b)=>compare(a.expiryExclusive,b.expiryExclusive)||compare(a.captureDay,b.captureDay)||compare(a.layerId,b.layerId));
  let remaining=requested;const allocations:FefoCandidateAllocation[]=[];
  for(const l of candidates){
    if(remaining===0n)break;
    const qty=l.candidateBaseQtyE3<remaining?l.candidateBaseQtyE3:remaining;
    allocations.push({layerId:l.layerId,lotId:l.lotId,baseQtyE3:qty,expiryExclusive:l.expiryExclusive,captureDay:l.captureDay});remaining-=qty;
  }
  // Sum never exceeds the explicitly requested int64. No aggregate overflow
  // if actual layers together are greater than a per-command int64 capacity.
  return result(remaining===0n?'CANDIDATE_ONLY':'INSUFFICIENT',requested,remaining,allocations);
}
