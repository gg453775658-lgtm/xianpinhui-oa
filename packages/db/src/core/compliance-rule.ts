import {createHash,randomUUID} from 'node:crypto';
import {shanghaiCaptureDay} from '@xph/domain';
import {fieldBigInt,isUniqueViolation,type Transaction} from '../connection.js';
import {authorize,projectAuthorizedRecord,type AccessGrant,type AuthenticatedSubject} from '../authorization.js';
import {AuthSessions,type SessionChannel} from '../session.js';
import {sql} from '../sql.js';

export const D2_MIGRATION='20261230001300_core_receipt_disposition';
export const POLICY_REJECT_REASONS=Object.freeze(['STALE_VERSION','POLICY_NOT_ACCEPTABLE','REQUEST_NOT_NEEDED'] as const);
export const POLICY_COST_BASES=Object.freeze(['GROSS_CENTS','NET_CENTS'] as const);
const SUPPLIER_TYPES=Object.freeze(['BUSINESS_LICENSE'] as const);
const MANUFACTURER_TYPES=Object.freeze(['BUSINESS_LICENSE','SC_LICENSE'] as const);
const BATCH_TYPES=Object.freeze(['INSPECTION_REPORT','CONFORMITY_CERTIFICATE'] as const);
export const POLICY_SLOTS=Object.freeze(['SUPPLIER_BUSINESS_LICENSE','MANUFACTURER_BUSINESS_LICENSE','MANUFACTURER_SC_LICENSE','BATCH_INSPECTION_REPORT','BATCH_CONFORMITY_CERTIFICATE'] as const);
export type PolicySlot=typeof POLICY_SLOTS[number];
export type CostBasis=typeof POLICY_COST_BASES[number];
type RolePolicy='compliance.policy.read'|'compliance.policy.request'|'compliance.policy.review';
export type ComplianceOperation='REQUESTED'|'APPROVED'|'REJECTED';
export type Row=Readonly<Record<string,unknown>>;
const MAX=9223372036854775807n;
export class D2Error extends Error{constructor(readonly statusCode:400|404|409|422|503){super('Receipt disposition request rejected');}}
export function d2fail(status:400|404|409|422|503):never{throw new D2Error(status);}
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function d2id(v:unknown):string{if(typeof v!=='string'||v.length!==36||!UUID.test(v))d2fail(400);return v;}
export function d2text(v:unknown):string{if(typeof v!=='string')throw new Error('Invalid D2 storage');return v;}
export function d2nullable(v:unknown):string|null{return v===null?null:d2text(v);}
export function d2n(r:Row,k:string):bigint{return fieldBigInt(r[k]);}
export function d2int(v:unknown,zero=false,max=MAX):bigint{
  if(typeof v!=='string'||v.length<1||v.length>19||!/^\d+$/.test(v))d2fail(400);
  const out=BigInt(v);if(out.toString()!==v)d2fail(400);
  if(out>max||(!zero&&out===0n))d2fail(422);return out;
}
export function d2enum<T extends string>(v:unknown,values:readonly T[]):T{if(typeof v!=='string'||!values.includes(v as T))d2fail(400);return v as T;}
export function d2object(v:unknown,required:readonly string[],optional:readonly string[]=[]):Record<string,unknown>{
  if(v===null||typeof v!=='object'||Array.isArray(v))d2fail(400);
  const proto=Object.getPrototypeOf(v),keys=Reflect.ownKeys(v);
  if((proto!==Object.prototype&&proto!==null)||required.some(k=>!Object.hasOwn(v,k))||
    keys.some(k=>typeof k!=='string'||(!required.includes(k)&&!optional.includes(k))||!Object.hasOwn(Object.getOwnPropertyDescriptor(v,k)??{},'value')))d2fail(400);
  return v as Record<string,unknown>;
}
export function d2key(v:unknown):string{if(typeof v!=='string'||v.length<1||v.length>128||!/^[A-Za-z0-9][A-Za-z0-9_.:-]*$/.test(v)||/[\r\n]/.test(v))d2fail(400);return v;}
export function d2date(v:unknown):string{
  if(typeof v!=='string'||v.length!==10||!/^\d{4}-\d{2}-\d{2}$/.test(v))d2fail(400);
  const y=Number(v.slice(0,4)),m=Number(v.slice(5,7)),d=Number(v.slice(8,10));
  const days=[31,y%4===0&&(y%100!==0||y%400===0)?29:28,31,30,31,30,31,31,30,31,30,31];
  if(y<1||m<1||m>12||d<1||d>(days[m-1]??0))d2fail(400);return v;
}
export function d2moment(clock:()=>number){const ms=clock();if(!Number.isSafeInteger(ms)||ms<0||ms>253402185599999)throw new Error('Invalid trusted D2 clock');return {ms:BigInt(ms),day:shanghaiCaptureDay(new Date(ms).toISOString())};}
function actualDay(ms:bigint){return new Date(Number(ms)).toISOString();}
export function d2json(v:unknown):string{return JSON.stringify(v,(_k,x:unknown)=>typeof x==='bigint'?x.toString():x);}
export function d2page(limit:number):number{if(!Number.isInteger(limit)||limit<1||limit>200)d2fail(400);return limit;}
export async function requireD2Schema(tx:Transaction):Promise<void>{
  if(!(await tx.query(sql`SELECT migration_name FROM _prisma_migrations WHERE migration_name=${D2_MIGRATION} AND finished_at IS NOT NULL AND rolled_back_at IS NULL`)).length)d2fail(404);
}
export interface D2Session{readonly channel:SessionChannel;readonly token:unknown;readonly csrfToken:unknown}
export interface PolicyFields{
  readonly state:'ACTIVE'|'DISABLED';
  readonly requiredSupplierSubjectTypes:readonly string[];
  readonly requiredManufacturerSubjectTypes:readonly string[];
  readonly requiredBatchTypes:readonly string[];
  readonly minimumRemainingDays:number|null;
  readonly validUntilExclusive:string|null;
  readonly allowOwnedQuarantine:boolean|null;
  readonly costBasis:CostBasis|null;
}
export interface CurrentPolicy extends PolicyFields{
  readonly orgId:string;readonly projectId:string;readonly skuId:string;readonly version:bigint;
  readonly requestId:string;readonly decisionId:string;readonly approvedMs:bigint;
}
interface PolicyScope{readonly orgId:string;readonly projectId:string;readonly skuId:string}
interface PolicyRequest extends PolicyFields,PolicyScope{
  readonly id:string;readonly expectedVersion:bigint;readonly makerId:string;readonly createdMs:bigint;
  readonly decision:null|{readonly id:string;readonly operation:'APPROVED'|'REJECTED';readonly reviewerId:string;readonly reason:string|null;readonly resultVersion:bigint|null;readonly occurredMs:bigint};
}
function setOf<T extends string>(input:unknown,allowed:readonly T[]):T[]{
  if(!Array.isArray(input)||input.length<1||input.length>allowed.length)d2fail(422);
  const set=new Set<T>();for(const x of input){const v=d2enum(x,allowed);if(set.has(v))d2fail(422);set.add(v);}return allowed.filter(x=>set.has(x));
}
const ACTIVE_FIELDS=['requiredSupplierSubjectTypes','requiredManufacturerSubjectTypes','requiredBatchTypes','minimumRemainingDays','validUntilExclusive','allowOwnedQuarantine','costBasis'] as const;
function fields(input:unknown):PolicyFields{
  const r=d2object(input,['state'],ACTIVE_FIELDS),state=d2enum(r.state,['ACTIVE','DISABLED'] as const);
  if(state==='DISABLED'){
    if(Object.keys(r).length!==1)d2fail(400);
    return {state,requiredSupplierSubjectTypes:[],requiredManufacturerSubjectTypes:[],requiredBatchTypes:[],minimumRemainingDays:null,validUntilExclusive:null,allowOwnedQuarantine:null,costBasis:null};
  }
  if(ACTIVE_FIELDS.some(k=>!Object.hasOwn(r,k)))d2fail(400);
  const supplier=setOf(r.requiredSupplierSubjectTypes,SUPPLIER_TYPES),manufacturer=setOf(r.requiredManufacturerSubjectTypes,MANUFACTURER_TYPES),batch=setOf(r.requiredBatchTypes,BATCH_TYPES);
  if(typeof r.minimumRemainingDays!=='number'||!Number.isSafeInteger(r.minimumRemainingDays)||r.minimumRemainingDays<0||r.minimumRemainingDays>3660||typeof r.allowOwnedQuarantine!=='boolean')d2fail(422);
  return {state,requiredSupplierSubjectTypes:supplier,requiredManufacturerSubjectTypes:manufacturer,requiredBatchTypes:batch,minimumRemainingDays:r.minimumRemainingDays,
    validUntilExclusive:d2date(r.validUntilExclusive),allowOwnedQuarantine:r.allowOwnedQuarantine,costBasis:d2enum(r.costBasis,POLICY_COST_BASES)};
}
function readFields(r:Row):PolicyFields{
  const state=d2enum(r.state,['ACTIVE','DISABLED'] as const);
  if(state==='DISABLED')return fields({state});
  return fields({state,requiredSupplierSubjectTypes:d2n(r,'require_supplier_license')===1n?['BUSINESS_LICENSE']:[],
    requiredManufacturerSubjectTypes:[...(d2n(r,'require_manufacturer_license')===1n?['BUSINESS_LICENSE']:[]),...(d2n(r,'require_manufacturer_sc')===1n?['SC_LICENSE']:[])],
    requiredBatchTypes:[...(d2n(r,'require_batch_inspection')===1n?['INSPECTION_REPORT']:[]),...(d2n(r,'require_batch_conformity')===1n?['CONFORMITY_CERTIFICATE']:[])],
    minimumRemainingDays:Number(d2n(r,'minimum_remaining_days')),validUntilExclusive:d2text(r.valid_until_exclusive),
    allowOwnedQuarantine:d2n(r,'allow_owned_quarantine')===1n,costBasis:d2text(r.cost_basis)});
}
export function requiredSlots(policy:PolicyFields):readonly PolicySlot[]{
  if(policy.state!=='ACTIVE')return [];
  return [
    ...(policy.requiredSupplierSubjectTypes.includes('BUSINESS_LICENSE')?['SUPPLIER_BUSINESS_LICENSE' as const]:[]),
    ...(policy.requiredManufacturerSubjectTypes.includes('BUSINESS_LICENSE')?['MANUFACTURER_BUSINESS_LICENSE' as const]:[]),
    ...(policy.requiredManufacturerSubjectTypes.includes('SC_LICENSE')?['MANUFACTURER_SC_LICENSE' as const]:[]),
    ...(policy.requiredBatchTypes.includes('INSPECTION_REPORT')?['BATCH_INSPECTION_REPORT' as const]:[]),
    ...(policy.requiredBatchTypes.includes('CONFORMITY_CERTIFICATE')?['BATCH_CONFORMITY_CERTIFICATE' as const]:[]),
  ];
}
export interface TrustedD2Moment{readonly ms:bigint;readonly day:string}
export function noLaterThan(momentMs:bigint,now:TrustedD2Moment):boolean{
  return momentMs<=now.ms&&shanghaiCaptureDay(new Date(Number(momentMs)).toISOString())<=now.day;
}
export function policyCurrent(p:CurrentPolicy|null,now:TrustedD2Moment):p is CurrentPolicy{
  return p!==null&&p.state==='ACTIVE'&&p.validUntilExclusive!==null&&p.validUntilExclusive>now.day&&noLaterThan(p.approvedMs,now);
}
export async function readCurrentPolicy(tx:Transaction,w:PolicyScope):Promise<CurrentPolicy|null>{
  const r=(await tx.query(sql`SELECT q.*,h.version AS current_version,d.id AS decision_id,d.occurred_ms AS approved_ms FROM compliance_rule h
    JOIN compliance_rule_revision v ON v.org_id=h.org_id AND v.project_id=h.project_id AND v.sku_id=h.sku_id AND v.version=h.version
    JOIN compliance_rule_request q ON q.org_id=v.org_id AND q.project_id=v.project_id AND q.sku_id=v.sku_id AND q.id=v.request_id
    JOIN compliance_rule_decision d ON d.org_id=v.org_id AND d.project_id=v.project_id AND d.sku_id=v.sku_id AND d.request_id=v.request_id AND d.id=v.decision_id AND d.result_version=v.version AND d.operation='APPROVED'
    WHERE h.org_id=${w.orgId} AND h.project_id=${w.projectId} AND h.sku_id=${w.skuId}`))[0];
  if(!r)return null;
  return {...w,...readFields(r),version:d2n(r,'current_version'),requestId:d2id(r.id),decisionId:d2id(r.decision_id),approvedMs:d2n(r,'approved_ms')};
}
/** OA014-B historical read only. The exact original approved version is not
 * an assertion about the live head; do not use for new disposition commands. */
export async function readApprovedPolicyVersion(tx:Transaction,w:PolicyScope,version:bigint):Promise<(CurrentPolicy&{readonly replacedMs:bigint|null})|null>{
  const rows=await tx.query(sql`SELECT q.*,v.version AS approved_version,d.id AS decision_id,d.occurred_ms AS approved_ms,
    (SELECT MIN(dc.occurred_ms) FROM compliance_rule_revision nv JOIN compliance_rule_decision dc
       ON dc.org_id=nv.org_id AND dc.project_id=nv.project_id AND dc.sku_id=nv.sku_id AND dc.request_id=nv.request_id
       AND dc.id=nv.decision_id AND dc.operation='APPROVED' AND dc.result_version=nv.version
     WHERE nv.org_id=v.org_id AND nv.project_id=v.project_id AND nv.sku_id=v.sku_id AND nv.version>v.version) AS replaced_ms
    FROM compliance_rule_revision v JOIN compliance_rule_request q ON q.org_id=v.org_id AND q.project_id=v.project_id AND q.sku_id=v.sku_id AND q.id=v.request_id
    JOIN compliance_rule_decision d ON d.org_id=v.org_id AND d.project_id=v.project_id AND d.sku_id=v.sku_id AND d.request_id=v.request_id AND d.id=v.decision_id AND d.result_version=v.version AND d.operation='APPROVED'
    WHERE v.org_id=${w.orgId} AND v.project_id=${w.projectId} AND v.sku_id=${w.skuId} AND v.version=${version}`);
  if(!rows.length)return null;if(rows.length!==1)d2fail(503);
  const r=rows[0]!;
  return {...w,...readFields(r),version:d2n(r,'approved_version'),requestId:d2id(r.id),decisionId:d2id(r.decision_id),approvedMs:d2n(r,'approved_ms'),replacedMs:r.replaced_ms===null?null:d2n(r,'replaced_ms')};
}

async function skuScope(tx:Transaction,w:PolicyScope,activeDay?:string):Promise<void>{
  const found=(await tx.query(sql`SELECT p.project_id,p.kind,p.status AS project_status,p.valid_from AS project_from,p.valid_until_exclusive AS project_until,
      l.status AS link_status,l.valid_from AS link_from,l.valid_until_exclusive AS link_until,k.status AS sku_status
    FROM project_profile p JOIN project_sku l ON l.org_id=p.org_id AND l.project_id=p.project_id
    JOIN sku k ON k.org_id=l.org_id AND k.id=l.sku_id WHERE p.org_id=${w.orgId} AND p.project_id=${w.projectId} AND l.sku_id=${w.skuId} AND p.kind IN ('BUSINESS','COMMON_POOL')`))[0];
  if(!found)d2fail(404);
  if(activeDay!==undefined&&!(found.project_status==='ACTIVE'&&found.link_status==='ACTIVE'&&found.sku_status==='ACTIVE'&&
    d2text(found.project_from)<=activeDay&&(found.project_until===null||d2text(found.project_until)>activeDay)&&
    d2text(found.link_from)<=activeDay&&(found.link_until===null||d2text(found.link_until)>activeDay)))d2fail(422);
}
async function grant(tx:Transaction,s:AuthenticatedSubject,pid:string,action:RolePolicy,makerId?:string):Promise<AccessGrant>{
  await requireD2Schema(tx);
  if(!(await tx.query(sql`SELECT project_id FROM project_profile WHERE org_id=${s.orgId} AND project_id=${pid} AND kind IN ('BUSINESS','COMMON_POOL')`)).length)d2fail(404);
  const g=await authorize(tx,s,{action,orgId:s.orgId,projectIds:[pid],...(makerId===undefined?{}:{makerId})});if(!g)d2fail(404);return g;
}
async function requestRecord(tx:Transaction,w:PolicyScope,id:string):Promise<PolicyRequest>{
  const r=(await tx.query(sql`SELECT q.*,d.id AS decision_id,d.operation,d.reviewer_id,d.reason,d.result_version,d.occurred_ms FROM compliance_rule_request q
    LEFT JOIN compliance_rule_decision d ON d.org_id=q.org_id AND d.project_id=q.project_id AND d.sku_id=q.sku_id AND d.request_id=q.id
    WHERE q.org_id=${w.orgId} AND q.project_id=${w.projectId} AND q.sku_id=${w.skuId} AND q.id=${id}`))[0];
  if(!r)d2fail(404);
  return {...w,...readFields(r),id:d2id(r.id),expectedVersion:d2n(r,'expected_version'),makerId:d2id(r.maker_id),createdMs:d2n(r,'created_ms'),decision:r.decision_id===null?null:{
    id:d2id(r.decision_id),operation:d2enum(r.operation,['APPROVED','REJECTED'] as const),reviewerId:d2id(r.reviewer_id),reason:d2nullable(r.reason),
    resultVersion:r.result_version===null?null:d2n(r,'result_version'),occurredMs:d2n(r,'occurred_ms')}};
}
interface Command{readonly op:ComplianceOperation;readonly w:PolicyScope;readonly requestId:string|null;readonly expected:bigint;readonly input:PolicyFields|null;readonly reason:string|null;readonly key:string}
function normalize(op:ComplianceOperation,w:PolicyScope,requestId:unknown,body:unknown,key:unknown):Command{
  const idem=d2key(key);
  if(op==='REQUESTED'){
    const r=d2object(body,['expectedVersion','state'],ACTIVE_FIELDS);
    const {expectedVersion,...input}=r;return {op,w,requestId:null,expected:d2int(expectedVersion,true,MAX-1n),input:fields(input),reason:null,key:idem};
  }
  const r=d2object(body,op==='REJECTED'?['expectedVersion','reason']:['expectedVersion']);
  return {op,w,requestId:d2id(requestId),expected:d2int(r.expectedVersion,true,MAX-1n),input:null,reason:op==='REJECTED'?d2enum(r.reason,POLICY_REJECT_REASONS):null,key:idem};
}
function digest(s:AuthenticatedSubject,c:Command):string{return createHash('sha256').update(d2json([c.w,s.userId,c.op,c.requestId,c.expected,c.input,c.reason])).digest('hex');}
function eventReceipt(id:string,op:ComplianceOperation,expected:bigint,result:bigint|null,eventId:string,replayed:boolean){return {id,event:op,status:op==='REQUESTED'?'PENDING_REVIEW':op,expectedVersion:expected.toString(),resultVersion:result?.toString()??null,auditEventId:eventId,replayed};}
async function replay(tx:Transaction,s:AuthenticatedSubject,c:Command,hash:string){
  const w=c.w,r=(await tx.query(sql`SELECT e.id,e.request_id,e.sku_id,e.operation,e.expected_version,e.result_version,k.request_hash FROM compliance_rule_command k JOIN compliance_rule_event e
    ON e.org_id=k.org_id AND e.project_id=k.project_id AND e.sku_id=k.sku_id AND e.request_id=k.request_id AND e.actor_id=k.actor_id AND e.operation=k.operation AND e.id=k.event_id
    WHERE k.org_id=${w.orgId} AND k.project_id=${w.projectId} AND k.actor_id=${s.userId} AND k.operation=${c.op} AND k.idem_key=${c.key}`))[0];
  if(!r)return null;
  const historical=await requestRecord(tx,{...w,skuId:d2id(r.sku_id)},d2id(r.request_id));
  if(c.op==='REQUESTED'){await grant(tx,s,w.projectId,'compliance.policy.request');if(historical.makerId!==s.userId)d2fail(404);}
  else {await grant(tx,s,w.projectId,'compliance.policy.review',historical.makerId);if(historical.decision?.reviewerId!==s.userId)throw new Error('Invalid policy replay');}
  if(r.request_hash!==hash)d2fail(409);
  if(historical.skuId!==w.skuId||(c.requestId!==null&&historical.id!==c.requestId))throw new Error('Invalid policy replay scope');
  return eventReceipt(historical.id,c.op,d2n(r,'expected_version'),r.result_version===null?null:d2n(r,'result_version'),d2id(r.id),true);
}
async function writeEvent(tx:Transaction,s:AuthenticatedSubject,c:Command,id:string,decisionId:string|null,result:bigint|null,ms:bigint,eventId:string,hash:string){
  const w=c.w;await tx.execute(sql`INSERT INTO compliance_rule_event(id,org_id,project_id,sku_id,request_id,actor_id,operation,expected_version,result_version,decision_id,occurred_ms)
    VALUES(${eventId},${w.orgId},${w.projectId},${w.skuId},${id},${s.userId},${c.op},${c.expected},${result},${decisionId},${ms})`);
  await tx.execute(sql`INSERT INTO compliance_rule_command(org_id,project_id,sku_id,request_id,actor_id,operation,idem_key,request_hash,event_id) VALUES(${w.orgId},${w.projectId},${w.skuId},${id},${s.userId},${c.op},${c.key},${hash},${eventId})`);
  return eventReceipt(id,c.op,c.expected,result,eventId,false);
}
function values(p:PolicyFields){
  const configured=p.state==='ACTIVE',required=new Set(requiredSlots(p));
  return {supplier:configured?(required.has('SUPPLIER_BUSINESS_LICENSE')?1:0):null,manufacturer:configured?(required.has('MANUFACTURER_BUSINESS_LICENSE')?1:0):null,
    sc:configured?(required.has('MANUFACTURER_SC_LICENSE')?1:0):null,inspection:configured?(required.has('BATCH_INSPECTION_REPORT')?1:0):null,conformity:configured?(required.has('BATCH_CONFORMITY_CERTIFICATE')?1:0):null,
    quarantine:configured?(p.allowOwnedQuarantine?1:0):null};
}
async function command(tx:Transaction,s:AuthenticatedSubject,c:Command,eventId:string,now:{ms:bigint;day:string},replayError?:unknown){
  const w=c.w;await skuScope(tx,w);let request:PolicyRequest|null=null;
  if(c.op==='REQUESTED')await grant(tx,s,w.projectId,'compliance.policy.request');
  else{request=await requestRecord(tx,w,c.requestId!);await grant(tx,s,w.projectId,'compliance.policy.review',request.makerId);}
  const hash=digest(s,c),prior=await replay(tx,s,c,hash);if(prior)return prior;
  const current=await readCurrentPolicy(tx,w),version=current?.version??0n;
  if(c.op==='REQUESTED'){
    if(c.expected!==version)d2fail(409);if(c.expected>=MAX||current!==null&&!noLaterThan(current.approvedMs,now))d2fail(422);
    const f=c.input!;if(f.state==='ACTIVE'){await skuScope(tx,w,now.day);if(f.validUntilExclusive===null||f.validUntilExclusive<=now.day)d2fail(422);}
    if(replayError!==undefined)throw replayError;
    const id=randomUUID(),v=values(f);
    await tx.execute(sql`INSERT INTO compliance_rule_request(id,org_id,project_id,sku_id,expected_version,maker_id,created_ms,request_operation,event_id,state,require_supplier_license,require_manufacturer_license,require_manufacturer_sc,require_batch_inspection,require_batch_conformity,minimum_remaining_days,valid_until_exclusive,allow_owned_quarantine,cost_basis)
      VALUES(${id},${w.orgId},${w.projectId},${w.skuId},${c.expected},${s.userId},${now.ms},'REQUESTED',${eventId},${f.state},${v.supplier},${v.manufacturer},${v.sc},${v.inspection},${v.conformity},${f.minimumRemainingDays},${f.validUntilExclusive},${v.quarantine},${f.costBasis})`);
    return writeEvent(tx,s,c,id,null,null,now.ms,eventId,hash);
  }
  const r=request!;if(r.decision!==null||r.expectedVersion!==c.expected)d2fail(409);
  if(now.ms<r.createdMs)d2fail(422);
  let result:bigint|null=null;
  if(c.op==='APPROVED'){
    if(c.expected!==version)d2fail(409);
    if(current!==null&&!noLaterThan(current.approvedMs,now))d2fail(422);
    const valid=await tx.query(sql`SELECT u.id FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='OWNER' JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='compliance.policy.request' WHERE u.org_id=${w.orgId} AND u.id=${r.makerId} AND u.enabled=1`);
    if(valid.length!==1)d2fail(422);
    if(r.state==='ACTIVE'){await skuScope(tx,w,now.day);if(r.validUntilExclusive===null||r.validUntilExclusive<=now.day)d2fail(422);}
    if(c.expected>=MAX)d2fail(422);result=c.expected+1n;
  }
  if(replayError!==undefined)throw replayError;
  const decisionId=randomUUID();
  await tx.execute(sql`INSERT INTO compliance_rule_decision(id,org_id,project_id,sku_id,request_id,expected_version,maker_id,reviewer_id,operation,result_version,reason,occurred_ms,event_id)
    VALUES(${decisionId},${w.orgId},${w.projectId},${w.skuId},${r.id},${c.expected},${r.makerId},${s.userId},${c.op},${result},${c.reason},${now.ms},${eventId})`);
  if(result!==null){
    await tx.execute(sql`INSERT INTO compliance_rule_revision(org_id,project_id,sku_id,version,request_id,decision_id) VALUES(${w.orgId},${w.projectId},${w.skuId},${result},${r.id},${decisionId})`);
    const live=await readCurrentPolicy(tx,w);if(!live||live.version!==result||live.requestId!==r.id)throw new Error('Unsealed compliance rule revision');
  }
  return writeEvent(tx,s,c,r.id,decisionId,result,now.ms,eventId,hash);
}
function policyDto(tx:Transaction,g:AccessGrant,w:PolicyScope,p:CurrentPolicy|null,now:TrustedD2Moment){
  return {...projectAuthorizedRecord(tx,g,{profile:'COMPLIANCE_RULE',orgId:w.orgId,projectId:w.projectId,skuId:w.skuId,state:p?.state??'UNCONFIGURED',
    policyVersion:p?.version??0n,version:p?.version??0n,effectiveAt:p?actualDay(p.approvedMs):null,policyCurrent:policyCurrent(p,now),isConfigured:p!==null,
    validUntilExclusive:p?.validUntilExclusive??null,minimumRemainingDays:p?.minimumRemainingDays??null,allowOwnedQuarantine:p?.allowOwnedQuarantine??null,costBasis:p?.costBasis??null}),
    requiredSupplierSubjectTypes:p?.requiredSupplierSubjectTypes??[],requiredManufacturerSubjectTypes:p?.requiredManufacturerSubjectTypes??[],requiredBatchTypes:p?.requiredBatchTypes??[]};
}
function requestDto(tx:Transaction,g:AccessGrant,r:PolicyRequest){
  return {...projectAuthorizedRecord(tx,g,{profile:'COMPLIANCE_RULE',orgId:r.orgId,projectId:r.projectId,skuId:r.skuId,id:r.id,state:r.state,status:r.decision?.operation??'PENDING_REVIEW',
    expectedVersion:r.expectedVersion,makerId:r.makerId,reviewerId:r.decision?.reviewerId??null,decision:r.decision?.operation??null,
    requestedAt:actualDay(r.createdMs),decidedAt:r.decision?actualDay(r.decision.occurredMs):null,resultVersion:r.decision?.resultVersion??null,reason:r.decision?.reason??null,
    validUntilExclusive:r.validUntilExclusive,minimumRemainingDays:r.minimumRemainingDays,allowOwnedQuarantine:r.allowOwnedQuarantine,costBasis:r.costBasis}),
    requiredSupplierSubjectTypes:r.requiredSupplierSubjectTypes,requiredManufacturerSubjectTypes:r.requiredManufacturerSubjectTypes,requiredBatchTypes:r.requiredBatchTypes};
}
export class ComplianceRules{
  readonly #sessions:AuthSessions;readonly #clock:()=>number;
  constructor(sessions:AuthSessions,clock:()=>number=Date.now){if(!(sessions instanceof AuthSessions)||typeof clock!=='function')throw new Error('Isolated compliance session required');this.#sessions=sessions;this.#clock=clock;}
  async mutate(a:D2Session,op:ComplianceOperation,pid:string,skuId:string,rid:unknown,body:unknown,key:unknown,reqId:string){
    d2id(pid);d2id(skuId);d2id(reqId);const now=d2moment(this.#clock);
    const write=(e?:unknown)=>this.#sessions.withWriteSession(a.channel,a.token,a.csrfToken,async(tx,s)=>{
      await grant(tx,s,pid,'compliance.policy.read');const w={orgId:s.orgId,projectId:pid,skuId};
      return command(tx,s,normalize(op,w,rid,body,key),reqId,now,e);
    });
    try{return await write();}catch(e){if(!isUniqueViolation(e))throw e;return write(e);}
  }
  async list(a:D2Session,pid:string,limit:number,after:string,skuId?:string){
    d2id(pid);d2page(limit);if(after)d2id(after);if(skuId!==undefined)d2id(skuId);
    const now=d2moment(this.#clock);
    return this.#sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
      const g=await grant(tx,s,pid,'compliance.policy.read');
      if(skuId!==undefined){const w={orgId:s.orgId,projectId:pid,skuId};await skuScope(tx,w);return policyDto(tx,g,w,await readCurrentPolicy(tx,w),now);}
      const total=d2n((await tx.query(sql`SELECT COUNT(*) AS n FROM project_sku WHERE org_id=${s.orgId} AND project_id=${pid}`))[0]??{},'n');
      const rows=await tx.query(sql`SELECT sku_id FROM project_sku WHERE org_id=${s.orgId} AND project_id=${pid} AND sku_id>${after} ORDER BY sku_id LIMIT ${limit}`);
      const items=[];for(const r of rows){const w={orgId:s.orgId,projectId:pid,skuId:d2id(r.sku_id)};items.push(policyDto(tx,g,w,await readCurrentPolicy(tx,w),now));}return {items,total:total.toString()};
    });
  }
  async requests(a:D2Session,pid:string,skuId:string,limit:number,after:string,rid?:string){
    d2id(pid);d2id(skuId);d2page(limit);if(after)d2id(after);if(rid!==undefined)d2id(rid);
    return this.#sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
      const g=await grant(tx,s,pid,'compliance.policy.read'),w={orgId:s.orgId,projectId:pid,skuId};await skuScope(tx,w);
      if(rid!==undefined)return requestDto(tx,g,await requestRecord(tx,w,rid));
      const total=d2n((await tx.query(sql`SELECT COUNT(*) AS n FROM compliance_rule_request WHERE org_id=${w.orgId} AND project_id=${pid} AND sku_id=${skuId}`))[0]??{},'n');
      const rows=await tx.query(sql`SELECT id FROM compliance_rule_request WHERE org_id=${w.orgId} AND project_id=${pid} AND sku_id=${skuId} AND id>${after} ORDER BY id LIMIT ${limit}`);
      const items=[];for(const row of rows)items.push(requestDto(tx,g,await requestRecord(tx,w,d2id(row.id))));return {items,total:total.toString()};
    });
  }
}
