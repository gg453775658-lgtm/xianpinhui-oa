import {authorize,projectAuthorizedRecord} from '../authorization.js';
import type {AuthSessions} from '../session.js';
import {sql,type SqlStatement} from '../sql.js';
import {d2fail,d2id,d2moment,d2n,d2page,type D2Session} from './compliance-rule.js';
import {dispatchReadGate} from './stock-dispatch.js';
import {boundIds,heldLedgers} from './reservation-ledger.js';
import {sources,receipts,matchedReceipt,page} from './stock-reservation.js';
import {stamp} from './reservation-policy.js';
import {hasSignatureSchema,checkTime} from './signature-facts.js';
import {signatureHistory} from './signature-history.js';
import {sourceQuantities,transitShape} from './outcome-facts.js';
import {deliveryPrintPreview} from './dispatch-print-preview.js';
function within(base:SqlStatement,id:string){
 return {sqlite:'SELECT id FROM ('+base.sqlite+') s WHERE id=?',postgres:'SELECT id FROM ('+base.postgres+') s WHERE id=$'+(base.values.length+1),values:[...base.values,id]};}
export class StockDispatchReader{
 constructor(readonly sessions:AuthSessions,readonly clock:()=>number=Date.now){}
 async printPreview(a:D2Session,pid:string,wid:string,id:string){
  return this.read(a,pid,wid,true,id,1,'',true);
 }
 async read(a:D2Session,pid:string,wid:string,sent:boolean,id?:string,limit=50,after='',preview=false){
  d2id(pid);d2id(wid);if(id)d2id(id);if(after)d2id(after);d2page(limit);
  if(preview&&(!sent||!id))d2fail(400);
  return this.sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
   const w={orgId:s.orgId,projectId:pid,warehouseId:wid},grant=await dispatchReadGate(tx,s,w),now=d2moment(this.clock);
   const printGrant=preview?await authorize(tx,s,{action:'delivery.print',orgId:w.orgId,projectIds:[pid],warehouseIds:[wid]}):null;
   const roles=preview?grant.roles.filter(role=>printGrant?.roles.includes(role)):[...grant.roles];
   if(preview&&!roles.length)d2fail(404);
   const mine=roles.every(x=>x==='SALESPERSON');
   const allowed=sent?(mine?sql`SELECT d.id FROM stock_dispatch d JOIN stock_reservation_request r ON r.id=d.reservation_id WHERE d.org_id=${w.orgId} AND d.project_id=${pid} AND d.warehouse_id=${wid} AND r.requester_id=${s.userId}`:sql`SELECT id FROM stock_dispatch WHERE org_id=${w.orgId} AND project_id=${pid} AND warehouse_id=${wid}`):
    (mine?sql`SELECT r.id FROM stock_reservation_request r JOIN stock_reservation_event e ON e.reservation_id=r.id AND e.operation='CONFIRMED' WHERE r.org_id=${w.orgId} AND r.project_id=${pid} AND r.warehouse_id=${wid} AND r.requester_id=${s.userId}`:sql`SELECT r.id FROM stock_reservation_request r JOIN stock_reservation_event e ON e.reservation_id=r.id AND e.operation='CONFIRMED' WHERE r.org_id=${w.orgId} AND r.project_id=${pid} AND r.warehouse_id=${wid}`);
   const list=id?{rows:await tx.query(within(allowed,id)),total:'1'}:await page(tx,allowed,after,limit);if(id&&!list.rows.length)d2fail(404);
   const ids=list.rows.map(x=>d2id(x.id)),refs=sent&&ids.length?await tx.query(boundIds(sql`SELECT id,reservation_id FROM stock_dispatch WHERE org_id=${w.orgId} AND project_id=${pid} AND warehouse_id=${wid} AND id IN (/*BOUND_IDS*/)`,ids)):[];
   const ridById=new Map(refs.map(x=>[d2id(x.id),d2id(x.reservation_id)])),rids=sent?ids.map(k=>{const x=ridById.get(k);if(!x)d2fail(503);return x;}):ids,docs=await receipts(tx,w,[...new Set(rids)]),records=new Map(docs.map(x=>[d2id(x.id),x])),books=await heldLedgers(tx,w,docs.map(x=>d2id(x.sku_id)));
   const signatures=sent&&await hasSignatureSchema(tx)?await signatureHistory(tx,w,docs.map(x=>d2id(x.sku_id)),books):null;
   if(preview){
    const k=ids[0]!,rid=rids[0]!,row=records.get(rid)!;
    if(mine&&row.requester_id!==s.userId)d2fail(404);
    const book=books.get(d2id(row.sku_id))!;if(book.lastEventMs>now.ms)d2fail(409);
    const r=matchedReceipt(row,book.records.get(rid)),v=book.dispatches.get(k);
    if(!v||v.reservation!==rid)d2fail(503);
    const signature=signatures?.sources.get(k);
    if(signatures&&!signature)d2fail(503);if(signature)checkTime(signature,now);
    return deliveryPrintPreview(tx,w,r,v,signature);
   }
   const current=sent?[]:await sources(tx,w,[...new Set(docs.map(x=>d2id(x.sale_line_id)))],now),byLine=new Map(current.map(x=>[d2id(x.r.line_id),x]));
   const shape=(obj:Record<string,unknown>)=>projectAuthorizedRecord(tx,grant,{profile:'STOCK_DISPATCH',...w,...obj});
   const items=ids.map((k,i)=>{const rid=rids[i]!,row=records.get(rid)!;if(mine&&row.requester_id!==s.userId)d2fail(404);const book=books.get(d2id(row.sku_id))!;
    if(book.lastEventMs>now.ms)d2fail(409);const r=matchedReceipt(row,book.records.get(rid));
    const common={reservationId:rid,saleId:r.source.sale,saleLineId:r.line,skuId:r.source.sku,baseUnitId:r.source.unit,baseUnitVersion:1n,plannedDeliveryDate:row.planned_delivery_date};
    if(sent){const v=book.dispatches.get(k);if(!v||v.reservation!==rid)d2fail(503);
     const signature=signatures?.sources.get(k);if(signatures&&!signature)d2fail(503);if(signature)checkTime(signature,now);
     const signed=signature?.signed??0n,recognitionState=signature?(signed===0n?'NOT_SIGNED':signature.grossRecognized?'RECEIVABLE_RECOGNIZED':'ZERO_VALUE_NO_RECEIVABLE'):null;
     return {...shape({...common,id:k,dispatchId:k,docNo:'DO-'+k,dispatchVersion:v.version,status:signed===0n?'IN_TRANSIT':signed===v.qty?'FULLY_SIGNED':'PARTIALLY_SIGNED',postedAt:stamp(v.ms),dispatchedBaseQtyE3:v.qty,notSigned:signed===0n,notRevenueOrReceivable:!signature||signature.grossRecognized===0n,...(signature?{signedBaseQtyE3:signed,remainingInTransitBaseQtyE3:v.qty-signed,...(signature.outcome?sourceQuantities(signature):{}),settlementVersion:signature.version,recognitionState}: {})}),allocations:v.moves.map(m=>{const t=signature?.transits.get(m.transit);if(signature&&!t)d2fail(503);return shape({position:m.pos,layerId:m.layer,lotId:m.lot,transitLineId:m.transit,baseQtyE3:m.qty,...(t?{signedBaseQtyE3:t.signed,remainingInTransitBaseQtyE3:t.qty-t.signed,...(signature?.outcome?transitShape(t):{})}:{})});})};}
    const src=byLine.get(r.line);if(!src)d2fail(503);const policyOK=src.current&&src.policy.version===r.source.policyVersion&&src.policy.row?.decision_id===r.source.policyId;
    const open=r.last==='CONFIRMED',remaining=r.qty-r.dispatched,status=!open?r.last:r.dispatched===r.qty?'FULLY_DISPATCHED':now.ms>=r.expires!?'EXPIRED_PENDING_RELEASE':r.dispatched?'PARTIALLY_DISPATCHED':'HELD';
    return {...shape({...common,id:rid,reservationVersion:r.version,dispatchVersion:r.dispatchVersion,status,policyVersion:r.source.policyVersion,currentPolicyVersion:src.policy.version,policyState:policyOK?'VALID':'REVIEW_REQUIRED',minimumRemainingDays:policyOK?Number(src.policy.row?.minimum_remaining_days):null,confirmedBaseQtyE3:r.sum,heldBaseQtyE3:open?remaining:0n,dispatchedBaseQtyE3:r.dispatched,releasedBaseQtyE3:open?0n:remaining,expiresAt:stamp(r.expires),requiresRecheck:true}),allocations:r.allocations.map(x=>{const issued=r.sentByPosition.get(Number(x.position))??0n,q=d2n(x,'qty_e3');return shape({position:Number(x.position),layerId:x.layer_id,lotId:x.lot_id,expiryExclusive:x.expiry_exclusive,confirmedBaseQtyE3:q,dispatchedBaseQtyE3:issued,heldBaseQtyE3:open?q-issued:0n});})};
   });return id?{item:items[0]}:{items,total:list.total};
  });
 }
}
