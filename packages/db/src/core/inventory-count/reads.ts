import {authorize,type AuthenticatedSubject} from '../../authorization.js';
import type {Transaction} from '../../connection.js';
import {sql} from '../../sql.js';
import {d2fail,d2id,d2n,d2page,type Row} from '../compliance-rule.js';
import {DELIVERY_FULFILLMENT_SCHEMA,INTAKE_SOURCE_SCHEMA,INVENTORY_COUNT_SCHEMA,requireDeliveryEra} from '../delivery-stack-schema.js';
import type {WarehouseScope} from '../reservation-ledger.js';
export type Gate='inventory.count.read'|'inventory.count.assign'|'inventory.count.record'|'inventory.count.review';
export async function era(tx:Transaction){
 const [h]=await tx.query(sql`SELECT MAX(migration_name) AS latest FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`);
 if(h?.latest!==INVENTORY_COUNT_SCHEMA&&h?.latest!==INTAKE_SOURCE_SCHEMA&&h?.latest!==DELIVERY_FULFILLMENT_SCHEMA)d2fail(404);await requireDeliveryEra(tx,h.latest);
}
export async function gate(tx:Transaction,s:AuthenticatedSubject,w:WarehouseScope,action:Gate){
 await era(tx);const g=await authorize(tx,s,{action,orgId:s.orgId,projectIds:[w.projectId],warehouseIds:[w.warehouseId]});
 if(!g||!(await tx.query(sql`SELECT project_id FROM project_warehouse WHERE org_id=${s.orgId} AND project_id=${w.projectId} AND warehouse_id=${w.warehouseId}`)).length)d2fail(404);return g;
}
export async function head(tx:Transaction,w:WarehouseScope,id:string){
 const [c]=await tx.query(sql`SELECT t.*,e.state,e.version,e.occurred_ms FROM inventory_count_task t JOIN inventory_count_event e ON e.task_id=t.id AND e.version=(SELECT MAX(h.version) FROM inventory_count_event h WHERE h.task_id=t.id) WHERE t.org_id=${w.orgId} AND t.project_id=${w.projectId} AND t.warehouse_id=${w.warehouseId} AND t.id=${id}`);if(!c)d2fail(404);return c;
}
export const listView=(r:Row)=>({id:d2id(r.id),title:String(r.title),businessDay:String(r.business_day),status:String(r.state),version:String(d2n(r,'version')),lineCount:Number(d2n(r,'line_count'))});
export const assigned=(s:AuthenticatedSubject,r:Row)=>r.primary_id===s.userId||r.secondary_id===s.userId;
export async function getCount(tx:Transaction,s:AuthenticatedSubject,w:WarehouseScope,id?:string,after='',count=40){
 const g=await gate(tx,s,w,'inventory.count.read'),elevated=g.roles.some(x=>x==='OWNER'||x==='FINANCE'),n=d2page(count);
 if(after)d2id(after);
 if(!id){const rows=await tx.query(sql`SELECT t.*,e.state,e.version FROM inventory_count_task t JOIN inventory_count_event e ON e.task_id=t.id AND e.version=(SELECT MAX(h.version) FROM inventory_count_event h WHERE h.task_id=t.id) WHERE t.org_id=${w.orgId} AND t.project_id=${w.projectId} AND t.warehouse_id=${w.warehouseId} AND t.id>${after} AND (${elevated?1:0}=1 OR t.primary_id=${s.userId} OR t.secondary_id=${s.userId}) ORDER BY t.id LIMIT ${n+1}`);return {items:rows.slice(0,n).map(listView),next:rows.length>n?String(rows[n-1]!.id):null};}
 const c=await head(tx,w,d2id(id)),isAssigned=assigned(s,c);if(!isAssigned&&!elevated)d2fail(404);
 // Even a multi-role owner/finance user assigned to either count receives only the blind projection.
 const reporting=elevated&&!isAssigned;
 const rows=await tx.query(sql`SELECT l.*,sk.name AS sku_name,u.name AS unit_name,b.batch_no FROM inventory_count_task_line l JOIN sku sk ON sk.id=l.sku_id AND sk.org_id=l.org_id JOIN sku_unit u ON u.id=l.base_unit_id AND u.org_id=l.org_id JOIN production_lot b ON b.id=l.lot_id AND b.org_id=l.org_id WHERE l.task_id=${id} ORDER BY l.id`);
 const observations=reporting?await tx.query(sql`SELECT line_id,stage,actual_count_day,observed_qty_e3 FROM inventory_count_observation WHERE task_id=${id}`):[];
 const keys=new Map(observations.map(v=>[String(v.line_id)+':'+String(v.stage),v]));
 const lines=rows.map(l=>{const blind={lineId:d2id(l.id),sourceKind:String(l.source_kind),sourceLayerId:d2id(l.source_layer_id),originalLayerId:d2id(l.original_layer_id),skuId:d2id(l.sku_id),skuName:String(l.sku_name),lotId:d2id(l.lot_id),batchNo:String(l.batch_no),baseUnitId:d2id(l.base_unit_id),baseUnitName:String(l.unit_name),baseUnitVersion:String(d2n(l,'base_unit_version')),qualityBucket:String(l.bucket)};
  if(!reporting)return blind;const a=keys.get(l.id+':PRIMARY'),b=keys.get(l.id+':SECONDARY'),qty=d2n(l,'expected_qty_e3');
  return {...blind,expectedQtyE3:String(qty),primaryCountDay:a?String(a.actual_count_day):null,secondaryCountDay:b?String(b.actual_count_day):null,primaryQtyE3:a?String(d2n(a,'observed_qty_e3')):null,secondaryQtyE3:b?String(d2n(b,'observed_qty_e3')):null,varianceQtyE3:b&&['REVIEWED_MATCH','REVIEWED_VARIANCE'].includes(String(c.state))?String(d2n(b,'observed_qty_e3')-qty):null};
 });
 const events=await tx.query(sql`SELECT version,state,actor_id,occurred_ms,reason_code FROM inventory_count_event WHERE task_id=${id} ORDER BY version`);
 return {item:{...listView(c),lines,reporting,doesNotPost:true,assignedStage:c.primary_id===s.userId?'PRIMARY':c.secondary_id===s.userId?'SECONDARY':null,history:events.map(v=>({version:String(d2n(v,'version')),state:String(v.state),actorId:d2id(v.actor_id),occurredAt:new Date(Number(d2n(v,'occurred_ms'))).toISOString(),reasonCode:v.reason_code})),mayReview:reporting&&g.roles.includes('OWNER')&&c.state==='WAIT_REVIEW',mayCancel:g.roles.includes('OWNER')&&['WAIT_PRIMARY','WAIT_SECONDARY','WAIT_REVIEW'].includes(String(c.state))}};
}
export async function scopes(tx:Transaction,s:AuthenticatedSubject,after='',count=40){
 await era(tx);const n=d2page(count),parts=after.split(':');if(after&&parts.length!==2)d2fail(400);const p=after?d2id(parts[0]):'',h=after?d2id(parts[1]):'';
 const rows=await tx.query(sql`SELECT w.project_id,w.warehouse_id,p.name AS project_name,h.name AS warehouse_name FROM project_warehouse w JOIN project_profile p ON p.org_id=w.org_id AND p.project_id=w.project_id JOIN warehouse_profile h ON h.org_id=w.org_id AND h.warehouse_id=w.warehouse_id
 WHERE w.org_id=${s.orgId} AND (w.project_id>${p} OR (w.project_id=${p} AND w.warehouse_id>${h})) AND EXISTS(SELECT 1 FROM user_role ur JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='inventory.count.read'
 WHERE ur.user_id=${s.userId} AND ur.org_id=w.org_id AND (ur.role_code='OWNER' OR (EXISTS(SELECT 1 FROM project_member pm WHERE pm.org_id=w.org_id AND pm.project_id=w.project_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code)
 AND EXISTS(SELECT 1 FROM warehouse_member wm WHERE wm.org_id=w.org_id AND wm.warehouse_id=w.warehouse_id AND wm.user_id=ur.user_id AND wm.role_code=ur.role_code)))) ORDER BY w.project_id,w.warehouse_id LIMIT ${n+1}`);
 const items=rows.slice(0,n).map(r=>({projectId:d2id(r.project_id),warehouseId:d2id(r.warehouse_id),projectName:String(r.project_name),warehouseName:String(r.warehouse_name),key:String(r.project_id)+':'+r.warehouse_id}));return {items,next:rows.length>n?items.at(-1)!.key:null};
}
