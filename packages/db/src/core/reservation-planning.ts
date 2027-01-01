import { FEFO_MAX_LAYERS, planFefoCandidate, type FefoCandidateScope, type FefoCandidateLayer, type FefoCandidateResult } from '@xph/domain';
import { d2date, d2fail, type TrustedD2Moment } from './compliance-rule.js';

const MAX = 9223372036854775807n;
const MIN_UTC = 946656000000n;
const MAX_UTC = 253402185599999n;
const DAY = 86400000n;
// The project admits modern operational dates only; UTC+08 civil midnight has
// no DST transitions in that range. UTC day numbers handle leap years and do
// not depend on the OS timezone. No device-supplied epoch or midnight.
export function midnightShanghai(day:string):bigint {
  const canonical = d2date(day);
  if (canonical < '2000-01-01') d2fail(422);
  return BigInt(Date.parse(canonical+'T00:00:00+08:00'));
}
export function unreserved(onHand:bigint, held:bigint):bigint {
  if(typeof onHand!=='bigint'||typeof held!=='bigint'||onHand<0n||onHand>MAX||held<0n||held>onHand)d2fail(503);
  return onHand-held;
}
export interface ShelfTerms {
  readonly minimumRemainingDays:number;
  readonly maxHoldMinutes:number;
  readonly validUntilExclusive:string;
}
export interface CheckedStockLayer extends Omit<FefoCandidateLayer,'candidateBaseQtyE3'> {
  readonly onHand:bigint;
  readonly held:bigint;
}
export interface HoldPlanInput {
  readonly scope:FefoCandidateScope;
  readonly now:TrustedD2Moment;
  readonly plannedDeliveryDate:string;
  readonly terms:ShelfTerms;
  readonly requested:bigint;
  readonly approved:bigint;
  readonly heldOnLine:bigint;
  readonly complete:boolean;
  readonly layers:readonly CheckedStockLayer[];
}
/** Internal final arithmetic only. DB service must independently prove current
 * policy, authorization, full sealed history, original files and live locks
 * twice and append the accepted allocation and its event in one transaction. */
export function planWholeHold(x:HoldPlanInput):{readonly allocations:FefoCandidateResult['allocations'];readonly expiresMs:bigint} {
  if(x.scope.projectKind!=='BUSINESS')d2fail(404);
  const {minimumRemainingDays:min,maxHoldMinutes:minutes,validUntilExclusive}=x.terms;
  if(!Number.isInteger(min)||min<0||min>3660||!Number.isInteger(minutes)||minutes<1||minutes>10080)d2fail(503);
  if(x.now.ms<MIN_UTC||x.now.ms>MAX_UTC)d2fail(409);
  const today=midnightShanghai(x.now.day),delivery=midnightShanghai(x.plannedDeliveryDate),policyEnd=midnightShanghai(validUntilExclusive);
  if(x.now.ms<today||x.now.ms>=today+DAY)d2fail(503);
  if(delivery<today||delivery>=policyEnd)d2fail(422);
  if(!x.complete||x.layers.length>FEFO_MAX_LAYERS)d2fail(409);
  const remaining=unreserved(x.approved,x.heldOnLine);
  if(x.requested<=0n||x.requested>MAX||x.requested>remaining)d2fail(422);
  const layers=x.layers.map(({onHand,held,...layer})=>{
    const amount=unreserved(onHand,held);
    // Historical expiry dates may predate the modern operational clock.
    // Validate the stored date, but don't convert an already excluded old layer
    // to a modern policy timestamp. Its identity/history was still inspected.
    const date=layer.expiryExclusive===null?null:d2date(layer.expiryExclusive);
    const end=date===null||date<=x.plannedDeliveryDate||layer.historicalBucket!=='QUALIFIED'||layer.evaluation!=='VERIFIED_ELIGIBLE'?null:midnightShanghai(date);
    const enough=end!==null&&end>delivery&&end-delivery>=BigInt(min)*DAY;
    return {...layer,candidateBaseQtyE3:amount,evaluation:enough?layer.evaluation:'NOT_ELIGIBLE' as const};
  });
  const result=planFefoCandidate({scope:x.scope,trustedDay:x.now.day,requestedBaseQtyE3:x.requested,completeAuthorizedScan:true,layers});
  if(result.status==='INCOMPLETE')d2fail(409);
  if(result.status!=='CANDIDATE_ONLY')d2fail(422);
  const bounds=[x.now.ms+BigInt(minutes)*60000n,policyEnd,delivery+DAY,...result.allocations.map(a=>midnightShanghai(a.expiryExclusive))];
  const expiresMs=bounds.reduce((a,b)=>a<b?a:b);
  if(expiresMs<=x.now.ms||expiresMs>MAX_UTC)d2fail(422);
  return {allocations:result.allocations,expiresMs};
}
