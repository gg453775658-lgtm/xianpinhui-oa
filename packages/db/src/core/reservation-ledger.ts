import {sql,type SqlStatement} from '../sql.js';
import type {Transaction} from '../connection.js';
import {d2fail,d2id,d2key,d2n,type Row} from './compliance-rule.js';
import {addDispatchHistory,hasDispatchSchema,type StockBook} from './dispatch-history.js';
import {unreserved} from './reservation-planning.js';
import {hashCommand,stamp,verifyHistoricalPolicies} from './reservation-policy.js';
export type WarehouseScope={orgId:string;projectId:string;warehouseId:string};
export type HeldScope=WarehouseScope&{skuId:string};
export function boundIds(base:SqlStatement,slots:readonly string[],token='/*BOUND_IDS*/'):SqlStatement{
 if(!slots.length||slots.length>200)throw Error('Unexpected internal page');
 return {sqlite:base.sqlite.replace(token,slots.map(()=>'?').join(',')),postgres:base.postgres.replace(token,slots.map((_,i)=>'$'+(base.values.length+i+1)).join(',')),values:[...base.values,...slots]};
}
type FrozenSource={customer:string;sku:string;unit:string;policyId:string;policyVersion:bigint;sale:string;approval:bigint;content:bigint;approvedQty:bigint;maker:string;approver:string;requester:string;created:bigint;trace:string};
export type EventProof={version:bigint;op:string;actor:string;key:string;hash:string;trace:string;expiry:bigint|null};
export type VerifiedReservation={id:string;line:string;qty:bigint;source:FrozenSource;events:EventProof[];last:string;version:bigint;ms:bigint;expires:bigint|null;confirmed:boolean;sum:bigint;allocations:Row[];confirmedMs:bigint|null;reason:unknown;dispatched:bigint;dispatchVersion:bigint;lastDispatchMs:bigint|null;sentByPosition:Map<number,bigint>};
function empty():StockBook{return {dispatchSchema:false,out:new Map(),sentLines:new Map(),dispatches:new Map(),records:new Map<string,VerifiedReservation>(),layers:new Map<string,bigint>(),lines:new Map<string,bigint>(),generation:0n,lastEventMs:0n,traces:new Map<string,bigint>()};}
const reasonCodes=['CUSTOMER_CANCELLED','REPLAN','OTHER_REVIEW','POLICY_REVIEW_REQUIRED','QUALITY_BLOCKED','OUT_OF_STOCK'];
/** Bulk scope: three stock queries, then two policy queries per 200 distinct historical decisions; never per sale line.
 * All journals are authoritative even when already terminal; no silent truncation.
 * No role or resource is granted by this helper: caller selects allowed scope.
 */
const owners=new WeakMap<StockBook,Readonly<{tx:Transaction;scope:HeldScope}>>();
export function sameTransactionStockBook(tx:Transaction,w:HeldScope,book:StockBook):StockBook{
 const owner=owners.get(book);if(!owner||owner.tx!==tx||owner.scope.orgId!==w.orgId||owner.scope.projectId!==w.projectId||owner.scope.warehouseId!==w.warehouseId||owner.scope.skuId!==w.skuId)d2fail(503);return book;
}
export async function heldLedgers(tx:Transaction,w:WarehouseScope,skuIds:readonly string[]){
 const keys=[...new Set(skuIds)],out=new Map(keys.map(k=>[k,empty()]));if(!keys.length)return out;
 const q=await tx.query(boundIds(sql`SELECT r.id,r.sku_id,r.sale_id,r.sale_approval_version,r.sale_content_version,r.sale_line_id,r.policy_decision_id,r.customer_id,r.policy_version,r.requested_qty_e3,r.requester_id,r.created_ms,r.request_trace,r.base_unit_id,sl.base_qty_e3 AS sealed_approved_qty,dh.maker_id AS sale_maker,se.actor_id AS sale_approver,e.version,e.operation,e.actor_id,e.trace,e.occurred_ms,e.expires_ms,e.reason,c.trace AS cmd_trace,c.request_hash,c.idem_key,c.actor_id AS cmd_actor,c.operation AS cmd_op
 FROM stock_reservation_request r
 LEFT JOIN doc_header dh ON dh.id=r.sale_id AND dh.org_id=r.org_id AND dh.project_id=r.project_id AND dh.doc_type='SALES_ORDER'
 LEFT JOIN sales_order_event se ON se.org_id=r.org_id AND se.project_id=r.project_id AND se.header_id=r.sale_id AND se.header_version=r.sale_approval_version AND se.content_version=r.sale_content_version AND se.operation='APPROVE'
 LEFT JOIN sales_order_revision_line sl ON sl.org_id=r.org_id AND sl.project_id=r.project_id AND sl.header_id=r.sale_id AND sl.content_version=r.sale_content_version AND sl.line_id=r.sale_line_id AND sl.customer_id=r.customer_id AND sl.sku_id=r.sku_id AND sl.base_unit_id=r.base_unit_id AND sl.base_unit_version=1
 LEFT JOIN stock_reservation_event e ON e.reservation_id=r.id LEFT JOIN stock_reservation_command c ON c.reservation_id=r.id AND c.version=e.version AND c.org_id=r.org_id AND c.project_id=r.project_id AND c.warehouse_id=r.warehouse_id
 WHERE r.org_id=${w.orgId} AND r.project_id=${w.projectId} AND r.warehouse_id=${w.warehouseId} AND r.sku_id IN (/*BOUND_IDS*/) ORDER BY r.id,e.version`,keys));
 const guards=await tx.query(boundIds(sql`SELECT sku_id,generation,last_event_ms,last_trace FROM stock_reservation_guard WHERE org_id=${w.orgId} AND project_id=${w.projectId} AND warehouse_id=${w.warehouseId} AND sku_id IN (/*BOUND_IDS*/)`,keys));
 const allocations=await tx.query(boundIds(sql`SELECT r.sku_id,a.reservation_id,a.layer_id,a.position,a.qty_e3,a.lot_id,l.id AS actual_layer,l.lot_id AS actual_lot,l.qty_e3 AS actual_qty,l.bucket AS actual_bucket,lot.expiry_exclusive FROM stock_reservation_allocation a JOIN stock_reservation_request r ON r.id=a.reservation_id
 LEFT JOIN cost_layer l ON l.id=a.layer_id AND l.org_id=r.org_id AND l.project_id=r.project_id AND l.stock_project_id=r.project_id AND l.warehouse_id=r.warehouse_id AND l.sku_id=r.sku_id AND l.base_unit_id=r.base_unit_id AND l.base_unit_version=1
 LEFT JOIN production_lot lot ON lot.id=l.lot_id AND lot.org_id=l.org_id AND lot.sku_id=l.sku_id
 WHERE r.org_id=${w.orgId} AND r.project_id=${w.projectId} AND r.warehouse_id=${w.warehouseId} AND r.sku_id IN (/*BOUND_IDS*/) ORDER BY a.reservation_id,a.position`,keys));
 const historical:Row[]=[];
 try{
  for(const row of q){const b=out.get(d2id(row.sku_id));if(!b)d2fail(503);const id=d2id(row.id),v=d2n(row,'version'),ms=d2n(row,'occurred_ms'),op=String(row.operation),actor=d2id(row.actor_id),trace=d2id(row.trace),key=d2key(row.idem_key);
   if(!stamp(ms)||row.cmd_trace!==trace||row.cmd_actor!==actor||row.cmd_op!==op)d2fail(503);
   const original=op==='REQUESTED',args={saleId:original?d2id(row.sale_id):null,approval:original?d2n(row,'sale_approval_version'):0n,content:original?d2n(row,'sale_content_version'):0n,line:original?d2id(row.sale_line_id):null,qty:original?d2n(row,'requested_qty_e3'):0n,policy:original?d2n(row,'policy_version'):0n,expected:v-1n,reason:row.reason};
   const hash=hashCommand([w.orgId,w.projectId,w.warehouseId,actor,op,original?null:id,args]);if(row.request_hash!==hash)d2fail(503);
   if(['REQUESTED','CONFIRMED','EXPIRED'].includes(op)?row.reason!==null:!(op==='CANCELLED'?reasonCodes.slice(0,3):op==='RELEASED'?reasonCodes.slice(0,5):reasonCodes).includes(String(row.reason)))d2fail(503);
   if(op==='CONFIRMED'?(d2n(row,'expires_ms')<=ms||!stamp(row.expires_ms)):row.expires_ms!==null)d2fail(503);
   const proof:EventProof={version:v,op,actor,key,hash,trace,expiry:op==='CONFIRMED'?d2n(row,'expires_ms'):null};
   let r=b.records.get(id);if(!r){if(v!==1n||!original||row.request_trace!==trace||actor!==row.requester_id||ms!==d2n(row,'created_ms')||args.qty<=0n)d2fail(503);
    const source:FrozenSource={customer:d2id(row.customer_id),sku:d2id(row.sku_id),unit:d2id(row.base_unit_id),policyId:d2id(row.policy_decision_id),policyVersion:args.policy,sale:d2id(row.sale_id),approval:args.approval,content:args.content,approvedQty:d2n(row,'sealed_approved_qty'),maker:d2id(row.sale_maker),approver:d2id(row.sale_approver),requester:actor,created:ms,trace};
    if(source.maker===source.approver||source.approvedQty<args.qty)d2fail(503);
    r={id,line:d2id(row.sale_line_id),qty:args.qty,source,events:[proof],version:v,last:op,ms,expires:null,confirmed:false,sum:0n,allocations:[],confirmedMs:null,reason:null,dispatched:0n,dispatchVersion:0n,lastDispatchMs:null,sentByPosition:new Map()};b.records.set(id,r);historical.push(row);continue;}
   if(v!==r.version+1n||ms<r.ms||v===2n&&!['CONFIRMED','CANCELLED','REJECTED'].includes(op)||v===3n&&(r.last!=='CONFIRMED'||!['RELEASED','EXPIRED'].includes(op))||v>3n||op==='EXPIRED'&&(r.expires===null||ms<r.expires))d2fail(503);
   if((op==='CONFIRMED'||op==='REJECTED')&&[r.source.requester,r.source.maker,r.source.approver].includes(actor))d2fail(503);
   r.events.push(proof);
   if(v===3n||op==='CONFIRMED'){b.generation++;b.traces.set(trace,ms);if(ms>b.lastEventMs)b.lastEventMs=ms;}r.version=v;r.ms=ms;r.last=op;r.reason=row.reason;if(op==='CONFIRMED'){r.confirmed=true;r.confirmedMs=ms;r.expires=d2n(row,'expires_ms');}
  }
  for(const a of allocations){const b=out.get(d2id(a.sku_id)),r=b?.records.get(d2id(a.reservation_id)),qty=d2n(a,'qty_e3');if(!b||!r||!r.confirmed||qty<=0n||a.layer_id!==a.actual_layer||a.lot_id!==a.actual_lot||a.actual_bucket!=='QUALIFIED'||qty>d2n(a,'actual_qty')||d2n(a,'position')!==BigInt(r.allocations.length+1)||r.allocations.length>=200)d2fail(503);
   r.sum+=qty;r.allocations.push(a);
  }
  if(await hasDispatchSchema(tx)){for(const b of out.values())b.dispatchSchema=true;await addDispatchHistory(tx,w,keys,out);}
  const seen=new Set<string>();for(const guard of guards){const sku=d2id(guard.sku_id),b=out.get(sku);if(!b||seen.has(sku)||d2n(guard,'generation')!==b.generation||d2n(guard,'last_event_ms')!==b.lastEventMs||b.traces.get(String(guard.last_trace))!==b.lastEventMs)d2fail(503);seen.add(sku);}
  for(const [sku,b] of out)if(!seen.has(sku)&&b.generation!==0n)d2fail(503);
  for(const b of out.values())for(const r of b.records.values()){
   if(r.sum!==(r.confirmed?r.qty:0n)||r.dispatched>r.sum||r.version===3n&&r.dispatched===r.sum)d2fail(503);
   if(r.last==='CONFIRMED'){
    b.lines.set(r.line,(b.lines.get(r.line)??0n)+r.sum-r.dispatched);
    for(const a of r.allocations){const lid=d2id(a.layer_id),held=(b.layers.get(lid)??0n)+d2n(a,'qty_e3')-(r.sentByPosition.get(Number(a.position))??0n);unreserved(d2n(a,'actual_qty')-(b.out.get(lid)?.qty??0n),held);b.layers.set(lid,held);}
   }
  }
  for(const b of out.values())for(const r of b.records.values())unreserved(r.source.approvedQty,(b.lines.get(r.line)??0n)+(b.sentLines.get(r.line)??0n));
 }catch{d2fail(503);}
 // Old policy validity is a sealed historical identity, not a current grant.
 // Verify it for every reservation in each actual inventory scope, including
 // closed/pending records off the requested page; now-disabled terms are OK.
 await verifyHistoricalPolicies(tx,w,historical);for(const [skuId,b] of out)owners.set(b,{tx,scope:{...w,skuId}});return out;
}
export async function heldLedger(tx:Transaction,w:HeldScope){return (await heldLedgers(tx,w,[w.skuId])).get(w.skuId)!;}
