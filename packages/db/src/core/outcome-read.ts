import type {AuthSessions} from '../session.js';
import type {Transaction} from '../connection.js';
import {sql,type SqlStatement} from '../sql.js';
import {projectAuthorizedRecord,type AccessGrant,type AuthenticatedSubject} from '../authorization.js';
import {d2fail,d2id,d2moment,d2page,type D2Session,type TrustedD2Moment} from './compliance-rule.js';
import {boundIds,type WarehouseScope} from './reservation-ledger.js';
import {page} from './stock-reservation.js';
import {signatureHistory} from './signature-history.js';
import type {SignatureSource} from './signature-facts.js';
import {outcomeGate,sourceVisible,outcomeCommandEligible,outcomeActorsCurrent} from './outcome-write.js';
import {sourceQuantities,transitShape,checkOutcomeTime,checkActualDate,eligibleSource,validateRemaining,lastOutcome,type OutcomeBook,type OutcomeRequest,type Kind,type Refusal} from './outcome-facts.js';
import {stamp} from './reservation-policy.js';

export function byId(b:SqlStatement,id:string){return {sqlite:'SELECT id FROM ('+b.sqlite+') a WHERE id=?',postgres:'SELECT id FROM ('+b.postgres+') a WHERE id=$'+(b.values.length+1),values:[...b.values,id]};}
export async function idPage(tx:Transaction,b:SqlStatement,id:string|undefined,limit:number,after:string){
 const result=id?{rows:await tx.query(byId(b,id)),total:'1'}:await page(tx,b,after,limit);
 if(id&&!result.rows.length)d2fail(404);return result;
}
const common=(d:SignatureSource)=>({dispatchId:d.id,reservationId:d.reservation,saleId:d.sale.order,saleLineId:d.sale.id,customerId:d.sale.customer,skuId:d.sale.sku,baseUnitId:d.sale.unit,baseUnitVersion:1n,dispatchBusinessDay:d.day,plannedDeliveryDate:d.planned,dispatchedBaseQtyE3:d.qty,dispatchSettlementVersion:d.version,expectedResolutionVersion:d.outcome?.resolution??0n,...sourceQuantities(d)});
function shape(tx:Transaction,g:AccessGrant,w:WarehouseScope,v:Record<string,unknown>){
 return projectAuthorizedRecord(tx,g,{profile:g.action==='delivery.refusal.read'?'DELIVERY_REFUSAL':'REJECTED_RETURN',...w,...v});
}
/** Current source/transit quantities belong to the complete physical OUT;
 * only these three refusal fields describe this specific confirmed refusal. */
function refusalAmounts(q:Refusal,confirmed:boolean){
 const returned=q.lines.reduce((a,l)=>a+l.returned,0n);
 return {refusedBaseQtyE3:q.qty,refusalReturnedBaseQtyE3:returned,remainingReturnBaseQtyE3:confirmed?q.qty-returned:0n};
}
function refusalAllocations(tx:Transaction,g:AccessGrant,w:WarehouseScope,q:Refusal,confirmed:boolean){
 return q.lines.map(l=>{const tr=q.source.transits.get(l.transitLineId)!;return shape(tx,g,w,{refusalLineId:l.id,transitLineId:tr.id,outMoveId:tr.out,position:tr.position,lotId:tr.lot,dispatchedBaseQtyE3:tr.qty,...transitShape(tr),refusedBaseQtyE3:l.qty,refusalReturnedBaseQtyE3:l.returned,remainingReturnBaseQtyE3:confirmed?l.qty-l.returned:0n,reason:l.reason});});
}
function refusalSource(tx:Transaction,g:AccessGrant,w:WarehouseScope,q:Refusal){
 return {...shape(tx,g,w,{...common(q.source),id:q.id,refusalId:q.id,status:'CONFIRMED',actualRefusalDate:q.date,proofReference:q.proof,...refusalAmounts(q,true)}),allocations:refusalAllocations(tx,g,w,q,true)};
}
async function readiness(tx:Transaction,s:AuthenticatedSubject,w:WarehouseScope,q:OutcomeRequest,proofs:ReadonlyMap<string,string>,now:TrustedD2Moment,detail:boolean){
 const e=lastOutcome(q);if(e.op!=='REQUESTED'&&e.op!=='APPROVED')return {workflowState:e.op,canConfirm:false,canPost:false};
 try{eligibleSource(q.source,q);}catch{return {workflowState:'STALE_SOURCE',canConfirm:false,canPost:false};}
 try{checkActualDate(q,now.day);validateRemaining(q);}
 catch{return {workflowState:'QUANTITY_OR_PROOF_REVIEW_REQUIRED',canConfirm:false,canPost:false};}
 const owner=proofs.get(q.kind+q.source.id+q.proof);
 if(owner&&owner!==q.id)return {workflowState:'QUANTITY_OR_PROOF_REVIEW_REQUIRED',canConfirm:false,canPost:false};
 // List pages report pending states; perform current participant and acting
 // permission checks on detail only. Never advertise action permission otherwise.
 if(!detail)return {workflowState:e.op==='APPROVED'?'PENDING_POST':'PENDING_REVIEW',currentReadinessEvaluated:false};
 if(!await outcomeActorsCurrent(tx,w,q,e.op==='APPROVED'))return {workflowState:'PARTICIPANT_REVIEW_REQUIRED',canConfirm:false,canPost:false};
 const post=e.op==='APPROVED',action=post?'POSTED':q.kind==='REFUSAL'?'CONFIRMED':'APPROVED';
 const permitted=await outcomeCommandEligible(tx,s,w,q.kind,action,q.source,q);
 return {workflowState:post?'READY_FOR_WAREHOUSE_POST':'READY_FOR_REVIEW',currentReadinessEvaluated:true,canConfirm:!post&&permitted,canPost:post&&permitted};
}
async function shapeRequest(tx:Transaction,g:AccessGrant,s:AuthenticatedSubject,w:WarehouseScope,q:OutcomeRequest,b:OutcomeBook,proofs:ReadonlyMap<string,string>,now:TrustedD2Moment,detail:boolean){
 const e=lastOutcome(q);checkOutcomeTime(q.source,now,e);
 const status=e.op==='REQUESTED'?'PENDING':e.op,ready=await readiness(tx,s,w,q,proofs,now,detail),p=b.postings.get(q.id);
 const base={...common(q.source),id:q.id,version:e.version,status,lastOperation:e.op,reason:e.reason,makerId:q.maker,reviewerId:q.events[1]?.op==='APPROVED'||q.events[1]?.op==='CONFIRMED'?q.events[1].actor:null,expectedSettlementVersion:q.settlement,expectedResolutionVersion:q.resolution,requestedAt:stamp(q.created),...ready};
 if(q.kind==='REFUSAL')return {...shape(tx,g,w,{...base,refusalId:q.id,actualRefusalDate:q.date,proofKind:'MANUAL_CUSTOMER_REFUSAL',proofReference:q.proof,confirmedAt:e.op==='CONFIRMED'?stamp(e.ms):null,...refusalAmounts(q,e.op==='CONFIRMED')}),
  allocations:refusalAllocations(tx,g,w,q,e.op==='CONFIRMED')};
 const posted=new Map(p?.layers.map(l=>[l.line.refusalLineId,l])??[]);
 return {...shape(tx,g,w,{...base,returnRequestId:q.id,refusalId:q.parent.id,actualReturnDate:q.date,returnProofReference:q.proof,proofKind:'MANUAL_WAREHOUSE_RETURN',receivedBaseQtyE3:q.qty,postedAt:p?stamp(e.ms):null,postingId:p?.postingId??null,businessDay:p?e.day:null,...(p?{qualityState:'QUARANTINE_RETURNED_INELIGIBLE',isSellable:false}: {})}),
  allocations:q.lines.map(l=>{const t=q.source.transits.get(l.transitLineId)!,v=posted.get(l.refusalLineId);return shape(tx,g,w,{refusalLineId:l.refusalLineId,transitLineId:t.id,lotId:t.lot,outMoveId:t.out,position:t.position,receivedBaseQtyE3:l.qty,...(v?{returnedLayerId:v.id,returnedBaseQtyE3:l.qty,originalLayerId:t.layer,goodsReceiptId:v.goodsReceiptId}: {})});})};
}
export type OutcomeReadMode='REFUSAL_SOURCE'|'REFUSAL'|'RETURN_SOURCE'|'RETURN';
export class DeliveryOutcomeReads{
 constructor(readonly sessions:AuthSessions,readonly clock:()=>number=Date.now){}
 async read(a:D2Session,pid:string,wid:string,mode:OutcomeReadMode,id?:string,limit=50,after=''){
  d2id(pid);d2id(wid);if(id)d2id(id);if(after)d2id(after);d2page(limit);
  return this.sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
   const w={orgId:s.orgId,projectId:pid,warehouseId:wid},kind:Kind=mode.startsWith('REFUSAL')?'REFUSAL':'RETURN',g=await outcomeGate(tx,s,w,kind),mine=g.roles.every(x=>x==='SALESPERSON')?s.userId:null,now=d2moment(this.clock);
   const base=mode==='REFUSAL_SOURCE'?sql`SELECT d.id FROM stock_dispatch d JOIN stock_reservation_request r ON r.id=d.reservation_id WHERE d.org_id=${w.orgId} AND d.project_id=${pid} AND d.warehouse_id=${wid} AND (${mine} IS NULL OR r.requester_id=${mine})`:
    mode==='RETURN'?sql`SELECT q.id FROM rejected_return_request q JOIN stock_reservation_request r ON r.id=q.reservation_id WHERE q.org_id=${w.orgId} AND q.project_id=${pid} AND q.warehouse_id=${wid} AND (${mine} IS NULL OR r.requester_id=${mine})`:
    mode==='RETURN_SOURCE'?sql`SELECT q.id FROM delivery_refusal_request q JOIN delivery_refusal_event e ON e.request_id=q.id AND e.operation='CONFIRMED' JOIN stock_reservation_request r ON r.id=q.reservation_id WHERE q.org_id=${w.orgId} AND q.project_id=${pid} AND q.warehouse_id=${wid} AND (${mine} IS NULL OR r.requester_id=${mine})`:
     sql`SELECT q.id FROM delivery_refusal_request q JOIN stock_reservation_request r ON r.id=q.reservation_id WHERE q.org_id=${w.orgId} AND q.project_id=${pid} AND q.warehouse_id=${wid} AND (${mine} IS NULL OR r.requester_id=${mine})`;
   const typed={...base,postgres:base.postgres.replace(/(\$\d+) IS NULL/,'$1::text IS NULL')},list=await idPage(tx,typed,id,limit,after),ids=list.rows.map(x=>d2id(x.id));
   if(!ids.length)return {items:[],total:list.total};
   const reference=mode==='REFUSAL_SOURCE'?sql`SELECT id,sku_id FROM stock_dispatch WHERE org_id=${w.orgId} AND project_id=${pid} AND warehouse_id=${wid} AND id IN (/*BOUND_IDS*/)`:
    mode==='RETURN'?sql`SELECT id,sku_id FROM rejected_return_request WHERE org_id=${w.orgId} AND project_id=${pid} AND warehouse_id=${wid} AND id IN (/*BOUND_IDS*/)`:
     sql`SELECT id,sku_id FROM delivery_refusal_request WHERE org_id=${w.orgId} AND project_id=${pid} AND warehouse_id=${wid} AND id IN (/*BOUND_IDS*/)`;
   const refs=await tx.query(boundIds(reference,ids));if(refs.length!==ids.length)d2fail(503);
   const book=await signatureHistory(tx,w,refs.map(x=>d2id(x.sku_id))),b=book.outcomes;if(!b)d2fail(503);
   const proofs=new Map<string,string>();
   for(const q of b.refusals.values())if(lastOutcome(q).op==='CONFIRMED')proofs.set(q.kind+q.source.id+q.proof,q.id);
   for(const p of b.postings.values()){const q=p.request;proofs.set(q.kind+q.source.id+q.proof,q.id);}
   const items:Readonly<Record<string,unknown>>[]=[];
   for(const k of ids){
    if(mode==='REFUSAL_SOURCE'){
     const d=book.sources.get(k);if(!d)d2fail(503);if(!sourceVisible(g,s,d))d2fail(404);checkOutcomeTime(d,now);
     items.push({...shape(tx,g,w,{...common(d),id:d.id}),allocations:[...d.transits.values()].map(t=>shape(tx,g,w,{transitLineId:t.id,outMoveId:t.out,lotId:t.lot,position:t.position,dispatchedBaseQtyE3:t.qty,...transitShape(t)}))});continue;
    }
    const q=mode==='RETURN'?b.returns.get(k):b.refusals.get(k);if(!q)d2fail(503);if(!sourceVisible(g,s,q.source))d2fail(404);checkOutcomeTime(q.source,now,lastOutcome(q));
    if(mode==='RETURN_SOURCE'){if(q.kind!=='REFUSAL'||lastOutcome(q).op!=='CONFIRMED')d2fail(503);items.push(refusalSource(tx,g,w,q));}
    else items.push(await shapeRequest(tx,g,s,w,q,b,proofs,now,!!id));
   }
   return id?{item:items[0]}:{items,total:list.total};
  });
 }
}
