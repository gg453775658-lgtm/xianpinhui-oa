import {createHash,randomUUID} from 'node:crypto';
import {formatInt64,parseNonNegativeInt64} from '@xph/contracts';
import {fieldBigInt,isUniqueViolation,type Transaction} from '../connection.js';
import {authorize,narrowAccess,projectAuthorizedRecord,type AuthenticatedSubject,type AccessGrant} from '../authorization.js';
import {type ActionCode} from '../role-catalog.js';
import {sql} from '../sql.js';
import {AuthSessions,type SessionChannel} from '../session.js';
const MIGRATION='20261230001500_core_customer_grade';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const IDEM=/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;
const CODE=/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/;
const MAX=9223372036854775807n;
export const GRADE_REJECT_REASONS=Object.freeze(['STALE_VERSION','DEFINITION_OR_ASSIGNMENT_NOT_ACCEPTABLE','REQUEST_NOT_NEEDED'] as const);
export type GradeOperation='REQUESTED'|'APPROVED'|'REJECTED';
export interface GradeSession{readonly channel:SessionChannel;readonly token:unknown;readonly csrfToken:unknown}
export class CustomerGradeError extends Error{constructor(readonly statusCode:400|404|409|422){super('Customer grade request rejected');}}
function fail(code:400|404|409|422):never{throw new CustomerGradeError(code);}
type Row=Readonly<Record<string,unknown>>;
type Scope=Readonly<{kind:'CATALOG';gradeId:string|null}>|Readonly<{kind:'ASSIGNMENT';projectId:string;customerId:string}>;
type Clock=Readonly<{ms:bigint;day:string}>;
type Payload=Readonly<{expected:string;state:string|null;code:string|null;label:string|null;gradeId:string|null;gradeVersion:string|null;projectVersion:string|null;customerVersion:string|null;linkVersion:string|null;until:string|null;reason:string|null}>;
type Command=Readonly<{scope:Scope;op:GradeOperation;target:string|null;idem:string;payload:Payload}>;
function isId(v:unknown):v is string{return typeof v==='string'&&v.length===36&&UUID.test(v);}
function id(v:unknown):string{if(!isId(v))fail(400);return v;}
function txt(v:unknown):string{if(typeof v!=='string')throw new Error('Invalid customer grade storage');return v;}
function nullable(v:unknown):string|null{return v===null?null:txt(v);}
function n(v:unknown):bigint{return fieldBigInt(v);}
function num(v:unknown):string{return formatInt64(n(v));}
function optNum(v:unknown):string|null{return v===null?null:num(v);}
function version(v:unknown,positive=false):string{
 let x:bigint;try{x=parseNonNegativeInt64(v);}catch(e){if(!(e instanceof TypeError||e instanceof RangeError))throw e;return fail(422);}
 if(positive&&x<1n)fail(422);return formatInt64(x);
}
function day(v:unknown):string{
 if(typeof v!=='string'||v.length!==10||!/^\d{4}-\d{2}-\d{2}$/.test(v))fail(422);
 const y=Number(v.slice(0,4)),m=Number(v.slice(5,7)),d=Number(v.slice(8,10));
 if(y<1||m<1||m>12||d<1||d>([31,y%4===0&&(y%100!==0||y%400===0)?29:28,31,30,31,30,31,31,30,31,30,31][m-1]??0))fail(422);return v;
}
function clock():Clock{
 const value=Date.now();if(!Number.isSafeInteger(value)||value<0||value>253402214399999)fail(422);
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(value));
 const f=(k:string)=>parts.find(x=>x.type===k)?.value;
 return {ms:BigInt(value),day:day(f('year')+'-'+f('month')+'-'+f('day'))};
}
function utc(v:unknown):string{return new Date(Number(n(v))).toISOString();}
function plain(v:unknown,keys:readonly string[]):Record<string,unknown>{
 if(v===null||typeof v!=='object'||Array.isArray(v)||Object.getPrototypeOf(v)!==Object.prototype&&Object.getPrototypeOf(v)!==null)fail(400);
 const r=v as Record<string,unknown>,own=Reflect.ownKeys(r);
 if(own.length!==keys.length||keys.some(k=>!Object.hasOwn(r,k))||own.some(k=>typeof k!=='string'||!keys.includes(k)||!Object.hasOwn(Object.getOwnPropertyDescriptor(r,k)??{},'value')))fail(400);return r;
}
function label(v:unknown):string{
 if(typeof v!=='string'||v.trim()!==v||!/^[^\p{Cc}\p{Cs}]+$/u.test(v))fail(422);
 const s=v.normalize('NFC');if(Array.from(v).length>120||Array.from(s).length>120)fail(422);return s;
}
function code(v:unknown):string{if(typeof v!=='string'||v.length>64||v.trim()!==v||!CODE.test(v))fail(422);return v;}
function fixed(v:unknown,a:readonly string[]):string{if(typeof v!=='string'||!a.includes(v))fail(422);return v;}
function catalog(gradeId?:unknown):Scope{return {kind:'CATALOG',gradeId:gradeId===undefined?null:id(gradeId)};}
function assignment(projectId:unknown,customerId:unknown):Scope{return {kind:'ASSIGNMENT',projectId:id(projectId),customerId:id(customerId)};}
function page(limit:number,after:string,ver=false):void{if(!Number.isInteger(limit)||limit<1||limit>200)fail(400);if(after){if(ver)version(after,false);else id(after);}}
async function schema(tx:Transaction):Promise<void>{if((await tx.query(sql`SELECT migration_name FROM _prisma_migrations WHERE migration_name=${MIGRATION} AND finished_at IS NOT NULL AND rolled_back_at IS NULL`)).length!==1)fail(404);}
async function gate(tx:Transaction,s:AuthenticatedSubject,scope:Scope,act:'read'|'request'|'review',makerId?:string):Promise<AccessGrant>{
 const action=('customer.grade.'+(scope.kind==='CATALOG'?'catalog':'assignment')+'.'+act) as ActionCode;
 const g=await authorize(tx,s,{action,orgId:s.orgId,...(scope.kind==='ASSIGNMENT'?{projectIds:[scope.projectId]}:{}),...(makerId===undefined?{}:{makerId})});
 if(!g)fail(404);return g;
}
async function maintenance(tx:Transaction,s:AuthenticatedSubject,scope:Scope,g:AccessGrant):Promise<void>{
 if(scope.kind!=='ASSIGNMENT')return;
 if(!g.roles.includes('OWNER')||!await authorize(tx,s,{action:'master.project.maintain',orgId:s.orgId})||!await authorize(tx,s,{action:'master.customer.maintain',orgId:s.orgId}))fail(404);
}
async function ordinaryGrant(tx:Transaction,s:AuthenticatedSubject,scope:Scope):Promise<AccessGrant>{
 if(scope.kind!=='ASSIGNMENT')fail(404);
 const g=await gate(tx,s,scope,'read'),master=await authorize(tx,s,{action:'master.customer.read',orgId:s.orgId,projectIds:[scope.projectId]});
 if(!master||!g.roles.some(r=>master.roles.includes(r)))fail(404);return narrowAccess(tx,g,master.roles);
}
/** Existing 004 unique real source; caller's actual authorization in this same ordinary transaction. */
async function parent(tx:Transaction,s:AuthenticatedSubject,scope:Scope):Promise<Row>{
 if(scope.kind!=='ASSIGNMENT')fail(404);
 const rows=await tx.query(sql`SELECT p.kind,p.status AS project_status,p.version AS project_version,p.valid_from AS project_from,p.valid_until_exclusive AS project_until,
 c.status AS customer_status,c.version AS customer_version,l.status AS link_status,l.version AS link_version,l.valid_from AS link_from,l.valid_until_exclusive AS link_until
 FROM project_customer l JOIN project_profile p ON p.org_id=l.org_id AND p.project_id=l.project_id
 JOIN project a ON a.org_id=p.org_id AND a.id=p.project_id JOIN customer c ON c.org_id=l.org_id AND c.id=l.customer_id
 WHERE l.org_id=${s.orgId} AND l.project_id=${scope.projectId} AND l.customer_id=${scope.customerId}`);
 const r=rows[0];if(rows.length!==1||!r||r.kind!=='BUSINESS')fail(404);return r;
}
function effective(r:Row,d:string):boolean{return r.project_status==='ACTIVE'&&r.customer_status==='ACTIVE'&&r.link_status==='ACTIVE'&&txt(r.project_from)<=d&&(r.project_until===null||txt(r.project_until)>d)&&txt(r.link_from)<=d&&(r.link_until===null||txt(r.link_until)>d);}
async function futureParent(tx:Transaction,s:AuthenticatedSubject,scope:Scope,r:Row,at:Clock):Promise<boolean>{
 if(scope.kind!=='ASSIGNMENT')return false;
 return (await tx.query(sql`SELECT id FROM master_audit_event WHERE org_id=${s.orgId} AND occurred_ms>${at.ms} AND
 ((project_id=${scope.projectId} AND customer_id IS NULL AND after_version=${n(r.project_version)}) OR (project_id IS NULL AND customer_id=${scope.customerId} AND after_version=${n(r.customer_version)}) OR (project_id=${scope.projectId} AND customer_id=${scope.customerId} AND after_version=${n(r.link_version)})) LIMIT 1`)).length>0;
}
function parentView(r:Row){return {projectVersion:num(r.project_version),customerVersion:num(r.customer_version),linkVersion:num(r.link_version),
 projectStatus:txt(r.project_status),customerStatus:txt(r.customer_status),linkStatus:txt(r.link_status),projectValidFrom:txt(r.project_from),projectValidUntilExclusive:nullable(r.project_until),linkValidFrom:txt(r.link_from),linkValidUntilExclusive:nullable(r.link_until)};}
async function grade(tx:Transaction,s:AuthenticatedSubject,gid:string):Promise<Row|null>{
 const rows=await tx.query(sql`SELECT h.id,h.code,h.current_version,v.* FROM customer_grade h JOIN customer_grade_version v ON v.org_id=h.org_id AND v.grade_id=h.id AND v.version=h.current_version WHERE h.org_id=${s.orgId} AND h.id=${gid}`);
 if(rows.length>1)throw new Error('Invalid grade identity');return rows[0]??null;
}
async function assigned(tx:Transaction,s:AuthenticatedSubject,scope:Scope):Promise<Row|null>{
 if(scope.kind!=='ASSIGNMENT')fail(404);
 const rows=await tx.query(sql`SELECT h.current_version,v.* FROM project_customer_grade h LEFT JOIN project_customer_grade_version v ON v.org_id=h.org_id AND v.project_id=h.project_id AND v.customer_id=h.customer_id AND v.version=h.current_version WHERE h.org_id=${s.orgId} AND h.project_id=${scope.projectId} AND h.customer_id=${scope.customerId}`);
 if(rows.length>1)throw new Error('Invalid assignment identity');return rows[0]??null;
}
function clockOkay(r:Row,at:Clock,ms='approved_ms',date='approved_day'):boolean{return r[ms]!==null&&r[date]!==null&&n(r[ms])<=at.ms&&txt(r[date])<=at.day;}
function projection(tx:Transaction,s:AuthenticatedSubject,g:AccessGrant,scope:Scope,row:Row){
 return projectAuthorizedRecord(tx,g,{...row,profile:scope.kind==='CATALOG'?'GRADE_CATALOG':'GRADE_ASSIGNMENT',orgId:s.orgId,...(scope.kind==='ASSIGNMENT'?{projectId:scope.projectId,customerId:scope.customerId}:{})});
}
async function resolve(tx:Transaction,s:AuthenticatedSubject,scope:Scope,g:AccessGrant,at=clock()){
 const r=await parent(tx,s,scope);if(!effective(r,at.day))fail(404);
 const meta={projectVersion:num(r.project_version),customerVersion:num(r.customer_version),linkVersion:num(r.link_version),businessDate:at.day};
 const review=(reason:string)=>projection(tx,s,g,scope,{...meta,state:'REVIEW_REQUIRED',reason});
 if(await futureParent(tx,s,scope,r,at))return review('PARENT_TIME_UNAVAILABLE');
 const a=await assigned(tx,s,scope);if(!a)return projection(tx,s,g,scope,{...meta,state:'NONE',assignmentVersion:'0'});
 if(a.version===null||!clockOkay(a,at))return review('ASSIGNMENT_TIME_OR_INTEGRITY');
 if(n(a.project_version)!==n(r.project_version)||n(a.customer_version)!==n(r.customer_version)||n(a.link_version)!==n(r.link_version))return review('PARENT_VERSION_CHANGED');
 const vers=num(a.version);
 if(a.state==='UNASSIGNED')return projection(tx,s,g,scope,{...meta,state:'NONE',assignmentVersion:vers,effectiveDay:a.approved_day});
 if(a.state!=='ASSIGNED'||typeof a.grade_id!=='string'||a.grade_version===null)return review('ASSIGNMENT_INTEGRITY');
 if(a.valid_until_exclusive!==null&&txt(a.valid_until_exclusive)<=at.day)return review('ASSIGNMENT_EXPIRED');
 const def=await grade(tx,s,a.grade_id);
 if(!def||def.status!=='ACTIVE'||n(def.version)!==n(a.grade_version)||!clockOkay(def,at))return review('GRADE_VERSION_UNAVAILABLE');
 return projection(tx,s,g,scope,{...meta,state:'VALID',assignmentVersion:vers,gradeId:a.grade_id,code:def.code,label:def.label,gradeVersion:num(def.version),effectiveDay:a.approved_day,validUntilExclusive:a.valid_until_exclusive});
}
function basePayload(expected:string):Payload{return {expected,state:null,code:null,label:null,gradeId:null,gradeVersion:null,projectVersion:null,customerVersion:null,linkVersion:null,until:null,reason:null};}
function normalize(scope:Scope,op:GradeOperation,target:unknown,data:unknown,key:unknown):Command{
 if(typeof key!=='string'||key.length>128||key.trim()!==key||!IDEM.test(key))fail(400);
 if(op==='REQUESTED'){
  let payload:Payload;
  if(scope.kind==='CATALOG'){
   const r=plain(data,scope.gradeId===null?['expectedVersion','code','label','status']:['expectedVersion','label','status']);
   const expected=version(r.expectedVersion,scope.gradeId!==null);if(scope.gradeId===null&&expected!=='0')fail(422);
   const state=fixed(r.status,['ACTIVE','INACTIVE']);if(scope.gradeId===null&&state!=='ACTIVE')fail(422);
   payload={...basePayload(expected),state,code:scope.gradeId===null?code(r.code):null,label:label(r.label),gradeId:scope.gradeId};
  }else{
   const r=plain(data,['expectedVersion','expectedProjectVersion','expectedCustomerVersion','expectedLinkVersion','state','gradeId','expectedGradeVersion','validUntilExclusive']);
   const state=fixed(r.state,['ASSIGNED','UNASSIGNED']);if(state==='UNASSIGNED'&&(r.gradeId!==null||r.expectedGradeVersion!==null||r.validUntilExclusive!==null))fail(422);
   payload={...basePayload(version(r.expectedVersion)),state,projectVersion:version(r.expectedProjectVersion,true),customerVersion:version(r.expectedCustomerVersion,true),linkVersion:version(r.expectedLinkVersion,true),gradeId:state==='ASSIGNED'?id(r.gradeId):null,gradeVersion:state==='ASSIGNED'?version(r.expectedGradeVersion,true):null,until:r.validUntilExclusive===null?null:day(r.validUntilExclusive)};
  }
  if(BigInt(payload.expected)>=MAX)fail(422);return {scope,op,target:null,idem:key,payload};
 }
 if(op!=='APPROVED'&&op!=='REJECTED')fail(400);
 const r=plain(data,op==='REJECTED'?['expectedVersion','reason']:['expectedVersion']);
 return {scope,op,target:id(target),idem:key,payload:{...basePayload(version(r.expectedVersion)),reason:op==='REJECTED'?fixed(r.reason,GRADE_REJECT_REASONS):null}};
}
function hash(s:AuthenticatedSubject,c:Command):string{return createHash('sha256').update(JSON.stringify([s.orgId,s.userId,c.scope,c.op,c.target,c.payload])).digest('hex');}
function scopeOf(r:Row):Scope{return r.kind==='CATALOG'?catalog(txt(r.grade_id)):r.kind==='ASSIGNMENT'?assignment(r.project_id,r.customer_id):fail(404);}
function sameScope(req:Scope,route:Scope):boolean{return req.kind==='CATALOG'&&route.kind==='CATALOG'?(route.gradeId===null||route.gradeId===req.gradeId):req.kind==='ASSIGNMENT'&&route.kind==='ASSIGNMENT'&&req.projectId===route.projectId&&req.customerId===route.customerId;}
async function requestRecord(tx:Transaction,s:AuthenticatedSubject,scope:Scope,rid:string):Promise<Row>{
 const rows=await tx.query(sql`SELECT r.*,d.id AS decision_id,d.operation AS decision,d.result_version,d.reviewer_id,d.reason,d.decided_ms,d.decided_day FROM customer_grade_request r LEFT JOIN customer_grade_decision d ON d.org_id=r.org_id AND d.request_id=r.id WHERE r.org_id=${s.orgId} AND r.id=${rid}`);
 const row=rows[0];if(rows.length!==1||!row||!sameScope(scopeOf(row),scope))fail(404);return row;
}
async function accessRequest(tx:Transaction,s:AuthenticatedSubject,scope:Scope,act:'request'|'review',maker?:string){
 const g=await gate(tx,s,scope,act,maker);await maintenance(tx,s,scope,g);if(scope.kind==='ASSIGNMENT')await parent(tx,s,scope);return g;
}
async function makerLive(tx:Transaction,s:AuthenticatedSubject,scope:Scope,maker:string){
 const action='customer.grade.'+(scope.kind==='CATALOG'?'catalog':'assignment')+'.request';
 if((await tx.query(sql`SELECT u.id FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='OWNER' JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code=${action} WHERE u.org_id=${s.orgId} AND u.id=${maker} AND u.enabled=1`)).length!==1)fail(422);
 if(scope.kind==='ASSIGNMENT'&&n((await tx.query(sql`SELECT COUNT(*) AS n FROM role_permission WHERE role_code='OWNER' AND permission_code IN ('master.project.maintain','master.customer.maintain')`))[0]?.n)!==2n)fail(422);
}
function receipt(row:Row,replayed:boolean){return {id:txt(row.request_id),kind:txt(row.kind),gradeId:nullable(row.grade_id),projectId:nullable(row.project_id),customerId:nullable(row.customer_id),event:txt(row.operation),status:row.operation==='REQUESTED'?'PENDING_REVIEW':txt(row.operation),expectedVersion:num(row.expected_version),resultVersion:optNum(row.result_version),auditEventId:txt(row.id),replayed};}
async function prior(tx:Transaction,s:AuthenticatedSubject,c:Command,digest:string){
 const row=(await tx.query(sql`SELECT e.*,cmd.request_hash FROM customer_grade_command cmd JOIN customer_grade_event e ON e.id=cmd.event_id AND e.org_id=cmd.org_id AND e.request_id=cmd.request_id AND e.actor_id=cmd.actor_id AND e.operation=cmd.operation WHERE cmd.org_id=${s.orgId} AND cmd.actor_id=${s.userId} AND cmd.operation=${c.op} AND cmd.idem_key=${c.idem}`))[0];
 if(!row)return null;const actual=scopeOf(row),r=await requestRecord(tx,s,actual,txt(row.request_id));
 if(c.op==='REQUESTED'){await accessRequest(tx,s,actual,'request');if(r.maker_id!==s.userId)fail(404);}
 else{await accessRequest(tx,s,actual,'review',txt(r.maker_id));if(r.reviewer_id!==s.userId||r.decision!==c.op)fail(404);}
 if(row.request_hash!==digest)fail(409);
 if(!sameScope(actual,c.scope)||(c.target!==null&&row.request_id!==c.target))throw new Error('Replay scope mismatch');return receipt(row,true);
}
function payloadOf(r:Row):Payload{return {...basePayload(num(r.expected_version)),state:txt(r.state),code:nullable(r.code),label:nullable(r.label),gradeId:nullable(r.grade_id),gradeVersion:optNum(r.expected_grade_version),projectVersion:optNum(r.expected_project_version),customerVersion:optNum(r.expected_customer_version),linkVersion:optNum(r.expected_link_version),until:nullable(r.valid_until_exclusive)};}
async function validate(tx:Transaction,s:AuthenticatedSubject,scope:Scope,p:Payload,at:Clock):Promise<Payload>{
 if(scope.kind==='CATALOG'){
  if(BigInt(p.expected)===0n){
   if(p.code===null||p.state!=='ACTIVE'||p.label===null)fail(422);
   if((await tx.query(sql`SELECT id FROM customer_grade WHERE org_id=${s.orgId} AND code=${p.code}`)).length)fail(409);return p;
  }
  if(scope.gradeId===null)fail(404);
  const current=await grade(tx,s,scope.gradeId);if(!current)fail(404);
  if(num(current.version)!==p.expected)fail(409);if(!clockOkay(current,at))fail(422);
  if(current.label===p.label&&current.status===p.state)fail(422);if(p.code!==null&&p.code!==current.code)fail(409);
  return {...p,code:txt(current.code),gradeId:scope.gradeId};
 }
 const r=await parent(tx,s,scope);if(!effective(r,at.day)||await futureParent(tx,s,scope,r,at))fail(422);
 if(num(r.project_version)!==p.projectVersion||num(r.customer_version)!==p.customerVersion||num(r.link_version)!==p.linkVersion)fail(409);
 const cur=await assigned(tx,s,scope);if((cur?num(cur.current_version):'0')!==p.expected)fail(409);
 if(cur&&!clockOkay(cur,at))fail(422);
 if(p.state==='ASSIGNED'){
  if(p.gradeId===null||p.gradeVersion===null)fail(422);
  const g=await grade(tx,s,p.gradeId);if(!g)fail(404);if(num(g.version)!==p.gradeVersion)fail(409);if(g.status!=='ACTIVE'||!clockOkay(g,at))fail(422);
  if((p.until!==null&&p.until<=at.day)||[r.project_until,r.link_until].some(end=>end!==null&&(p.until===null||p.until>txt(end))))fail(422);
 }
 if(cur&&cur.state===p.state&&num(cur.project_version)===p.projectVersion&&num(cur.customer_version)===p.customerVersion&&num(cur.link_version)===p.linkVersion&&cur.grade_id===p.gradeId&&optNum(cur.grade_version)===p.gradeVersion&&cur.valid_until_exclusive===p.until)fail(422);
 return p;
}
async function event(tx:Transaction,s:AuthenticatedSubject,c:Command,r:Row,decId:string|null,result:string|null,at:Clock,eventId:string,digest:string){
 await tx.execute(sql`INSERT INTO customer_grade_event(id,org_id,request_id,kind,actor_id,operation,expected_version,result_version,decision_id,grade_id,project_id,customer_id,state,expected_project_version,expected_customer_version,expected_link_version,expected_grade_version,occurred_ms,occurred_day,reason)
 VALUES(${eventId},${s.orgId},${txt(r.id)},${txt(r.kind)},${s.userId},${c.op},${n(r.expected_version)},${result===null?null:BigInt(result)},${decId},${nullable(r.grade_id)},${nullable(r.project_id)},${nullable(r.customer_id)},${txt(r.state)},${r.expected_project_version===null?null:n(r.expected_project_version)},${r.expected_customer_version===null?null:n(r.expected_customer_version)},${r.expected_link_version===null?null:n(r.expected_link_version)},${r.expected_grade_version===null?null:n(r.expected_grade_version)},${at.ms},${at.day},${c.payload.reason})`);
 await tx.execute(sql`INSERT INTO customer_grade_command(org_id,actor_id,request_id,operation,idem_key,request_hash,event_id) VALUES(${s.orgId},${s.userId},${txt(r.id)},${c.op},${c.idem},${digest},${eventId})`);
 return receipt({id:eventId,request_id:r.id,kind:r.kind,grade_id:r.grade_id,project_id:r.project_id,customer_id:r.customer_id,operation:c.op,expected_version:r.expected_version,result_version:result},false);
}
async function mutate(tx:Transaction,s:AuthenticatedSubject,c:Command,eventId:string,replayError?:unknown){
 let r:Row|null=null;
 if(c.op==='REQUESTED')await accessRequest(tx,s,c.scope,'request');
 else{r=await requestRecord(tx,s,c.scope,c.target!);await accessRequest(tx,s,scopeOf(r),'review',txt(r.maker_id));}
 const digest=hash(s,c),replayed=await prior(tx,s,c,digest);if(replayed)return replayed;const at=clock();
 if(c.op==='REQUESTED'){
  const p=await validate(tx,s,c.scope,c.payload,at);if(replayError!==undefined)throw replayError;
  const rid=randomUUID(),gid=c.scope.kind==='CATALOG'&&c.scope.gradeId===null?randomUUID():p.gradeId;
  await tx.execute(sql`INSERT INTO customer_grade_request(id,org_id,kind,code,label,state,grade_id,project_id,customer_id,expected_version,expected_project_version,expected_customer_version,expected_link_version,expected_grade_version,valid_until_exclusive,maker_id,created_ms,created_day,event_id,event_operation)
 VALUES(${rid},${s.orgId},${c.scope.kind},${p.code},${p.label},${p.state},${gid},${c.scope.kind==='ASSIGNMENT'?c.scope.projectId:null},${c.scope.kind==='ASSIGNMENT'?c.scope.customerId:null},${BigInt(p.expected)},${p.projectVersion===null?null:BigInt(p.projectVersion)},${p.customerVersion===null?null:BigInt(p.customerVersion)},${p.linkVersion===null?null:BigInt(p.linkVersion)},${p.gradeVersion===null?null:BigInt(p.gradeVersion)},${p.until},${s.userId},${at.ms},${at.day},${eventId},'REQUESTED')`);
  return event(tx,s,c,await requestRecord(tx,s,c.scope,rid),null,null,at,eventId,digest);
 }
 if(!r||r.decision!==null||num(r.expected_version)!==c.payload.expected)fail(409);
 if(!clockOkay(r,at,'created_ms','created_day'))fail(422);
 let result:string|null=null;
 if(c.op==='APPROVED'){await makerLive(tx,s,scopeOf(r),txt(r.maker_id));await validate(tx,s,scopeOf(r),payloadOf(r),at);if(n(r.expected_version)>=MAX)fail(422);result=formatInt64(n(r.expected_version)+1n);}
 if(replayError!==undefined)throw replayError;
 const decId=randomUUID();
 await tx.execute(sql`INSERT INTO customer_grade_decision(id,org_id,request_id,kind,expected_version,maker_id,reviewer_id,operation,result_version,reason,decided_ms,decided_day,event_id,approved_grade_id,approved_project_id,approved_customer_id) VALUES(${decId},${s.orgId},${txt(r.id)},${txt(r.kind)},${n(r.expected_version)},${txt(r.maker_id)},${s.userId},${c.op},${result===null?null:BigInt(result)},${c.payload.reason},${at.ms},${at.day},${eventId},${result!==null&&r.kind==='CATALOG'?nullable(r.grade_id):null},${result!==null&&r.kind==='ASSIGNMENT'?nullable(r.project_id):null},${result!==null&&r.kind==='ASSIGNMENT'?nullable(r.customer_id):null})`);
 return event(tx,s,c,r,decId,result,at,eventId,digest);
}
function catalogDto(tx:Transaction,s:AuthenticatedSubject,g:AccessGrant,scope:Scope,r:Row){
 return projection(tx,s,g,scope,{id:r.grade_id,gradeId:r.grade_id,code:r.code,label:r.label,status:r.status,version:num(r.version),currentVersion:num(r.current_version),approvedAt:utc(r.approved_ms),effectiveDay:r.approved_day,makerId:r.maker_id,reviewerId:r.reviewer_id,approvalRequestId:r.request_id,decisionId:r.decision_id});
}
function assignmentDto(tx:Transaction,s:AuthenticatedSubject,g:AccessGrant,scope:Scope,r:Row){
 return projection(tx,s,g,scope,{version:num(r.version),assignmentVersion:num(r.version),currentVersion:num(r.current_version),state:r.state,gradeId:r.grade_id,gradeVersion:optNum(r.grade_version),projectVersion:num(r.project_version),customerVersion:num(r.customer_version),linkVersion:num(r.link_version),validUntilExclusive:r.valid_until_exclusive,approvedAt:utc(r.approved_ms),effectiveDay:r.approved_day,makerId:r.maker_id,reviewerId:r.reviewer_id,approvalRequestId:r.request_id,decisionId:r.decision_id});
}
function requestDto(tx:Transaction,s:AuthenticatedSubject,g:AccessGrant,scope:Scope,r:Row){
 const p=payloadOf(r);return projection(tx,s,g,scope,{id:r.id,gradeRequestId:r.id,gradeId:r.grade_id,code:r.code,label:r.label,status:r.decision??'PENDING_REVIEW',state:r.state,expectedVersion:p.expected,expectedProjectVersion:p.projectVersion,expectedCustomerVersion:p.customerVersion,expectedLinkVersion:p.linkVersion,expectedGradeVersion:p.gradeVersion,validUntilExclusive:p.until,makerId:r.maker_id,requestedAt:utc(r.created_ms),decision:r.decision,decisionId:r.decision_id,reviewerId:r.reviewer_id,resultVersion:optNum(r.result_version),decidedAt:r.decided_ms===null?null:utc(r.decided_ms),reason:r.reason});
}
export class CustomerGrades{
 readonly #sessions:AuthSessions;
 constructor(sessions:AuthSessions){if(!(sessions instanceof AuthSessions))throw new Error('Isolated grade session required');this.#sessions=sessions;}
 async catalogue(a:GradeSession,limit=20,after='',gradeId?:unknown){
  page(limit,after);return this.#sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
   await schema(tx);const scope=catalog(gradeId),g=await gate(tx,s,scope,'read');if(scope.kind!=='CATALOG')fail(404);
   if(scope.gradeId!==null){const row=await grade(tx,s,scope.gradeId);if(!row)fail(404);return catalogDto(tx,s,g,scope,row);}
   const rows=await tx.query(sql`SELECT h.id,h.code,h.current_version,v.* FROM customer_grade h JOIN customer_grade_version v ON v.org_id=h.org_id AND v.grade_id=h.id AND v.version=h.current_version WHERE h.org_id=${s.orgId} AND h.id>${after} ORDER BY h.id LIMIT ${limit}`);
   const total=n((await tx.query(sql`SELECT COUNT(*) AS n FROM customer_grade WHERE org_id=${s.orgId}`))[0]?.n);return {items:rows.map(r=>catalogDto(tx,s,g,scope,r)),total:formatInt64(total)};
  });
 }
 async effective(a:GradeSession,projectId:unknown,customerId:unknown){return this.#sessions.withReadSession(a.channel,a.token,async(tx,s)=>{await schema(tx);const scope=assignment(projectId,customerId),g=await ordinaryGrant(tx,s,scope);return resolve(tx,s,scope,g);});}
 async versions(a:GradeSession,scope:Scope,limit=20,after='',v?:unknown){
  page(limit,after,true);const start=after?BigInt(after):0n,exact=v===undefined?null:BigInt(version(v,true));
  return this.#sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
   await schema(tx);const g=await gate(tx,s,scope,'read');await maintenance(tx,s,scope,g);
   const selector=exact===null?start:exact,cmp=exact===null?1:0;
   if(scope.kind==='CATALOG'){
    const gid=scope.gradeId;if(gid===null||!await grade(tx,s,gid))fail(404);
    const rows=await tx.query(sql`SELECT h.code,h.current_version,v.* FROM customer_grade_version v JOIN customer_grade h ON h.org_id=v.org_id AND h.id=v.grade_id WHERE v.org_id=${s.orgId} AND v.grade_id=${gid} AND ((${cmp}=1 AND v.version>${selector}) OR (${cmp}=0 AND v.version=${selector})) ORDER BY v.version LIMIT ${exact===null?limit:1}`);
    if(exact!==null){if(!rows[0])fail(404);return catalogDto(tx,s,g,scope,rows[0]);}
    const total=n((await tx.query(sql`SELECT COUNT(*) AS n FROM customer_grade_version WHERE org_id=${s.orgId} AND grade_id=${gid}`))[0]?.n);return {items:rows.map(r=>catalogDto(tx,s,g,scope,r)),total:formatInt64(total)};
   }
   const par=await parent(tx,s,scope),head=await assigned(tx,s,scope);
   const frontier=projection(tx,s,g,scope,{...parentView(par),currentVersion:head?num(head.current_version):'0'});
   const rows=await tx.query(sql`SELECT h.current_version,v.* FROM project_customer_grade_version v JOIN project_customer_grade h ON h.org_id=v.org_id AND h.project_id=v.project_id AND h.customer_id=v.customer_id WHERE v.org_id=${s.orgId} AND v.project_id=${scope.projectId} AND v.customer_id=${scope.customerId} AND ((${cmp}=1 AND v.version>${selector}) OR (${cmp}=0 AND v.version=${selector})) ORDER BY v.version LIMIT ${exact===null?limit:1}`);
   if(exact!==null){if(!rows[0])fail(404);return {item:assignmentDto(tx,s,g,scope,rows[0]),frontier};}
   const total=n((await tx.query(sql`SELECT COUNT(*) AS n FROM project_customer_grade_version WHERE org_id=${s.orgId} AND project_id=${scope.projectId} AND customer_id=${scope.customerId}`))[0]?.n);return {items:rows.map(r=>assignmentDto(tx,s,g,scope,r)),total:formatInt64(total),frontier};
  });
 }
 async requests(a:GradeSession,scope:Scope,limit=20,after='',rid?:unknown){
  page(limit,after);return this.#sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
   await schema(tx);const g=await gate(tx,s,scope,'read');await maintenance(tx,s,scope,g);if(scope.kind==='ASSIGNMENT')await parent(tx,s,scope);
   if(rid!==undefined)return requestDto(tx,s,g,scope,await requestRecord(tx,s,scope,id(rid)));
   const proj=scope.kind==='ASSIGNMENT'?scope.projectId:'',cust=scope.kind==='ASSIGNMENT'?scope.customerId:'';
   const rows=await tx.query(sql`SELECT id FROM customer_grade_request WHERE org_id=${s.orgId} AND kind=${scope.kind} AND (${proj}='' OR project_id=${proj}) AND (${cust}='' OR customer_id=${cust}) AND id>${after} ORDER BY id LIMIT ${limit}`);
   const total=n((await tx.query(sql`SELECT COUNT(*) AS n FROM customer_grade_request WHERE org_id=${s.orgId} AND kind=${scope.kind} AND (${proj}='' OR project_id=${proj}) AND (${cust}='' OR customer_id=${cust})`))[0]?.n);
   const items=[];for(const row of rows)items.push(requestDto(tx,s,g,scope,await requestRecord(tx,s,scope,txt(row.id))));return {items,total:formatInt64(total)};
  });
 }
 async change(a:GradeSession,scope:Scope,op:GradeOperation,target:unknown,data:unknown,key:unknown,eventId:string){
  id(eventId);const write=(replayError?:unknown)=>this.#sessions.withWriteSession(a.channel,a.token,a.csrfToken,async(tx,s)=>{await schema(tx);await gate(tx,s,scope,'read');return mutate(tx,s,normalize(scope,op,target,data,key),eventId,replayError);});
  try{return await write();}catch(e){if(!isUniqueViolation(e))throw e;return write(e);}
 }
 static catalogScope(gradeId?:unknown){return catalog(gradeId);}
 static assignmentScope(projectId:unknown,customerId:unknown){return assignment(projectId,customerId);}
}

/** Internal 024 projection uses the very same live scope and trusted instant as the ordinary order. */
export async function gradeForDraft(tx:Transaction,subject:AuthenticatedSubject,projectId:string,customerId:string,at:Clock){
 const scope=assignment(projectId,customerId),g=await ordinaryGrant(tx,subject,scope);
 const result=await resolve(tx,subject,scope,g,at);
 if(result.state==='NONE')return {gradeId:null,gradeVersion:null};
 if(result.state!=='VALID'||typeof result.gradeId!=='string'||typeof result.gradeVersion!=='string')return fail(409);
 return {gradeId:result.gradeId,gradeVersion:result.gradeVersion};
}
