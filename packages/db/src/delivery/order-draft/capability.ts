import type {SessionChannel} from '../../session.js';
export interface IntakeSession {readonly channel:SessionChannel;readonly token:unknown;readonly csrfToken:unknown}
import {authorize,narrowAccess,type AuthenticatedSubject} from '../../authorization.js';
import type {Transaction} from '../../connection.js';
import {sql} from '../../sql.js';

export type DraftFeature='delivery.prices'|'delivery.orders'|'smart.aiIntake'|'smart.imageIntake'|'delivery.fileImport';
export class DraftAccessError extends Error{
 constructor(readonly statusCode:400|404|409|422|503){super('Draft operation unavailable');}
}
const no=():never=>{throw new DraftAccessError(404);};
const required:Readonly<Record<DraftFeature,readonly DraftFeature[]>>={
 'delivery.prices':['delivery.prices'],'delivery.orders':['delivery.prices','delivery.orders'],
 'smart.imageIntake':['delivery.prices','delivery.orders','smart.aiIntake','smart.imageIntake'],
 'delivery.fileImport':['delivery.prices','delivery.orders','delivery.fileImport'],
 'smart.aiIntake':['delivery.prices','delivery.orders','smart.aiIntake']
};
/** Live sealed request/revision, two distinct owners; require the SAME effective role for every gate and resource. */
export async function requireDraftCapability(tx:Transaction,s:AuthenticatedSubject,key:DraftFeature,role:'OWNER'|'SALESPERSON',projectId:string,warehouseId:string|null){
 const active=(await tx.query(sql`SELECT project_id FROM project_profile WHERE org_id=${s.orgId} AND project_id=${projectId} AND kind='BUSINESS' AND status='ACTIVE'`));if(active.length!==1)return no();
 if(warehouseId!==null&&(await tx.query(sql`SELECT pw.warehouse_id FROM project_warehouse pw JOIN warehouse_profile w ON w.org_id=pw.org_id AND w.warehouse_id=pw.warehouse_id
 WHERE pw.org_id=${s.orgId} AND pw.project_id=${projectId} AND pw.warehouse_id=${warehouseId} AND pw.status='ACTIVE' AND w.status='ACTIVE'`)).length!==1)return no();
 const g=await authorize(tx,s,{action:role==='OWNER'?'sales.read':'sales.create',orgId:s.orgId,projectIds:[projectId]});
 if(!g||!g.roles.includes(role))return no();
 if(warehouseId!==null){
  const wh=await authorize(tx,s,{action:'master.warehouse.read',orgId:s.orgId,projectIds:[projectId],warehouseIds:[warehouseId]});
  if(!wh?.roles.includes(role))return no();
 }
 for(const feature of required[key]){
  const mark=(feature==='smart.imageIntake'||feature==='delivery.fileImport')?'20261230002800_intake_source_and_confirmed_drafts':feature==='smart.aiIntake'?'20261230002500_smart_text_intake':'20261230002400_delivery_price_and_order_draft';
  const ready=await tx.query(sql`SELECT 1 AS ready FROM _prisma_migrations WHERE migration_name=${mark} AND finished_at IS NOT NULL AND rolled_back_at IS NULL`);
  if(ready.length!==1)return no();
  const config=await tx.query(sql`SELECT rr.role_code FROM feature_flag h JOIN feature_flag_revision v ON v.org_id=h.org_id AND v.feature_key=h.feature_key AND v.version=h.version
   JOIN feature_flag_request r ON r.org_id=h.org_id AND r.feature_key=h.feature_key AND r.id=v.request_id
   JOIN feature_flag_decision d ON d.org_id=h.org_id AND d.feature_key=h.feature_key AND d.request_id=r.id AND d.id=v.decision_id
   JOIN feature_flag_request_role rr ON rr.org_id=h.org_id AND rr.feature_key=h.feature_key AND rr.request_id=r.id
   WHERE h.org_id=${s.orgId} AND h.feature_key=${feature} AND rr.role_code=${role} AND v.state='ENABLED' AND r.state='ENABLED'
   AND d.operation='APPROVED' AND r.maker_id=d.maker_id AND r.maker_id<>d.reviewer_id AND d.result_version=h.version`);
  if(config.length!==1)return no();narrowAccess(tx,g,[role]);
 }
}
