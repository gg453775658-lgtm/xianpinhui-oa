import type {Transaction} from '../../connection.js';
import {sql} from '../../sql.js';
import {d2fail,d2id,d2n} from '../compliance-rule.js';
import {boundIds,type WarehouseScope} from '../reservation-ledger.js';
import {stamp} from '../reservation-policy.js';
import {hasSignedReturns} from './schema.js';

/** Actual sealed adjusting ARs only, keyed by original typed AR. An adjustment
 * is not a second positive receivable, receipt of money or legal tax invoice. */
export async function creditsForAr(tx:Transaction,org:string,project:string,ids:readonly string[]){
 const result=new Map<string,{physical:bigint,value:bigint,ms:bigint}>();if(!ids.length||!await hasSignedReturns(tx))return result;
 const rows=await tx.query(boundIds(sql`SELECT x.receivable_id,h.kind,x.credit_cents,h.gross_cents,h.occurred_ms FROM receivable_adjustment x JOIN signed_return_posting h ON h.request_id=x.request_id JOIN posting_event e ON e.id=h.posting_id AND e.org_id=h.org_id AND e.project_id=h.project_id JOIN receivable_open_item a ON a.id=x.receivable_id AND a.signature_id=h.signature_id AND a.org_id=x.org_id AND a.project_id=x.project_id AND a.customer_id=x.customer_id WHERE x.org_id=${org} AND x.project_id=${project} AND x.receivable_id IN (/*BOUND_IDS*/)`,ids));
 for(const r of rows){const id=d2id(r.receivable_id),v=d2n(r,'credit_cents'),t=d2n(r,'occurred_ms'),s=result.get(id)??{physical:0n,value:0n,ms:0n};if(v!==d2n(r,'gross_cents')||v<=0n)d2fail(503);
  if(r.kind==='PHYSICAL_RETURN')s.physical+=v;else if(r.kind==='VALUE_CORRECTION')s.value+=v;else d2fail(503);
  if(t>s.ms)s.ms=t;result.set(id,s);
 }return result;
}
export async function signedLayers(tx:Transaction,w:WarehouseScope,ids:readonly string[],bySku:boolean,now:bigint){
 if(!ids.length||!await hasSignedReturns(tx))return [];
 const q=sql`SELECT l.*,h.posting_id,h.occurred_ms,r.actual_date,r.proof_reference,r.sku_id,r.signature_id,s.base_unit_id,s.dispatch_id,t.out_move_id,m.layer_id AS original_layer_id,g.receipt_id FROM signed_return_post_line l JOIN signed_return_posting h ON h.request_id=l.request_id AND h.kind='PHYSICAL_RETURN' JOIN posting_event e ON e.id=h.posting_id AND e.event_kind='SIGNED_RETURN_POSTED' JOIN signed_return_request r ON r.id=l.request_id JOIN delivery_signature_request s ON s.id=r.signature_id JOIN s19_transit_source t ON t.transit_line_id=l.transit_line_id AND t.dispatch_id=s.dispatch_id JOIN stock_out_move m ON m.id=t.out_move_id AND m.lot_id=l.lot_id JOIN cost_layer g ON g.id=m.layer_id AND g.org_id=r.org_id AND g.project_id=r.project_id AND g.warehouse_id=r.warehouse_id AND g.sku_id=r.sku_id WHERE r.org_id=${w.orgId} AND r.project_id=${w.projectId} AND r.warehouse_id=${w.warehouseId} AND FILTER_COL IN (/*BOUND_IDS*/)`;
 const col=bySku?'r.sku_id':'l.returned_layer_id',rows=await tx.query(boundIds({...q,sqlite:q.sqlite.replace('FILTER_COL',col),postgres:q.postgres.replace('FILTER_COL',col)},ids));
 return rows.map(r=>{
  const ms=d2n(r,'occurred_ms');if(ms>now)d2fail(409);
  return {id:d2id(r.returned_layer_id),returnedLayerId:d2id(r.returned_layer_id),originalLayerId:d2id(r.original_layer_id),goodsReceiptId:d2id(r.receipt_id),skuId:d2id(r.sku_id),baseUnitId:d2id(r.base_unit_id),baseUnitVersion:1n,dispatchId:d2id(r.dispatch_id),returnRequestId:d2id(r.request_id),signatureId:d2id(r.signature_id),transitLineId:d2id(r.transit_line_id),lotId:d2id(r.lot_id),outMoveId:d2id(r.out_move_id),actualReturnDate:String(r.actual_date),returnProofReference:String(r.proof_reference),postingId:d2id(r.posting_id),postedAt:stamp(ms),qualityState:'QUARANTINE_RETURNED_INELIGIBLE',movementKind:'IN_SIGNED_RETURN_QUARANTINE',bucket:'QUARANTINE',isSellable:false,returnedBaseQtyE3:d2n(r,'qty_e3'),onHandBaseQtyE3:d2n(r,'qty_e3'),quantityE3:d2n(r,'qty_e3'),costCents:d2n(r,'cost_cents')};
 });
}
