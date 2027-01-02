import { createHash } from 'node:crypto';
import type { Transaction } from '../../connection.js';
import { sql } from '../../sql.js';
import { d2fail, d2id, d2json, d2n, type TrustedD2Moment } from '../compliance-rule.js';
import { inspectStock } from '../fefo-candidate.js';
import { physicalLayer, type Kind } from '../quarantine-recheck/facts.js';
import type { WarehouseScope } from '../reservation-ledger.js';

export type Ref = {sourceKind:Kind;sourceLayerId:string};
export const activeStates=['WAIT_PRIMARY','WAIT_SECONDARY','WAIT_REVIEW'] as const;
export const reasons=['ROUTINE','COUNT_DIFFERENCE','ENTRY_WITHDRAWN','SOURCE_CHANGED','RECOUNT'] as const;
export async function loadPhysical(tx:Transaction,w:WarehouseScope,ref:Ref,now:TrustedD2Moment){
 const kind=ref.sourceKind,id=ref.sourceLayerId;
 const outcome=kind!=='PROCUREMENT'?await physicalLayer(tx,w,kind,id,now):null;
 const plan=outcome?null:await inspectStock(tx,w,{kind:'DETAIL',id,requested:null},now);
 const entry=plan?.layers[0],layer=outcome?.l??entry?.layer;
 if(!layer||(!outcome&&(!entry||!plan?.complete)))d2fail(503);
 const qty=outcome?.quantity??entry!.onHand, original=outcome?.original??layer.id;
 // Completed OUTs never delete. Holding is not dispatch. Counter selection is based on onHand, not available.
 const [m]=await tx.query(sql`SELECT COUNT(*) AS n, MAX(id) AS marker FROM stock_out_move WHERE layer_id=${original}`);
 const [v]=await tx.query(sql`SELECT COUNT(*) AS n,MAX(e.trace_id) AS marker FROM quarantine_recheck_case c JOIN quarantine_recheck_event e ON e.case_id=c.id WHERE c.org_id=${w.orgId} AND c.project_id=${w.projectId} AND c.warehouse_id=${w.warehouseId} AND c.source_kind=${kind} AND c.source_layer_id=${id}`);
 if(!m||!v)d2fail(503);
 const bucket=outcome?'QUARANTINE':layer.bucket;
 const watermark=createHash('sha256').update(d2json([kind,id,original,layer.inMoveId,layer.lotId,layer.skuId,layer.baseUnitId,layer.baseUnitVersion,bucket,qty,kind==='PROCUREMENT'?[d2n(m,'n'),m.marker]:null,d2n(v,'n'),v.marker])).digest('hex');
 return {kind,id,original,sku:layer.skuId,lot:layer.lotId,unit:layer.baseUnitId,unitVersion:layer.baseUnitVersion,bucket,qty,watermark};
}
export async function eligibleAssignees(tx:Transaction,w:WarehouseScope,after='',limit=200){
 return tx.query(sql`SELECT u.id,u.login FROM app_user u JOIN user_role r ON r.user_id=u.id AND r.org_id=u.org_id AND r.role_code='WAREHOUSE'
 JOIN role_permission rp ON rp.role_code=r.role_code AND rp.permission_code='inventory.count.record'
 JOIN project_member p ON p.user_id=r.user_id AND p.org_id=r.org_id AND p.role_code=r.role_code AND p.project_id=${w.projectId}
 JOIN warehouse_member h ON h.user_id=r.user_id AND h.org_id=r.org_id AND h.role_code=r.role_code AND h.warehouse_id=${w.warehouseId}
 WHERE u.org_id=${w.orgId} AND u.enabled=1 AND u.id>${after} ORDER BY u.id LIMIT ${limit}`);
}
export async function isAssignedStaff(tx:Transaction,w:WarehouseScope,id:string){
 const [r]=await tx.query(sql`SELECT u.id FROM app_user u JOIN project_member p ON p.org_id=u.org_id AND p.user_id=u.id AND p.role_code='WAREHOUSE' JOIN warehouse_member h ON h.org_id=u.org_id AND h.user_id=u.id AND h.role_code=p.role_code JOIN role_permission rp ON rp.role_code=p.role_code AND rp.permission_code='inventory.count.record' WHERE u.org_id=${w.orgId} AND u.id=${id} AND u.enabled=1 AND p.project_id=${w.projectId} AND h.warehouse_id=${w.warehouseId}`);return !!r;
}
export const sourceKinds=['PROCUREMENT','REFUSED_RETURN','SIGNED_RETURN'] as const;
export async function candidates(tx:Transaction,w:WarehouseScope,kind:Kind,after:string,limit:number){
 const shared={...w};
 const q=kind==='PROCUREMENT'?sql`SELECT l.id,l.lot_id,l.sku_id FROM cost_layer l WHERE l.org_id=${shared.orgId} AND l.project_id=${w.projectId} AND l.warehouse_id=${w.warehouseId} AND l.id>${after} AND l.qty_e3>COALESCE((SELECT SUM(m.qty_e3) FROM stock_out_move m WHERE m.layer_id=l.id),0) ORDER BY l.id LIMIT ${limit}`:
 kind==='REFUSED_RETURN'?sql`SELECT l.returned_layer_id AS id,l.lot_id,r.sku_id FROM rejected_return_post_line l JOIN rejected_return_request r ON r.id=l.request_id WHERE r.org_id=${w.orgId} AND r.project_id=${w.projectId} AND r.warehouse_id=${w.warehouseId} AND l.returned_layer_id>${after} ORDER BY l.returned_layer_id LIMIT ${limit}`:
 sql`SELECT l.returned_layer_id AS id,l.lot_id,r.sku_id FROM signed_return_post_line l JOIN signed_return_request r ON r.id=l.request_id WHERE r.org_id=${w.orgId} AND r.project_id=${w.projectId} AND r.warehouse_id=${w.warehouseId} AND l.returned_layer_id>${after} ORDER BY l.returned_layer_id LIMIT ${limit}`;
 const projection=(statement:string)=>'SELECT rows.id,rows.lot_id,rows.sku_id,b.batch_no,s.name AS sku_name FROM ('+statement+') AS rows JOIN production_lot b ON b.id=rows.lot_id JOIN sku s ON s.id=rows.sku_id ORDER BY rows.id';
 return (await tx.query({sqlite:projection(q.sqlite),postgres:projection(q.postgres),values:q.values})).map(r=>({id:d2id(r.id),sourceKind:kind,sourceLayerId:d2id(r.id),lotId:d2id(r.lot_id),skuId:d2id(r.sku_id),skuName:String(r.sku_name),batchNo:String(r.batch_no)}));
}
