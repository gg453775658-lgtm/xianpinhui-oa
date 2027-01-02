import {createHash,randomUUID} from 'node:crypto';
import {formatInt64,parseNonNegativeInt64} from '@xph/contracts';
import {FEATURE_RUNTIME_CATALOG,FEATURE_CONFIGURATION_ROLE_ORDER,normalizeFeatureRoles,normalizeFeatureConfiguration,exactFeatureObject,type FeaturePlanningEntry,type FeaturePlanningKey,type FeatureConfigurationRole} from '@xph/domain';
import {fieldBigInt,isUniqueViolation,type Transaction} from '../connection.js';
import {authorize,projectAuthorizedRecord,type AccessGrant,type AuthenticatedSubject} from '../authorization.js';
import {ROLE_CODES} from '../role-catalog.js';
import {sql} from '../sql.js';
import {AuthSessions,type SessionChannel} from '../session.js';

const MIGRATION='20261230001100_core_feature_configuration';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const IDEM=/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;
const MAX=9223372036854775807n;
export const FEATURE_REJECT_REASONS=Object.freeze(['STALE_VERSION','POLICY_NOT_ACCEPTABLE','REQUEST_NOT_NEEDED'] as const);
export type FeatureOperation='REQUESTED'|'APPROVED'|'REJECTED';
export interface FeatureSession{readonly channel:SessionChannel;readonly token:unknown;readonly csrfToken:unknown}
export class FeatureConfigError extends Error{constructor(readonly statusCode:400|404|409|422){super('Feature configuration rejected');}}
function fail(status:400|404|409|422):never{throw new FeatureConfigError(status);}
function uuid(x:unknown):string{if(typeof x!=='string'||x.length!==36||!UUID.test(x))fail(400);return x;}
function text(x:unknown):string{if(typeof x!=='string')throw new Error('Invalid stored feature configuration');return x;}
function n(x:unknown):bigint{return fieldBigInt(x);}
function version(x:unknown):bigint{
  try{return parseNonNegativeInt64(x);}catch(error){if(!(error instanceof TypeError||error instanceof RangeError))throw error;return fail(422);}
}
function item(key:unknown):FeaturePlanningEntry{const v=FEATURE_RUNTIME_CATALOG.find(x=>x.key===key);if(!v)fail(404);return v;}
function configurable(key:unknown):FeaturePlanningEntry{const v=item(key);if(v.status!=='NOT_IMPLEMENTED')fail(422);return v;}
function reason(x:unknown):string{if(typeof x!=='string'||!(FEATURE_REJECT_REASONS as readonly string[]).includes(x))fail(422);return x;}
function utc(x:unknown):string{return new Date(Number(n(x))).toISOString();}
type Row=Readonly<Record<string,unknown>>;
type ConfigState='ENABLED'|'DISABLED';
function configState(v:unknown):ConfigState{if(v!=='ENABLED'&&v!=='DISABLED')throw new Error('Invalid persisted feature state');return v;}
type Config={readonly state:ConfigState;readonly version:bigint;readonly allowedRoles:readonly FeatureConfigurationRole[]};
type RequestRecord={readonly state:ConfigState;readonly id:string;readonly key:FeaturePlanningKey;readonly makerId:string;readonly expected:bigint;readonly requestedAt:string;readonly roles:readonly FeatureConfigurationRole[];readonly decision:null|Readonly<{id:string;operation:'APPROVED'|'REJECTED';reviewerId:string;decidedAt:string;reason:string|null;resultVersion:bigint|null}>};
type Command={readonly state?:ConfigState;readonly key:FeaturePlanningKey;readonly op:FeatureOperation;readonly expected:bigint;readonly allowedRoles:readonly FeatureConfigurationRole[]|null;readonly target:string|null;readonly reason:string|null;readonly idem:string};

async function registry(tx:Transaction){
  if(!(await tx.query(sql`SELECT migration_name FROM _prisma_migrations WHERE migration_name=${MIGRATION} AND finished_at IS NOT NULL AND rolled_back_at IS NULL`)).length)fail(404);
  const rows=await tx.query(sql`SELECT key,zone,status,prerequisites_json FROM feature_catalog ORDER BY key`);
  const upgraded=(await tx.query(sql`SELECT 1 AS ready FROM _prisma_migrations WHERE migration_name='20261230002800_intake_source_and_confirmed_drafts' AND finished_at IS NOT NULL AND rolled_back_at IS NULL`)).length===1;
  const entries=FEATURE_RUNTIME_CATALOG.filter(e=>upgraded||e.key!=='smart.imageIntake'&&e.key!=='delivery.fileImport');
  if(rows.length!==entries.length||ROLE_CODES.join(',')!==FEATURE_CONFIGURATION_ROLE_ORDER.join(','))throw new Error('Feature registry schema mismatch');
  for(const row of rows){
    const entry=entries.find(x=>x.key===row.key);
    if(!entry||entry.zone!==row.zone||entry.status!==row.status||row.prerequisites_json!==(entry.prerequisites===null?null:JSON.stringify(entry.prerequisites)))throw new Error('Feature registry data mismatch');
  }
  return entries;
}
async function grant(tx:Transaction,s:AuthenticatedSubject,action:'feature.config.read'|'feature.config.request'|'feature.config.review',makerId?:string):Promise<AccessGrant>{
  const g=await authorize(tx,s,{action,orgId:s.orgId,...(makerId===undefined?{}:{makerId})});
  if(!g)fail(404);return g;
}
async function roles(tx:Transaction,org:string,key:FeaturePlanningKey,requestId:string):Promise<readonly FeatureConfigurationRole[]>{
  const rows=await tx.query(sql`SELECT role_code FROM feature_flag_request_role WHERE org_id=${org} AND feature_key=${key} AND request_id=${requestId}`);
  const list=normalizeFeatureRoles(rows.map(x=>x.role_code));if(list===null)throw new Error('Invalid sealed roles');return list;
}
async function implemented(tx:Transaction,key:unknown):Promise<boolean>{
  const stamp=(key==='delivery.pick'||key==='delivery.dispatch')?'20261230002900_delivery_picking_internal_trips':(key==='smart.imageIntake'||key==='delivery.fileImport')?'20261230002800_intake_source_and_confirmed_drafts':key==='smart.aiIntake'?'20261230002500_smart_text_intake':key==='delivery.orders'||key==='delivery.prices'?'20261230002400_delivery_price_and_order_draft':null;
  return stamp!==null&&(await tx.query(sql`SELECT 1 AS installed FROM _prisma_migrations WHERE migration_name=${stamp} AND finished_at IS NOT NULL AND rolled_back_at IS NULL`)).length===1;
}
async function current(tx:Transaction,s:AuthenticatedSubject,key:FeaturePlanningKey):Promise<Config>{
  const rows=await tx.query(sql`SELECT h.version,v.state,v.request_id,r.role_count FROM feature_flag h
    JOIN feature_flag_revision v ON v.org_id=h.org_id AND v.feature_key=h.feature_key AND v.version=h.version
    JOIN feature_flag_request r ON r.org_id=v.org_id AND r.feature_key=v.feature_key AND r.id=v.request_id
    WHERE h.org_id=${s.orgId} AND h.feature_key=${key}`);
  if(!rows.length)return {state:'DISABLED',version:0n,allowedRoles:Object.freeze([])};
  const r=rows[0];if(rows.length!==1||!r)throw new Error('Invalid feature head');
  const allowedRoles=await roles(tx,s.orgId,key,text(r.request_id));
  if(BigInt(allowedRoles.length)!==n(r.role_count))throw new Error('Invalid sealed role count');
  return {state:configState(r.state),version:n(r.version),allowedRoles};
}
async function record(tx:Transaction,s:AuthenticatedSubject,key:FeaturePlanningKey,id:string):Promise<RequestRecord>{
  const r=(await tx.query(sql`SELECT r.id,r.state,r.maker_id,r.expected_version,r.created_ms,r.role_count,
    d.id AS decision_id,d.operation,d.reviewer_id,d.occurred_ms,d.reason,d.result_version
    FROM feature_flag_request r LEFT JOIN feature_flag_decision d
    ON d.org_id=r.org_id AND d.feature_key=r.feature_key AND d.request_id=r.id
    WHERE r.org_id=${s.orgId} AND r.feature_key=${key} AND r.id=${id}`))[0];
  if(!r)fail(404);
  const list=await roles(tx,s.orgId,key,id);if(BigInt(list.length)!==n(r.role_count))throw new Error('Invalid feature request roles');
  let decision:RequestRecord['decision']=null;
  if(r.decision_id!==null){
    if(r.operation!=='APPROVED'&&r.operation!=='REJECTED')throw new Error('Invalid feature decision');
    decision={id:text(r.decision_id),operation:r.operation,reviewerId:text(r.reviewer_id),decidedAt:utc(r.occurred_ms),
      reason:r.reason===null?null:text(r.reason),resultVersion:r.result_version===null?null:n(r.result_version)};
  }
  return {state:configState(r.state),id,key,makerId:text(r.maker_id),expected:n(r.expected_version),requestedAt:utc(r.created_ms),roles:list,decision};
}
function catalogueDto(entry:FeaturePlanningEntry){
  return {key:entry.key,zone:entry.zone,registryStatus:entry.status,state:entry.status==='NOT_IMPLEMENTED'?'DISABLED':null,
    coreNotControlled:entry.status==='CORE_UNCONFIGURABLE',newEntryCandidate:false,actualAccess:'NOT_EVALUATED',
    completion:'NOT_EVALUATED_NO_AUTHORIZED_OBJECT',impact:'NOT_EVALUATED_NO_AUTHORIZED_OBJECT',prerequisites:entry.prerequisites};
}
async function ownerDto(tx:Transaction,s:AuthenticatedSubject,g:AccessGrant,entry:FeaturePlanningEntry){
  const c=await current(tx,s,entry.key);
  const available=await implemented(tx,entry.key),base=catalogueDto(entry),fields=projectAuthorizedRecord(tx,g,{profile:'FEATURE_CONFIG',orgId:s.orgId,...base,
    state:available?c.state:base.state,registryStatus:available?(entry.key==='smart.aiIntake'?'TEXT_ONLY':'IMPLEMENTED'):entry.status,configVersion:formatInt64(c.version),explicitConfiguration:c.version>0n,configurable:entry.status==='NOT_IMPLEMENTED',canEnable:available});
  return {...fields,coreNotControlled:base.coreNotControlled,prerequisites:entry.prerequisites,allowedRoles:c.allowedRoles};
}
function requestDto(tx:Transaction,s:AuthenticatedSubject,g:AccessGrant,r:RequestRecord){
  const d=r.decision;
  return {...projectAuthorizedRecord(tx,g,{profile:'FEATURE_CONFIG',orgId:s.orgId,key:r.key,id:r.id,expectedVersion:formatInt64(r.expected),state:r.state,
    makerId:r.makerId,requestedAt:r.requestedAt,decisionId:d?.id??null,decision:d?.operation??null,reviewerId:d?.reviewerId??null,
    decidedAt:d?.decidedAt??null,reason:d?.reason??null,resultVersion:d?.resultVersion?.toString()??null}),
    status:d?.operation??'PENDING_REVIEW',allowedRoles:r.roles};
}
function normalize(op:FeatureOperation,key:unknown,target:unknown,body:unknown,idem:unknown,available:boolean):Command{
  if(typeof idem!=='string'||idem.length>128||idem.trim()!==idem||!IDEM.test(idem))fail(400);
  const entry=configurable(key);
  if(op==='REQUESTED'){
    const result=normalizeFeatureConfiguration(entry.key,body,available);
    if(!result.ok)fail(result.reason==='UNKNOWN_KEY'?404:result.reason==='INVALID_INPUT'?400:422);
    return {state:result.proposal.state,key:entry.key,op,expected:version(result.proposal.expectedVersion),allowedRoles:result.proposal.allowedRoles,target:null,reason:null,idem};
  }
  if(op!=='APPROVED'&&op!=='REJECTED')fail(400);
  if(!exactFeatureObject(body,op==='REJECTED'?['expectedVersion','reason']:['expectedVersion']))fail(400);
  return {key:entry.key,op,expected:version(body.expectedVersion),allowedRoles:null,target:uuid(target),reason:op==='REJECTED'?reason(body.reason):null,idem};
}
function hash(s:AuthenticatedSubject,c:Command):string{
  // Role ordering canonical, actual actor and scope server-derived; same key cannot be reused on another feature/path.
  return createHash('sha256').update(JSON.stringify([s.orgId,s.userId,c.key,c.op,c.target,c.expected.toString(),c.allowedRoles,c.reason,...(c.state==='ENABLED'?['ENABLED']:[])])).digest('hex');
}
function receipt(row:Row,replayed:boolean){
  const operation=row.operation;if(operation!=='REQUESTED'&&operation!=='APPROVED'&&operation!=='REJECTED')throw new Error('Invalid feature event');
  return {id:text(row.request_id),key:text(row.feature_key),event:operation,status:operation==='REQUESTED'?'PENDING_REVIEW':operation,
    expectedVersion:formatInt64(n(row.expected_version)),resultVersion:row.result_version===null?null:formatInt64(n(row.result_version)),
    auditEventId:text(row.id),replayed};
}
async function prior(tx:Transaction,s:AuthenticatedSubject,c:Command,digest:string){
  const row=(await tx.query(sql`SELECT e.*,c.request_hash FROM feature_config_command c JOIN feature_config_event e ON e.id=c.event_id
    AND e.org_id=c.org_id AND e.feature_key=c.feature_key AND e.request_id=c.request_id AND e.actor_id=c.actor_id AND e.operation=c.operation
    WHERE c.org_id=${s.orgId} AND c.actor_id=${s.userId} AND c.operation=${c.op} AND c.idem_key=${c.idem}`))[0];
  if(!row)return null;
  const historical=await record(tx,s,item(row.feature_key).key,text(row.request_id));
  if(c.op==='REQUESTED'){
    await grant(tx,s,'feature.config.request');if(historical.makerId!==s.userId)fail(404);
  }else{
    await grant(tx,s,'feature.config.review',historical.makerId);
    if(historical.decision?.reviewerId!==s.userId||historical.decision.operation!==c.op)throw new Error('Invalid historical reviewer');
  }
  if(row.request_hash!==digest)fail(409);
  if(row.feature_key!==c.key||(c.target!==null&&row.request_id!==c.target))throw new Error('Invalid replay path');
  return receipt(row,true);
}
async function makerStillEligible(tx:Transaction,s:AuthenticatedSubject,makerId:string):Promise<void>{
  const r=await tx.query(sql`SELECT u.id FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='OWNER'
    JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='feature.config.request'
    WHERE u.org_id=${s.orgId} AND u.id=${makerId} AND u.enabled=1`);
  if(r.length!==1)fail(422);
}
async function writeEvent(tx:Transaction,s:AuthenticatedSubject,c:Command,id:string,decisionId:string|null,result:bigint|null,ms:bigint,eventId:string,digest:string){
  await tx.execute(sql`INSERT INTO feature_config_event(id,org_id,feature_key,request_id,actor_id,operation,expected_version,result_version,decision_id,occurred_ms)
    VALUES(${eventId},${s.orgId},${c.key},${id},${s.userId},${c.op},${c.expected},${result},${decisionId},${ms})`);
  await tx.execute(sql`INSERT INTO feature_config_command(org_id,feature_key,request_id,actor_id,operation,idem_key,request_hash,event_id)
    VALUES(${s.orgId},${c.key},${id},${s.userId},${c.op},${c.idem},${digest},${eventId})`);
  return receipt({id:eventId,request_id:id,feature_key:c.key,operation:c.op,expected_version:c.expected,result_version:result},false);
}
async function command(tx:Transaction,s:AuthenticatedSubject,c:Command,eventId:string,replayError?:unknown){
  let request:RequestRecord|null=null;
  if(c.op==='REQUESTED')await grant(tx,s,'feature.config.request');
  else{request=await record(tx,s,c.key,c.target!);await grant(tx,s,'feature.config.review',request.makerId);}
  const digest=hash(s,c),replay=await prior(tx,s,c,digest);if(replay)return replay;
  const cfg=await current(tx,s,c.key),ms=BigInt(Date.now());
  if(c.op==='REQUESTED'){
    if(c.expected!==cfg.version)fail(409);
    if(c.expected>=MAX)fail(422);
    const list=c.allowedRoles!;
    if(cfg.version>0n&&cfg.state===c.state&&list.join(',')===cfg.allowedRoles.join(','))fail(422);
    if(replayError!==undefined)throw replayError;
    const id=randomUUID();
    // Roles are written before the sealed request; deferred FK prohibits an orphan.
    for(const role of list)await tx.execute(sql`INSERT INTO feature_flag_request_role(org_id,feature_key,request_id,role_code) VALUES(${s.orgId},${c.key},${id},${role})`);
    await tx.execute(sql`INSERT INTO feature_flag_request(id,org_id,feature_key,expected_version,state,maker_id,created_ms,role_count,request_operation,event_id)
      VALUES(${id},${s.orgId},${c.key},${c.expected},${c.state??'DISABLED'},${s.userId},${ms},${list.length},'REQUESTED',${eventId})`);
    return writeEvent(tx,s,c,id,null,null,ms,eventId,digest);
  }
  const r=request!;
  if(r.decision||r.expected!==c.expected)fail(409);
  let result:bigint|null=null;
  if(c.op==='APPROVED'){
    if(cfg.version!==c.expected)fail(409);
    if(r.state==='ENABLED'){
      if(!(await implemented(tx,r.key)))fail(422);
      for(const dep of item(r.key).prerequisites?.featureKeys??[])if((await current(tx,s,dep)).state!=='ENABLED')fail(422);
    }
    await makerStillEligible(tx,s,r.makerId);
    if(c.expected>=MAX)fail(422);
    result=c.expected+1n;
  }
  // Rejection may close stale or no-longer-authorized maker requests; no revision is written.
  if(replayError!==undefined)throw replayError;
  const decisionId=randomUUID();
  await tx.execute(sql`INSERT INTO feature_flag_decision(id,org_id,feature_key,request_id,expected_version,maker_id,reviewer_id,operation,result_version,reason,occurred_ms,event_id)
    VALUES(${decisionId},${s.orgId},${c.key},${r.id},${c.expected},${r.makerId},${s.userId},${c.op},${result},${c.reason},${ms},${eventId})`);
  if(result!==null){
    await tx.execute(sql`INSERT INTO feature_flag_revision(org_id,feature_key,version,request_id,decision_id,state)
      VALUES(${s.orgId},${c.key},${result},${r.id},${decisionId},${r.state})`);
    const updated=await current(tx,s,c.key);
    if(updated.version!==result||updated.state!==r.state||updated.allowedRoles.join(',')!==r.roles.join(','))throw new Error('Feature revision/head not sealed');
  }
  return writeEvent(tx,s,c,r.id,decisionId,result,ms,eventId,digest);
}
export class FeatureConfiguration{
  readonly #sessions:AuthSessions;
  constructor(sessions:AuthSessions){if(!(sessions instanceof AuthSessions))throw new Error('Isolated feature session required');this.#sessions=sessions;}
  async me(a:FeatureSession){return this.#sessions.withReadSession(a.channel,a.token,async tx=>{const entries=await registry(tx);return {items:entries.map(catalogueDto)};});}
  async list(a:FeatureSession,key?:unknown){return this.#sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
    const entries=await registry(tx);const g=await grant(tx,s,'feature.config.read');
    if(key!==undefined){const e=item(key);if(!entries.includes(e))fail(404);return ownerDto(tx,s,g,e);}
    const items=[];for(const entry of entries)items.push(await ownerDto(tx,s,g,entry));return {items,total:String(items.length)};
  });}
  async requests(a:FeatureSession,key:unknown,limit:number,after:string,requestId?:unknown){
    if(!Number.isInteger(limit)||limit<1||limit>200)fail(400);if(after)uuid(after);
    return this.#sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
      const entries=await registry(tx);const g=await grant(tx,s,'feature.config.read'),entry=item(key);if(!entries.includes(entry))fail(404);
      if(requestId!==undefined)return requestDto(tx,s,g,await record(tx,s,entry.key,uuid(requestId)));
      const total=n((await tx.query(sql`SELECT COUNT(*) AS n FROM feature_flag_request WHERE org_id=${s.orgId} AND feature_key=${entry.key}`))[0]?.n);
      const rows=await tx.query(sql`SELECT id FROM feature_flag_request WHERE org_id=${s.orgId} AND feature_key=${entry.key} AND id>${after} ORDER BY id LIMIT ${limit}`);
      const items=[];for(const row of rows)items.push(requestDto(tx,s,g,await record(tx,s,entry.key,text(row.id))));
      return {items,total:formatInt64(total)};
    });
  }
  async mutate(a:FeatureSession,op:FeatureOperation,key:unknown,target:unknown,body:unknown,idem:unknown,eventId:string){
    uuid(eventId);
    // Authentication and schema authorization precede interpretation of any private key or command.
    const write=(replayError?:unknown)=>this.#sessions.withWriteSession(a.channel,a.token,a.csrfToken,async(tx,s)=>{
      const entries=await registry(tx);await grant(tx,s,'feature.config.read');if(!entries.some(e=>e.key===key))fail(404);
      return command(tx,s,normalize(op,key,target,body,idem,await implemented(tx,key)),eventId,replayError);
    });
    try{return await write();}catch(error){if(!isUniqueViolation(error))throw error;return write(error);}
  }
}
