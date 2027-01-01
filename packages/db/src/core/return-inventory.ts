import {signedLayers} from './signed-returns/projections.js';
import {hasSignedReturns} from './signed-returns/schema.js';
import type {AuthSessions} from '../session.js';
import type {Transaction} from '../connection.js';
import {sql} from '../sql.js';
import {authorize,projectAuthorizedRecord,type AuthenticatedSubject,type AccessGrant} from '../authorization.js';
import {d2fail,d2id,d2moment,d2n,d2page,type D2Session} from './compliance-rule.js';
import {boundIds,heldLedgers,type WarehouseScope} from './reservation-ledger.js';
import {hasOutcomeSchema} from './outcome-schema.js';
import {signatureHistory} from './signature-history.js';
import {checkOutcomeTime,type ReturnedLayer} from './outcome-facts.js';
import {idPage} from './outcome-read.js';
import {stamp} from './reservation-policy.js';

const MAX=9223372036854775807n;
async function inventoryGrant(tx:Transaction,s:AuthenticatedSubject,w:WarehouseScope){
 const g=await authorize(tx,s,{action:'inventory.read',orgId:s.orgId,projectIds:[w.projectId],warehouseIds:[w.warehouseId]});
 if(!g||!await hasOutcomeSchema(tx)||!(await tx.query(sql`SELECT warehouse_id FROM project_warehouse WHERE org_id=${w.orgId} AND project_id=${w.projectId} AND warehouse_id=${w.warehouseId}`)).length)d2fail(404);
 const ledger=g.roles.some(x=>x==='OWNER'||x==='FINANCE')?await authorize(tx,s,{action:'project.ledger.read',orgId:s.orgId,projectIds:[w.projectId]}):null;
 return {g,financial:!!ledger&&g.roles.some(x=>(x==='OWNER'||x==='FINANCE')&&ledger.roles.includes(x))};
}
function shape(tx:Transaction,g:AccessGrant,w:WarehouseScope,v:Record<string,unknown>){return projectAuthorizedRecord(tx,g,{profile:'INVENTORY',...w,...v});}
function shapeLayer(tx:Transaction,g:AccessGrant,w:WarehouseScope,l:ReturnedLayer,financial:boolean){
 const q=l.request,d=q.source,t=l.transit;
 return shape(tx,g,w,{id:l.id,returnedLayerId:l.id,originalLayerId:t.layer,goodsReceiptId:l.goodsReceiptId,dispatchId:d.id,refusalId:q.parent.id,refusalLineId:l.line.refusalLineId,returnRequestId:q.id,transitLineId:t.id,outMoveId:t.out,lotId:t.lot,skuId:d.sale.sku,baseUnitId:d.sale.unit,baseUnitVersion:1n,returnedBaseQtyE3:l.line.qty,onHandBaseQtyE3:l.line.qty,quantityE3:l.line.qty,actualReturnDate:q.date,returnProofReference:q.proof,postedAt:stamp(l.event.ms),postingId:l.postingId,qualityState:'QUARANTINE_RETURNED_INELIGIBLE',bucket:'QUARANTINE',isSellable:false,movementKind:'IN_RETURN_QUARANTINE',...(financial?{costCents:l.cost}: {})});
}
type Position={unit:string|null,qualified:bigint,quarantine:bigint,returned:bigint,qualifiedCost:bigint,quarantineCost:bigint,returnedCost:bigint,held:bigint};
const empty=():Position=>({unit:null,qualified:0n,quarantine:0n,returned:0n,qualifiedCost:0n,quarantineCost:0n,returnedCost:0n,held:0n});
function validTotal(p:Position){
 for(const x of [p.qualified,p.quarantine,p.returned,p.qualifiedCost,p.quarantineCost,p.returnedCost,p.held,p.qualified+p.quarantine+p.returned,p.qualifiedCost+p.quarantineCost+p.returnedCost])if(x<0n||x>MAX)d2fail(503);
}
export class ReturnInventoryReads{
 constructor(readonly sessions:AuthSessions,readonly clock:()=>number=Date.now){}
 async read(a:D2Session,pid:string,wid:string,mode:'LAYERS'|'POSITIONS',id?:string,limit=50,after=''){
  d2id(pid);d2id(wid);if(id)d2id(id);if(after)d2id(after);d2page(limit);
  return this.sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
   const w={orgId:s.orgId,projectId:pid,warehouseId:wid},now=d2moment(this.clock),{g,financial}=await inventoryGrant(tx,s,w);
   const signed=await hasSignedReturns(tx);
   const allowed=mode==='LAYERS'&&signed?sql`SELECT l.returned_layer_id AS id FROM signed_return_post_line l JOIN signed_return_request r ON r.id=l.request_id JOIN signed_return_posting h ON h.request_id=r.id JOIN posting_event e ON e.id=h.posting_id WHERE r.org_id=${w.orgId} AND r.project_id=${pid} AND r.warehouse_id=${wid} UNION SELECT m.returned_layer_id AS id FROM rejected_return_post_line m JOIN rejected_return_request r ON r.id=m.request_id WHERE r.org_id=${w.orgId} AND r.project_id=${pid} AND r.warehouse_id=${wid}`:mode==='LAYERS'?sql`SELECT m.returned_layer_id AS id FROM rejected_return_post_line m JOIN rejected_return_request r ON r.id=m.request_id WHERE r.org_id=${w.orgId} AND r.project_id=${pid} AND r.warehouse_id=${wid}`:
    sql`SELECT sku_id AS id FROM cost_layer WHERE org_id=${w.orgId} AND project_id=${pid} AND warehouse_id=${wid} UNION SELECT sku_id AS id FROM goods_receipt WHERE org_id=${w.orgId} AND project_id=${pid} AND warehouse_id=${wid}`;
   const list=await idPage(tx,allowed,id,limit,after),ids=list.rows.map(x=>d2id(x.id));if(!ids.length)return {items:[],total:list.total};
   if(mode==='LAYERS'){
    const refs=await tx.query(boundIds(sql`SELECT m.returned_layer_id,r.sku_id FROM rejected_return_post_line m JOIN rejected_return_request r ON r.id=m.request_id WHERE r.org_id=${w.orgId} AND r.project_id=${pid} AND r.warehouse_id=${wid} AND m.returned_layer_id IN (/*BOUND_IDS*/)`,ids));
    const returned=new Map((await signedLayers(tx,w,ids,false,now.ms)).map(x=>[x.id,x]));if(refs.length+returned.size!==ids.length)d2fail(503);const b=refs.length?await signatureHistory(tx,w,refs.map(r=>d2id(r.sku_id))):null;if(refs.length&&!b?.outcomes)d2fail(503);
    const items=ids.map(k=>{const signed=returned.get(k);if(signed){const {costCents,...physical}=signed;return shape(tx,g,w,{...physical,...(financial?{costCents}:{})});}const l=b?.outcomes?.layers.get(k);if(!l)d2fail(503);checkOutcomeTime(l.request.source,now,l.event);return shapeLayer(tx,g,w,l,financial);});
    return id?{item:items[0]}:{items,total:list.total};
   }
   const stock=await heldLedgers(tx,w,ids),book=await signatureHistory(tx,w,ids,stock);if(!book.outcomes)d2fail(503);
   const positions=new Map(ids.map(k=>[k,empty()])),seen=new Set<string>();
   const missing=await tx.query(boundIds(sql`SELECT g.id FROM goods_receipt g WHERE g.org_id=${w.orgId} AND g.project_id=${pid} AND g.warehouse_id=${wid} AND g.sku_id IN (/*BOUND_IDS*/) AND NOT EXISTS(SELECT 1 FROM cost_layer c WHERE c.id=g.layer_id AND c.org_id=g.org_id AND c.project_id=g.project_id AND c.warehouse_id=g.warehouse_id AND c.sku_id=g.sku_id AND c.receipt_id=g.id AND c.posting_id=g.posting_id)`,ids));
   if(missing.length)d2fail(503);
   const rows=await tx.query(boundIds(sql`SELECT c.*,g.id AS gr_id,g.layer_id AS g_layer,g.warehouse_id AS g_warehouse,g.sku_id AS g_sku,g.lot_id AS g_lot,g.qty_e3 AS g_qty,g.bucket AS g_bucket,g.base_unit_id AS g_unit,g.base_unit_version AS g_unit_version,g.posted_ms,g.posted_at,g.move_id,g.source_line_id,g.actor_id,
 i.id AS in_id,i.qty_e3 AS in_qty,i.cost_cents AS in_cost,i.bucket AS in_bucket,i.direction,i.warehouse_id AS in_warehouse,i.stock_project_id AS in_project,
 e.id AS ep_id,e.event_kind,e.occurrence,e.source_line_id AS ep_line,e.actor_id AS ep_actor,e.posted_at AS ep_time
 FROM cost_layer c LEFT JOIN goods_receipt g ON g.id=c.receipt_id AND g.org_id=c.org_id AND g.project_id=c.project_id AND g.posting_id=c.posting_id
 LEFT JOIN stock_move i ON i.layer_id=c.id AND i.org_id=c.org_id AND i.project_id=c.project_id AND i.posting_id=c.posting_id AND i.receipt_id=c.receipt_id
 LEFT JOIN posting_event e ON e.id=c.posting_id AND e.org_id=c.org_id AND e.project_id=c.project_id
 WHERE c.org_id=${w.orgId} AND c.project_id=${pid} AND c.warehouse_id=${wid} AND c.sku_id IN (/*BOUND_IDS*/)`,ids));
   for(const r of rows){
    const sku=d2id(r.sku_id),lid=d2id(r.id),p=positions.get(sku)!,b=stock.get(sku)!,q=d2n(r,'qty_e3'),c=d2n(r,'cost_cents'),unit=d2id(r.base_unit_id);
    if(seen.has(lid)||r.stock_project_id!==pid||r.gr_id!==r.receipt_id||r.g_layer!==lid||r.g_warehouse!==wid||r.g_sku!==sku||r.g_lot!==r.lot_id||r.g_bucket!==r.bucket||r.g_unit!==unit||d2n(r,'base_unit_version')!==1n||d2n(r,'g_unit_version')!==1n||r.in_id!==r.move_id||r.in_warehouse!==wid||r.in_project!==pid||r.direction!=='IN'||r.in_bucket!==r.bucket||r.ep_id!==r.posting_id||r.event_kind!=='GOODS_RECEIPT_POSTED'||r.occurrence!==r.gr_id||r.ep_line!==r.source_line_id||r.ep_actor!==r.actor_id||r.ep_time!==r.posted_at||q<=0n||c<0n||d2n(r,'g_qty')!==q||d2n(r,'in_qty')!==q||d2n(r,'in_cost')!==c||p.unit&&p.unit!==unit)d2fail(503);
    if(d2n(r,'posted_ms')>now.ms||b.lastEventMs>now.ms)d2fail(409);
    seen.add(lid);p.unit=unit;const sent=b.out.get(lid),qty=q-(sent?.qty??0n),cost=c-(sent?.cost??0n),held=b.layers.get(lid)??0n;
    if(qty<0n||cost<0n||held<0n||held>qty)d2fail(503);
    if(r.bucket==='QUALIFIED'){p.qualified+=qty;p.qualifiedCost+=cost;}else if(r.bucket==='QUARANTINE'){p.quarantine+=qty;p.quarantineCost+=cost;if(held!==0n)d2fail(503);}else d2fail(503);
    p.held+=held;
   }
   for(const [k,b] of stock){if([...b.out.keys(),...b.layers.keys()].some(x=>!seen.has(x))||!positions.get(k)?.unit)d2fail(503);}
   for(const l of book.outcomes.layers.values()){
    const p=positions.get(l.request.source.sale.sku);if(!p||p.unit!==l.request.source.sale.unit||!seen.has(l.transit.layer))d2fail(503);
    checkOutcomeTime(l.request.source,now,l.event);p.returned+=l.line.qty;p.returnedCost+=l.cost;
   }
   for(const l of await signedLayers(tx,w,ids,true,now.ms)){const p=positions.get(l.skuId);if(!p||p.unit!==l.baseUnitId||!seen.has(l.originalLayerId))d2fail(503);p.returned+=l.quantityE3;p.returnedCost+=l.costCents;}
   const items=ids.map(k=>{const p=positions.get(k)!;if(!p.unit)d2fail(503);validTotal(p);
    return shape(tx,g,w,{id:k,skuId:k,baseUnitId:p.unit,baseUnitVersion:1n,originalQualifiedBucketOnHandBaseQtyE3:p.qualified,originalQuarantineBucketOnHandBaseQtyE3:p.quarantine,returnedQuarantineOnHandBaseQtyE3:p.returned,onHandBaseQtyE3:p.qualified+p.quarantine+p.returned,heldBaseQtyE3:p.held,currentEligibilityEvaluated:false,
     ...(financial?{originalQualifiedBucketOnHandCostCents:p.qualifiedCost,originalQuarantineBucketOnHandCostCents:p.quarantineCost,returnedQuarantineOnHandCostCents:p.returnedCost,onHandCostCents:p.qualifiedCost+p.quarantineCost+p.returnedCost}: {})});
   });
   return id?{item:items[0]}:{items,total:list.total};
  });
 }
}
