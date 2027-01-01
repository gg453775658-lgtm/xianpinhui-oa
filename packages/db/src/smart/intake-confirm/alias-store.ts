import {randomUUID} from 'node:crypto';
import {isDraftId,isVersion} from '@xph/domain';
import {type AuthenticatedSubject} from '../../authorization.js';
import {fieldBigInt,type Transaction} from '../../connection.js';
import {sql} from '../../sql.js';
import {d2moment} from '../../core/compliance-rule.js';
import {AuthSessions} from '../../session.js';
import {DraftAccessError,requireDraftCapability} from '../../delivery/order-draft/capability.js';
import {stillAnOwner} from '../../delivery/order-draft/price-lifecycle.js';
import type {IntakeSession} from './text-store.js';
type Kind='CUSTOMER'|'SKU_UNIT';type Status='ACTIVE'|'INACTIVE';
export interface AliasEdit{
 readonly aliasId:string|null;readonly expectedVersion:string;readonly kind:Kind;readonly customerId:string;readonly alias:string;
 readonly skuId:string|null;readonly unitId:string|null;readonly unitVersion:string|null;readonly unitLabel:string|null;readonly status:Status;
}
const bad=(code:400|404|409|422|503):never=>{throw new DraftAccessError(code);};
function label(v:unknown,max:number):string{
 if(typeof v!=='string'||Array.from(v).length>max||!v.trim()||/[\p{Cc}\p{Cf}\p{Cs}]/u.test(v))return bad(422);
 const out=v.normalize('NFC').trim().toLocaleLowerCase('en').replace(/\s+/gu,' ');if(Array.from(out).length>max)return bad(422);return out;
}
function normalize(v:AliasEdit){
 const x=v;if(!x||x.aliasId!==null&&!isDraftId(x.aliasId)||!isDraftId(x.customerId)||!['ACTIVE','INACTIVE'].includes(x.status)||
  x.expectedVersion!=='0'&&!isVersion(x.expectedVersion)||BigInt(x.expectedVersion)>=9223372036854775807n||
  (x.expectedVersion==='0')!==(x.aliasId===null))return bad(400);
 const sku=x.kind==='SKU_UNIT';if(x.kind!=='CUSTOMER'&&!sku)return bad(400);
 if(sku? !isDraftId(x.skuId)||!isDraftId(x.unitId)||!isVersion(x.unitVersion): x.skuId!==null||x.unitId!==null||x.unitVersion!==null||x.unitLabel!==null)return bad(422);
 if(x.expectedVersion==='0'&&x.status!=='ACTIVE')return bad(422);
 return {...x,alias:label(x.alias,120),unitLabel:sku?label(x.unitLabel,80):null};
}
async function base(tx:Transaction,s:AuthenticatedSubject,project:string,x:AliasEdit,day:string){
 const c=await tx.query(sql`SELECT 1 AS active FROM project_customer pc JOIN customer c ON c.org_id=pc.org_id AND c.id=pc.customer_id JOIN project_profile p ON p.org_id=pc.org_id AND p.project_id=pc.project_id
 WHERE pc.org_id=${s.orgId} AND pc.project_id=${project} AND pc.customer_id=${x.customerId} AND p.status='ACTIVE' AND p.kind='BUSINESS' AND c.status='ACTIVE' AND pc.status='ACTIVE'
 AND pc.valid_from<=${day} AND (pc.valid_until_exclusive IS NULL OR pc.valid_until_exclusive>${day}) AND p.valid_from<=${day} AND (p.valid_until_exclusive IS NULL OR p.valid_until_exclusive>${day})`);
 if(c.length!==1)return bad(404);
 if(x.kind==='SKU_UNIT'){
  const units=await tx.query(sql`SELECT v.version FROM project_sku ps JOIN sku sk ON sk.org_id=ps.org_id AND sk.id=ps.sku_id JOIN sku_unit u ON u.org_id=sk.org_id AND u.sku_id=sk.id
   JOIN sku_unit_version v ON v.org_id=u.org_id AND v.sku_id=u.sku_id AND v.unit_id=u.id WHERE ps.org_id=${s.orgId} AND ps.project_id=${project} AND ps.sku_id=${x.skuId} AND u.id=${x.unitId}
   AND ps.status='ACTIVE' AND sk.status='ACTIVE' AND u.status='ACTIVE' AND ps.valid_from<=${day} AND (ps.valid_until_exclusive IS NULL OR ps.valid_until_exclusive>${day})
   AND v.effective_from<=${day} ORDER BY v.version DESC LIMIT 1`);if(units.length!==1||x.unitVersion===null||fieldBigInt(units[0]?.version)!==BigInt(x.unitVersion))return bad(422);
 }
}
async function latest(tx:Transaction,org:string,project:string,id:string,kind:Kind){
 const rows=kind==='CUSTOMER'?await tx.query(sql`SELECT version,customer_id,normalized_label,status,NULL AS sku_id,NULL AS unit_id,NULL AS unit_label,NULL AS unit_version FROM customer_alias WHERE org_id=${org} AND project_id=${project} AND id=${id} ORDER BY version DESC LIMIT 1`):
 await tx.query(sql`SELECT version,customer_id,normalized_label,status,sku_id,unit_id,unit_label,unit_version FROM sku_alias WHERE org_id=${org} AND project_id=${project} AND id=${id} ORDER BY version DESC LIMIT 1`);return rows[0];
}
function values(r:Readonly<Record<string,unknown>>):AliasEdit{
 if(!isDraftId(r.customer_id)||!isDraftId(r.alias_id)||typeof r.normalized_label!=='string'||r.kind!=='CUSTOMER'&&r.kind!=='SKU_UNIT'||r.target_status!=='ACTIVE'&&r.target_status!=='INACTIVE')return bad(503);
 if(r.sku_id!==null&&!isDraftId(r.sku_id)||r.unit_id!==null&&!isDraftId(r.unit_id)||r.unit_label!==null&&typeof r.unit_label!=='string')return bad(503);
 return {aliasId:r.alias_id,expectedVersion:fieldBigInt(r.expected_version).toString(),kind:r.kind,customerId:r.customer_id,alias:r.normalized_label,skuId:r.sku_id,unitId:r.unit_id,unitVersion:r.unit_version===null?null:fieldBigInt(r.unit_version).toString(),unitLabel:r.unit_label,status:r.target_status};
}
function checkVersion(r:Readonly<Record<string,unknown>>|undefined,x:AliasEdit){
 const prior=r?fieldBigInt(r.version):0n;if(prior!==BigInt(x.expectedVersion))return bad(409);
 if(r&&(r.customer_id!==x.customerId||r.sku_id!==x.skuId||r.unit_id!==x.unitId))return bad(409);
 if(r&&r.normalized_label===x.alias&&r.status===x.status&&r.unit_label===x.unitLabel&&String(r.unit_version)===String(x.unitVersion))return bad(422);
}
const encode=(v:AliasEdit)=>JSON.stringify([v.aliasId,v.expectedVersion,v.kind,v.customerId,v.alias,v.skuId,v.unitId,v.unitVersion,v.unitLabel,v.status]);
export class ApprovedAliases{
 constructor(private readonly sessions:AuthSessions,private readonly now:()=>number=Date.now){if(!(sessions instanceof AuthSessions))throw new Error('Authenticated sessions required');}
 async request(a:IntakeSession,project:string,value:AliasEdit,idem:string){
  if(!isDraftId(project)||!isDraftId(idem))return bad(400);const x=normalize(value);
  return this.sessions.withWriteSession(a.channel,a.token,a.csrfToken,async(tx,s)=>{
   await requireDraftCapability(tx,s,'smart.aiIntake','OWNER',project,null);
   const existing=(await tx.query(sql`SELECT * FROM smart_alias_request WHERE org_id=${s.orgId} AND project_id=${project} AND maker_id=${s.userId} AND idem_id=${idem}`))[0];
   const id=x.aliasId??(existing?existing.alias_id:randomUUID());if(!isDraftId(id))return bad(503);
   if(existing){if(encode({...x,aliasId:id})!==encode(values(existing)))return bad(409);return {requestId:existing.id,aliasId:id,event:'REQUESTED',replayed:true};}
   const at=d2moment(this.now);await base(tx,s,project,x,at.day);checkVersion(await latest(tx,s.orgId,project,id,x.kind),x);
   const request=randomUUID();await tx.execute(sql`INSERT INTO smart_alias_request(org_id,project_id,id,alias_id,expected_version,kind,customer_id,normalized_label,sku_id,unit_id,unit_version,unit_label,target_status,maker_id,idem_id,created_ms)
   VALUES(${s.orgId},${project},${request},${id},${BigInt(x.expectedVersion)},${x.kind},${x.customerId},${x.alias},${x.skuId},${x.unitId},${x.unitVersion===null?null:BigInt(x.unitVersion)},${x.unitLabel},${x.status},${s.userId},${idem},${at.ms})`);
   return {requestId:request,aliasId:id,event:'REQUESTED',replayed:false};
  });
 }
 async decide(a:IntakeSession,project:string,id:string,decision:'APPROVED'|'REJECTED',idem:string){
  if(![project,id,idem].every(isDraftId)||!['APPROVED','REJECTED'].includes(decision))return bad(400);
  return this.sessions.withWriteSession(a.channel,a.token,a.csrfToken,async(tx,s)=>{
   await requireDraftCapability(tx,s,'smart.aiIntake','OWNER',project,null);
   const r=(await tx.query(sql`SELECT r.*,d.decision,d.reviewer_id,d.idem_id AS decision_idem FROM smart_alias_request r LEFT JOIN smart_alias_decision d ON d.org_id=r.org_id AND d.project_id=r.project_id AND d.request_id=r.id
    WHERE r.org_id=${s.orgId} AND r.project_id=${project} AND r.id=${id}`))[0];if(!r||!isDraftId(r.maker_id)||r.maker_id===s.userId)return bad(404);
   if(r.decision!==null){if(r.decision!==decision||r.reviewer_id!==s.userId||r.decision_idem!==idem)return bad(409);return {requestId:id,aliasId:r.alias_id,event:decision,replayed:true};}
   const at=d2moment(this.now),x=values(r);if(at.ms<fieldBigInt(r.created_ms))return bad(409);
   if(decision==='APPROVED'){await stillAnOwner(tx,s.orgId,r.maker_id,project);await base(tx,s,project,x,at.day);checkVersion(await latest(tx,s.orgId,project,x.aliasId!,x.kind),x);}
   await tx.execute(sql`INSERT INTO smart_alias_decision(org_id,project_id,request_id,maker_id,reviewer_id,idem_id,decision,decided_ms) VALUES(${s.orgId},${project},${id},${r.maker_id},${s.userId},${idem},${decision},${at.ms})`);
   const version=BigInt(x.expectedVersion)+1n;
   if(decision==='APPROVED'){
    if(x.kind==='CUSTOMER')await tx.execute(sql`INSERT INTO customer_alias(org_id,project_id,id,version,customer_id,normalized_label,maker_id,reviewer_id,status)
     VALUES(${s.orgId},${project},${x.aliasId},${version},${x.customerId},${x.alias},${r.maker_id},${s.userId},${x.status})`);
    else await tx.execute(sql`INSERT INTO sku_alias(org_id,project_id,id,version,customer_id,normalized_label,sku_id,unit_id,unit_version,unit_label,maker_id,reviewer_id,status)
     VALUES(${s.orgId},${project},${x.aliasId},${version},${x.customerId},${x.alias},${x.skuId},${x.unitId},${BigInt(x.unitVersion!)},${x.unitLabel},${r.maker_id},${s.userId},${x.status})`);
   }
   return {requestId:id,aliasId:x.aliasId,version:decision==='APPROVED'?version.toString():null,event:decision,replayed:false};
  });
 }
}
