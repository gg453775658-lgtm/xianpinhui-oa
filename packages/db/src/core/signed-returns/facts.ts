import {planSignedReturn,SignedReturnError,type SignedOrigin,type SignedRequest,type SignedHistory,type ReceivableUse} from '@xph/domain';
import type {Transaction} from '../../connection.js';
import {sql} from '../../sql.js';
import type {WarehouseScope} from '../reservation-ledger.js';
import {d2date,d2enum,d2fail,d2id,d2int,d2n,d2object,type Row} from '../compliance-rule.js';
import {signatureHistory} from '../signature-history.js';
import {reasons,type Posted} from '../signature-facts.js';
import {hasSignedReturns} from './schema.js';
export const KINDS=['PHYSICAL_RETURN','VALUE_CORRECTION'] as const;
export type Kind=typeof KINDS[number];
export type Op='REQUESTED'|'APPROVED'|'REJECTED'|'CANCELLED'|'VOIDED'|'POSTED';
export function requestBody(body:unknown){
 const b=d2object(body,['kind','actualDate','proofReference','expectedCorrectionVersion'],['receivedAllocations']);
 const kind=d2enum(b.kind,KINDS),date=d2date(b.actualDate),proof=b.proofReference;
 if(typeof proof!=='string'||!(kind==='PHYSICAL_RETURN'?/^SRET-MAN-20[0-9]{2}-[0-9]{6}$/:/^COR-MAN-20[0-9]{2}-[0-9]{6}$/).test(proof)||proof.endsWith('-000000'))d2fail(400);
 const raw=b.receivedAllocations;if(kind==='VALUE_CORRECTION'&&raw!==undefined||kind==='PHYSICAL_RETURN'&&(!Array.isArray(raw)||raw.length<1||raw.length>200))d2fail(400);
 const picks=(Array.isArray(raw)?raw:[]).map(v=>{const x=d2object(v,['transitLineId','lotId','returnedBaseQtyE3']);return {id:d2id(x.transitLineId),lotId:d2id(x.lotId),qty:d2int(x.returnedBaseQtyE3)};}).sort((a,b)=>a.id.localeCompare(b.id));
 if(new Set(picks.map(x=>x.id)).size!==picks.length)d2fail(400);
 return {kind,date,proof,expected:d2int(b.expectedCorrectionVersion,true),picks};
}
export function decisionBody(body:unknown,op:Exclude<Op,'REQUESTED'>){
 const review=op==='APPROVED'||op==='POSTED',b=d2object(body,['expectedVersion',review?'manualProofReviewed':'reason',...(op==='POSTED'?['expectedCorrectionVersion']:[])]);
 if(review&&b.manualProofReviewed!==true)d2fail(400);
 return {version:d2int(b.expectedVersion,false,2n),reason:review?null:d2enum(b.reason,reasons),expected:op==='POSTED'?d2int(b.expectedCorrectionVersion,true):null};
}
export const requestKind=(k:Kind,picks:readonly {id:string,lotId:string,qty:bigint}[]):SignedRequest=>k==='VALUE_CORRECTION'?{kind:k}:{kind:k,picks};
export function originOf(p:Posted):SignedOrigin{
 return {id:p.request.id,qty:p.plan.qty,gross:p.plan.sale.gross,net:p.plan.sale.net,tax:p.plan.sale.tax,cost:p.plan.cost,fragments:p.plan.lines.map(m=>({id:m.transit.id,lotId:m.transit.lot,qty:m.qty,cost:m.cost}))};
}
const booksByTx=new WeakMap<Transaction,Map<string,ReturnType<typeof signatureHistory>>>();
export async function original(tx:Transaction,w:WarehouseScope,signature:string){
 const [s]=await tx.query(sql`SELECT sku_id FROM delivery_signature_request WHERE id=${signature} AND org_id=${w.orgId} AND project_id=${w.projectId} AND warehouse_id=${w.warehouseId}`);if(!s)d2fail(404);
 const key=[w.orgId,w.projectId,w.warehouseId,d2id(s.sku_id)].join('/'),books=booksByTx.get(tx)??new Map<string,ReturnType<typeof signatureHistory>>();booksByTx.set(tx,books);
 const batch=books.get(key)??signatureHistory(tx,w,[d2id(s.sku_id)]);books.set(key,batch);
 const p=(await batch).postings.get(signature);if(!p)d2fail(404);return p;
}
export async function snapshot(tx:Transaction,s:SignedOrigin,write=false){
 // SQLite withWriteSession owns the write transaction. PostgreSQL takes the
 // per-origin row under SERIALIZABLE: other signoffs never share this lock.
 const q=sql`SELECT generation,last_ms FROM signed_return_guard WHERE signature_id=${s.id}`;
 const [g]=await tx.query(write&&tx.dialect==='postgres'?{...q,postgres:q.postgres+' FOR UPDATE'}:q);if(!g||!await hasSignedReturns(tx))d2fail(503);
 const heads=await tx.query(sql`SELECT h.* FROM signed_return_posting h JOIN posting_event e ON e.id=h.posting_id WHERE h.signature_id=${s.id} ORDER BY h.version`);
 const lines=await tx.query(sql`SELECT l.* FROM signed_return_post_line l JOIN signed_return_posting h ON h.request_id=l.request_id JOIN posting_event e ON e.id=h.posting_id WHERE h.signature_id=${s.id}`);
 const events=await tx.query(sql`SELECT MAX(e.occurred_ms) AS last FROM signed_return_event e JOIN signed_return_request r ON r.id=e.request_id WHERE r.signature_id=${s.id}`);
 const groups=new Map<string,Row[]>();for(const l of lines){const k=d2id(l.request_id),v=groups.get(k)??[];v.push(l);groups.set(k,v);}
 const physical=new Map<string,bigint>();let correction:string|null=null,version=0n,physicalGross=0n,valueGross=0n;
 for(const h of heads){
  const id=d2id(h.request_id),ls=groups.get(id)??[],kind=d2enum(h.kind,KINDS),req=requestKind(kind,ls.map(l=>({id:d2id(l.transit_line_id),lotId:d2id(l.lot_id),qty:d2n(l,'qty_e3')})));
  const p=amount(s,{physical,financialCorrectionId:correction},req,{state:'KNOWN',cash:0n,invoice:0n},true);
  if(d2n(h,'version')!==++version||p.qty!==d2n(h,'qty_e3')||p.gross!==d2n(h,'gross_cents')||p.net!==d2n(h,'net_cents')||p.tax!==d2n(h,'tax_cents')||p.cost!==d2n(h,'cost_cents')||h.prior_correction_id!==correction)d2fail(503);
  for(const [i,l] of ls.entries()){const v=p.lines[i];if(!v||v.beforeQty!==d2n(l,'before_qty')||v.afterQty!==d2n(l,'after_qty')||v.beforeCost!==d2n(l,'before_cost')||v.afterCost!==d2n(l,'after_cost')||v.cost!==d2n(l,'cost_cents'))d2fail(503);physical.set(v.id,v.afterQty);}
  if(kind==='VALUE_CORRECTION'){correction=id;valueGross+=p.gross;}else physicalGross+=p.gross;
 }
 if(version!==d2n(g,'generation'))d2fail(503);
 return {history:{physical,financialCorrectionId:correction},version,physicalGross,valueGross,lastMs:events[0]?.last!=null?d2n(events[0],'last'):d2n(g,'last_ms')};
}
export function amount(s:SignedOrigin,h:SignedHistory,r:SignedRequest,use:ReceivableUse,stored=false){
 // Admitted schema 021 has no cash or invoice consumption capability. A later
 // migration must supply *both* real active-use balances before being admitted.
 try{return planSignedReturn(s,h,r,use);}
 catch(e){if(!(e instanceof SignedReturnError))throw e;d2fail(stored||e.code==='INVALID_HISTORY'||e.code==='INVALID_ORIGIN'?503:e.code==='CREDIT_UNAVAILABLE'?409:422);}
}
