// Scoped factual inputs only. No database, reservations, purchase task creation or money.
import {d2fail} from '../../core/compliance-rule.js';
import {midnightShanghai,unreserved} from '../../core/reservation-planning.js';

const MAX=9223372036854775807n, DAY=86400000n;
const cmp=(a:string,b:string)=>a===b?0:a<b?-1:1;
const checked=(n:bigint)=>{if(n<0n||n>MAX)d2fail(503);return n;};
export interface DemandRow {
 readonly saleId:string;readonly saleLineId:string;readonly skuId:string;readonly baseUnitId:string;
 readonly plannedDeliveryDate:string;readonly approved:bigint;readonly held:bigint;readonly sent:bigint;
 readonly policyState:'VALID'|'UNCONFIGURED'|'REVIEW_REQUIRED';readonly minimumDays:number|null;
}
export interface StockLayer {
 readonly id:string;readonly captureDay:string;readonly expiryExclusive:string;readonly eligible:boolean;
 readonly available:bigint;
}
export function candidateCoverage(lines:readonly DemandRow[],layers:readonly StockLayer[],quarantine:bigint){
 const ordered=[...lines].sort((a,b)=>cmp(a.plannedDeliveryDate,b.plannedDeliveryDate)||cmp(a.saleLineId,b.saleLineId));
 const stock=[...layers].filter(x=>x.eligible).sort((a,b)=>cmp(a.expiryExclusive,b.expiryExclusive)||cmp(a.captureDay,b.captureDay)||cmp(a.id,b.id))
  .map(x=>({...x,left:checked(x.available)}));
 if(new Set(lines.map(x=>x.saleLineId)).size!==lines.length||new Set(layers.map(x=>x.id)).size!==layers.length)d2fail(503);
 let approved=0n,held=0n,dispatched=0n,remaining=0n,known=0n,review=0n,covered=0n,uncovered=0n;
 const rows=ordered.flatMap(line=>{
  const rem=unreserved(checked(line.approved),checked(line.held)+checked(line.sent));
  if(line.sent===line.approved)return [];
  approved+=line.approved;held+=line.held;dispatched+=line.sent;remaining+=rem;
  let coverage:bigint|null=null,missing:bigint|null=null;
  let state:'NO_UNHELD_DEMAND'|'VERIFIED_CANDIDATE'|'REVIEW_REQUIRED'='REVIEW_REQUIRED';
  if(rem===0n){state='NO_UNHELD_DEMAND';coverage=0n;missing=0n;}
  else if(line.policyState==='VALID'&&line.minimumDays!==null){
   const min=line.minimumDays;
   if(!Number.isInteger(min)||min<0||min>3660)d2fail(503);
   known+=rem;let needed=rem;
   const delivery=midnightShanghai(line.plannedDeliveryDate);
   for(const lot of stock){
    if(needed===0n)break;
    if(!lot.left||lot.expiryExclusive<=line.plannedDeliveryDate)continue;
    if(midnightShanghai(lot.expiryExclusive)-delivery<BigInt(min)*DAY)continue;
    const x=lot.left<needed?lot.left:needed;lot.left-=x;needed-=x;
   }
   coverage=rem-needed;missing=needed;covered+=coverage;uncovered+=missing;state='VERIFIED_CANDIDATE';
  }else review+=rem;
  return [{saleId:line.saleId,saleLineId:line.saleLineId,skuId:line.skuId,baseUnitId:line.baseUnitId,
   plannedDeliveryDate:line.plannedDeliveryDate,approvedBaseQtyE3:String(line.approved),heldBaseQtyE3:String(line.held),dispatchedBaseQtyE3:String(line.sent),
   remainingBaseQtyE3:String(rem),policyState:line.policyState,coverageState:state,
   verifiedCandidateCoverageBaseQtyE3:coverage===null?null:String(coverage),knownDemandUncoveredBaseQtyE3:missing===null?null:String(missing)}];
 });
 if(approved-held-dispatched!==remaining||known+review!==remaining||covered+uncovered!==known)d2fail(503);
 const summary={approvedBaseQtyE3:checked(approved).toString(),heldBaseQtyE3:checked(held).toString(),dispatchedBaseQtyE3:checked(dispatched).toString(),remainingBaseQtyE3:checked(remaining).toString(),
  knownDemandUnheldBaseQtyE3:checked(known).toString(),reviewRequiredUnheldBaseQtyE3:checked(review).toString(),verifiedCandidateCoverageBaseQtyE3:checked(covered).toString(),
  knownDemandUncoveredBaseQtyE3:checked(uncovered).toString(),quarantineBaseQtyE3:checked(quarantine).toString(),confirmedInboundBaseQtyE3:null,netPurchaseGapBaseQtyE3:null};
 return {rows,summary,calculationState:review===0n?'COMPLETE' as const:'REVIEW_REQUIRED' as const};
}
