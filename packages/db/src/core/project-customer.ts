import { createHash,randomUUID } from 'node:crypto';
import { parseNonNegativeInt64,formatInt64 } from '@xph/contracts';
import { fieldBigInt,type Transaction } from '../connection.js';
import { sql } from '../sql.js';
import { authorize,requireAccess,projectAuthorizedRecord,type AccessGrant,type AuthenticatedSubject } from '../authorization.js';

type Row=Readonly<Record<string,unknown>>;
type Fields=Readonly<Record<string,string|null>>;
type Operation='PROJECT_CREATE'|'PROJECT_PATCH'|'CUSTOMER_CREATE'|'CUSTOMER_PATCH'|'LINK_CREATE'|'LINK_PATCH';
type Target=Readonly<{projectId?:string;customerId?:string}>;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const CODE=/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/;
const IDEM=/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;
const MAX_VERSION=(1n<<63n)-1n;
const MASK={NAME:1,STATUS:2,FROM:4,UNTIL:8,KIND:16,CODE:32,LINK:64} as const;
export class MasterError extends Error {
  constructor(readonly statusCode:400|404|409|422) { super('Master request rejected'); }
}
function fail(status:400|404|409|422):never { throw new MasterError(status); }
function validId(value:unknown):value is string { return typeof value==='string'&&value.length===36&&UUID.test(value); }
function id(value:unknown):string { if(!validId(value))fail(400);return value; }
function code(value:unknown):string { if(typeof value!=='string'||value.length>64||!CODE.test(value)||value.trim()!==value)fail(400);return value; }
function name(value:unknown):string {
  if(typeof value!=='string'||value.trim()!==value||!/^[^\p{Cc}\p{Cs}]+$/u.test(value)||Array.from(value).length>120||value.length===0)fail(400);
  const normalized=value.normalize('NFC');
  if(Array.from(normalized).length>120)fail(400);
  return normalized;
}
function status(value:unknown):string { if(value!=='ACTIVE'&&value!=='INACTIVE')fail(400);return value; }
function kind(value:unknown):string { if(value!=='BUSINESS'&&value!=='COMMON_POOL'&&value!=='OVERHEAD')fail(400);return value; }
function day(value:unknown):string {
  if(typeof value!=='string'||value.length!==10||!/^\d{4}-\d{2}-\d{2}$/.test(value))fail(422);
  const y=Number(value.slice(0,4)),m=Number(value.slice(5,7)),d=Number(value.slice(8,10));
  const days=[31,y%4===0&&(y%100!==0||y%400===0)?29:28,31,30,31,30,31,31,30,31,30,31];
  if(y<1||m<1||m>12||d<1||d>(days[m-1]??0))fail(422);
  return value;
}
function until(value:unknown):string|null { return value===null?null:day(value); }
function range(from:string,end:string|null):void { if(end!==null&&end<=from)fail(422); }
function expected(value:unknown,zero:boolean):string {
  let n:bigint;
  try{n=parseNonNegativeInt64(value);}catch{fail(400);}
  if(!zero&&n<1n)fail(422);
  return formatInt64(n);
}
function nextVersion(value:bigint):bigint { if(value>=MAX_VERSION)fail(409);return value+1n; }
function asFields(value:unknown,allowed:readonly string[],required:readonly string[]):Record<string,unknown> {
  if(!value||typeof value!=='object'||Array.isArray(value))fail(400);
  const row=value as Record<string,unknown>;
  if(Object.keys(row).some(x=>!allowed.includes(x))||required.some(x=>!Object.hasOwn(row,x)))fail(400);
  return row;
}
function normalize(op:Operation,body:unknown):Fields {
  const project=['name','kind','status','validFrom','validUntilExclusive'];
  const link=['status','validFrom','validUntilExclusive'];
  let row:Record<string,unknown>;
  switch(op){
    case 'PROJECT_CREATE':row=asFields(body,['code',...project],['code',...project]);break;
    case 'PROJECT_PATCH':row=asFields(body,['expectedVersion',...project],['expectedVersion']);break;
    case 'CUSTOMER_CREATE':row=asFields(body,['code','name','status'],['code','name','status']);break;
    case 'CUSTOMER_PATCH':row=asFields(body,['expectedVersion','name','status'],['expectedVersion']);break;
    case 'LINK_CREATE':row=asFields(body,['customerId',...link],['customerId',...link]);break;
    case 'LINK_PATCH':row=asFields(body,['expectedVersion',...link],['expectedVersion']);break;
    default:fail(400);
  }
  const out:Record<string,string|null>={};
  for(const field of Object.keys(row).sort()){
    const value=row[field];
    switch(field){
      case 'code':out[field]=code(value);break;
      case 'name':out[field]=name(value);break;
      case 'kind':out[field]=kind(value);break;
      case 'status':out[field]=status(value);break;
      case 'validFrom':out[field]=day(value);break;
      case 'validUntilExclusive':out[field]=until(value);break;
      case 'expectedVersion':out[field]=expected(value,op==='PROJECT_PATCH');break;
      case 'customerId':out[field]=id(value);break;
      default:fail(400);
    }
  }
  if(op==='PROJECT_PATCH'){
    if(out.expectedVersion==='0'){
      if(project.some(x=>!Object.hasOwn(out,x)))fail(422);
    } else if(Object.hasOwn(out,'kind'))fail(422);
  }
  if(op.endsWith('PATCH')&&Object.keys(out).length===1)fail(422);
  return Object.freeze(out);
}
function required(f:Fields,key:string):string { const v=f[key];if(typeof v!=='string')fail(422);return v; }
function optionalEnd(f:Fields,key:string):string|null {
  if(!Object.hasOwn(f,key))fail(422);const v=f[key];if(v!==null&&typeof v!=='string')fail(422);return v;
}
function text(row:Row,key:string):string { const v=row[key];if(typeof v!=='string')throw new Error('Unexpected master storage value');return v; }
function nullable(row:Row,key:string):string|null { const v=row[key];if(v===null)return null;if(typeof v!=='string')throw new Error('Unexpected master storage value');return v; }
function patchText(f:Fields,key:string,before:string):string { return Object.hasOwn(f,key)?required(f,key):before; }
function patchEnd(f:Fields,before:string|null):string|null { return Object.hasOwn(f,'validUntilExclusive')?optionalEnd(f,'validUntilExclusive'):before; }
function today():string {
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
  const v=(t:string)=>parts.find(p=>p.type===t)?.value;
  return day(v('year')+'-'+v('month')+'-'+v('day'));
}
function page(limit:number,after:string):void {
  if(!Number.isInteger(limit)||limit<1||limit>200||(after!==''&&!validId(after)))fail(400);
}
async function projectRow(tx:Transaction,org:string,projectId:string):Promise<Row> {
  const row=(await tx.query(sql`SELECT p.id,p.org_id,p.code,f.name,f.kind,f.status,f.valid_from,f.valid_until_exclusive,f.version
    FROM project p LEFT JOIN project_profile f ON f.org_id=p.org_id AND f.project_id=p.id
    WHERE p.org_id=${org} AND p.id=${projectId}`))[0];
  if(!row)fail(404);return row;
}
async function customerRow(tx:Transaction,org:string,customerId:string):Promise<Row>{
  const row=(await tx.query(sql`SELECT id,org_id,code,name,status,version FROM customer WHERE org_id=${org} AND id=${customerId}`))[0];
  if(!row)fail(404);return row;
}
function effective(row:Row,date:string):boolean {
  return row.status==='ACTIVE'&&typeof row.valid_from==='string'&&row.valid_from<=date&&
    (row.valid_until_exclusive===null||(typeof row.valid_until_exclusive==='string'&&date<row.valid_until_exclusive));
}
function projectDto(tx:Transaction,grant:AccessGrant,row:Row,admin:boolean){
  return projectAuthorizedRecord(tx,grant,{profile:admin?'MASTER_PROJECT_ADMIN':'MASTER_PROJECT',orgId:row.org_id,
    ...(!admin?{projectId:row.id}:{}),id:row.id,code:row.code,name:row.name,kind:row.kind,
    status:row.status??'UNCONFIGURED',validFrom:row.valid_from,validUntilExclusive:row.valid_until_exclusive,
    version:row.version===null?0n:fieldBigInt(row.version)});
}
function customerDto(tx:Transaction,grant:AccessGrant,row:Row,admin:boolean,projectId?:string){
  return projectAuthorizedRecord(tx,grant,{profile:admin?'MASTER_CUSTOMER_ADMIN':'MASTER_CUSTOMER',orgId:row.org_id,
    ...(!admin?{projectId,linkStatus:row.link_status,linkVersion:fieldBigInt(row.link_version),linkValidFrom:row.link_from,linkValidUntilExclusive:row.link_until}:{}),
    id:row.id,code:row.code,name:row.name,status:row.status,version:fieldBigInt(row.version)});
}
export async function readMasterProject(tx:Transaction,subject:AuthenticatedSubject,projectId:string) {
  id(projectId);
  const org=subject.orgId;
  const owner=await authorize(tx,subject,{action:'master.project.maintain',orgId:org});
  if(owner)return projectDto(tx,owner,await projectRow(tx,org,projectId),true);
  const grant=await authorize(tx,subject,{action:'master.project.read',orgId:org,projectIds:[projectId]});
  if(!grant)fail(404);
  const row=await projectRow(tx,org,projectId);
  if(!effective(row,today()))fail(404);
  return projectDto(tx,grant,row,false);
}
export async function listMasterProjects(tx:Transaction,subject:AuthenticatedSubject,limit=20,after=''){
  page(limit,after);
  const org=subject.orgId,date=today();
  const owner=await authorize(tx,subject,{action:'master.project.maintain',orgId:org});
  if(owner){
    const rows=await tx.query(sql`SELECT p.id,p.org_id,p.code,f.name,f.kind,f.status,f.valid_from,f.valid_until_exclusive,f.version
      FROM project p LEFT JOIN project_profile f ON f.org_id=p.org_id AND f.project_id=p.id
      WHERE p.org_id=${org} AND p.id>${after} ORDER BY p.id LIMIT ${limit}`);
    const total=(await tx.query(sql`SELECT COUNT(*) AS n FROM project WHERE org_id=${org}`))[0];
    return {items:rows.map(row=>projectDto(tx,owner,row,true)),total:formatInt64(fieldBigInt(total?.n))};
  }
  // Prove live scope before exposing even an aggregate. All six roles permitted for
  // this action; project_member and role_permission must refer to the SAME role.
  const sample=(await tx.query(sql`SELECT p.id FROM project p JOIN project_profile f ON f.org_id=p.org_id AND f.project_id=p.id
    WHERE p.org_id=${org} AND f.status='ACTIVE' AND f.valid_from<=${date} AND (f.valid_until_exclusive IS NULL OR f.valid_until_exclusive>${date})
      AND EXISTS(SELECT 1 FROM project_member pm JOIN user_role ur ON ur.org_id=pm.org_id AND ur.user_id=pm.user_id AND ur.role_code=pm.role_code
        JOIN role_permission rp ON rp.role_code=pm.role_code AND rp.permission_code='master.project.read'
        WHERE pm.org_id=p.org_id AND pm.project_id=p.id AND pm.user_id=${subject.userId})
    ORDER BY p.id LIMIT 1`))[0];
  if(!sample)return {items:[],total:'0'};
  await requireAccess(tx,subject,{action:'master.project.read',orgId:org,projectIds:[text(sample,'id')]});
  const rows=await tx.query(sql`SELECT p.id,p.org_id,p.code,f.name,f.kind,f.status,f.valid_from,f.valid_until_exclusive,f.version
    FROM project p JOIN project_profile f ON f.org_id=p.org_id AND f.project_id=p.id
    WHERE p.org_id=${org} AND p.id>${after} AND f.status='ACTIVE' AND f.valid_from<=${date} AND (f.valid_until_exclusive IS NULL OR f.valid_until_exclusive>${date})
      AND EXISTS(SELECT 1 FROM project_member pm JOIN user_role ur ON ur.org_id=pm.org_id AND ur.user_id=pm.user_id AND ur.role_code=pm.role_code
        JOIN role_permission rp ON rp.role_code=pm.role_code AND rp.permission_code='master.project.read'
        WHERE pm.org_id=p.org_id AND pm.project_id=p.id AND pm.user_id=${subject.userId})
    ORDER BY p.id LIMIT ${limit}`);
  const count=(await tx.query(sql`SELECT COUNT(*) AS n FROM project p JOIN project_profile f ON f.org_id=p.org_id AND f.project_id=p.id
    WHERE p.org_id=${org} AND f.status='ACTIVE' AND f.valid_from<=${date} AND (f.valid_until_exclusive IS NULL OR f.valid_until_exclusive>${date})
      AND EXISTS(SELECT 1 FROM project_member pm JOIN user_role ur ON ur.org_id=pm.org_id AND ur.user_id=pm.user_id AND ur.role_code=pm.role_code
        JOIN role_permission rp ON rp.role_code=pm.role_code AND rp.permission_code='master.project.read'
        WHERE pm.org_id=p.org_id AND pm.project_id=p.id AND pm.user_id=${subject.userId})`))[0];
  const items=[];
  for(const row of rows){
    const grant=await requireAccess(tx,subject,{action:'master.project.read',orgId:org,projectIds:[text(row,'id')]});
    items.push(projectDto(tx,grant,row,false));
  }
  return {items,total:formatInt64(fieldBigInt(count?.n))};
}
export async function listMasterCustomers(tx:Transaction,subject:AuthenticatedSubject,limit=20,after=''){
  page(limit,after);
  const org=subject.orgId,grant=await requireAccess(tx,subject,{orgId:org,action:'master.customer.maintain'});
  const rows=await tx.query(sql`SELECT id,org_id,code,name,status,version FROM customer WHERE org_id=${org} AND id>${after} ORDER BY id LIMIT ${limit}`);
  const total=(await tx.query(sql`SELECT COUNT(*) AS n FROM customer WHERE org_id=${org}`))[0];
  return {items:rows.map(row=>customerDto(tx,grant,row,true)),total:formatInt64(fieldBigInt(total?.n))};
}
async function customerGrant(tx:Transaction,subject:AuthenticatedSubject,projectId:string,date:string){
  const grant=await authorize(tx,subject,{orgId:subject.orgId,action:'master.customer.read',projectIds:[id(projectId)]});
  if(!grant)fail(404);
  const p=await projectRow(tx,subject.orgId,projectId);
  if(p.kind!=='BUSINESS'||!effective(p,date))fail(404);
  return grant;
}
export async function listProjectCustomers(tx:Transaction,subject:AuthenticatedSubject,projectId:string,limit=20,after=''){
  page(limit,after);
  const org=subject.orgId,date=today(),grant=await customerGrant(tx,subject,projectId,date);
  const rows=await tx.query(sql`SELECT c.id,c.org_id,c.code,c.name,c.status,c.version,l.status AS link_status,l.version AS link_version,l.valid_from AS link_from,l.valid_until_exclusive AS link_until
    FROM project_customer l JOIN customer c ON c.org_id=l.org_id AND c.id=l.customer_id
    WHERE l.org_id=${org} AND l.project_id=${projectId} AND c.id>${after} AND c.status='ACTIVE' AND l.status='ACTIVE'
      AND l.valid_from<=${date} AND (l.valid_until_exclusive IS NULL OR l.valid_until_exclusive>${date}) ORDER BY c.id LIMIT ${limit}`);
  const total=(await tx.query(sql`SELECT COUNT(*) AS n FROM project_customer l JOIN customer c ON c.org_id=l.org_id AND c.id=l.customer_id
    WHERE l.org_id=${org} AND l.project_id=${projectId} AND c.status='ACTIVE' AND l.status='ACTIVE'
      AND l.valid_from<=${date} AND (l.valid_until_exclusive IS NULL OR l.valid_until_exclusive>${date})`))[0];
  return {items:rows.map(row=>customerDto(tx,grant,row,false,projectId)),total:formatInt64(fieldBigInt(total?.n))};
}
export async function readProjectCustomer(tx:Transaction,subject:AuthenticatedSubject,projectId:string,customerId:string){
  id(customerId);const org=subject.orgId,date=today(),grant=await customerGrant(tx,subject,projectId,date);
  const row=(await tx.query(sql`SELECT c.id,c.org_id,c.code,c.name,c.status,c.version,l.status AS link_status,l.version AS link_version,l.valid_from AS link_from,l.valid_until_exclusive AS link_until
    FROM project_customer l JOIN customer c ON c.org_id=l.org_id AND c.id=l.customer_id
    WHERE l.org_id=${org} AND l.project_id=${projectId} AND c.id=${customerId} AND c.status='ACTIVE' AND l.status='ACTIVE'
      AND l.valid_from<=${date} AND (l.valid_until_exclusive IS NULL OR l.valid_until_exclusive>${date})`))[0];
  if(!row)fail(404);
  return customerDto(tx,grant,row,false,projectId);
}
/** Independent OWNER maintenance view. Both ORG actions must be granted in
 * this transaction; ordinary effective project/customer lookups never use this.
 */
async function linkMaintenanceProject(tx:Transaction,subject:AuthenticatedSubject,projectId:string):Promise<void>{
  const org=subject.orgId;
  await requireAccess(tx,subject,{orgId:org,action:'master.project.maintain'});
  await requireAccess(tx,subject,{orgId:org,action:'master.customer.maintain'});
  const p=await projectRow(tx,org,id(projectId));
  if(p.kind!=='BUSINESS')fail(404);
}
function linkMaintenanceDto(row:Row){
  // Fixed maintenance view, no raw row or generic project/ORG scope expansion.
  return Object.freeze({
    id:text(row,'id'),code:text(row,'code'),name:text(row,'name'),status:text(row,'status'),
    version:formatInt64(fieldBigInt(row.version)),linkStatus:text(row,'link_status'),
    linkVersion:formatInt64(fieldBigInt(row.link_version)),linkValidFrom:text(row,'link_from'),
    linkValidUntilExclusive:nullable(row,'link_until'),
  });
}
export async function listMasterProjectLinks(tx:Transaction,subject:AuthenticatedSubject,projectId:string,limit=20,after=''){
  page(limit,after);
  await linkMaintenanceProject(tx,subject,projectId);
  const org=subject.orgId;
  const rows=await tx.query(sql`SELECT c.id,c.code,c.name,c.status,c.version,l.status AS link_status,l.version AS link_version,l.valid_from AS link_from,l.valid_until_exclusive AS link_until
    FROM project_customer l JOIN customer c ON c.org_id=l.org_id AND c.id=l.customer_id
    WHERE l.org_id=${org} AND l.project_id=${projectId} AND c.id>${after} ORDER BY c.id LIMIT ${limit}`);
  const total=(await tx.query(sql`SELECT COUNT(*) AS n FROM project_customer l JOIN customer c ON c.org_id=l.org_id AND c.id=l.customer_id
    WHERE l.org_id=${org} AND l.project_id=${projectId}`))[0];
  return {items:rows.map(linkMaintenanceDto),total:formatInt64(fieldBigInt(total?.n))};
}
export async function readMasterProjectLink(tx:Transaction,subject:AuthenticatedSubject,projectId:string,customerId:string){
  await linkMaintenanceProject(tx,subject,projectId);
  const org=subject.orgId;id(customerId);
  const row=(await tx.query(sql`SELECT c.id,c.code,c.name,c.status,c.version,l.status AS link_status,l.version AS link_version,l.valid_from AS link_from,l.valid_until_exclusive AS link_until
    FROM project_customer l JOIN customer c ON c.org_id=l.org_id AND c.id=l.customer_id
    WHERE l.org_id=${org} AND l.project_id=${projectId} AND c.id=${customerId}`))[0];
  if(!row)fail(404);
  return linkMaintenanceDto(row);
}
type Changed=Readonly<{projectId:string|null;customerId:string|null;kind:string|null;beforeVersion:bigint;afterVersion:bigint;beforeStatus:string;afterStatus:string;mask:number}>;
function receipt(change:{projectId:string|null;customerId:string|null;afterVersion:bigint},replayed:boolean){
  return {id:change.customerId??change.projectId,projectId:change.projectId,customerId:change.customerId,version:formatInt64(change.afterVersion),replayed};
}
function changedMask(a:readonly [unknown,unknown,number][]):number {
  const mask=a.reduce((m,[before,after,bit])=>before===after?m:m|bit,0);
  if(mask===0)fail(422);return mask;
}
async function uniqueSystem(tx:Transaction,org:string,k:string):Promise<void>{
  if(k!=='BUSINESS'&&(await tx.query(sql`SELECT project_id FROM project_profile WHERE org_id=${org} AND kind=${k}`)).length)fail(409);
}
async function makeProfile(tx:Transaction,org:string,projectId:string,fields:Fields,beforeStatus:string,mask:number):Promise<Changed>{
  const n=required(fields,'name'),k=required(fields,'kind'),s=required(fields,'status'),from=required(fields,'validFrom'),end=optionalEnd(fields,'validUntilExclusive');
  range(from,end);await uniqueSystem(tx,org,k);
  await tx.execute(sql`INSERT INTO project_profile(org_id,project_id,name,kind,status,valid_from,valid_until_exclusive,version)
    VALUES(${org},${projectId},${n},${k},${s},${from},${end},1)`);
  return {projectId,customerId:null,kind:k,beforeVersion:0n,afterVersion:1n,beforeStatus,afterStatus:s,mask};
}
async function createProject(tx:Transaction,org:string,f:Fields):Promise<Changed>{
  const c=required(f,'code');
  if((await tx.query(sql`SELECT id FROM project WHERE org_id=${org} AND code=${c}`)).length)fail(409);
  const projectId=randomUUID();
  await tx.execute(sql`INSERT INTO project(id,org_id,code) VALUES(${projectId},${org},${c})`);
  return makeProfile(tx,org,projectId,f,'NONE',MASK.NAME|MASK.STATUS|MASK.FROM|MASK.UNTIL|MASK.KIND|MASK.CODE);
}
async function patchProject(tx:Transaction,org:string,projectId:string,f:Fields):Promise<Changed>{
  const row=await projectRow(tx,org,projectId),v=BigInt(required(f,'expectedVersion'));
  if(row.version===null){
    if(v!==0n)fail(409);
    return makeProfile(tx,org,projectId,f,'UNCONFIGURED',MASK.NAME|MASK.STATUS|MASK.FROM|MASK.UNTIL|MASK.KIND);
  }
  const old=fieldBigInt(row.version);if(v!==old)fail(409);
  const oldName=text(row,'name'),oldStatus=text(row,'status'),oldFrom=text(row,'valid_from'),oldEnd=nullable(row,'valid_until_exclusive');
  const n=patchText(f,'name',oldName),s=patchText(f,'status',oldStatus),from=patchText(f,'validFrom',oldFrom),end=patchEnd(f,oldEnd);
  range(from,end);
  const mask=changedMask([[oldName,n,MASK.NAME],[oldStatus,s,MASK.STATUS],[oldFrom,from,MASK.FROM],[oldEnd,end,MASK.UNTIL]]);
  const next=nextVersion(old);
  const rows=await tx.query(sql`UPDATE project_profile SET name=${n},status=${s},valid_from=${from},valid_until_exclusive=${end},version=${next}
    WHERE org_id=${org} AND project_id=${projectId} AND version=${old} RETURNING project_id`);
  if(rows.length!==1)fail(409);
  return {projectId,customerId:null,kind:text(row,'kind'),beforeVersion:old,afterVersion:next,beforeStatus:oldStatus,afterStatus:s,mask};
}
async function createCustomer(tx:Transaction,org:string,f:Fields):Promise<Changed>{
  const c=required(f,'code'),n=required(f,'name'),s=required(f,'status');
  if((await tx.query(sql`SELECT id FROM customer WHERE org_id=${org} AND code=${c}`)).length)fail(409);
  const customerId=randomUUID();await tx.execute(sql`INSERT INTO customer(id,org_id,code,name,status,version) VALUES(${customerId},${org},${c},${n},${s},1)`);
  return {projectId:null,customerId,kind:null,beforeVersion:0n,afterVersion:1n,beforeStatus:'NONE',afterStatus:s,mask:MASK.CODE|MASK.NAME|MASK.STATUS};
}
async function patchCustomer(tx:Transaction,org:string,customerId:string,f:Fields):Promise<Changed>{
  const row=await customerRow(tx,org,customerId),old=fieldBigInt(row.version);
  if(BigInt(required(f,'expectedVersion'))!==old)fail(409);
  const oldName=text(row,'name'),oldStatus=text(row,'status'),n=patchText(f,'name',oldName),s=patchText(f,'status',oldStatus);
  const mask=changedMask([[oldName,n,MASK.NAME],[oldStatus,s,MASK.STATUS]]),next=nextVersion(old);
  const rows=await tx.query(sql`UPDATE customer SET name=${n},status=${s},version=${next} WHERE org_id=${org} AND id=${customerId} AND version=${old} RETURNING id`);
  if(rows.length!==1)fail(409);
  return {projectId:null,customerId,kind:null,beforeVersion:old,afterVersion:next,beforeStatus:oldStatus,afterStatus:s,mask};
}
async function linkParents(tx:Transaction,org:string,pid:string,cid:string){
  const p=await projectRow(tx,org,pid),c=await customerRow(tx,org,cid);
  if(p.kind!=='BUSINESS')fail(422);
  return {p,c};
}
async function createLink(tx:Transaction,org:string,pid:string,cid:string,f:Fields):Promise<Changed>{
  const {p,c}=await linkParents(tx,org,pid,cid);
  if((await tx.query(sql`SELECT customer_id FROM project_customer WHERE org_id=${org} AND project_id=${pid} AND customer_id=${cid}`)).length)fail(409);
  if(p.status!=='ACTIVE'||c.status!=='ACTIVE')fail(422);
  const s=required(f,'status'),from=required(f,'validFrom'),end=optionalEnd(f,'validUntilExclusive');range(from,end);
  await tx.execute(sql`INSERT INTO project_customer(org_id,project_id,customer_id,status,valid_from,valid_until_exclusive,version)
    VALUES(${org},${pid},${cid},${s},${from},${end},1)`);
  return {projectId:pid,customerId:cid,kind:'BUSINESS',beforeVersion:0n,afterVersion:1n,beforeStatus:'NONE',afterStatus:s,mask:MASK.LINK|MASK.STATUS|MASK.FROM|MASK.UNTIL};
}
async function patchLink(tx:Transaction,org:string,pid:string,cid:string,f:Fields):Promise<Changed>{
  const {p,c}=await linkParents(tx,org,pid,cid);
  const row=(await tx.query(sql`SELECT status,valid_from,valid_until_exclusive,version FROM project_customer WHERE org_id=${org} AND project_id=${pid} AND customer_id=${cid}`))[0];
  if(!row)fail(404);
  const old=fieldBigInt(row.version);if(BigInt(required(f,'expectedVersion'))!==old)fail(409);
  const before=text(row,'status'),oldFrom=text(row,'valid_from'),oldEnd=nullable(row,'valid_until_exclusive');
  const s=patchText(f,'status',before),from=patchText(f,'validFrom',oldFrom),end=patchEnd(f,oldEnd);range(from,end);
  if(s==='ACTIVE'&&(p.status!=='ACTIVE'||c.status!=='ACTIVE'))fail(422);
  const mask=changedMask([[before,s,MASK.STATUS],[oldFrom,from,MASK.FROM],[oldEnd,end,MASK.UNTIL]]),next=nextVersion(old);
  const rows=await tx.query(sql`UPDATE project_customer SET status=${s},valid_from=${from},valid_until_exclusive=${end},version=${next}
    WHERE org_id=${org} AND project_id=${pid} AND customer_id=${cid} AND version=${old} RETURNING customer_id`);
  if(rows.length!==1)fail(409);
  return {projectId:pid,customerId:cid,kind:'BUSINESS',beforeVersion:old,afterVersion:next,beforeStatus:before,afterStatus:s,mask};
}
/** Trusted fixture HTTP service calls inside withWriteSession. Audit and receipt
 * are separate append-only tables, never journal/outbox. Retry rechecks permission.
 */
export async function executeMasterCommand(tx:Transaction,subject:AuthenticatedSubject,op:Operation,target:Target,body:unknown,key:unknown,requestId:string){
  const org=subject.orgId,actor=subject.userId;
  if(op==='PROJECT_CREATE'||op==='PROJECT_PATCH'||op==='LINK_CREATE'||op==='LINK_PATCH')await requireAccess(tx,subject,{orgId:org,action:'master.project.maintain'});
  if(op==='CUSTOMER_CREATE'||op==='CUSTOMER_PATCH'||op==='LINK_CREATE'||op==='LINK_PATCH')await requireAccess(tx,subject,{orgId:org,action:'master.customer.maintain'});
  if(typeof key!=='string'||key.length>128||!IDEM.test(key)||key.trim()!==key||!validId(requestId))fail(400);
  const f=normalize(op,body);
  const pid=op==='PROJECT_PATCH'||op==='LINK_CREATE'||op==='LINK_PATCH'?id(target.projectId):null;
  const cid=op==='CUSTOMER_PATCH'||op==='LINK_PATCH'?id(target.customerId):op==='LINK_CREATE'?id(f.customerId):null;
  const hash=createHash('sha256').update(JSON.stringify({op,pid,cid,fields:f})).digest('hex');
  const prior=(await tx.query(sql`SELECT m.request_hash,a.project_id,a.customer_id,a.after_version FROM master_command m JOIN master_audit_event a
    ON a.org_id=m.org_id AND a.actor_id=m.actor_id AND a.operation=m.operation AND a.id=m.audit_id
    WHERE m.org_id=${org} AND m.actor_id=${actor} AND m.operation=${op} AND m.idem_key=${key}`))[0];
  if(prior){
    if(prior.request_hash!==hash)fail(409);
    return receipt({projectId:nullable(prior,'project_id'),customerId:nullable(prior,'customer_id'),afterVersion:fieldBigInt(prior.after_version)},true);
  }
  let result:Changed;
  switch(op){
    case 'PROJECT_CREATE':result=await createProject(tx,org,f);break;
    case 'PROJECT_PATCH':result=await patchProject(tx,org,id(pid),f);break;
    case 'CUSTOMER_CREATE':result=await createCustomer(tx,org,f);break;
    case 'CUSTOMER_PATCH':result=await patchCustomer(tx,org,id(cid),f);break;
    case 'LINK_CREATE':result=await createLink(tx,org,id(pid),id(cid),f);break;
    case 'LINK_PATCH':result=await patchLink(tx,org,id(pid),id(cid),f);break;
    default:fail(400);
  }
  const auditId=randomUUID(),now=BigInt(Date.now());
  await tx.execute(sql`INSERT INTO master_audit_event(id,org_id,actor_id,request_id,operation,project_id,customer_id,project_kind,before_version,after_version,before_status,after_status,changed_mask,occurred_ms)
    VALUES(${auditId},${org},${actor},${requestId},${op},${result.projectId},${result.customerId},${result.kind},${result.beforeVersion},${result.afterVersion},${result.beforeStatus},${result.afterStatus},${result.mask},${now})`);
  await tx.execute(sql`INSERT INTO master_command(org_id,actor_id,operation,idem_key,request_hash,audit_id) VALUES(${org},${actor},${op},${key},${hash},${auditId})`);
  return receipt(result,false);
}
export type MasterOperation=Operation;
