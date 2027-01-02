import {createHash,randomUUID} from 'node:crypto';
import {isDraftId,isDay} from '@xph/domain';
import {sql} from '../../sql.js';
import {AuthSessions} from '../../session.js';
import {type Transaction} from '../../connection.js';
import {type AuthenticatedSubject} from '../../authorization.js';
import {d2moment} from '../../core/compliance-rule.js';
import {createLinkedDraft} from '../../core/sales-order.js';
import {DraftAccessError,requireDraftCapability} from './capability.js';
import {scopeDraft,type Target,type Selection} from './scoped-plan.js';
import type {IntakeSession} from './capability.js';
export const digest=(p:unknown)=>createHash('sha256').update(JSON.stringify(p)).digest('hex');
export function canonicalSelection(target:Target,picks:readonly Selection[]){
 if(!target||![target.customerId,target.projectId,target.warehouseId].every(isDraftId)||!isDay(target.deliveryDate)||!Array.isArray(picks)||picks.length<1||picks.length>200)throw new DraftAccessError(422);
 return {target:{projectId:target.projectId,customerId:target.customerId,warehouseId:target.warehouseId,deliveryDate:target.deliveryDate},
  picks:picks.map((p:Selection)=>({lineRef:p.lineRef,skuId:p.skuId,unitId:p.unitId,qtyE3:p.qtyE3}))};
}
function bad():never{throw new DraftAccessError(404);}
export async function boundReceipt(tx:Transaction,s:AuthenticatedSubject,project:string,kind:'INTERNAL_PROXY'|'SMART_TEXT'|'DELIVERY_FILE'|'SMART_IMAGE',objectId:string,version:string,fingerprint:string){
 const r=(await tx.query(sql`SELECT header_id,actor_id,fingerprint FROM delivery_order_source
 WHERE org_id=${s.orgId} AND project_id=${project} AND source_kind=${kind} AND source_object_id=${objectId} AND source_version=${BigInt(version)}`))[0];
 if(!r)return null;if(r.actor_id!==s.userId)return bad();if(r.fingerprint!==fingerprint)throw new DraftAccessError(409);
 if(!isDraftId(r.header_id))throw new DraftAccessError(503);return {id:r.header_id,event:'CREATED' as const,status:'DRAFT' as const,headerVersion:'1',contentVersion:'1',replayed:true};
}
export class ProxyDrafts{
 constructor(private readonly sessions:AuthSessions,private readonly now:()=>number=Date.now){if(!(sessions instanceof AuthSessions))throw new Error('Authenticated sessions required');}
 async preview(a:IntakeSession,t:Target,picks:readonly Selection[],requestId:string){
  if(!isDraftId(requestId))throw new DraftAccessError(400);const cmd=canonicalSelection(t,picks),encoded=JSON.stringify(cmd);
  return this.sessions.withWriteSession(a.channel,a.token,a.csrfToken,async(tx,s)=>{
    await requireDraftCapability(tx,s,'delivery.orders','SALESPERSON',t.projectId,t.warehouseId);
    const r=(await tx.query(sql`SELECT id,proposal_json,plan_digest FROM delivery_proxy_intent WHERE org_id=${s.orgId} AND project_id=${t.projectId} AND actor_id=${s.userId} AND request_id=${requestId}`))[0];
    if(r&&r.proposal_json!==encoded)throw new DraftAccessError(409);const id=r?r.id:randomUUID();if(!isDraftId(id))throw new DraftAccessError(503);
    const moment=d2moment(this.now),{plan}=await scopeDraft(tx,s,'INTERNAL_PROXY',id,'1',cmd.target,cmd.picks,moment),fp=digest(plan);
    if(r&&r.plan_digest!==fp)throw new DraftAccessError(409);
    if(!r)await tx.execute(sql`INSERT INTO delivery_proxy_intent(org_id,project_id,id,actor_id,warehouse_id,customer_id,request_id,proposal_json,plan_digest,created_ms)
     VALUES(${s.orgId},${t.projectId},${id},${s.userId},${t.warehouseId},${t.customerId},${requestId},${encoded},${fp},${moment.ms})`);
    return {intentId:id,version:'1',fingerprint:fp,plan,orderCreated:false,replayed:!!r};
  });
 }
 async confirm(a:IntakeSession,projectId:string,intentId:string,fingerprint:string,requestId:string){
  if(![projectId,intentId,requestId].every(isDraftId)||typeof fingerprint!=='string'||!/^[0-9a-f]{64}$/.test(fingerprint))throw new DraftAccessError(400);
  return this.sessions.withWriteSession(a.channel,a.token,a.csrfToken,async(tx,s)=>{
    const r=(await tx.query(sql`SELECT warehouse_id,actor_id,plan_digest,proposal_json FROM delivery_proxy_intent WHERE org_id=${s.orgId} AND project_id=${projectId} AND id=${intentId}`))[0];
    if(!r||r.actor_id!==s.userId||!isDraftId(r.warehouse_id))return bad();
    await requireDraftCapability(tx,s,'delivery.orders','SALESPERSON',projectId,r.warehouse_id);
    if(r.plan_digest!==fingerprint||typeof r.proposal_json!=='string')throw new DraftAccessError(409);
    const previous=await boundReceipt(tx,s,projectId,'INTERNAL_PROXY',intentId,'1',fingerprint);if(previous)return previous;
    const content=JSON.parse(r.proposal_json) as {target:Target;picks:Selection[]};const cmd=canonicalSelection(content.target,content.picks);
    if(cmd.target.projectId!==projectId||cmd.target.warehouseId!==r.warehouse_id)throw new DraftAccessError(503);
    return createLinkedDraft(tx,s,a.channel,d2moment(this.now),requestId,'INTERNAL_PROXY',intentId,'1',cmd.target,cmd.picks,fingerprint,fingerprint);
  });
 }
}
