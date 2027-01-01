import {hasInvoiceSchema} from './invoice-reconcile/schema.js';
import {matchedForItems} from './invoice-reconcile/facts.js';
import {hasCashSchema,netCashAllocatedForItems} from './cash-allocation/balances.js';
import {creditsForAr} from './signed-returns/projections.js';
import {hasSignedReturns} from './signed-returns/schema.js';
import type {AuthSessions} from '../session.js';
import type {Transaction} from '../connection.js';
import {sql,type SqlStatement} from '../sql.js';
import {authorize,projectAuthorizedRecord,type AccessGrant} from '../authorization.js';
import {d2fail,d2id,d2moment,d2n,d2page,type D2Session,type Row,type TrustedD2Moment} from './compliance-rule.js';
import type {WarehouseScope} from './reservation-ledger.js';
import {boundIds} from './reservation-ledger.js';
import {page} from './stock-reservation.js';
import {signatureHistory} from './signature-history.js';
import {signatureGate,signatureVisible,signatureActorsCurrent} from './signature-write.js';
import {currentPlan,checkTime,hasSignatureSchema,last,status,type SignatureBook,type SigRequest,type SignatureSource,type Posted} from './signature-facts.js';
import {stamp} from './reservation-policy.js';
import {outcomeCurrent,sourceQuantities,transitShape} from './outcome-facts.js';

function one(b:SqlStatement,id:string){return {sqlite:'SELECT id FROM ('+b.sqlite+') a WHERE id=?',postgres:'SELECT id FROM ('+b.postgres+') a WHERE id=$'+(b.values.length+1),values:[...b.values,id]};}
const dto=(tx:Transaction,g:AccessGrant,w:WarehouseScope,v:Record<string,unknown>)=>projectAuthorizedRecord(tx,g,{profile:'DELIVERY_SIGNATURE',...w,...v});
const common=(d:SignatureSource)=>({dispatchId:d.id,reservationId:d.reservation,saleId:d.sale.order,saleLineId:d.sale.id,customerId:d.sale.customer,skuId:d.sale.sku,baseUnitId:d.sale.unit,baseUnitVersion:1n,dispatchBusinessDay:d.day,plannedDeliveryDate:d.planned});
type SourceSummary={pending:number,lastEventMs:bigint};
function sourceSummaries(b:SignatureBook){
 const summaries=new Map<string,SourceSummary>();
 for(const q of b.requests.values()){
  const k=q.source.id,e=last(q),summary=summaries.get(k)??{pending:0,lastEventMs:0n};
  if(e.op==='REQUESTED'||e.op==='APPROVED')summary.pending++;
  if(e.ms>summary.lastEventMs)summary.lastEventMs=e.ms;summaries.set(k,summary);
 }
 return summaries;
}
function shapeSource(tx:Transaction,g:AccessGrant,w:WarehouseScope,d:SignatureSource,summary:SourceSummary|undefined,now:TrustedD2Moment){
 checkTime(d,now);if(summary&&summary.lastEventMs>now.ms)d2fail(409);const pending=summary?.pending??0;
 return {...dto(tx,g,w,{...common(d),id:d.id,dispatchSettlementVersion:d.version,saleRecognitionVersion:d.sale.version,dispatchedBaseQtyE3:d.qty,signedBaseQtyE3:d.signed,remainingInTransitBaseQtyE3:d.qty-d.signed,...(d.outcome?{...sourceQuantities(d),expectedResolutionVersion:d.outcome.resolution}:{}),pendingRequests:pending,status:d.signed===0n?'IN_TRANSIT':d.signed===d.qty?'FULLY_SIGNED':'PARTIALLY_SIGNED'}),
  allocations:[...d.transits.values()].map(t=>dto(tx,g,w,{transitLineId:t.id,outMoveId:t.out,lotId:t.lot,position:t.position,dispatchedBaseQtyE3:t.qty,signedBaseQtyE3:t.signed,remainingInTransitBaseQtyE3:t.qty-t.signed,...(d.outcome?transitShape(t):{})}))};
}
function recognition(p:Posted|undefined){return p?(p.receivableId?'RECEIVABLE_RECOGNIZED':'ZERO_VALUE_NO_RECEIVABLE'):'NOT_POSTED';}
function shapeRequest(tx:Transaction,g:AccessGrant,w:WarehouseScope,q:SigRequest,b:SignatureBook,now:TrustedD2Moment){
 const e=last(q),p=b.postings.get(q.id);checkTime(q.source,now,e);
 return {...dto(tx,g,w,{...common(q.source),id:q.id,signatureId:q.id,version:e.version,status:status(e.op),lastOperation:e.op,reason:e.reason,proofKind:'MANUAL_CUSTOMER_ACK',proofReference:q.proof,actualReceiptDate:q.actualDate,expectedSettlementVersion:q.settlement,...(q.source.outcome?{expectedResolutionVersion:q.resolution,...sourceQuantities(q.source)}:{}),dispatchSettlementVersion:q.source.version,saleRecognitionVersion:q.source.sale.version,acceptedBaseQtyE3:q.qty,makerId:q.maker,reviewerId:q.events[1]?.op==='APPROVED'?q.events[1].actor:null,requestedAt:stamp(q.created),postedAt:p?stamp(e.ms):null,businessDay:p?e.day:null,receivableCreated:!!p?.receivableId,receivableId:p?.receivableId??null,recognitionState:recognition(p)}),
 allocations:q.picks.map(m=>{const t=q.source.transits.get(m.transitLineId)!;return dto(tx,g,w,{transitLineId:t.id,outMoveId:t.out,position:t.position,lotId:t.lot,acceptedBaseQtyE3:m.qty});})};
}
function preview(q:SigRequest,p:Posted|undefined,eligibleFinance:boolean,actorsCurrent:boolean){
 const d=q.source,e=last(q),versions={expectedVersion:e.version.toString(),expectedSettlementVersion:(p?p.settlement-1n:d.version).toString(),expectedSaleRecognitionVersion:(p?p.recognition-1n:d.sale.version).toString(),...(d.outcome?{expectedResolutionVersion:(p?q.resolution:outcomeCurrent(d)).toString()}: {})};
 const basic={signatureId:q.id,actualReceiptDate:q.actualDate,...versions,recognitionState:recognition(p),isPreview:!p,notPostingPermission:true};
 if(!p&&(e.op!=='APPROVED'||q.settlement!==d.version||q.resolution!==outcomeCurrent(d)))return {...basic,status:e.op!=='APPROVED'?status(e.op):'STALE_SOURCE',canPost:false};
 let plan;try{plan=p?.plan??currentPlan(d,q.picks);}catch{return {...basic,status:'QUANTITY_OR_AMOUNT_REVIEW_REQUIRED',canPost:false};}
 return {...basic,status:p?'POSTED':actorsCurrent?'READY_FOR_FINANCE':'PARTICIPANT_REVIEW_REQUIRED',canPost:!p&&eligibleFinance&&actorsCurrent,grossCents:plan.sale.gross.toString(),netCents:plan.sale.net.toString(),taxCents:plan.sale.tax.toString(),costCents:plan.cost.toString(),receivableId:p?.receivableId??null};
}
export class SignatureReads {
 constructor(readonly sessions:AuthSessions,readonly clock:()=>number=Date.now){}
 async read(a:D2Session,pid:string,wid:string,mode:'SOURCE'|'SIGNATURE'|'PREVIEW',id?:string,limit=50,after=''){
  d2id(pid);d2id(wid);if(id)d2id(id);if(after)d2id(after);d2page(limit);
  return this.sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
   const w={orgId:s.orgId,projectId:pid,warehouseId:wid},g=await signatureGate(tx,s,w),mine=g.roles.every(x=>x==='SALESPERSON')?s.userId:null,now=d2moment(this.clock);
   if(mode==='PREVIEW'&&(!id||!g.roles.some(x=>x==='OWNER'||x==='FINANCE')||!await authorize(tx,s,{action:'project.ledger.read',orgId:w.orgId,projectIds:[pid]})))d2fail(404);
   const base=mode==='SOURCE'?sql`SELECT d.id FROM stock_dispatch d JOIN stock_reservation_request r ON r.id=d.reservation_id WHERE d.org_id=${w.orgId} AND d.project_id=${pid} AND d.warehouse_id=${wid} AND (${mine} IS NULL OR r.requester_id=${mine})`:
    sql`SELECT q.id FROM delivery_signature_request q JOIN stock_reservation_request r ON r.id=q.reservation_id WHERE q.org_id=${w.orgId} AND q.project_id=${pid} AND q.warehouse_id=${wid} AND (${mine} IS NULL OR r.requester_id=${mine})`;
   // PG cannot infer a parameter used only by IS NULL. The equality is on
   // the same typed text; avoid untyped NULL placeholders in this selection.
   const baseTyped={...base,postgres:base.postgres.replace(/(\$\d+) IS NULL/,'$1::text IS NULL')};
   const list=id?{rows:await tx.query(one(baseTyped,id)),total:'1'}:await page(tx,baseTyped,after,limit);
   if(id&&!list.rows.length)d2fail(404);const ids=list.rows.map(x=>d2id(x.id));
   const refs=!ids.length?[]:mode==='SOURCE'?await tx.query(boundIds(sql`SELECT id,sku_id FROM stock_dispatch WHERE org_id=${w.orgId} AND project_id=${pid} AND warehouse_id=${wid} AND id IN (/*BOUND_IDS*/)`,ids)):await tx.query(boundIds(sql`SELECT id,sku_id FROM delivery_signature_request WHERE org_id=${w.orgId} AND project_id=${pid} AND warehouse_id=${wid} AND id IN (/*BOUND_IDS*/)`,ids));
   if(refs.length!==ids.length)d2fail(503);
   const b=await signatureHistory(tx,w,refs.map(r=>d2id(r.sku_id))),summaries=mode==='SOURCE'?sourceSummaries(b):null;
   const items:Readonly<Record<string,unknown>>[]=[];for(const k of ids){
    const q=mode==='SOURCE'?undefined:b.requests.get(k),d=mode==='SOURCE'?b.sources.get(k):q?.source;
    if(!d)d2fail(503);if(!signatureVisible(g,s,d))d2fail(404);
    if(mode==='SOURCE'){items.push(shapeSource(tx,g,w,d,summaries?.get(k),now));continue;}
    if(!q)d2fail(503);
    if(mode==='PREVIEW'){
     const e=last(q),p=b.postings.get(q.id);checkTime(d,now,e);
     const ready=!!p||e.op!=='APPROVED'||q.settlement!==d.version||q.resolution!==outcomeCurrent(d)||await signatureActorsCurrent(tx,w,q,true);
     items.push(preview(q,p,g.roles.includes('FINANCE')&&q.maker!==s.userId&&q.events[1]?.actor!==s.userId,ready));
    }else items.push(shapeRequest(tx,g,w,q,b,now));
   }return id?{item:items[0]}:{items,total:list.total};
  });
 }
 async receivables(a:D2Session,pid:string,id?:string,limit=50,after=''){
  d2id(pid);if(id)d2id(id);if(after)d2id(after);d2page(limit);
  return this.sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
   const g=await authorize(tx,s,{action:'receivable.read',orgId:s.orgId,projectIds:[pid]});if(!g||!await hasSignatureSchema(tx))d2fail(404);
   // Select the authorized project page and its true entire-project total in one
   // snapshot query. Limit before joining the source, preserve a missing source
   // for the integrity checks, and retain the total even past the final cursor.
   let rows:readonly Row[],total:string;
   if(id){
    rows=await tx.query(sql`SELECT z.id,z.signature_id,z.customer_id,z.original_gross_cents,r.warehouse_id,r.sku_id
     FROM receivable_open_item z LEFT JOIN delivery_signature_request r ON r.id=z.signature_id AND r.org_id=z.org_id AND r.project_id=z.project_id
     WHERE z.org_id=${s.orgId} AND z.project_id=${pid} AND z.id=${id}`);
    if(!rows.length)d2fail(404);if(rows.length!==1)d2fail(503);total='1';
   }else{
    const data=await tx.query(sql`WITH totals AS (
      SELECT COUNT(*) AS n FROM receivable_open_item WHERE org_id=${s.orgId} AND project_id=${pid}
     ), page_rows AS (
      SELECT z.id,z.org_id,z.project_id,z.signature_id,z.customer_id,z.original_gross_cents FROM receivable_open_item z
      WHERE z.org_id=${s.orgId} AND z.project_id=${pid} AND z.id>${after} ORDER BY z.id LIMIT ${limit}
     )
     SELECT totals.n AS page_total,z.id,z.signature_id,z.customer_id,z.original_gross_cents,r.warehouse_id,r.sku_id
     FROM totals LEFT JOIN page_rows z ON TRUE LEFT JOIN delivery_signature_request r
       ON r.id=z.signature_id AND r.org_id=z.org_id AND r.project_id=z.project_id ORDER BY z.id`);
    if(!data.length)d2fail(503);const count=d2n(data[0]!,'page_total');if(count<0n)d2fail(503);
    if(data.some(r=>d2n(r,'page_total')!==count))d2fail(503);
    total=count.toString();
    if(data[0]!.id===null){if(data.length!==1)d2fail(503);return {items:[],total};}
    if(data.length>limit||BigInt(data.length)>count||data.some(r=>r.id===null))d2fail(503);rows=data;
   }
   const ids=rows.map(r=>d2id(r.id));
   if(new Set(ids).size!==rows.length||rows.some(r=>r.warehouse_id===null||r.sku_id===null))d2fail(503);
   const scopes=new Map<string,Set<string>>(),byId=new Map<string,Row>();for(const row of rows){const w=d2id(row.warehouse_id),k=d2id(row.sku_id),group=scopes.get(w)??new Set<string>();group.add(k);scopes.set(w,group);byId.set(d2id(row.id),row);}
   const books=new Map<string,SignatureBook>();for(const [warehouse,keys] of scopes)books.set(warehouse,await signatureHistory(tx,{orgId:s.orgId,projectId:pid,warehouseId:warehouse},[...keys]));
   const adjusted=await hasSignedReturns(tx),credits=await creditsForAr(tx,s.orgId,pid,ids);
   const cash=await hasCashSchema(tx),invoice=await hasInvoiceSchema(tx),now=d2moment(this.clock),scope={orgId:s.orgId,projectId:pid};
   const verified=ids.map(k=>{const row=byId.get(k)!,p=books.get(String(row.warehouse_id))?.postings.get(String(row.signature_id));
    if(!p||p.receivableId!==k||p.request.source.sale.customer!==row.customer_id||p.plan.sale.gross!==d2n(row,'original_gross_cents'))d2fail(503);
    checkTime(p.request.source,now,p.event);return {k,p};
   });
   const allocatedPage=cash?await netCashAllocatedForItems(tx,scope,'AR',ids,now.ms):null,matchedPage=invoice?await matchedForItems(tx,scope,'AR',ids):null;
   const items=verified.map(({k,p})=>{
    const a=allocatedPage?.get(k),i=matchedPage?.get(k);if((cash&&a===undefined)||(invoice&&i===undefined))d2fail(503);
    const v=p.plan.sale.gross,c=credits.get(k)??{physical:0n,value:0n,ms:0n},recognized=v-c.physical-c.value,allocated=a??0n,outstanding=recognized-allocated,invoiced=i?.grossCents??0n;
    if(outstanding<0n||invoiced>recognized)d2fail(503);if(c.ms>now.ms)d2fail(409);return projectAuthorizedRecord(tx,g,{profile:'RECEIVABLE',orgId:s.orgId,projectId:pid,id:k,signatureId:p.request.id,dispatchId:p.request.source.id,customerId:p.request.source.sale.customer,originalGrossCents:v,...(adjusted?{physicalReturnGrossCents:c.physical,valueCorrectionGrossCents:c.value,recognizedNetCents:recognized,cashAllocatedCents:allocated}:{}),outstandingCents:outstanding,...(invoice?{invoicedCents:invoiced,uninvoicedCents:recognized-invoiced}:{}),direction:'AR',currency:'CNY',status:outstanding===0n?'CLOSED':'OPEN',dueDate:null,dueDateState:'UNCONFIRMED',settlementCapability:false,cashAllocationCapability:cash&&g.roles.some(r=>r==='OWNER'||r==='FINANCE'),actualReceiptDate:p.request.actualDate,businessDay:p.event.day,postedAt:stamp(p.event.ms)});
   });return id?{item:items[0]}:{items,total};
  });
 }
}
