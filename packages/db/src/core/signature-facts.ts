import {isDeliveryEra} from './delivery-stack-schema.js';
import {INVOICE_MIGRATION} from './invoice-reconcile/schema.js';
import {CASH_SCHEMA} from './cash-allocation/balances.js';
import {SIGNED_RETURN_SCHEMA} from './signed-returns/schema.js';
import {hasOutcomeSchema,OUTCOME_SCHEMA} from './outcome-schema.js';
import {outcomeCurrent,transitCurrent,type OutcomeBook,type OutcomeState} from './outcome-facts.js';
import {signatureSaleAmount,signatureTransitAmount,signatureJournal} from '@xph/domain';
import type {Transaction} from '../connection.js';
import {d2date,d2enum,d2fail,d2id,d2int,d2key,d2moment,d2n,d2object,type Row,type TrustedD2Moment} from './compliance-rule.js';
import type {WarehouseScope} from './reservation-ledger.js';
import {hashCommand,stamp} from './reservation-policy.js';

export const SIG_KIND='DELIVERY_SIGNATURE_POSTED',SIG_SCHEMA='20261230001900_core_delivery_signature_receivable';
export const reasons=['PROOF_NOT_CONFIRMED','QUANTITY_DISAGREEMENT','QUALITY_EXCEPTION','STALE_SOURCE','OTHER_REVIEW'] as const;
export const ops=['REQUESTED','APPROVED','REJECTED','CANCELLED','VOIDED','POSTED'] as const;
export type SignatureOp=typeof ops[number];
export type Pick={transitLineId:string,qty:bigint};
export type SigEvent={version:bigint,op:SignatureOp,actor:string,trace:string,ms:bigint,day:string,reason:typeof reasons[number]|null,key:string,hash:string};
export type SigRequest={id:string,source:SignatureSource,settlement:bigint,resolution:bigint,actualDate:string,proof:string,maker:string,created:bigint,trace:string,qty:bigint,lineCount:number,picks:Pick[],events:SigEvent[]};
export type Transit={id:string,out:string,layer:string,lot:string,position:number,expiry:string,qty:bigint,cost:bigint,signed:bigint,signedCost:bigint,rejected?:bigint,returned?:bigint,returnedCost?:bigint};
export type Sale={id:string,order:string,approval:bigint,content:bigint,customer:string,sku:string,unit:string,qty:bigint,gross:bigint,net:bigint,tax:bigint,signed:bigint,grossRecognized:bigint,netRecognized:bigint,version:bigint,lastMs:bigint,lastTrace:string|null};
export type SignatureSource={id:string,reservation:string,sale:Sale,requester:string,day:string,planned:string,ms:bigint,trace:string,qty:bigint,minimum:bigint,version:bigint,signed:bigint,cost:bigint,signedCost:bigint,grossRecognized:bigint,transits:Map<string,Transit>,outcome?:OutcomeState};
export type SignaturePlan=ReturnType<typeof calcPlan>;
export type Posted={request:SigRequest,event:SigEvent,postingId:string,lineId:string,receivableId:string|null,settlement:bigint,recognition:bigint,plan:SignaturePlan};
export type SignatureBook={sources:Map<string,SignatureSource>,sales:Map<string,Sale>,requests:Map<string,SigRequest>,postings:Map<string,Posted>,outcomes:OutcomeBook|null};
const zero=(x:unknown)=>d2int(x,true);
export const resolutionArg=(v:bigint)=>v===0n?{}:{resolution:v};
export function proofReference(v:unknown){if(typeof v!=='string'||!/^POD-MAN-20[0-9]{2}-[0-9]{6}$/.test(v)||v.endsWith('-000000'))d2fail(400);return v;}
export function requestCommand(body:unknown){
 const r=d2object(body,['expectedSettlementVersion','actualReceiptDate','proofKind','proofReference','acceptedAllocations'],['expectedResolutionVersion']);
 if(r.proofKind!=='MANUAL_CUSTOMER_ACK'||!Array.isArray(r.acceptedAllocations)||r.acceptedAllocations.length<1||r.acceptedAllocations.length>200)d2fail(400);
 const picks=r.acceptedAllocations.map(v=>{const a=d2object(v,['transitLineId','acceptedBaseQtyE3']);return {transitLineId:d2id(a.transitLineId),qty:d2int(a.acceptedBaseQtyE3)};});
 if(new Set(picks.map(a=>a.transitLineId)).size!==picks.length)d2fail(400);
 return {settlement:zero(r.expectedSettlementVersion),...resolutionArg(r.expectedResolutionVersion===undefined?0n:zero(r.expectedResolutionVersion)),actualDate:d2date(r.actualReceiptDate),proof:proofReference(r.proofReference),picks};
}
export function decisionCommand(op:Exclude<SignatureOp,'REQUESTED'>,body:unknown){
 const needsReason=['REJECTED','CANCELLED','VOIDED'].includes(op),manual=op==='APPROVED'||op==='POSTED';
 const r=d2object(body,['expectedVersion',...(needsReason?['reason']:[]),...(manual?['manualProofReviewed']:[]),...(op==='POSTED'?['expectedSettlementVersion','expectedSaleRecognitionVersion']:[])],op==='POSTED'?['expectedResolutionVersion']:[]);
 if(manual&&r.manualProofReviewed!==true)d2fail(400);
 const version=d2int(r.expectedVersion,false,2n);
 return {version,reason:needsReason?d2enum(r.reason,reasons):null,manual,settlement:op==='POSTED'?zero(r.expectedSettlementVersion):null,recognition:op==='POSTED'?zero(r.expectedSaleRecognitionVersion):null,...resolutionArg(op==='POSTED'&&r.expectedResolutionVersion!==undefined?zero(r.expectedResolutionVersion):0n)};
}
export type RequestCommand=ReturnType<typeof requestCommand>;
export type DecisionCommand=ReturnType<typeof decisionCommand>;
export function canonicalPicks(source:SignatureSource,picks:readonly Pick[]){
 if(picks.some(p=>!source.transits.has(p.transitLineId)))d2fail(422);
 return [...picks].sort((a,b)=>source.transits.get(a.transitLineId)!.position-source.transits.get(b.transitLineId)!.position);
}
export function commandHash(w:WarehouseScope,actor:string,op:SignatureOp,sourceId:string,id:string|null,args:RequestCommand|DecisionCommand){
 return hashCommand([w.orgId,w.projectId,w.warehouseId,actor,op,sourceId,id,args]);
}
export function validReceiptDate(source:SignatureSource,actual:string,observedDay:string,picks:readonly Pick[]){
 if(actual<source.day||actual>observedDay)d2fail(422);
 const start=Date.parse(actual+'T00:00:00Z');
 for(const p of picks){const t=source.transits.get(p.transitLineId);if(!t||actual>=t.expiry||BigInt(Date.parse(t.expiry+'T00:00:00Z')-start)<source.minimum*86400000n)d2fail(422);}
}
export function acceptedQuantity(picks:readonly Pick[]){
 const qty=picks.reduce((sum,p)=>sum+p.qty,0n);if(qty<1n||qty>9223372036854775807n)d2fail(422);return qty;
}
export function calcPlan(source:SignatureSource,picks:readonly Pick[]){
 const qty=acceptedQuantity(picks);
 if(qty>source.qty-source.signed||qty>source.sale.qty-source.sale.signed)d2fail(422);
 const sale=signatureSaleAmount(source.sale.qty,source.sale.gross,source.sale.net,source.sale.signed,qty);
 const lines=canonicalPicks(source,picks).map(p=>{
  const t=source.transits.get(p.transitLineId)!;if(p.qty>t.qty-t.signed)d2fail(422);
  const cost=signatureTransitAmount(t.qty,t.cost,t.signed,p.qty);return {transit:t,qty:p.qty,...cost};
 });
 const cost=lines.reduce((s,p)=>s+p.cost,0n);
 return {qty,sale,cost,lines,journal:signatureJournal(sale.gross,sale.net,sale.tax,cost)};
}
export function currentPlan(source:SignatureSource,picks:readonly Pick[]){
 if(picks.some(p=>{const t=source.transits.get(p.transitLineId);return !t||p.qty>t.qty-t.signed-transitCurrent(t).rejected;}))d2fail(422);
 return calcPlan(source,picks);
}
export function matchesResolution(source:SignatureSource,v:bigint){return v===outcomeCurrent(source);}
export function last(q:SigRequest){const e=q.events.at(-1);if(!e)d2fail(503);return e;}
export const status=(e:SignatureOp)=>e==='REQUESTED'?'PENDING':e;
export function checkTime(source:SignatureSource,now:TrustedD2Moment,event?:SigEvent){
 if(now.ms<source.ms||now.ms<source.sale.lastMs||now.ms<(source.outcome?.lastMs??0n)||now.ms<(source.outcome?.lastRequestMs??0n)||event&&now.ms<event.ms)d2fail(409);
}
export function eventFromRow(r:Row):SigEvent{
 const op=d2enum(r.operation,ops),reason=r.reason===null?null:d2enum(r.reason,reasons),version=d2n(r,'version'),actor=d2id(r.actor_id),trace=d2id(r.trace),ms=d2n(r,'occurred_ms'),day=d2date(r.business_day),key=d2key(r.idem_key),hash=String(r.request_hash);
 if(!stamp(ms)||d2moment(()=>Number(ms)).day!==day||!(/^[a-f0-9]{64}$/).test(hash)||r.command_trace!==trace||r.command_actor!==actor||r.command_op!==op||d2n(r,'manual_reviewed')!==(['APPROVED','POSTED'].includes(op)?1n:0n)||(['REJECTED','CANCELLED','VOIDED'].includes(op)!==(reason!==null)))d2fail(503);
 return {version,op,actor,trace,ms,day,reason,key,hash};
}
export async function hasSignatureSchema(tx:Transaction){
 const tables="'delivery_signature_request','delivery_signature_request_line','delivery_signature_event','delivery_signature_command','delivery_signature_posting','delivery_signature_post_line','receivable_open_item','signature_guard'",views="'s19_dispatch_source','s19_transit_source','s19_expected_journal'";
 const sqlite="SELECT COUNT(*) FROM sqlite_master WHERE (type='table' AND name IN ("+tables+")) OR (type='view' AND name IN ("+views+"))";
 const pg="SELECT COUNT(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND ((c.relkind='r' AND c.relname IN ("+tables+")) OR (c.relkind='v' AND c.relname IN ("+views+")))";
 const base='SELECT (SELECT MAX(migration_name) FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL) AS latest, (';
 const [r]=await tx.query({sqlite:base+sqlite+') AS present',postgres:base+pg+') AS present',values:[]});
 if(!r||typeof r.latest!=='string')d2fail(503);const qty=d2n(r,'present');
 if(r.latest<SIG_SCHEMA&&qty===0n)return false;
 if((r.latest!==SIG_SCHEMA&&r.latest!==OUTCOME_SCHEMA&&r.latest!==SIGNED_RETURN_SCHEMA&&r.latest!==CASH_SCHEMA&&r.latest!==INVOICE_MIGRATION&&!isDeliveryEra(r.latest))||qty!==11n)d2fail(503);if((r.latest===OUTCOME_SCHEMA||r.latest===SIGNED_RETURN_SCHEMA||r.latest===CASH_SCHEMA||r.latest===INVOICE_MIGRATION||isDeliveryEra(r.latest))&&!await hasOutcomeSchema(tx))d2fail(503);return true;
}
