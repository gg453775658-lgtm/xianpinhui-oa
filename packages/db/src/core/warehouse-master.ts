import { createHash,randomUUID } from 'node:crypto';
import { formatInt64 } from '@xph/contracts';
import { fieldBigInt,type Transaction } from '../connection.js';
import { sql } from '../sql.js';
import { authorize,requireAccess,projectAuthorizedRecord,type AccessGrant,type AuthenticatedSubject } from '../authorization.js';
import { MasterError } from './project-customer.js';

type Row=Readonly<Record<string,unknown>>;
type Fields=Readonly<Record<string,string|null>>;
export type WarehouseOperation='WAREHOUSE_CREATE'|'WAREHOUSE_PATCH'|'LINK_CREATE'|'LINK_PATCH';
type Target=Readonly<{warehouseId?:string;projectId?:string}>;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const CODE=/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/;
const IDEM=/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;
const MAX=(1n<<63n)-1n;
const MASK={CODE:1,NAME:2,STATUS:4,FROM:8,UNTIL:16,LINK:32} as const;
function fail(status:400|404|409|422):never{throw new MasterError(status);}
function validId(v:unknown):v is string{return typeof v==='string'&&v.length===36&&UUID.test(v);}
function id(v:unknown):string{if(!validId(v))fail(400);return v;}
function code(v:unknown):string{if(typeof v!=='string'||v.trim()!==v||v.length>64||!CODE.test(v))fail(400);return v;}
function label(v:unknown):string{
  if(typeof v!=='string'||!v||v.trim()!==v||/[\p{Cc}\p{Cs}]/u.test(v)||Array.from(v).length>120)fail(400);
  const n=v.normalize('NFC');if(Array.from(n).length>120)fail(400);return n;
}
function status(v:unknown):string{if(v!=='ACTIVE'&&v!=='INACTIVE')fail(400);return v;}
function day(v:unknown):string{
  if(typeof v!=='string'||v.length!==10||!/^\d{4}-\d{2}-\d{2}$/.test(v))fail(422);
  const y=Number(v.slice(0,4)),m=Number(v.slice(5,7)),d=Number(v.slice(8,10)),days=[31,y%4===0&&(y%100!==0||y%400===0)?29:28,31,30,31,30,31,31,30,31,30,31];
  if(y<1||m<1||m>12||d<1||d>(days[m-1]??0))fail(422);return v;
}
function today():string{const p=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()),part=(k:string)=>p.find(x=>x.type===k)?.value;return day(part('year')+'-'+part('month')+'-'+part('day'));}
function version(v:unknown,zero:boolean):string{if(typeof v!=='string'||v.trim()!==v||!(/^(0|[1-9][0-9]*)$/).test(v))fail(400);if(v.length>19)fail(422);const a=BigInt(v);if(a>MAX||(!zero&&a===0n))fail(422);return formatInt64(a);}
function nextVersion(v:bigint):bigint{if(v>=MAX)fail(409);return v+1n;}
function page(limit:number,after:string){if(!Number.isInteger(limit)||limit<1||limit>200||(after!==''&&!validId(after)))fail(400);}
function str(r:Row,k:string):string{const v=r[k];if(typeof v!=='string')throw new Error('Invalid warehouse master storage');return v;}
function nullable(r:Row,k:string):string|null{return r[k]===null?null:str(r,k);}
function n(r:Row,k:string):bigint{return fieldBigInt(r[k]);}
function req(f:Fields,k:string):string{const v=f[k];if(typeof v!=='string')fail(422);return v;}
function end(f:Fields):string|null{return f.validUntilExclusive===null?null:req(f,'validUntilExclusive');}
function val(f:Fields,k:string,old:string):string{return Object.hasOwn(f,k)?req(f,k):old;}
function range(from:string,end:string|null){if(end!==null&&end<=from)fail(422);}
function effective(r:Row,date:string):boolean{return r.status==='ACTIVE'&&typeof r.valid_from==='string'&&r.valid_from<=date&&(r.valid_until_exclusive===null||(typeof r.valid_until_exclusive==='string'&&r.valid_until_exclusive>date));}
function diff(entries:readonly [unknown,unknown,number][]):number{const mask=entries.reduce((v,[a,b,k])=>a===b?v:v|k,0);if(!mask)fail(422);return mask;}
function normalize(op:WarehouseOperation,body:unknown):Fields{
  const dates=['status','validFrom','validUntilExclusive'],profile=['name',...dates];let allowed:readonly string[],required:readonly string[];
  switch(op){
    case 'WAREHOUSE_CREATE':allowed=required=['code',...profile];break;
    case 'WAREHOUSE_PATCH':allowed=['expectedVersion',...profile];required=['expectedVersion'];break;
    case 'LINK_CREATE':allowed=required=['warehouseId',...dates];break;
    case 'LINK_PATCH':allowed=['expectedVersion',...dates];required=['expectedVersion'];break;
    default:fail(400);
  }
  if(!body||typeof body!=='object'||Array.isArray(body))fail(400);const r=body as Record<string,unknown>,keys=Object.keys(r);
  if(keys.some(k=>!allowed.includes(k))||required.some(k=>!Object.hasOwn(r,k)))fail(400);
  if(op.endsWith('PATCH')&&keys.length===1)fail(422);
  const f:Record<string,string|null>={};for(const k of keys.sort())switch(k){
    case 'code':f[k]=code(r[k]);break;
    case 'name':f[k]=label(r[k]);break;
    case 'status':f[k]=status(r[k]);break;
    case 'expectedVersion':f[k]=version(r[k],op==='WAREHOUSE_PATCH');break;
    case 'warehouseId':f[k]=id(r[k]);break;
    case 'validFrom':f[k]=day(r[k]);break;
    case 'validUntilExclusive':f[k]=r[k]===null?null:day(r[k]);break;
    default:fail(400);
  }
  if(op==='WAREHOUSE_PATCH'&&f.expectedVersion==='0'&&profile.some(k=>!Object.hasOwn(f,k)))fail(422);
  return Object.freeze(f);
}
async function warehouseRow(tx:Transaction,org:string,wid:string):Promise<Row>{
  const r=(await tx.query(sql`SELECT w.id,w.org_id,w.code,f.name,f.status,f.valid_from,f.valid_until_exclusive,f.version FROM warehouse w LEFT JOIN warehouse_profile f ON f.org_id=w.org_id AND f.warehouse_id=w.id WHERE w.org_id=${org} AND w.id=${id(wid)}`))[0];if(!r)fail(404);return r;
}
async function projectRow(tx:Transaction,org:string,pid:string):Promise<Row>{const r=(await tx.query(sql`SELECT project_id,kind,status,valid_from,valid_until_exclusive FROM project_profile WHERE org_id=${org} AND project_id=${id(pid)} AND kind IN ('BUSINESS','COMMON_POOL')`))[0];if(!r)fail(404);return r;}
async function ownerGrant(tx:Transaction,s:AuthenticatedSubject){return requireAccess(tx,s,{orgId:s.orgId,action:'master.warehouse.maintain'});}
async function linkGrant(tx:Transaction,s:AuthenticatedSubject,pid:string){await requireAccess(tx,s,{orgId:s.orgId,action:'master.project.maintain'});const grant=await ownerGrant(tx,s),p=await projectRow(tx,s.orgId,pid);return {grant,kind:str(p,'kind')};}
function profileFields(r:Row){return {id:r.id,orgId:r.org_id,code:r.code,name:r.name,status:r.status??'UNCONFIGURED',validFrom:r.valid_from,validUntilExclusive:r.valid_until_exclusive,version:r.version===null?0n:n(r,'version')};}
function linkFields(r:Row){return {linkStatus:str(r,'link_status'),linkVersion:n(r,'link_version'),linkValidFrom:str(r,'link_from'),linkValidUntilExclusive:nullable(r,'link_until')};}
function ownerDto(tx:Transaction,g:AccessGrant,r:Row){
  // ORG grant has no project/warehouse scope array; the ID is already the exact same-company anchor.
  return Object.freeze({...projectAuthorizedRecord(tx,g,{profile:'MASTER_WAREHOUSE_ADMIN',...profileFields(r)}),warehouseId:str(r,'id')});
}
function ownerLinkDto(tx:Transaction,g:AccessGrant,r:Row,pid:string,kind:string){const f=linkFields(r);return Object.freeze({...ownerDto(tx,g,r),projectId:pid,projectKind:kind,...f,linkVersion:formatInt64(f.linkVersion)});}
function projectDto(tx:Transaction,g:AccessGrant,r:Row,pid:string,kind:string){return projectAuthorizedRecord(tx,g,{profile:'MASTER_WAREHOUSE',...profileFields(r),warehouseId:r.id,projectId:pid,projectKind:kind,...linkFields(r)});}
export async function listOwnedWarehouses(tx:Transaction,s:AuthenticatedSubject,limit=20,after=''){
  page(limit,after);const grant=await ownerGrant(tx,s),org=s.orgId;
  const rows=await tx.query(sql`SELECT w.id,w.org_id,w.code,f.name,f.status,f.valid_from,f.valid_until_exclusive,f.version FROM warehouse w LEFT JOIN warehouse_profile f ON f.org_id=w.org_id AND f.warehouse_id=w.id WHERE w.org_id=${org} AND w.id>${after} ORDER BY w.id LIMIT ${limit}`);
  const c=(await tx.query(sql`SELECT COUNT(*) AS n FROM warehouse WHERE org_id=${org}`))[0];return {items:rows.map(r=>ownerDto(tx,grant,r)),total:formatInt64(n(c??{},'n'))};
}
export async function readOwnedWarehouse(tx:Transaction,s:AuthenticatedSubject,wid:string){const g=await ownerGrant(tx,s);return ownerDto(tx,g,await warehouseRow(tx,s.orgId,wid));}
async function linkRows(tx:Transaction,org:string,pid:string,after:string,limit:number,selected=''){
  return tx.query(sql`SELECT w.id,w.org_id,w.code,f.name,f.status,f.valid_from,f.valid_until_exclusive,f.version,l.status AS link_status,l.version AS link_version,l.valid_from AS link_from,l.valid_until_exclusive AS link_until
    FROM project_warehouse l JOIN warehouse_profile f ON f.org_id=l.org_id AND f.warehouse_id=l.warehouse_id JOIN warehouse w ON w.org_id=f.org_id AND w.id=f.warehouse_id
    WHERE l.org_id=${org} AND l.project_id=${pid} AND w.id>${after} AND (${selected}='' OR w.id=${selected}) ORDER BY w.id LIMIT ${limit}`);
}
export async function listOwnedWarehouseLinks(tx:Transaction,s:AuthenticatedSubject,pid:string,limit=20,after=''){
  page(limit,after);const {grant,kind}=await linkGrant(tx,s,pid),org=s.orgId,rows=await linkRows(tx,org,pid,after,limit);
  const c=(await tx.query(sql`SELECT COUNT(*) AS n FROM project_warehouse WHERE org_id=${org} AND project_id=${pid}`))[0];return {items:rows.map(r=>ownerLinkDto(tx,grant,r,pid,kind)),total:formatInt64(n(c??{},'n'))};
}
export async function readOwnedWarehouseLink(tx:Transaction,s:AuthenticatedSubject,pid:string,wid:string){id(wid);const {grant,kind}=await linkGrant(tx,s,pid),r=(await linkRows(tx,s.orgId,pid,'',1,wid))[0];if(!r)fail(404);return ownerLinkDto(tx,grant,r,pid,kind);}

/** Project prerequisite only: a matching real role must cover the project even if no warehouse is eligible.
 * The aggregate below is filtered by BOTH scopes on that same role, not by separately joined memberships.
 */
async function selectionProject(tx:Transaction,s:AuthenticatedSubject,pid:string,date:string){
  const p=await projectRow(tx,s.orgId,pid);if(!effective(p,date))fail(404);const kind=str(p,'kind');
  const permitted=await tx.query(sql`SELECT ur.role_code FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='master.warehouse.read'
    WHERE u.org_id=${s.orgId} AND u.id=${s.userId} AND u.enabled=1 AND u.auth_version=${s.authVersion}
      AND ur.role_code IN ('OWNER','FINANCE','WAREHOUSE','PURCHASER','SALESPERSON') AND (${kind}='BUSINESS' OR ur.role_code<>'SALESPERSON')
      AND (ur.role_code='OWNER' OR EXISTS(SELECT 1 FROM project_member pm WHERE pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=${pid})) LIMIT 1`);
  if(!permitted.length)fail(404);return kind;
}
async function visibleRows(tx:Transaction,s:AuthenticatedSubject,pid:string,kind:string,date:string,limit:number,after:string,selected=''){
  // Count/sample and page come from one identical SQL-filtered CTE. Even a cursor past the last row
  // retains the authorized total; any nonempty aggregate is re-authorized using its actual sample below.
  const rows=await tx.query(sql`WITH eligible AS (
    SELECT w.id,w.org_id,w.code,f.name,f.status,f.valid_from,f.valid_until_exclusive,f.version,l.status AS link_status,l.version AS link_version,l.valid_from AS link_from,l.valid_until_exclusive AS link_until
    FROM project_warehouse l JOIN warehouse_profile f ON f.org_id=l.org_id AND f.warehouse_id=l.warehouse_id JOIN warehouse w ON w.org_id=f.org_id AND w.id=f.warehouse_id
    WHERE l.org_id=${s.orgId} AND l.project_id=${pid} AND l.status='ACTIVE' AND f.status='ACTIVE' AND l.valid_from<=${date} AND (l.valid_until_exclusive IS NULL OR l.valid_until_exclusive>${date})
      AND f.valid_from<=${date} AND (f.valid_until_exclusive IS NULL OR f.valid_until_exclusive>${date})
      AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='master.warehouse.read'
        WHERE u.org_id=l.org_id AND u.id=${s.userId} AND u.enabled=1 AND u.auth_version=${s.authVersion}
          AND ur.role_code IN ('OWNER','FINANCE','WAREHOUSE','PURCHASER','SALESPERSON') AND (${kind}='BUSINESS' OR ur.role_code<>'SALESPERSON')
          AND (ur.role_code='OWNER' OR (EXISTS(SELECT 1 FROM project_member pm WHERE pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=l.project_id)
            AND EXISTS(SELECT 1 FROM warehouse_member wm WHERE wm.org_id=ur.org_id AND wm.user_id=ur.user_id AND wm.role_code=ur.role_code AND wm.warehouse_id=w.id))))
    ) SELECT v.id,v.org_id,v.code,v.name,v.status,v.valid_from,v.valid_until_exclusive,v.version,v.link_status,v.link_version,v.link_from,v.link_until,c.total,c.sample
    FROM (SELECT COUNT(*) AS total,MIN(id) AS sample FROM eligible) c
      LEFT JOIN (SELECT * FROM eligible WHERE id>${after} AND (${selected}='' OR id=${selected}) ORDER BY id LIMIT ${limit}) v ON 1=1 ORDER BY v.id`);
  if(!rows[0])throw new Error('Warehouse candidate aggregate missing');return {rows:rows.filter(r=>r.id!==null),total:n(rows[0],'total'),sample:nullable(rows[0],'sample')};
}
async function grantWarehouse(tx:Transaction,s:AuthenticatedSubject,pid:string,wid:string,kind:string){
  const grant=await authorize(tx,s,{orgId:s.orgId,action:'master.warehouse.read',projectIds:[pid],warehouseIds:[wid]});
  if(!grant||(kind==='COMMON_POOL'&&!grant.roles.some(r=>r==='OWNER'||r==='FINANCE'||r==='WAREHOUSE'||r==='PURCHASER')))fail(404);return grant;
}
export async function listProjectWarehouses(tx:Transaction,s:AuthenticatedSubject,pid:string,limit=20,after=''){
  page(limit,after);const date=today(),kind=await selectionProject(tx,s,pid,date),found=await visibleRows(tx,s,pid,kind,date,limit,after);
  if(found.total>0n){if(found.sample===null)throw new Error('Missing authorized sample');await grantWarehouse(tx,s,pid,id(found.sample),kind);}
  const items=[];for(const r of found.rows){const grant=await grantWarehouse(tx,s,pid,id(r.id),kind);items.push(projectDto(tx,grant,r,pid,kind));}
  return {items,total:formatInt64(found.total)};
}
export async function readProjectWarehouse(tx:Transaction,s:AuthenticatedSubject,pid:string,wid:string){
  id(wid);const date=today(),kind=await selectionProject(tx,s,pid,date),grant=await grantWarehouse(tx,s,pid,wid,kind),r=(await visibleRows(tx,s,pid,kind,date,1,'',wid)).rows[0];if(!r)fail(404);return projectDto(tx,grant,r,pid,kind);
}

type Change={warehouseId:string;projectId:string|null;projectKind:string|null;beforeVersion:bigint;afterVersion:bigint;beforeStatus:string;afterStatus:string;mask:number};
function change(wid:string,beforeVersion:bigint,afterVersion:bigint,beforeStatus:string,afterStatus:string,mask:number,pid:string|null=null,kind:string|null=null):Change{return {warehouseId:wid,projectId:pid,projectKind:kind,beforeVersion,afterVersion,beforeStatus,afterStatus,mask};}
async function initialProfile(tx:Transaction,org:string,wid:string,f:Fields,before:string,mask:number){
  const name=req(f,'name'),s=req(f,'status'),from=req(f,'validFrom'),until=end(f);range(from,until);
  await tx.execute(sql`INSERT INTO warehouse_profile(org_id,warehouse_id,name,status,valid_from,valid_until_exclusive,version) VALUES(${org},${wid},${name},${s},${from},${until},1)`);
  return change(wid,0n,1n,before,s,mask);
}
async function createWarehouse(tx:Transaction,org:string,f:Fields):Promise<Change>{
  const c=req(f,'code'),wid=randomUUID();if((await tx.query(sql`SELECT id FROM warehouse WHERE org_id=${org} AND code=${c}`)).length)fail(409);
  await tx.execute(sql`INSERT INTO warehouse(id,org_id,code) VALUES(${wid},${org},${c})`);
  return initialProfile(tx,org,wid,f,'NONE',MASK.CODE|MASK.NAME|MASK.STATUS|MASK.FROM|MASK.UNTIL);
}
async function patchWarehouse(tx:Transaction,org:string,wid:string,f:Fields):Promise<Change>{
  const r=await warehouseRow(tx,org,wid),expected=BigInt(req(f,'expectedVersion'));
  if(r.version===null){if(expected!==0n)fail(409);return initialProfile(tx,org,wid,f,'UNCONFIGURED',MASK.NAME|MASK.STATUS|MASK.FROM|MASK.UNTIL);}
  const v=n(r,'version');if(v!==expected)fail(409);const oldName=str(r,'name'),oldStatus=str(r,'status'),oldFrom=str(r,'valid_from'),oldEnd=nullable(r,'valid_until_exclusive');
  const name=val(f,'name',oldName),s=val(f,'status',oldStatus),from=val(f,'validFrom',oldFrom),until=Object.hasOwn(f,'validUntilExclusive')?end(f):oldEnd;range(from,until);
  const mask=diff([[oldName,name,MASK.NAME],[oldStatus,s,MASK.STATUS],[oldFrom,from,MASK.FROM],[oldEnd,until,MASK.UNTIL]]),next=nextVersion(v);
  const rows=await tx.query(sql`UPDATE warehouse_profile SET name=${name},status=${s},valid_from=${from},valid_until_exclusive=${until},version=${next} WHERE org_id=${org} AND warehouse_id=${wid} AND version=${v} RETURNING warehouse_id`);
  if(rows.length!==1)fail(409);return change(wid,v,next,oldStatus,s,mask);
}
async function writeLink(tx:Transaction,org:string,pid:string,wid:string,f:Fields,create:boolean):Promise<Change>{
  const p=await projectRow(tx,org,pid),w=await warehouseRow(tx,org,wid);if(w.version===null)fail(404);
  const kind=str(p,'kind'),active=p.status==='ACTIVE'&&w.status==='ACTIVE',r=(await tx.query(sql`SELECT status,valid_from,valid_until_exclusive,version FROM project_warehouse WHERE org_id=${org} AND project_id=${pid} AND warehouse_id=${wid}`))[0];
  if(create){
    if(r)fail(409);if(!active)fail(422);const s=req(f,'status'),from=req(f,'validFrom'),until=end(f);range(from,until);
    await tx.execute(sql`INSERT INTO project_warehouse(org_id,project_id,warehouse_id,status,valid_from,valid_until_exclusive,version) VALUES(${org},${pid},${wid},${s},${from},${until},1)`);
    return change(wid,0n,1n,'NONE',s,MASK.LINK|MASK.STATUS|MASK.FROM|MASK.UNTIL,pid,kind);
  }
  if(!r)fail(404);const v=n(r,'version');if(v!==BigInt(req(f,'expectedVersion')))fail(409);
  const oldStatus=str(r,'status'),oldFrom=str(r,'valid_from'),oldEnd=nullable(r,'valid_until_exclusive'),s=val(f,'status',oldStatus),from=val(f,'validFrom',oldFrom),until=Object.hasOwn(f,'validUntilExclusive')?end(f):oldEnd;range(from,until);if(s==='ACTIVE'&&!active)fail(422);
  const mask=diff([[oldStatus,s,MASK.STATUS],[oldFrom,from,MASK.FROM],[oldEnd,until,MASK.UNTIL]]),next=nextVersion(v),rows=await tx.query(sql`UPDATE project_warehouse SET status=${s},valid_from=${from},valid_until_exclusive=${until},version=${next} WHERE org_id=${org} AND project_id=${pid} AND warehouse_id=${wid} AND version=${v} RETURNING warehouse_id`);
  if(rows.length!==1)fail(409);return change(wid,v,next,oldStatus,s,mask,pid,kind);
}
function receipt(op:WarehouseOperation,c:Pick<Change,'warehouseId'|'projectId'|'afterVersion'>,replayed:boolean){return {warehouseId:c.warehouseId,projectId:c.projectId,version:formatInt64(c.afterVersion),versionType:op.startsWith('WAREHOUSE_')?'WAREHOUSE':'PROJECT_LINK',replayed};}
/** Verified session, owner authority, version CAS, audit and receipt in one transaction. */
export async function executeWarehouseCommand(tx:Transaction,s:AuthenticatedSubject,op:WarehouseOperation,target:Target,body:unknown,key:unknown,requestId:string){
  const org=s.orgId,actor=s.userId;if(op==='LINK_CREATE'||op==='LINK_PATCH')await requireAccess(tx,s,{orgId:org,action:'master.project.maintain'});await ownerGrant(tx,s);
  if(typeof key!=='string'||key.length>128||key.trim()!==key||!IDEM.test(key)||!validId(requestId))fail(400);
  const f=normalize(op,body),pid=op.startsWith('LINK_')?id(target.projectId):null,wid=op==='WAREHOUSE_CREATE'?null:op==='LINK_CREATE'?id(f.warehouseId):id(target.warehouseId);
  const hash=createHash('sha256').update(JSON.stringify({org,actor,op,pid,wid,fields:f})).digest('hex');
  const prior=(await tx.query(sql`SELECT m.request_hash,a.warehouse_id,a.project_id,a.after_version FROM warehouse_master_command m JOIN warehouse_master_audit_event a ON a.org_id=m.org_id AND a.actor_id=m.actor_id AND a.operation=m.operation AND a.id=m.audit_id WHERE m.org_id=${org} AND m.actor_id=${actor} AND m.operation=${op} AND m.idem_key=${key}`))[0];
  if(prior){if(prior.request_hash!==hash)fail(409);return receipt(op,{warehouseId:str(prior,'warehouse_id'),projectId:nullable(prior,'project_id'),afterVersion:n(prior,'after_version')},true);}
  let c:Change;switch(op){case 'WAREHOUSE_CREATE':c=await createWarehouse(tx,org,f);break;case 'WAREHOUSE_PATCH':c=await patchWarehouse(tx,org,id(wid),f);break;case 'LINK_CREATE':case 'LINK_PATCH':c=await writeLink(tx,org,id(pid),id(wid),f,op==='LINK_CREATE');break;default:fail(400);}
  const audit=randomUUID();await tx.execute(sql`INSERT INTO warehouse_master_audit_event(id,org_id,actor_id,request_id,operation,warehouse_id,project_id,project_kind,before_version,after_version,before_status,after_status,changed_mask,occurred_ms) VALUES(${audit},${org},${actor},${requestId},${op},${c.warehouseId},${c.projectId},${c.projectKind},${c.beforeVersion},${c.afterVersion},${c.beforeStatus},${c.afterStatus},${c.mask},${BigInt(Date.now())})`);
  await tx.execute(sql`INSERT INTO warehouse_master_command(org_id,actor_id,operation,idem_key,request_hash,audit_id) VALUES(${org},${actor},${op},${key},${hash},${audit})`);return receipt(op,c,false);
}
