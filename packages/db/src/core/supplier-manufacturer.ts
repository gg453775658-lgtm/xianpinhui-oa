import { createHash,randomUUID } from 'node:crypto';
import { formatInt64 } from '@xph/contracts';
import { fieldBigInt,type Transaction } from '../connection.js';
import { sql } from '../sql.js';
import { authorize,requireAccess,projectAuthorizedRecord,type AccessGrant,type AuthenticatedSubject } from '../authorization.js';
import { MasterError } from './project-customer.js';

type Row=Readonly<Record<string,unknown>>;
type Fields=Readonly<Record<string,string|null>>;
export type PartyKind='supplier'|'manufacturer';
export type PartyOperation='SUPPLIER_CREATE'|'SUPPLIER_PATCH'|'MANUFACTURER_CREATE'|'MANUFACTURER_PATCH'|'PROJECT_LINK_CREATE'|'PROJECT_LINK_PATCH'|'CHANNEL_LINK_CREATE'|'CHANNEL_LINK_PATCH';
type Target=Readonly<{supplierId?:string;manufacturerId?:string;projectId?:string}>;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const CODE=/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/;
const IDEM=/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;
const MAX=(1n<<63n)-1n;
const MASK={CODE:1,NAME:2,STATUS:4,FROM:8,UNTIL:16,LINK:32} as const;
function fail(status:400|404|409|422):never{throw new MasterError(status);}
function validId(v:unknown):v is string{return typeof v==='string'&&v.length===36&&UUID.test(v);}
function id(v:unknown):string{if(!validId(v))fail(400);return v;}
function code(v:unknown):string{if(typeof v!=='string'||v.length>64||v.trim()!==v||!CODE.test(v))fail(400);return v;}
function displayName(v:unknown):string{
  if(typeof v!=='string'||v.trim()!==v||!v||/[\p{Cc}\p{Cs}]/u.test(v)||Array.from(v).length>120)fail(400);
  const n=v.normalize('NFC');if(Array.from(n).length>120)fail(400);return n;
}
function status(v:unknown):string{if(v!=='ACTIVE'&&v!=='INACTIVE')fail(400);return v;}
function day(v:unknown):string{
  if(typeof v!=='string'||v.length!==10||!/^\d{4}-\d{2}-\d{2}$/.test(v))fail(422);
  const y=Number(v.slice(0,4)),m=Number(v.slice(5,7)),d=Number(v.slice(8,10)),days=[31,y%4===0&&(y%100!==0||y%400===0)?29:28,31,30,31,30,31,31,30,31,30,31];
  if(y<1||m<1||m>12||d<1||d>(days[m-1]??0))fail(422);return v;
}
function today():string{
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const p=(k:string)=>parts.find(x=>x.type===k)?.value;
  return day(p('year')+'-'+p('month')+'-'+p('day'));
}
function version(v:unknown):string{
  if(typeof v!=='string'||v.trim()!==v||!(/^(0|[1-9][0-9]*)$/).test(v))fail(400);if(v.length>19)fail(422);
  const a=BigInt(v);if(a<1n||a>MAX)fail(422);return formatInt64(a);
}
function nextVersion(v:bigint):bigint{if(v>=MAX)fail(409);return v+1n;}
function page(limit:number,after:string){if(!Number.isInteger(limit)||limit<1||limit>200||(after!==''&&!validId(after)))fail(400);}
function str(r:Row,k:string):string{if(typeof r[k]!=='string')throw new Error('Invalid party master storage');return r[k] as string;}
function nullable(r:Row,k:string):string|null{return r[k]===null?null:str(r,k);}
function n(r:Row,k:string):bigint{return fieldBigInt(r[k]);}
function req(f:Fields,k:string):string{const v=f[k];if(typeof v!=='string')fail(422);return v;}
function end(f:Fields):string|null{return f.validUntilExclusive===null?null:req(f,'validUntilExclusive');}
function pick(f:Fields,k:string,v:string):string{return Object.hasOwn(f,k)?req(f,k):v;}
function range(from:string,until:string|null){if(until!==null&&until<=from)fail(422);}
function effective(r:Row,date:string):boolean{return r.status==='ACTIVE'&&typeof r.valid_from==='string'&&r.valid_from<=date&&(r.valid_until_exclusive===null||(typeof r.valid_until_exclusive==='string'&&r.valid_until_exclusive>date));}
function diff(entries:readonly [unknown,unknown,number][]):number{const m=entries.reduce((mask,[a,b,bit])=>a===b?mask:mask|bit,0);if(!m)fail(422);return m;}
function normalize(op:PartyOperation,body:unknown):Fields{
  const relation=['status','validFrom','validUntilExclusive'];let allowed:readonly string[],required:readonly string[];
  switch(op){
    case 'SUPPLIER_CREATE':case 'MANUFACTURER_CREATE':allowed=required=['code','name','status'];break;
    case 'SUPPLIER_PATCH':case 'MANUFACTURER_PATCH':allowed=['expectedVersion','name','status'];required=['expectedVersion'];break;
    case 'PROJECT_LINK_CREATE':allowed=required=['supplierId',...relation];break;
    case 'CHANNEL_LINK_CREATE':allowed=required=['manufacturerId',...relation];break;
    case 'PROJECT_LINK_PATCH':case 'CHANNEL_LINK_PATCH':allowed=['expectedVersion',...relation];required=['expectedVersion'];break;
    default:fail(400);
  }
  if(!body||typeof body!=='object'||Array.isArray(body))fail(400);
  const r=body as Record<string,unknown>,keys=Object.keys(r);if(keys.some(k=>!allowed.includes(k))||required.some(k=>!Object.hasOwn(r,k)))fail(400);
  if(op.endsWith('PATCH')&&keys.length===1)fail(422);
  const out:Record<string,string|null>={};for(const k of keys.sort())switch(k){
    case 'code':out[k]=code(r[k]);break;
    case 'name':out[k]=displayName(r[k]);break;
    case 'status':out[k]=status(r[k]);break;
    case 'expectedVersion':out[k]=version(r[k]);break;
    case 'supplierId':case 'manufacturerId':out[k]=id(r[k]);break;
    case 'validFrom':out[k]=day(r[k]);break;
    case 'validUntilExclusive':out[k]=r[k]===null?null:day(r[k]);break;
    default:fail(400);
  }
  return Object.freeze(out);
}
function checkKind(k:PartyKind){if(k!=='supplier'&&k!=='manufacturer')fail(400);}
async function partyRow(tx:Transaction,org:string,k:PartyKind,pid:string):Promise<Row>{
  checkKind(k);id(pid);
  const rows=k==='supplier'?await tx.query(sql`SELECT id,org_id,code,name,status,version FROM supplier WHERE org_id=${org} AND id=${pid}`):await tx.query(sql`SELECT id,org_id,code,name,status,version FROM manufacturer WHERE org_id=${org} AND id=${pid}`);
  if(!rows[0])fail(404);return rows[0];
}
async function projectRow(tx:Transaction,org:string,pid:string):Promise<Row>{
  const r=(await tx.query(sql`SELECT project_id,kind,status,valid_from,valid_until_exclusive FROM project_profile WHERE org_id=${org} AND project_id=${id(pid)} AND kind IN ('BUSINESS','COMMON_POOL')`))[0];if(!r)fail(404);return r;
}
async function ownerGrant(tx:Transaction,s:AuthenticatedSubject){return requireAccess(tx,s,{orgId:s.orgId,action:'master.party.maintain'});}
async function projectMaintenanceGrant(tx:Transaction,s:AuthenticatedSubject,pid:string){
  await requireAccess(tx,s,{orgId:s.orgId,action:'master.project.maintain'});const grant=await ownerGrant(tx,s),project=await projectRow(tx,s.orgId,pid);return {grant,kind:str(project,'kind')};
}
async function supplierGrant(tx:Transaction,s:AuthenticatedSubject,pid:string,date:string){
  const grant=await authorize(tx,s,{orgId:s.orgId,action:'supplier.read',projectIds:[id(pid)]});if(!grant)fail(404);
  const p=await projectRow(tx,s.orgId,pid);if(!effective(p,date))fail(404);return {grant,kind:str(p,'kind')};
}
function entity(k:PartyKind,r:Row){return {orgId:r.org_id,id:r.id,...(k==='supplier'?{supplierId:r.id}:{manufacturerId:r.id}),code:r.code,name:r.name,status:r.status,version:n(r,'version')};}
function linkFields(r:Row){return {linkStatus:str(r,'link_status'),linkVersion:n(r,'link_version'),linkValidFrom:str(r,'link_from'),linkValidUntilExclusive:nullable(r,'link_until')};}
function channelFields(r:Row){return {channelStatus:str(r,'channel_status'),channelVersion:n(r,'channel_version'),channelValidFrom:str(r,'channel_from'),channelValidUntilExclusive:nullable(r,'channel_until')};}
function ownerDto(tx:Transaction,g:AccessGrant,k:PartyKind,r:Row){return projectAuthorizedRecord(tx,g,{profile:'MASTER_PARTY_ADMIN',...entity(k,r)});}
function ownerChannelDto(tx:Transaction,g:AccessGrant,r:Row,sid:string){return projectAuthorizedRecord(tx,g,{profile:'MASTER_PARTY_ADMIN',...entity('manufacturer',r),supplierId:sid,...channelFields(r)});}
function ownerProjectDto(tx:Transaction,g:AccessGrant,r:Row,pid:string,kind:string){
  const f=linkFields(r);return Object.freeze({...ownerDto(tx,g,'supplier',r),projectId:pid,projectKind:kind,...f,linkVersion:formatInt64(f.linkVersion)});
}
function projectDto(tx:Transaction,g:AccessGrant,r:Row,pid:string,kind:string){return projectAuthorizedRecord(tx,g,{profile:'SUPPLIER',...entity('supplier',r),projectId:pid,projectKind:kind,...linkFields(r)});}
function manufacturerDto(tx:Transaction,g:AccessGrant,r:Row,supplier:Row,pid:string,kind:string){
  return projectAuthorizedRecord(tx,g,{profile:'SUPPLIER',...entity('manufacturer',r),supplierId:supplier.id,projectId:pid,projectKind:kind,...linkFields(supplier),...channelFields(r)});
}
export async function listOwnedParties(tx:Transaction,s:AuthenticatedSubject,k:PartyKind,limit=20,after=''){
  checkKind(k);page(limit,after);const grant=await ownerGrant(tx,s),org=s.orgId;
  const rows=k==='supplier'?await tx.query(sql`SELECT id,org_id,code,name,status,version FROM supplier WHERE org_id=${org} AND id>${after} ORDER BY id LIMIT ${limit}`):await tx.query(sql`SELECT id,org_id,code,name,status,version FROM manufacturer WHERE org_id=${org} AND id>${after} ORDER BY id LIMIT ${limit}`);
  const count=(k==='supplier'?await tx.query(sql`SELECT COUNT(*) AS n FROM supplier WHERE org_id=${org}`):await tx.query(sql`SELECT COUNT(*) AS n FROM manufacturer WHERE org_id=${org}`))[0];
  return {items:rows.map(r=>ownerDto(tx,grant,k,r)),total:formatInt64(n(count??{},'n'))};
}
export async function readOwnedParty(tx:Transaction,s:AuthenticatedSubject,k:PartyKind,partyId:string){const grant=await ownerGrant(tx,s);return ownerDto(tx,grant,k,await partyRow(tx,s.orgId,k,partyId));}
async function supplierRows(tx:Transaction,org:string,pid:string,date:string,after:string,limit:number,selected=''){
  // Only owner maintenance passes an empty date. Ordinary procurement always passes today's trusted business date.
  return tx.query(sql`SELECT s.id,s.org_id,s.code,s.name,s.status,s.version,l.status AS link_status,l.version AS link_version,l.valid_from AS link_from,l.valid_until_exclusive AS link_until
    FROM project_supplier l JOIN supplier s ON s.org_id=l.org_id AND s.id=l.supplier_id
    WHERE l.org_id=${org} AND l.project_id=${pid} AND s.id>${after} AND (${selected}='' OR s.id=${selected})
      AND (${date}='' OR (s.status='ACTIVE' AND l.status='ACTIVE' AND l.valid_from<=${date} AND (l.valid_until_exclusive IS NULL OR l.valid_until_exclusive>${date}))) ORDER BY s.id LIMIT ${limit}`);
}
async function supplierCount(tx:Transaction,org:string,pid:string,date:string){
  const c=(await tx.query(sql`SELECT COUNT(*) AS n FROM project_supplier l JOIN supplier s ON s.org_id=l.org_id AND s.id=l.supplier_id
    WHERE l.org_id=${org} AND l.project_id=${pid} AND (${date}='' OR (s.status='ACTIVE' AND l.status='ACTIVE' AND l.valid_from<=${date} AND (l.valid_until_exclusive IS NULL OR l.valid_until_exclusive>${date})))`))[0];return formatInt64(n(c??{},'n'));
}
async function selectedSupplier(tx:Transaction,s:AuthenticatedSubject,pid:string,sid:string,date:string){
  id(sid);const {grant,kind}=await supplierGrant(tx,s,pid,date),r=(await supplierRows(tx,s.orgId,pid,date,'',1,sid))[0];if(!r)fail(404);return {grant,kind,row:r};
}
export async function listOwnedProjectSuppliers(tx:Transaction,s:AuthenticatedSubject,pid:string,limit=20,after=''){
  page(limit,after);const {grant,kind}=await projectMaintenanceGrant(tx,s,pid),org=s.orgId,rows=await supplierRows(tx,org,pid,'',after,limit);
  return {items:rows.map(r=>ownerProjectDto(tx,grant,r,pid,kind)),total:await supplierCount(tx,org,pid,'')};
}
export async function readOwnedProjectSupplier(tx:Transaction,s:AuthenticatedSubject,pid:string,sid:string){
  id(sid);const {grant,kind}=await projectMaintenanceGrant(tx,s,pid),r=(await supplierRows(tx,s.orgId,pid,'','',1,sid))[0];if(!r)fail(404);return ownerProjectDto(tx,grant,r,pid,kind);
}
export async function listProjectSuppliers(tx:Transaction,s:AuthenticatedSubject,pid:string,limit=20,after=''){
  page(limit,after);const date=today(),{grant,kind}=await supplierGrant(tx,s,pid,date),org=s.orgId,rows=await supplierRows(tx,org,pid,date,after,limit);
  return {items:rows.map(r=>projectDto(tx,grant,r,pid,kind)),total:await supplierCount(tx,org,pid,date)};
}
export async function readProjectSupplier(tx:Transaction,s:AuthenticatedSubject,pid:string,sid:string){const {grant,kind,row}=await selectedSupplier(tx,s,pid,sid,today());return projectDto(tx,grant,row,pid,kind);}
async function channelRows(tx:Transaction,org:string,sid:string,date:string,after:string,limit:number,selected=''){
  return tx.query(sql`SELECT m.id,m.org_id,m.code,m.name,m.status,m.version,c.status AS channel_status,c.version AS channel_version,c.valid_from AS channel_from,c.valid_until_exclusive AS channel_until
    FROM supplier_manufacturer c JOIN manufacturer m ON m.org_id=c.org_id AND m.id=c.manufacturer_id
    WHERE c.org_id=${org} AND c.supplier_id=${sid} AND m.id>${after} AND (${selected}='' OR m.id=${selected})
      AND (${date}='' OR (m.status='ACTIVE' AND c.status='ACTIVE' AND c.valid_from<=${date} AND (c.valid_until_exclusive IS NULL OR c.valid_until_exclusive>${date}))) ORDER BY m.id LIMIT ${limit}`);
}
async function channelCount(tx:Transaction,org:string,sid:string,date:string){
  const c=(await tx.query(sql`SELECT COUNT(*) AS n FROM supplier_manufacturer c JOIN manufacturer m ON m.org_id=c.org_id AND m.id=c.manufacturer_id
    WHERE c.org_id=${org} AND c.supplier_id=${sid} AND (${date}='' OR (m.status='ACTIVE' AND c.status='ACTIVE' AND c.valid_from<=${date} AND (c.valid_until_exclusive IS NULL OR c.valid_until_exclusive>${date})))`))[0];return formatInt64(n(c??{},'n'));
}
export async function listOwnedManufacturerLinks(tx:Transaction,s:AuthenticatedSubject,sid:string,limit=20,after=''){
  page(limit,after);const grant=await ownerGrant(tx,s),org=s.orgId;await partyRow(tx,org,'supplier',sid);const rows=await channelRows(tx,org,sid,'',after,limit);
  return {items:rows.map(r=>ownerChannelDto(tx,grant,r,sid)),total:await channelCount(tx,org,sid,'')};
}
export async function readOwnedManufacturerLink(tx:Transaction,s:AuthenticatedSubject,sid:string,mid:string){
  id(mid);const grant=await ownerGrant(tx,s),org=s.orgId;await partyRow(tx,org,'supplier',sid);const r=(await channelRows(tx,org,sid,'','',1,mid))[0];if(!r)fail(404);return ownerChannelDto(tx,grant,r,sid);
}
export async function listScopedManufacturers(tx:Transaction,s:AuthenticatedSubject,pid:string,sid:string,limit=20,after=''){
  page(limit,after);const date=today(),{grant,kind,row:supplier}=await selectedSupplier(tx,s,pid,sid,date),org=s.orgId,rows=await channelRows(tx,org,sid,date,after,limit);
  return {items:rows.map(r=>manufacturerDto(tx,grant,r,supplier,pid,kind)),total:await channelCount(tx,org,sid,date)};
}
export async function readScopedManufacturer(tx:Transaction,s:AuthenticatedSubject,pid:string,sid:string,mid:string){
  id(mid);const date=today(),{grant,kind,row:supplier}=await selectedSupplier(tx,s,pid,sid,date),r=(await channelRows(tx,s.orgId,sid,date,'',1,mid))[0];if(!r)fail(404);return manufacturerDto(tx,grant,r,supplier,pid,kind);
}

type Change={supplierId:string|null;manufacturerId:string|null;projectId:string|null;projectKind:string|null;beforeVersion:bigint;afterVersion:bigint;beforeStatus:string;afterStatus:string;mask:number};
function change(beforeVersion:bigint,afterVersion:bigint,beforeStatus:string,afterStatus:string,mask:number,scope:Pick<Change,'supplierId'|'manufacturerId'|'projectId'|'projectKind'>):Change{return {beforeVersion,afterVersion,beforeStatus,afterStatus,mask,...scope};}
function partyScope(k:PartyKind,pid:string){return {supplierId:k==='supplier'?pid:null,manufacturerId:k==='manufacturer'?pid:null,projectId:null,projectKind:null};}
async function createParty(tx:Transaction,org:string,k:PartyKind,f:Fields):Promise<Change>{
  const pid=randomUUID(),c=req(f,'code'),name=req(f,'name'),s=req(f,'status');
  if(k==='supplier'){
    if((await tx.query(sql`SELECT id FROM supplier WHERE org_id=${org} AND code=${c}`)).length)fail(409);
    await tx.execute(sql`INSERT INTO supplier(id,org_id,code,name,status,version) VALUES(${pid},${org},${c},${name},${s},1)`);
  }else{
    if((await tx.query(sql`SELECT id FROM manufacturer WHERE org_id=${org} AND code=${c}`)).length)fail(409);
    await tx.execute(sql`INSERT INTO manufacturer(id,org_id,code,name,status,version) VALUES(${pid},${org},${c},${name},${s},1)`);
  }
  return change(0n,1n,'NONE',s,MASK.CODE|MASK.NAME|MASK.STATUS,partyScope(k,pid));
}
async function patchParty(tx:Transaction,org:string,k:PartyKind,pid:string,f:Fields):Promise<Change>{
  const r=await partyRow(tx,org,k,pid),v=n(r,'version');if(v!==BigInt(req(f,'expectedVersion')))fail(409);
  const oldName=str(r,'name'),oldStatus=str(r,'status'),name=pick(f,'name',oldName),s=pick(f,'status',oldStatus),mask=diff([[oldName,name,MASK.NAME],[oldStatus,s,MASK.STATUS]]),next=nextVersion(v);
  const rows=k==='supplier'?await tx.query(sql`UPDATE supplier SET name=${name},status=${s},version=${next} WHERE org_id=${org} AND id=${pid} AND version=${v} RETURNING id`):await tx.query(sql`UPDATE manufacturer SET name=${name},status=${s},version=${next} WHERE org_id=${org} AND id=${pid} AND version=${v} RETURNING id`);
  if(rows.length!==1)fail(409);return change(v,next,oldStatus,s,mask,partyScope(k,pid));
}
async function writeRelation(tx:Transaction,org:string,sid:string,otherId:string,project:boolean,create:boolean,f:Fields):Promise<Change>{
  const supplier=await partyRow(tx,org,'supplier',sid),other=project?await projectRow(tx,org,otherId):await partyRow(tx,org,'manufacturer',otherId);
  const scope={supplierId:sid,manufacturerId:project?null:otherId,projectId:project?otherId:null,projectKind:project?str(other,'kind'):null},parentsActive=supplier.status==='ACTIVE'&&other.status==='ACTIVE';
  const rows=project?await tx.query(sql`SELECT status,valid_from,valid_until_exclusive,version FROM project_supplier WHERE org_id=${org} AND project_id=${otherId} AND supplier_id=${sid}`):await tx.query(sql`SELECT status,valid_from,valid_until_exclusive,version FROM supplier_manufacturer WHERE org_id=${org} AND supplier_id=${sid} AND manufacturer_id=${otherId}`);
  const r=rows[0];
  if(create){
    if(r)fail(409);if(!parentsActive)fail(422);const s=req(f,'status'),from=req(f,'validFrom'),until=end(f);range(from,until);
    if(project)await tx.execute(sql`INSERT INTO project_supplier(org_id,project_id,supplier_id,status,valid_from,valid_until_exclusive,version) VALUES(${org},${otherId},${sid},${s},${from},${until},1)`);
    else await tx.execute(sql`INSERT INTO supplier_manufacturer(org_id,supplier_id,manufacturer_id,status,valid_from,valid_until_exclusive,version) VALUES(${org},${sid},${otherId},${s},${from},${until},1)`);
    return change(0n,1n,'NONE',s,MASK.LINK|MASK.STATUS|MASK.FROM|MASK.UNTIL,scope);
  }
  if(!r)fail(404);const v=n(r,'version');if(v!==BigInt(req(f,'expectedVersion')))fail(409);
  const oldStatus=str(r,'status'),oldFrom=str(r,'valid_from'),oldEnd=nullable(r,'valid_until_exclusive'),s=pick(f,'status',oldStatus),from=pick(f,'validFrom',oldFrom),until=Object.hasOwn(f,'validUntilExclusive')?end(f):oldEnd;
  range(from,until);if(s==='ACTIVE'&&!parentsActive)fail(422);
  const mask=diff([[oldStatus,s,MASK.STATUS],[oldFrom,from,MASK.FROM],[oldEnd,until,MASK.UNTIL]]),next=nextVersion(v);
  const updated=project?await tx.query(sql`UPDATE project_supplier SET status=${s},valid_from=${from},valid_until_exclusive=${until},version=${next} WHERE org_id=${org} AND project_id=${otherId} AND supplier_id=${sid} AND version=${v} RETURNING supplier_id`):await tx.query(sql`UPDATE supplier_manufacturer SET status=${s},valid_from=${from},valid_until_exclusive=${until},version=${next} WHERE org_id=${org} AND supplier_id=${sid} AND manufacturer_id=${otherId} AND version=${v} RETURNING manufacturer_id`);
  if(updated.length!==1)fail(409);return change(v,next,oldStatus,s,mask,scope);
}
function receipt(op:PartyOperation,c:Pick<Change,'supplierId'|'manufacturerId'|'projectId'|'afterVersion'>,replayed:boolean){
  return {supplierId:c.supplierId,manufacturerId:c.manufacturerId,projectId:c.projectId,version:formatInt64(c.afterVersion),versionType:op.startsWith('SUPPLIER_')?'SUPPLIER':op.startsWith('MANUFACTURER_')?'MANUFACTURER':op.startsWith('PROJECT_LINK_')?'PROJECT_LINK':'CHANNEL_LINK',replayed};
}
/** Authorize canonical maintenance, not old supplier.maintain or mere channel existence. */
export async function executePartyCommand(tx:Transaction,s:AuthenticatedSubject,op:PartyOperation,target:Target,body:unknown,key:unknown,requestId:string){
  const org=s.orgId,actor=s.userId;
  if(op==='PROJECT_LINK_CREATE'||op==='PROJECT_LINK_PATCH')await requireAccess(tx,s,{orgId:org,action:'master.project.maintain'});
  await ownerGrant(tx,s);
  if(typeof key!=='string'||key.length>128||key.trim()!==key||!IDEM.test(key)||!validId(requestId))fail(400);
  const f=normalize(op,body),pid=op.startsWith('PROJECT_LINK_')?id(target.projectId):null,
    sid=op==='SUPPLIER_CREATE'||op.startsWith('MANUFACTURER_')?null:op==='PROJECT_LINK_CREATE'?id(f.supplierId):id(target.supplierId),
    mid=op==='MANUFACTURER_PATCH'||op==='CHANNEL_LINK_PATCH'?id(target.manufacturerId):op==='CHANNEL_LINK_CREATE'?id(f.manufacturerId):null;
  const hash=createHash('sha256').update(JSON.stringify({org,actor,op,pid,sid,mid,fields:f})).digest('hex');
  const prior=(await tx.query(sql`SELECT c.request_hash,a.project_id,a.supplier_id,a.manufacturer_id,a.after_version FROM party_master_command c JOIN party_master_audit_event a ON a.org_id=c.org_id AND a.actor_id=c.actor_id AND a.operation=c.operation AND a.id=c.audit_id
    WHERE c.org_id=${org} AND c.actor_id=${actor} AND c.operation=${op} AND c.idem_key=${key}`))[0];
  if(prior){if(prior.request_hash!==hash)fail(409);return receipt(op,{supplierId:nullable(prior,'supplier_id'),manufacturerId:nullable(prior,'manufacturer_id'),projectId:nullable(prior,'project_id'),afterVersion:n(prior,'after_version')},true);}
  let c:Change;
  switch(op){
    case 'SUPPLIER_CREATE':c=await createParty(tx,org,'supplier',f);break;
    case 'MANUFACTURER_CREATE':c=await createParty(tx,org,'manufacturer',f);break;
    case 'SUPPLIER_PATCH':c=await patchParty(tx,org,'supplier',id(sid),f);break;
    case 'MANUFACTURER_PATCH':c=await patchParty(tx,org,'manufacturer',id(mid),f);break;
    case 'PROJECT_LINK_CREATE':case 'PROJECT_LINK_PATCH':c=await writeRelation(tx,org,id(sid),id(pid),true,op==='PROJECT_LINK_CREATE',f);break;
    case 'CHANNEL_LINK_CREATE':case 'CHANNEL_LINK_PATCH':c=await writeRelation(tx,org,id(sid),id(mid),false,op==='CHANNEL_LINK_CREATE',f);break;
    default:fail(400);
  }
  const audit=randomUUID();
  await tx.execute(sql`INSERT INTO party_master_audit_event(id,org_id,actor_id,request_id,operation,project_id,supplier_id,manufacturer_id,project_kind,before_version,after_version,before_status,after_status,changed_mask,occurred_ms)
    VALUES(${audit},${org},${actor},${requestId},${op},${c.projectId},${c.supplierId},${c.manufacturerId},${c.projectKind},${c.beforeVersion},${c.afterVersion},${c.beforeStatus},${c.afterStatus},${c.mask},${BigInt(Date.now())})`);
  await tx.execute(sql`INSERT INTO party_master_command(org_id,actor_id,operation,idem_key,request_hash,audit_id) VALUES(${org},${actor},${op},${key},${hash},${audit})`);
  return receipt(op,c,false);
}
