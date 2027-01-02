import {createHash,randomUUID} from 'node:crypto';
import {authorize,projectAuthorizedRecord,type AccessGrant,type AuthenticatedSubject} from '../authorization.js';
import {fieldBigInt,isUniqueViolation,type Transaction} from '../connection.js';
import {sql} from '../sql.js';
import type {AuthSessions} from '../session.js';
import {fromRow,type Attachment,type EvidenceSession} from './evidence-attachment.js';
import {EvidenceError,type EvidenceFixtureStore} from './evidence-storage.js';

export const EVIDENCE_TYPES=['BUSINESS_LICENSE','SC_LICENSE','INSPECTION_REPORT','CONFORMITY_CERTIFICATE'] as const;
export const EVIDENCE_SCOPES=['SUPPLIER_SUBJECT','MANUFACTURER_SUBJECT','PRODUCTION_BATCH'] as const;
export const EVIDENCE_REJECT_REASONS=['WRONG_SCOPE','MISSING_INFORMATION','DOCUMENT_INVALID','ATTACHMENT_UNREADABLE'] as const;
export const EVIDENCE_REVOKE_REASONS=['DOCUMENT_WITHDRAWN','SCOPE_CORRECTION','INTEGRITY_CONCERN','INVALIDATED'] as const;
type EvidenceType=typeof EVIDENCE_TYPES[number];
type ScopeKind=typeof EVIDENCE_SCOPES[number];
type Boundary='INCLUSIVE_DATE'|'EXCLUSIVE_DATE';
type State='NONE'|'DRAFT'|'SUBMITTED'|'APPROVED'|'REJECTED'|'REVOKED';
type EventOp='VERSION_CREATED'|'SUBMITTED'|'APPROVED'|'REJECTED'|'REVOKED';
export type EvidenceRegisterOperation='CREATE'|'APPEND'|'SUBMIT'|'APPROVE'|'REJECT'|'REVOKE';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const KEY=/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;
const INT=/^[1-9][0-9]{0,18}$/;
const MAX=9223372036854775807n;
const dayFormat=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'});
function today():string{
  const parts=dayFormat.formatToParts(new Date()),part=(k:string)=>parts.find(v=>v.type===k)?.value??'';
  return part('year')+'-'+part('month')+'-'+part('day');
}
function id(input:unknown):string{
  if(typeof input!=='string'||input.length!==36||!UUID.test(input))throw new EvidenceError(400);return input;
}
function optionalId(input:unknown):string|null{return input===undefined||input===null?null:id(input);}
function str(input:unknown):string{if(typeof input!=='string')throw new EvidenceError(503);return input;}
function nullable(input:unknown):string|null{return input===null?null:str(input);}
function text(input:unknown,max:number):string{
  if(typeof input!=='string'||/[\p{Cc}\p{Cs}]/u.test(input))throw new EvidenceError(400);
  const out=input.normalize('NFC').trim();if(!out||Array.from(out).length>max)throw new EvidenceError(400);return out;
}
function date(input:unknown):string|null{
  if(input===undefined||input===null)return null;
  if(typeof input!=='string'||input.length!==10||!/^\d{4}-\d{2}-\d{2}$/.test(input)||input<'0001-01-01'||input>'9999-12-31')throw new EvidenceError(422);
  const parsed=new Date(input+'T00:00:00.000Z');
  if(!Number.isFinite(parsed.valueOf())||parsed.toISOString().slice(0,10)!==input)throw new EvidenceError(422);
  return input;
}
function exclusiveDate(end:string|null,boundary:Boundary|null):string|null{
  if(end===null||boundary===null)return null;
  if(boundary==='EXCLUSIVE_DATE')return end;
  if(end==='9999-12-31')throw new EvidenceError(422);
  return new Date(new Date(end+'T00:00:00.000Z').valueOf()+86400000).toISOString().slice(0,10);
}
function enumValue<T extends string>(value:unknown,allowed:readonly T[]):T{
  if(typeof value!=='string'||!(allowed as readonly string[]).includes(value))throw new EvidenceError(400);return value as T;
}
function numberString(input:unknown,zero=false):bigint{
  if(zero&&input==='0')return 0n;
  if(typeof input!=='string'||!INT.test(input)||/[\r\n]/.test(input))throw new EvidenceError(400);
  const n=BigInt(input);if(n>MAX)throw new EvidenceError(400);return n;
}
function next(n:bigint):bigint{if(n>=MAX)throw new EvidenceError(409);return n+1n;}
function idem(input:unknown):string{
  if(typeof input!=='string'||input.length>128||!KEY.test(input)||/[\r\n]/.test(input))throw new EvidenceError(400);return input;
}
function object(input:unknown,fields:readonly string[],required:readonly string[]):Record<string,unknown>{
  if(typeof input!=='object'||input===null||Array.isArray(input))throw new EvidenceError(400);
  const row=input as Record<string,unknown>;
  if(Object.keys(row).some(k=>!fields.includes(k))||required.some(k=>!Object.hasOwn(row,k)))throw new EvidenceError(400);
  return row;
}
interface Scope {
  readonly scopeKind:ScopeKind;readonly type:EvidenceType;readonly supplierId:string;
  readonly manufacturerId:string|null;readonly skuId:string|null;readonly batchNo:string|null;readonly productionDate:string|null;
}
interface EvidenceRecord extends Scope {readonly orgId:string;readonly projectId:string;readonly id:string}
interface Details {
  readonly attachmentId:string;readonly documentNo:string;readonly issuer:string;readonly issuedOn:string|null;
  readonly validFrom:string|null;readonly endDate:string|null;readonly endBoundary:Boundary|null;readonly endExclusive:string|null;readonly applicableScope:string;
}
interface Version extends Details {
  readonly record:EvidenceRecord;readonly version:bigint;readonly makerId:string;readonly createdRevision:bigint;
  readonly revision:bigint;readonly latest:bigint;readonly reviewState:Exclude<State,'NONE'>;readonly createdMs:bigint;
  readonly lastActor:string;readonly lastOperation:EventOp;readonly lastMs:bigint;readonly reason:string|null;
}
const SCOPE_FIELDS=['scopeKind','type','supplierId','manufacturerId','skuId','batchNo','productionDate'] as const;
const DETAIL_FIELDS=['attachmentId','documentNo','issuer','issuedOn','validFrom','endDate','endBoundary','applicableScope'] as const;
const DETAIL_REQUIRED=['attachmentId','documentNo','issuer','issuedOn','applicableScope'] as const;
function scopeInput(row:Record<string,unknown>):Scope{
  const scopeKind=enumValue(row.scopeKind,EVIDENCE_SCOPES),type=enumValue(row.type,EVIDENCE_TYPES),supplierId=id(row.supplierId);
  const manufacturerId=optionalId(row.manufacturerId),skuId=optionalId(row.skuId),batchNo=row.batchNo==null?null:text(row.batchNo,128),productionDate=date(row.productionDate);
  const valid=scopeKind==='SUPPLIER_SUBJECT'?type==='BUSINESS_LICENSE'&&!manufacturerId&&!skuId&&!batchNo&&!productionDate:
    scopeKind==='MANUFACTURER_SUBJECT'?(type==='BUSINESS_LICENSE'||type==='SC_LICENSE')&&manufacturerId&&!skuId&&!batchNo&&!productionDate:
    (type==='INSPECTION_REPORT'||type==='CONFORMITY_CERTIFICATE')&&manufacturerId&&skuId&&batchNo&&productionDate;
  if(!valid)throw new EvidenceError(422);
  return {scopeKind,type,supplierId,manufacturerId,skuId,batchNo,productionDate};
}
function detailInput(row:Record<string,unknown>):Details{
  const endDate=date(row.endDate),endBoundary=row.endBoundary==null?null:enumValue(row.endBoundary,['INCLUSIVE_DATE','EXCLUSIVE_DATE'] as const),endExclusive=exclusiveDate(endDate,endBoundary),validFrom=date(row.validFrom);
  if(validFrom&&endExclusive&&validFrom>=endExclusive)throw new EvidenceError(422);
  return {attachmentId:id(row.attachmentId),documentNo:text(row.documentNo,120),issuer:text(row.issuer,120),issuedOn:date(row.issuedOn),
    validFrom,endDate,endBoundary,endExclusive,applicableScope:text(row.applicableScope,500)};
}
interface Command {
  readonly kind:EvidenceRegisterOperation;readonly projectId:string;readonly recordId:string|null;readonly targetVersion:bigint|null;
  readonly expectedRevision:bigint;readonly expectedLatestVersion:bigint|null;readonly scope:Scope|null;readonly details:Details|null;readonly reason:string|null;readonly key:string;
}
function normalize(kind:EvidenceRegisterOperation,project:string,record:unknown,version:unknown,input:unknown,key:unknown):Command {
  const projectId=id(project),idemKey=idem(key);
  if(kind==='CREATE'){
    const row=object(input,[...SCOPE_FIELDS,...DETAIL_FIELDS],['scopeKind','type','supplierId',...DETAIL_REQUIRED]);
    return {kind,projectId,recordId:null,targetVersion:null,expectedRevision:0n,expectedLatestVersion:null,scope:scopeInput(row),details:detailInput(row),reason:null,key:idemKey};
  }
  const recordId=id(record);
  if(kind==='APPEND'){
    const row=object(input,['expectedRevision','expectedLatestVersion',...DETAIL_FIELDS],['expectedRevision','expectedLatestVersion',...DETAIL_REQUIRED]);
    return {kind,projectId,recordId,targetVersion:null,expectedRevision:numberString(row.expectedRevision),expectedLatestVersion:numberString(row.expectedLatestVersion),scope:null,details:detailInput(row),reason:null,key:idemKey};
  }
  const targetVersion=numberString(version),needReason=kind==='REJECT'||kind==='REVOKE';
  const row=object(input,needReason?['expectedRevision','reason']:['expectedRevision'],needReason?['expectedRevision','reason']:['expectedRevision']);
  const reason=kind==='REJECT'?enumValue(row.reason,EVIDENCE_REJECT_REASONS):kind==='REVOKE'?enumValue(row.reason,EVIDENCE_REVOKE_REASONS):null;
  return {kind,projectId,recordId,targetVersion,expectedRevision:numberString(row.expectedRevision),expectedLatestVersion:null,scope:null,details:null,reason,key:idemKey};
}
function eventOp(kind:EvidenceRegisterOperation):EventOp{
  if(kind==='CREATE'||kind==='APPEND')return 'VERSION_CREATED';
  return kind==='SUBMIT'?'SUBMITTED':kind==='APPROVE'?'APPROVED':kind==='REJECT'?'REJECTED':'REVOKED';
}
function reqHash(subject:AuthenticatedSubject,c:Command):string{
  return createHash('sha256').update(JSON.stringify([subject.orgId,c.projectId,subject.userId,c.kind,c.recordId,c.targetVersion?.toString()??null,c.expectedRevision.toString(),c.expectedLatestVersion?.toString()??null,c.scope,c.details,c.reason])).digest('hex');
}
function asRecord(row:Readonly<Record<string,unknown>>):EvidenceRecord {
  return {id:id(row.id),orgId:id(row.org_id),projectId:id(row.project_id),scopeKind:enumValue(row.scope_kind,EVIDENCE_SCOPES),type:enumValue(row.type,EVIDENCE_TYPES),
    supplierId:id(row.source_supplier_id),manufacturerId:nullable(row.manufacturer_id),skuId:nullable(row.sku_id),batchNo:nullable(row.batch_no),productionDate:nullable(row.production_date)};
}
function asVersion(r:EvidenceRecord,row:Readonly<Record<string,unknown>>):Version {
  return {record:r,attachmentId:id(row.attachment_id),documentNo:str(row.document_no),issuer:str(row.issuer),issuedOn:nullable(row.issued_on),validFrom:nullable(row.valid_from),endDate:nullable(row.end_date),
    endBoundary:row.end_boundary===null?null:enumValue(row.end_boundary,['INCLUSIVE_DATE','EXCLUSIVE_DATE'] as const),endExclusive:nullable(row.end_exclusive),applicableScope:str(row.applicable_scope),
    makerId:id(row.maker_id),version:fieldBigInt(row.version),createdRevision:fieldBigInt(row.created_revision),revision:fieldBigInt(row.global_revision),latest:fieldBigInt(row.latest_version),
    reviewState:enumValue(row.review_state,['DRAFT','SUBMITTED','APPROVED','REJECTED','REVOKED'] as const),createdMs:fieldBigInt(row.created_ms),
    lastActor:id(row.last_actor),lastOperation:enumValue(row.last_operation,['VERSION_CREATED','SUBMITTED','APPROVED','REJECTED','REVOKED'] as const),lastMs:fieldBigInt(row.last_ms),reason:nullable(row.reason)};
}
async function actualProject(tx:Transaction,s:AuthenticatedSubject,projectId:string):Promise<void>{
  const row=(await tx.query(sql`SELECT project_id FROM project_profile WHERE org_id=${s.orgId} AND project_id=${projectId} AND kind IN ('BUSINESS','COMMON_POOL')`))[0];
  if(!row)throw new EvidenceError(404);
}
async function grant(tx:Transaction,s:AuthenticatedSubject,projectId:string,action:'evidence.record.read'|'evidence.write'|'evidence.review',makerId?:string):Promise<AccessGrant>{
  await actualProject(tx,s,projectId);
  const result=await authorize(tx,s,{action,orgId:s.orgId,projectIds:[projectId],...(makerId===undefined?{}:{makerId})});
  if(!result)throw new EvidenceError(404);
  return result;
}
async function activeScope(tx:Transaction,orgId:string,projectId:string,r:Scope,t:string):Promise<void>{
  const manufacturer=r.manufacturerId??'',sku=r.skuId??'';
  const rows=await tx.query(sql`SELECT p.project_id FROM project_profile p
    JOIN project_supplier l ON l.org_id=p.org_id AND l.project_id=p.project_id
    JOIN supplier s ON s.org_id=l.org_id AND s.id=l.supplier_id
    WHERE p.org_id=${orgId} AND p.project_id=${projectId} AND p.kind IN ('BUSINESS','COMMON_POOL')
      AND p.status='ACTIVE' AND p.valid_from<=${t} AND (p.valid_until_exclusive IS NULL OR p.valid_until_exclusive>${t})
      AND l.supplier_id=${r.supplierId} AND l.status='ACTIVE' AND l.valid_from<=${t} AND (l.valid_until_exclusive IS NULL OR l.valid_until_exclusive>${t}) AND s.status='ACTIVE'
      AND (${manufacturer}='' OR EXISTS(SELECT 1 FROM supplier_manufacturer c JOIN manufacturer m ON m.org_id=c.org_id AND m.id=c.manufacturer_id
       WHERE c.org_id=p.org_id AND c.supplier_id=l.supplier_id AND c.manufacturer_id=${manufacturer} AND c.status='ACTIVE' AND c.valid_from<=${t} AND (c.valid_until_exclusive IS NULL OR c.valid_until_exclusive>${t}) AND m.status='ACTIVE'))
      AND (${sku}='' OR EXISTS(SELECT 1 FROM project_sku k JOIN sku i ON i.org_id=k.org_id AND i.id=k.sku_id
       WHERE k.org_id=p.org_id AND k.project_id=p.project_id AND k.sku_id=${sku} AND k.status='ACTIVE' AND k.valid_from<=${t} AND (k.valid_until_exclusive IS NULL OR k.valid_until_exclusive>${t}) AND i.status='ACTIVE'))`);
  if(rows.length!==1)throw new EvidenceError(404);
}
async function batchConflict(tx:Transaction,orgId:string,projectId:string,r:Scope):Promise<void>{
  if(r.scopeKind!=='PRODUCTION_BATCH')return;
  // Only the already-authorized project; no cross-project existence or date oracle.
  if((await tx.query(sql`SELECT 1 AS conflict FROM evidence_record WHERE org_id=${orgId} AND project_id=${projectId} AND scope_kind='PRODUCTION_BATCH'
    AND manufacturer_id=${r.manufacturerId} AND sku_id=${r.skuId} AND batch_no=${r.batchNo} AND production_date<>${r.productionDate} LIMIT 1`)).length)throw new EvidenceError(422);
}
async function fixedIdentity(tx:Transaction,orgId:string,projectId:string,r:Scope):Promise<EvidenceRecord|null>{
  // Match the actual immutable identity, never the asserted production date or attachment.
  const row=(await tx.query(sql`SELECT * FROM evidence_record WHERE org_id=${orgId} AND project_id=${projectId} AND scope_kind=${r.scopeKind}
    AND type=${r.type} AND source_supplier_id=${r.supplierId} AND COALESCE(manufacturer_id,'')=${r.manufacturerId??''}
    AND COALESCE(sku_id,'')=${r.skuId??''} AND COALESCE(batch_no,'')=${r.batchNo??''} LIMIT 1`))[0];
  return row?asRecord(row):null;
}
async function getRecord(tx:Transaction,s:AuthenticatedSubject,projectId:string,recordId:string):Promise<EvidenceRecord>{
  const row=(await tx.query(sql`SELECT * FROM evidence_record WHERE org_id=${s.orgId} AND project_id=${projectId} AND id=${recordId}`))[0];
  if(!row)throw new EvidenceError(404);
  return asRecord(row);
}
async function getVersion(tx:Transaction,r:EvidenceRecord,version:bigint|null):Promise<Version>{
  const row=(await tx.query(sql`SELECT v.*,e.after_state AS review_state,e.operation AS last_operation,e.actor_id AS last_actor,e.occurred_ms AS last_ms,e.reason,c.occurred_ms AS created_ms,
    (SELECT MAX(x.revision) FROM evidence_event x WHERE x.org_id=v.org_id AND x.project_id=v.project_id AND x.record_id=v.record_id) AS global_revision,
    (SELECT MAX(y.version) FROM evidence_version y WHERE y.org_id=v.org_id AND y.project_id=v.project_id AND y.record_id=v.record_id) AS latest_version
    FROM evidence_version v JOIN evidence_event e ON e.org_id=v.org_id AND e.project_id=v.project_id AND e.record_id=v.record_id AND e.version=v.version
      AND e.revision=(SELECT MAX(z.revision) FROM evidence_event z WHERE z.org_id=v.org_id AND z.project_id=v.project_id AND z.record_id=v.record_id AND z.version=v.version)
    JOIN evidence_event c ON c.org_id=v.org_id AND c.project_id=v.project_id AND c.record_id=v.record_id AND c.version=v.version AND c.revision=v.created_revision
    WHERE v.org_id=${r.orgId} AND v.project_id=${r.projectId} AND v.record_id=${r.id} AND (${version===null?1:0}=1 OR v.version=${version??0n}) ORDER BY v.version DESC LIMIT 1`))[0];
  if(!row)throw new EvidenceError(404);return asVersion(r,row);
}
async function descriptor(tx:Transaction,r:EvidenceRecord|{orgId:string;projectId:string},attachmentId:string,makerId:string):Promise<Attachment>{
  const row=(await tx.query(sql`SELECT * FROM attachment WHERE org_id=${r.orgId} AND project_id=${r.projectId} AND id=${attachmentId} AND uploader_id=${makerId}`))[0];
  if(!row)throw new EvidenceError(404);return fromRow(row);
}
function visible(g:AccessGrant,s:AuthenticatedSubject,state:Exclude<State,'NONE'>,maker:string):boolean{
  return g.roles.includes('OWNER')||g.roles.includes('PURCHASER')&&(state!=='DRAFT'||maker===s.userId)||g.roles.includes('ADMIN')&&state!=='DRAFT'&&maker!==s.userId;
}
async function makerEligible(tx:Transaction,r:EvidenceRecord,maker:string):Promise<void>{
  // Check the actual historical maker's current role/range, without authenticating or minting their identity.
  const rows=await tx.query(sql`SELECT u.id FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='PURCHASER'
    JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='evidence.write'
    JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=${r.projectId}
    WHERE u.org_id=${r.orgId} AND u.id=${maker} AND u.enabled=1`);
  if(rows.length!==1)throw new EvidenceError(422);
}
function dateState(d:Details,t:string):'UNKNOWN'|'FUTURE'|'CURRENT_PERIOD'|'EXPIRED'{
  if(!d.issuedOn||!d.validFrom||!d.endExclusive)return 'UNKNOWN';
  if(t>=d.endExclusive)return 'EXPIRED';if(t<d.validFrom||t<d.issuedOn)return 'FUTURE';return 'CURRENT_PERIOD';
}
function checkProduction(r:Scope,d:Details):void{if(r.productionDate&&d.issuedOn&&r.productionDate>d.issuedOn)throw new EvidenceError(422);}
function checkSubmission(r:Scope,d:Details,t:string):void{
  checkProduction(r,d);
  if(!d.issuedOn||!d.validFrom||!d.endDate||!d.endBoundary||!d.endExclusive||d.issuedOn>t||d.validFrom>=d.endExclusive||t>=d.endExclusive)throw new EvidenceError(422);
}
function sameAttachment(a:Attachment|null,b:Attachment|null):boolean{return JSON.stringify(a)===JSON.stringify(b);}

interface Plan {
  readonly record:EvidenceRecord;readonly version:bigint;readonly revision:bigint;readonly op:EventOp;readonly before:State;readonly after:State;
  readonly makerId:string;readonly reason:string|null;readonly details:Details|null;readonly attachment:Attachment|null;readonly hash:string;readonly replayed:boolean;readonly newRecord:boolean;
}
async function prior(tx:Transaction,s:AuthenticatedSubject,c:Command,hash:string,concealMismatch=false):Promise<Readonly<Record<string,unknown>>|null>{
  const row=(await tx.query(sql`SELECT c.project_id,c.record_id,c.version,c.revision,c.request_hash,e.operation,e.before_state,e.after_state,e.reason
    FROM evidence_command c JOIN evidence_event e ON e.org_id=c.org_id AND e.project_id=c.project_id AND e.actor_id=c.actor_id AND e.operation=c.operation AND e.record_id=c.record_id AND e.version=c.version AND e.revision=c.revision
    WHERE c.org_id=${s.orgId} AND c.actor_id=${s.userId} AND c.operation=${eventOp(c.kind)} AND c.idem_key=${c.key}`))[0];
  if(!row)return null;
  if(row.request_hash!==hash){if(concealMismatch)return null;throw new EvidenceError(409);}
  if(row.project_id!==c.projectId||(c.recordId!==null&&row.record_id!==c.recordId)||(c.targetVersion!==null&&fieldBigInt(row.version)!==c.targetVersion))throw new EvidenceError(503);
  return row;
}
function needsFile(kind:EvidenceRegisterOperation):boolean{return kind==='CREATE'||kind==='APPEND'||kind==='SUBMIT'||kind==='APPROVE';}
async function replayPlan(tx:Transaction,s:AuthenticatedSubject,c:Command,hash:string,row:Readonly<Record<string,unknown>>,businessDay:string):Promise<Plan>{
  const r=await getRecord(tx,s,c.projectId,id(row.record_id)),v=await getVersion(tx,r,fieldBigInt(row.version)),op=eventOp(c.kind);
  if(op!==row.operation)throw new EvidenceError(503);
  if(c.kind==='CREATE'||c.kind==='APPEND'||c.kind==='SUBMIT'){
    await grant(tx,s,c.projectId,'evidence.write');if(v.makerId!==s.userId)throw new EvidenceError(404);
  }else{
    await grant(tx,s,c.projectId,'evidence.review',v.makerId);
    if(c.kind==='APPROVE')await makerEligible(tx,r,v.makerId);
  }
  if(needsFile(c.kind))await activeScope(tx,s.orgId,c.projectId,r,businessDay);
  const a=needsFile(c.kind)?await descriptor(tx,r,v.attachmentId,v.makerId):null;
  return {record:r,version:v.version,revision:fieldBigInt(row.revision),op,before:enumValue(row.before_state,['NONE','DRAFT','SUBMITTED','APPROVED','REJECTED','REVOKED'] as const),
    after:enumValue(row.after_state,['DRAFT','SUBMITTED','APPROVED','REJECTED','REVOKED'] as const),makerId:v.makerId,reason:nullable(row.reason),details:null,attachment:a,hash,replayed:true,newRecord:false};
}
async function plan(tx:Transaction,s:AuthenticatedSubject,c:Command,newId:string):Promise<Plan>{
  // The fixed 00900 record action also fails closed on a genuine historical 00800 fixture.
  await grant(tx,s,c.projectId,'evidence.record.read');
  const hash=reqHash(s,c),op=eventOp(c.kind),businessDay=today();
  if(c.kind==='CREATE'){
    await grant(tx,s,c.projectId,'evidence.write');
    const r:EvidenceRecord={...c.scope!,id:newId,orgId:s.orgId,projectId:c.projectId};
    await activeScope(tx,s.orgId,c.projectId,r,businessDay);
    const occupied=await fixedIdentity(tx,s.orgId,c.projectId,r);
    if(occupied){
      const latest=await getVersion(tx,occupied,null);
      // The CREATE identity and APPEND object paths share the same private-draft write boundary.
      // Only a receipt already issued to this actor for exactly this historical CREATE can replay.
      if(latest.reviewState==='DRAFT'&&latest.makerId!==s.userId){
        const exact=await prior(tx,s,c,hash,true);
        if(!exact||exact.record_id!==occupied.id)throw new EvidenceError(404);
        return replayPlan(tx,s,c,hash,exact,businessDay);
      }
    }
    const existing=await prior(tx,s,c,hash);if(existing)return replayPlan(tx,s,c,hash,existing,businessDay);
    await batchConflict(tx,s.orgId,c.projectId,r);
    if(occupied)throw new EvidenceError(409);
    checkProduction(r,c.details!);
    const a=await descriptor(tx,r,c.details!.attachmentId,s.userId);
    return {record:r,version:1n,revision:1n,op,before:'NONE',after:'DRAFT',makerId:s.userId,reason:null,details:c.details,attachment:a,hash,replayed:false,newRecord:true};
  }
  // Always check real project permission first; object lookups cannot leak other projects.
  if(c.kind==='APPEND'||c.kind==='SUBMIT')await grant(tx,s,c.projectId,'evidence.write');else await actualProject(tx,s,c.projectId);
  const r=await getRecord(tx,s,c.projectId,c.recordId!);
  if(c.kind==='APPEND'){
    await activeScope(tx,s.orgId,c.projectId,r,businessDay);
    const latest=await getVersion(tx,r,null);
    // No idempotency-key conflict oracle for another purchaser's hidden latest draft.
    // Only an exact historical receipt issued to this same actor remains replayable.
    if(latest.reviewState==='DRAFT'&&latest.makerId!==s.userId){
      const exact=await prior(tx,s,c,hash,true);
      if(!exact)throw new EvidenceError(404);
      return replayPlan(tx,s,c,hash,exact,businessDay);
    }
    const existing=await prior(tx,s,c,hash);if(existing)return replayPlan(tx,s,c,hash,existing,businessDay);
    if(latest.reviewState==='SUBMITTED'||latest.revision!==c.expectedRevision||latest.latest!==c.expectedLatestVersion)throw new EvidenceError(409);
    await batchConflict(tx,s.orgId,c.projectId,r);checkProduction(r,c.details!);
    const a=await descriptor(tx,r,c.details!.attachmentId,s.userId);
    return {record:r,version:next(latest.latest),revision:next(latest.revision),op,before:'NONE',after:'DRAFT',makerId:s.userId,reason:null,details:c.details,attachment:a,hash,replayed:false,newRecord:false};
  }
  const v=await getVersion(tx,r,c.targetVersion!);
  if(c.kind==='SUBMIT'){
    if(v.makerId!==s.userId)throw new EvidenceError(404);
  }else{
    if(v.reviewState==='DRAFT')throw new EvidenceError(404);
    await grant(tx,s,c.projectId,'evidence.review',v.makerId);
    if(c.kind==='APPROVE')await makerEligible(tx,r,v.makerId);
  }
  if(needsFile(c.kind))await activeScope(tx,s.orgId,c.projectId,r,businessDay);
  const existing=await prior(tx,s,c,hash);if(existing)return replayPlan(tx,s,c,hash,existing,businessDay);
  if(v.revision!==c.expectedRevision)throw new EvidenceError(409);
  if(c.kind!=='REVOKE'&&v.version!==v.latest)throw new EvidenceError(409);
  const before:State=c.kind==='SUBMIT'?'DRAFT':c.kind==='REVOKE'?'APPROVED':'SUBMITTED';
  if(v.reviewState!==before)throw new EvidenceError(409);
  if(c.kind==='SUBMIT'||c.kind==='APPROVE'){await batchConflict(tx,s.orgId,c.projectId,r);checkSubmission(r,v,businessDay);}
  const a=needsFile(c.kind)?await descriptor(tx,r,v.attachmentId,v.makerId):null;
  const after:State=c.kind==='SUBMIT'?'SUBMITTED':c.kind==='APPROVE'?'APPROVED':c.kind==='REJECT'?'REJECTED':'REVOKED';
  return {record:r,version:v.version,revision:next(v.revision),op,before,after,makerId:v.makerId,reason:c.reason,details:null,attachment:a,hash,replayed:false,newRecord:false};
}
function receipt(p:Plan){return {recordId:p.record.id,version:p.version.toString(),revision:p.revision.toString(),operation:p.op,replayed:p.replayed};}
async function commit(tx:Transaction,s:AuthenticatedSubject,c:Command,p:Plan,requestId:string){
  if(p.replayed)return receipt(p);
  const r=p.record,d=p.details;
  if(p.newRecord)await tx.execute(sql`INSERT INTO evidence_record(id,org_id,project_id,source_supplier_id,scope_kind,type,manufacturer_id,sku_id,batch_no,production_date,initial_version)
    VALUES(${r.id},${s.orgId},${r.projectId},${r.supplierId},${r.scopeKind},${r.type},${r.manufacturerId},${r.skuId},${r.batchNo},${r.productionDate},1)`);
  if(d)await tx.execute(sql`INSERT INTO evidence_version(org_id,project_id,record_id,version,maker_id,attachment_id,created_revision,document_no,issuer,issued_on,valid_from,end_date,end_boundary,end_exclusive,applicable_scope)
    VALUES(${s.orgId},${r.projectId},${r.id},${p.version},${s.userId},${d.attachmentId},${p.revision},${d.documentNo},${d.issuer},${d.issuedOn},${d.validFrom},${d.endDate},${d.endBoundary},${d.endExclusive},${d.applicableScope})`);
  await tx.execute(sql`INSERT INTO evidence_event(org_id,project_id,record_id,version,revision,actor_id,request_id,operation,before_state,after_state,reason,occurred_ms)
    VALUES(${s.orgId},${r.projectId},${r.id},${p.version},${p.revision},${s.userId},${requestId},${p.op},${p.before},${p.after},${p.reason},${BigInt(Date.now())})`);
  await tx.execute(sql`INSERT INTO evidence_command(org_id,project_id,actor_id,operation,idem_key,request_hash,record_id,version,revision)
    VALUES(${s.orgId},${r.projectId},${s.userId},${p.op},${c.key},${p.hash},${r.id},${p.version},${p.revision})`);
  return receipt(p);
}

function dto(tx:Transaction,g:AccessGrant,v:Version,a:Attachment,businessDay:string){
  const r=v.record,decision=v.reviewState==='APPROVED'||v.reviewState==='REJECTED'||v.reviewState==='REVOKED';
  return projectAuthorizedRecord(tx,g,{profile:'EVIDENCE_RECORD',orgId:r.orgId,projectId:r.projectId,id:r.id,scopeKind:r.scopeKind,type:r.type,supplierId:r.supplierId,manufacturerId:r.manufacturerId,skuId:r.skuId,batchNo:r.batchNo,productionDate:r.productionDate,
    version:v.version.toString(),revision:v.revision.toString(),isLatestVersion:v.version===v.latest,reviewState:v.reviewState,dateState:dateState(v,businessDay),
    documentNo:v.documentNo,issuer:v.issuer,issuedOn:v.issuedOn,validFrom:v.validFrom,endDate:v.endDate,endBoundary:v.endBoundary,endExclusive:v.endExclusive,applicableScope:v.applicableScope,
    attachmentId:a.id,attachmentMime:a.mime,attachmentByteLength:String(a.byteLength),attachmentSha256:a.sha256,makerId:v.makerId,createdAt:new Date(Number(v.createdMs)).toISOString(),
    decidedBy:decision?v.lastActor:null,decidedAt:decision?new Date(Number(v.lastMs)).toISOString():null,decisionReason:decision?v.reason:null,physicalIntegrityNotRechecked:true,notFoodSafetyApproval:true});
}
interface ListSpec {readonly latest:boolean;readonly recordId:string;readonly type:string;readonly afterId:string;readonly afterVersion:bigint;readonly exactVersion:bigint|null;readonly limit:number}
async function readPage(tx:Transaction,s:AuthenticatedSubject,projectId:string,spec:ListSpec){
  const g=await grant(tx,s,projectId,'evidence.record.read'),owner=g.roles.includes('OWNER')?1:0,purchaser=g.roles.includes('PURCHASER')?1:0,admin=g.roles.includes('ADMIN')?1:0;
  // Same SQL visibility predicate for count and page; latest means actual latest, never a hidden draft fallback.
  const rows=await tx.query(sql`WITH visible AS (
    SELECT r.*,v.version,v.maker_id,v.attachment_id,v.created_revision,v.document_no,v.issuer,v.issued_on,v.valid_from,v.end_date,v.end_boundary,v.end_exclusive,v.applicable_scope,
      e.after_state AS review_state,e.operation AS last_operation,e.actor_id AS last_actor,e.occurred_ms AS last_ms,e.reason,c.occurred_ms AS created_ms,
      (SELECT MAX(x.revision) FROM evidence_event x WHERE x.org_id=v.org_id AND x.project_id=v.project_id AND x.record_id=v.record_id) AS global_revision,
      (SELECT MAX(y.version) FROM evidence_version y WHERE y.org_id=v.org_id AND y.project_id=v.project_id AND y.record_id=v.record_id) AS latest_version
    FROM evidence_record r JOIN evidence_version v ON v.org_id=r.org_id AND v.project_id=r.project_id AND v.record_id=r.id
    JOIN evidence_event e ON e.org_id=v.org_id AND e.project_id=v.project_id AND e.record_id=v.record_id AND e.version=v.version
      AND e.revision=(SELECT MAX(z.revision) FROM evidence_event z WHERE z.org_id=v.org_id AND z.project_id=v.project_id AND z.record_id=v.record_id AND z.version=v.version)
    JOIN evidence_event c ON c.org_id=v.org_id AND c.project_id=v.project_id AND c.record_id=v.record_id AND c.version=v.version AND c.revision=v.created_revision
    WHERE r.org_id=${s.orgId} AND r.project_id=${projectId} AND (${spec.recordId}='' OR r.id=${spec.recordId}) AND (${spec.type}='' OR r.type=${spec.type})
      AND (${spec.latest?0:1}=1 OR v.version=(SELECT MAX(w.version) FROM evidence_version w WHERE w.org_id=v.org_id AND w.project_id=v.project_id AND w.record_id=v.record_id))
      AND (${spec.exactVersion===null?1:0}=1 OR v.version=${spec.exactVersion??0n})
      AND (${owner}=1 OR (${purchaser}=1 AND (e.after_state<>'DRAFT' OR v.maker_id=${s.userId})) OR (${admin}=1 AND e.after_state<>'DRAFT' AND v.maker_id<>${s.userId}))
  ), totals AS (SELECT COUNT(*) AS total FROM visible), page AS (
    SELECT * FROM visible WHERE (${spec.latest?1:0}=0 OR id>${spec.afterId}) AND (${spec.latest?1:0}=1 OR version>${spec.afterVersion})
    ORDER BY id,version LIMIT ${spec.limit}
  ) SELECT page.*,totals.total FROM totals LEFT JOIN page ON 1=1 ORDER BY page.id,page.version`);
  const total=fieldBigInt(rows[0]?.total),items=[],businessDay=today();
  for(const row of rows){
    if(row.id===null)continue;
    const r=asRecord(row),v=asVersion(r,row);
    if(!visible(g,s,v.reviewState,v.makerId))throw new EvidenceError(503);
    items.push(dto(tx,g,v,await descriptor(tx,r,v.attachmentId,v.makerId),businessDay));
  }
  return {items,total:total.toString(),businessDay};
}
function checkLimit(limit:number):number{if(!Number.isSafeInteger(limit)||limit<1||limit>200)throw new EvidenceError(400);return limit;}
async function downloadReference(tx:Transaction,s:AuthenticatedSubject,projectId:string,recordId:string,version:bigint){
  const g=await grant(tx,s,projectId,'evidence.record.read'),r=await getRecord(tx,s,projectId,recordId),v=await getVersion(tx,r,version);
  if(!visible(g,s,v.reviewState,v.makerId))throw new EvidenceError(404);
  if(!g.roles.includes('OWNER')&&!(g.roles.includes('PURCHASER')&&v.makerId===s.userId)){
    if(!g.roles.includes('ADMIN')||v.reviewState==='DRAFT'||v.makerId===s.userId)throw new EvidenceError(404);
    await grant(tx,s,projectId,'evidence.review',v.makerId);
  }
  const attachment=await descriptor(tx,r,v.attachmentId,v.makerId);
  return {v,attachment};
}
export class EvidenceRegister {
  readonly #sessions:AuthSessions;readonly #store:EvidenceFixtureStore;
  constructor(sessions:AuthSessions,store:EvidenceFixtureStore){
    if(!sessions.matchesEvidenceFixture(store))throw new Error('Evidence registration requires its real isolated fixture binding');
    this.#sessions=sessions;this.#store=store;
  }
  async mutate(ctx:EvidenceSession,kind:EvidenceRegisterOperation,projectId:string,recordId:unknown,version:unknown,body:unknown,key:unknown,requestId:string){
    id(requestId);const c=normalize(kind,projectId,recordId,version,body,key),newId=randomUUID();
    const write=<T>(work:(tx:Transaction,s:AuthenticatedSubject)=>Promise<T>)=>this.#sessions.withWriteSession(ctx.channel,ctx.token,ctx.csrfToken,work);
    const prepare=()=>write((tx,s)=>plan(tx,s,c,newId));
    const withFile=async(p:Plan)=>{
      if(!p.attachment)throw new EvidenceError(503);
      // Verified actual bytes outside the write transaction, never use user-supplied storage metadata.
      await this.#store.readVerified(p.attachment);
      return write(async(tx,s)=>{
        const live=await plan(tx,s,c,newId);
        if(!sameAttachment(p.attachment,live.attachment))throw new EvidenceError(503);
        return commit(tx,s,c,live,requestId);
      });
    };
    try{
      if(needsFile(kind))return await withFile(await prepare());
      return await write(async(tx,s)=>commit(tx,s,c,await plan(tx,s,c,newId),requestId));
    }catch(error){
      if(!isUniqueViolation(error))throw error;
      // Only a genuine same-key committed receipt can turn a uniqueness collision into a replay.
      const retry=await prepare();
      if(!retry.replayed)throw error;
      return needsFile(kind)?withFile(retry):receipt(retry);
    }
  }
  async list(ctx:EvidenceSession,projectId:string,limit:number,after:string,type?:string){
    id(projectId);checkLimit(limit);if(after)id(after);if(type!==undefined)enumValue(type,EVIDENCE_TYPES);
    return this.#sessions.withReadSession(ctx.channel,ctx.token,(tx,s)=>readPage(tx,s,projectId,{latest:true,recordId:'',type:type??'',afterId:after,afterVersion:0n,exactVersion:null,limit}));
  }
  async latest(ctx:EvidenceSession,projectId:string,recordId:string){
    id(projectId);id(recordId);
    return this.#sessions.withReadSession(ctx.channel,ctx.token,async(tx,s)=>{
      const data=await readPage(tx,s,projectId,{latest:true,recordId,type:'',afterId:'',afterVersion:0n,exactVersion:null,limit:1});
      if(!data.items[0])throw new EvidenceError(404);return data.items[0];
    });
  }
  async versions(ctx:EvidenceSession,projectId:string,recordId:string,limit:number,after:string){
    id(projectId);id(recordId);checkLimit(limit);const afterVersion=numberString(after,true);
    return this.#sessions.withReadSession(ctx.channel,ctx.token,async(tx,s)=>{
      const data=await readPage(tx,s,projectId,{latest:false,recordId,type:'',afterId:'',afterVersion,exactVersion:null,limit});
      if(data.total==='0')throw new EvidenceError(404);return {items:data.items,total:data.total};
    });
  }
  async version(ctx:EvidenceSession,projectId:string,recordId:string,rawVersion:string){
    id(projectId);id(recordId);const version=numberString(rawVersion);
    return this.#sessions.withReadSession(ctx.channel,ctx.token,async(tx,s)=>{
      const data=await readPage(tx,s,projectId,{latest:false,recordId,type:'',afterId:'',afterVersion:0n,exactVersion:version,limit:1});
      if(!data.items[0])throw new EvidenceError(404);return data.items[0];
    });
  }
  async download(ctx:EvidenceSession,projectId:string,recordId:string,rawVersion:string,requestId:string):Promise<{id:string;bytes:Buffer}>{
    id(projectId);id(recordId);id(requestId);const version=numberString(rawVersion);
    const first=await this.#sessions.withReadSession(ctx.channel,ctx.token,(tx,s)=>downloadReference(tx,s,projectId,recordId,version));
    const bytes=await this.#store.readVerified(first.attachment);
    await this.#sessions.withReadSession(ctx.channel,ctx.token,async(tx,s)=>{
      const live=await downloadReference(tx,s,projectId,recordId,version);
      if(!sameAttachment(first.attachment,live.attachment)||live.v.version!==first.v.version||live.v.revision!==first.v.revision||live.v.reviewState!==first.v.reviewState)throw new EvidenceError(409);
      await tx.execute(sql`INSERT INTO evidence_download_audit(id,org_id,project_id,record_id,version,attachment_id,actor_id,request_id,result,occurred_ms)
        VALUES(${randomUUID()},${s.orgId},${projectId},${recordId},${version},${live.attachment.id},${s.userId},${requestId},'VERIFIED',${BigInt(Date.now())})`);
    });
    return {id:recordId,bytes};
  }
}
