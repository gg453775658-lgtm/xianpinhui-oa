import {rejectedReturnCost,transitQuantities,outcomeStatus} from '@xph/domain';
import {d2date,d2enum,d2fail,d2id,d2int,d2key,d2moment,d2n,d2object,type Row,type TrustedD2Moment} from './compliance-rule.js';
import {hashCommand,stamp} from './reservation-policy.js';
import type {SignatureSource,Transit} from './signature-facts.js';
import type {WarehouseScope} from './reservation-ledger.js';
export const RETURN_KIND='DELIVERY_REJECT_RETURN_POSTED';
export const refusalReasons=['QUANTITY_DISAGREEMENT','PACKAGE_DAMAGE','QUALITY_EXCEPTION','EXPIRY_EXCEEDED','CUSTOMER_REFUSES','OTHER_REVIEW'] as const;
export const workflowReasons=['PROOF_NOT_CONFIRMED','QUANTITY_DISAGREEMENT','QUALITY_EXCEPTION','STALE_SOURCE','OTHER_REVIEW'] as const;
export const outcomeOps=['REQUESTED','CONFIRMED','APPROVED','REJECTED','CANCELLED','VOIDED','POSTED'] as const;
export type OutcomeOp=typeof outcomeOps[number];
export type Kind='REFUSAL'|'RETURN';
export type DecisionReason=typeof workflowReasons[number];
export type RefusalPick={transitLineId:string,qty:bigint,reason:typeof refusalReasons[number]};
export type ReturnPick={refusalLineId:string,lotId:string,qty:bigint};
export type Input={settlement:bigint,resolution:bigint,date:string,proof:string};
export type RefusalInput=Input&{picks:RefusalPick[]};
export type ReturnInput=Input&{picks:ReturnPick[]};
export type Decision={version:bigint,reason:DecisionReason|null,manual:boolean,settlement:bigint|null,resolution:bigint|null};
export type OutcomeEvent={version:bigint,op:OutcomeOp,actor:string,trace:string,ms:bigint,day:string,reason:DecisionReason|null,key:string,hash:string};
export interface RequestBase extends Input {id:string;source:SignatureSource;maker:string;created:bigint;trace:string;qty:bigint;events:OutcomeEvent[]}
export type RefusalLine=RefusalPick&{id:string;returned:bigint};
export type Refusal=RequestBase&{kind:'REFUSAL';lines:RefusalLine[]};
export type ReturnLine=ReturnPick&{id:string;transitLineId:string};
export type Returned=RequestBase&{kind:'RETURN';parent:Refusal;lines:ReturnLine[]};
export type OutcomeRequest=Refusal|Returned;
export type ReturnedLayer={id:string;request:Returned;line:ReturnLine;transit:Transit;goodsReceiptId:string;event:OutcomeEvent;postingId:string;cost:bigint;before:bigint;after:bigint;beforeCost:bigint;afterCost:bigint};
export type ReturnPosting={request:Returned;event:OutcomeEvent;postingId:string;sourceLineId:string;cost:bigint;layers:ReturnedLayer[]};
export type OutcomeBook={refusals:Map<string,Refusal>;returns:Map<string,Returned>;postings:Map<string,ReturnPosting>;layers:Map<string,ReturnedLayer>};
export type OutcomeState={version:bigint;resolution:bigint;lastMs:bigint;lastTrace:string;lastRequestMs:bigint;rejected:bigint;returned:bigint;pendingRefusals:number;pendingReturns:number;approvedReturns:number;pendingSignatureRequests:number;approvedSignatureRequests:number};
export const emptyOutcomes=():OutcomeBook=>({refusals:new Map(),returns:new Map(),postings:new Map(),layers:new Map()});
export const outcomeCurrent=(s:SignatureSource)=>s.outcome?.resolution??0n;
export const transitCurrent=(t:Transit)=>({rejected:t.rejected??0n,returned:t.returned??0n,returnedCost:t.returnedCost??0n});
export function sourceQuantities(s:SignatureSource){
 return {...transitQuantities(s.qty,s.signed,s.outcome?.rejected??0n,s.outcome?.returned??0n),
  ...outcomeStatus(s.qty,s.signed,s.outcome?.rejected??0n,s.outcome?.returned??0n),
  outcomeVersion:s.outcome?.version??s.version,resolutionVersion:outcomeCurrent(s),
  pendingRefusals:s.outcome?.pendingRefusals??0,pendingReturns:s.outcome?.pendingReturns??0,approvedReturns:s.outcome?.approvedReturns??0,pendingSignatureRequests:s.outcome?.pendingSignatureRequests??0,approvedSignatureRequests:s.outcome?.approvedSignatureRequests??0};
}
export function transitShape(t:Transit){const {rejected,returned}=transitCurrent(t);return {...transitQuantities(t.qty,t.signed,rejected,returned),...outcomeStatus(t.qty,t.signed,rejected,returned)};}
export function manualProof(v:unknown,kind:Kind){
 const p=kind==='REFUSAL'?/^POD-MAN-20[0-9]{2}-[0-9]{6}$/:/^RTR-MAN-20[0-9]{2}-[0-9]{6}$/;
 if(typeof v!=='string'||!p.test(v)||v.endsWith('-000000'))d2fail(400);return v;
}
const zero=(x:unknown)=>d2int(x,true);
function versions(r:Row){return {settlement:zero(r.expectedSettlementVersion),resolution:zero(r.expectedResolutionVersion)};}
export function refusalInput(v:unknown):RefusalInput{
 const r=d2object(v,['actualRefusalDate','proofKind','proofReference','expectedSettlementVersion','expectedResolutionVersion','rejectedAllocations']);
 if(r.proofKind!=='MANUAL_CUSTOMER_REFUSAL'||!Array.isArray(r.rejectedAllocations)||r.rejectedAllocations.length<1||r.rejectedAllocations.length>200)d2fail(400);
 const picks=r.rejectedAllocations.map(x=>{const v=d2object(x,['transitLineId','rejectedBaseQtyE3','reason']);return {transitLineId:d2id(v.transitLineId),qty:d2int(v.rejectedBaseQtyE3),reason:d2enum(v.reason,refusalReasons)};});
 if(new Set(picks.map(x=>x.transitLineId)).size!==picks.length)d2fail(400);
 return {...versions(r),date:d2date(r.actualRefusalDate),proof:manualProof(r.proofReference,'REFUSAL'),picks};
}
export function returnInput(v:unknown):ReturnInput{
 const r=d2object(v,['actualReturnDate','returnProofReference','expectedSettlementVersion','expectedResolutionVersion','receivedAllocations']);
 if(!Array.isArray(r.receivedAllocations)||r.receivedAllocations.length<1||r.receivedAllocations.length>200)d2fail(400);
 const picks=r.receivedAllocations.map(x=>{const v=d2object(x,['refusalLineId','lotId','returnedBaseQtyE3']);return {refusalLineId:d2id(v.refusalLineId),lotId:d2id(v.lotId),qty:d2int(v.returnedBaseQtyE3)};});
 if(new Set(picks.map(x=>x.refusalLineId)).size!==picks.length)d2fail(400);
 return {...versions(r),date:d2date(r.actualReturnDate),proof:manualProof(r.returnProofReference,'RETURN'),picks};
}
export function decisionInput(op:OutcomeOp,v:unknown):Decision{
 const manual=['CONFIRMED','APPROVED','POSTED'].includes(op),needsReason=['REJECTED','CANCELLED','VOIDED'].includes(op),post=op==='POSTED';
 const r=d2object(v,['expectedVersion',...(manual?['manualProofReviewed']:[]),...(needsReason?['reason']:[]),...(post?['expectedSettlementVersion','expectedResolutionVersion']:[])]);
 if(manual&&r.manualProofReviewed!==true)d2fail(400);
 return {version:d2int(r.expectedVersion,false,2n),manual,reason:needsReason?d2enum(r.reason,workflowReasons):null,settlement:post?zero(r.expectedSettlementVersion):null,resolution:post?zero(r.expectedResolutionVersion):null};
}
export function lastOutcome(q:OutcomeRequest){const e=q.events.at(-1);if(!e)d2fail(503);return e;}
export function canonicalRefusal(d:SignatureSource,picks:readonly RefusalPick[]){
 if(picks.some(p=>!d.transits.has(p.transitLineId)))d2fail(422);
 return [...picks].sort((a,b)=>d.transits.get(a.transitLineId)!.position-d.transits.get(b.transitLineId)!.position);
}
export function canonicalReturn(f:Refusal,picks:readonly ReturnPick[]){
 const byId=new Map(f.lines.map(l=>[l.id,l]));
 const lines=picks.map(p=>{const f0=byId.get(p.refusalLineId),t=f0&&f.source.transits.get(f0.transitLineId);if(!f0||!t||t.lot!==p.lotId)d2fail(422);return {p,t};});
 return lines.sort((a,b)=>a.t.position-b.t.position).map(x=>x.p);
}
export function requestArgs(q:OutcomeRequest){
 const {settlement,resolution,date,proof}=q;
 return q.kind==='REFUSAL'?{settlement,resolution,date,proof,picks:canonicalRefusal(q.source,q.lines.map(({transitLineId,qty,reason})=>({transitLineId,qty,reason})))}:
 {settlement,resolution,date,proof,picks:canonicalReturn(q.parent,q.lines.map(({refusalLineId,lotId,qty})=>({refusalLineId,lotId,qty})))};
}
export function outcomeHash(w:WarehouseScope,actor:string,kind:Kind,op:OutcomeOp,target:string,id:string|null,args:RefusalInput|ReturnInput|Decision){
 return hashCommand([w.orgId,w.projectId,w.warehouseId,actor,kind,op,target,id,args]);
}
export function qtyTotal(picks:readonly {qty:bigint}[]){
 const q=picks.reduce((s,x)=>s+x.qty,0n);if(q<1n||q>9223372036854775807n)d2fail(422);return q;
}
export function checkOutcomeTime(d:SignatureSource,now:TrustedD2Moment,event?:OutcomeEvent){
 if(now.ms<d.ms||now.ms<d.sale.lastMs||now.ms<(d.outcome?.lastMs??0n)||now.ms<(d.outcome?.lastRequestMs??0n)||event&&now.ms<event.ms)d2fail(409);
}
export function eligibleSource(d:SignatureSource,input:Input){
 if(input.settlement!==d.version||input.resolution!==outcomeCurrent(d))d2fail(409);
}
export function checkActualDate(q:OutcomeRequest,day:string){
 if(q.date<q.source.day||q.date>day||q.kind==='RETURN'&&q.date<q.parent.date)d2fail(422);
}
export function validateRemaining(q:OutcomeRequest){
 if(q.kind==='REFUSAL'){
  for(const p of q.lines){const t=q.source.transits.get(p.transitLineId);if(!t||p.qty>t.qty-t.signed-transitCurrent(t).rejected)d2fail(422);}
 }else{
  if(lastOutcome(q.parent).op!=='CONFIRMED')d2fail(422);
  const p=new Map(q.parent.lines.map(x=>[x.id,x]));
  for(const l of q.lines){const f=p.get(l.refusalLineId),t=q.source.transits.get(l.transitLineId);if(!f||!t||f.transitLineId!==l.transitLineId||l.lotId!==t.lot||l.qty>f.qty-f.returned)d2fail(422);}
 }
}
export function returnPlan(q:Returned){
 validateRemaining(q);
 const lines=q.lines.map(l=>{const t=q.source.transits.get(l.transitLineId)!;
  if(l.qty>transitCurrent(t).rejected-transitCurrent(t).returned||l.qty>t.qty-t.signed-transitCurrent(t).returned)d2fail(422);
  return {line:l,transit:t,...rejectedReturnCost(t.qty,t.cost,transitCurrent(t).returned,l.qty)};});
 const cost=lines.reduce((sum,l)=>sum+l.cost,0n);if(cost>9223372036854775807n)d2fail(422);return {lines,cost};
}
export function eventRow(r:Row):OutcomeEvent{
 const op=d2enum(r.operation,outcomeOps),version=d2n(r,'version'),actor=d2id(r.actor_id),trace=d2id(r.event_trace),ms=d2n(r,'occurred_ms'),day=d2date(r.business_day),key=d2key(r.idem_key),hash=String(r.request_hash);
 const reason=r.reason===null?null:d2enum(r.reason,workflowReasons);
 if(!stamp(ms)||d2moment(()=>Number(ms)).day!==day||!(/^[a-f0-9]{64}$/).test(hash)||r.command_trace!==trace||r.command_actor!==actor||r.command_op!==op||d2n(r,'manual_reviewed')!==(['APPROVED','CONFIRMED','POSTED'].includes(op)?1n:0n)||(['REJECTED','CANCELLED','VOIDED'].includes(op)!==(reason!==null)))d2fail(503);
 return {version,op,actor,trace,ms,day,reason,key,hash};
}
