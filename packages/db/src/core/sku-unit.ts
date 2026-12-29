import { createHash,randomUUID } from 'node:crypto';
import { formatInt64 } from '@xph/contracts';
import { fieldBigInt,type Transaction } from '../connection.js';
import { sql } from '../sql.js';
import { authorize,requireAccess,projectAuthorizedRecord,type AccessGrant,type AuthenticatedSubject } from '../authorization.js';
import { MasterError } from './project-customer.js';

type Row=Readonly<Record<string,unknown>>;
type Fields=Readonly<Record<string,string|null>>;
export type SkuOperation='SKU_CREATE'|'SKU_PATCH'|'UNIT_CREATE'|'UNIT_PATCH'|'VERSION_APPEND'|'LINK_CREATE'|'LINK_PATCH';
type Target=Readonly<{skuId?:string;unitId?:string;projectId?:string}>;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const CODE=/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/;
const IDEM=/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;
const MAX=(1n<<63n)-1n;
const MASK={CODE:1,NAME:2,SPEC:4,STATUS:8,FROM:16,UNTIL:32,BASE:64,RATIO:128,LINK:256} as const;
function fail(status:400|404|409|422):never{throw new MasterError(status);}
function validId(value:unknown):value is string{return typeof value==='string'&&value.length===36&&UUID.test(value);}
function id(value:unknown):string{if(!validId(value))fail(400);return value;}
function code(value:unknown):string{if(typeof value!=='string'||value.length>64||!CODE.test(value)||value.trim()!==value)fail(400);return value;}
function label(value:unknown,max:number,allowEmpty=false):string{
  if(typeof value!=='string'||value.trim()!==value||/[\p{Cc}\p{Cs}]/u.test(value)||(!allowEmpty&&!value)||Array.from(value).length>max)fail(400);
  const n=value.normalize('NFC');if(Array.from(n).length>max)fail(400);return n;
}
function status(value:unknown):string{if(value!=='ACTIVE'&&value!=='INACTIVE')fail(400);return value;}
function day(value:unknown):string{
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value.length!==10)fail(422);
  const y=Number(value.slice(0,4)),m=Number(value.slice(5,7)),d=Number(value.slice(8,10)),days=[31,y%4===0&&(y%100!==0||y%400===0)?29:28,31,30,31,30,31,31,30,31,30,31];
  if(y<1||m<1||m>12||d<1||d>(days[m-1]??0))fail(422);return value;
}
function today():string{
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
  const part=(x:string)=>parts.find(p=>p.type===x)?.value;
  return day(part('year')+'-'+part('month')+'-'+part('day'));
}
function integer(value:unknown,allowZero=false):bigint{
  if(typeof value!=='string'||value.trim()!==value||!(/^(0|[1-9][0-9]*)$/).test(value))fail(400);
  if(value.length>19)fail(422);const n=BigInt(value);if(n>MAX||(!allowZero&&n===0n))fail(422);return n;
}
function nextVersion(n:bigint):bigint{if(n>=MAX)fail(409);return n+1n;}
function gcd(a:bigint,b:bigint):bigint{while(b!==0n){const r=a%b;a=b;b=r;}return a;}
function ratio(n:bigint,d:bigint):void{if(n<1n||d<1n||n>MAX||d>MAX||gcd(n,d)!==1n)fail(422);}
function page(limit:number,after:string){if(!Number.isInteger(limit)||limit<1||limit>200||(after!==''&&!validId(after)))fail(400);}
function range(from:string,end:string|null){if(end!==null&&end<=from)fail(422);}
function str(row:Row,key:string):string{const v=row[key];if(typeof v!=='string')throw new Error('Invalid SKU master storage');return v;}
function nullable(row:Row,key:string):string|null{if(row[key]===null)return null;return str(row,key);}
function n(row:Row,key:string):bigint{return fieldBigInt(row[key]);}
function req(fields:Fields,key:string):string{const v=fields[key];if(typeof v!=='string')fail(422);return v;}
function endField(f:Fields):string|null{if(f.validUntilExclusive===null)return null;return req(f,'validUntilExclusive');}
function patch(f:Fields,k:string,old:string):string{return Object.hasOwn(f,k)?req(f,k):old;}
function changed(entries:readonly [unknown,unknown,number][]):number{const mask=entries.reduce((m,[a,b,bit])=>a===b?m:m|bit,0);if(!mask)fail(422);return mask;}
function effective(r:Row,date:string):boolean{return r.status==='ACTIVE'&&typeof r.valid_from==='string'&&r.valid_from<=date&&(r.valid_until_exclusive===null||(typeof r.valid_until_exclusive==='string'&&r.valid_until_exclusive>date));}
function normalize(op:SkuOperation,value:unknown):Fields{
  const link=['status','validFrom','validUntilExclusive'],rate=['effectiveFrom','numerator','denominator'];
  let allowed:readonly string[],required:readonly string[];
  switch(op){
    case 'SKU_CREATE':allowed=required=['code','name','spec','status','baseUnitCode','baseUnitName','baseUnitEffectiveFrom'];break;
    case 'SKU_PATCH':allowed=['expectedVersion','name','spec','status'];required=['expectedVersion'];break;
    case 'UNIT_CREATE':allowed=required=['code','name','status',...rate];break;
    case 'UNIT_PATCH':allowed=required=['expectedIdentityVersion','status'];break;
    case 'VERSION_APPEND':allowed=required=['expectedLatestVersion',...rate];break;
    case 'LINK_CREATE':allowed=required=['skuId',...link];break;
    case 'LINK_PATCH':allowed=['expectedVersion',...link];required=['expectedVersion'];break;
    default:fail(400);
  }
  if(!value||typeof value!=='object'||Array.isArray(value))fail(400);
  const row=value as Record<string,unknown>,keys=Object.keys(row);
  if(keys.some(k=>!allowed.includes(k))||required.some(k=>!Object.hasOwn(row,k)))fail(400);
  if(op.endsWith('PATCH')&&keys.length===1)fail(422);
  const out:Record<string,string|null>={};for(const k of keys.sort()){
    const v=row[k];switch(k){
      case 'code':case 'baseUnitCode':out[k]=code(v);break;
      case 'name':case 'baseUnitName':out[k]=label(v,120);break;
      case 'spec':out[k]=label(v,200,true);break;
      case 'status':out[k]=status(v);break;
      case 'baseUnitEffectiveFrom':case 'effectiveFrom':case 'validFrom':out[k]=day(v);break;
      case 'validUntilExclusive':out[k]=v===null?null:day(v);break;
      case 'expectedVersion':case 'expectedIdentityVersion':case 'expectedLatestVersion':case 'numerator':case 'denominator':out[k]=formatInt64(integer(v));break;
      case 'skuId':out[k]=id(v);break;
      default:fail(400);
    }
  }
  if(op==='UNIT_CREATE'||op==='VERSION_APPEND')ratio(BigInt(req(out,'numerator')),BigInt(req(out,'denominator')));
  return Object.freeze(out);
}
async function skuRow(tx:Transaction,org:string,sid:string):Promise<Row>{
  const r=(await tx.query(sql`SELECT id,org_id,code,name,spec,status,version,base_unit_id,base_version FROM sku WHERE org_id=${org} AND id=${id(sid)}`))[0];if(!r)fail(404);return r;
}
async function unitRow(tx:Transaction,org:string,sid:string,uid:string):Promise<Row>{
  const r=(await tx.query(sql`SELECT id,org_id,sku_id,code,name,status,identity_version FROM sku_unit WHERE org_id=${org} AND sku_id=${sid} AND id=${id(uid)}`))[0];if(!r)fail(404);return r;
}
async function latest(tx:Transaction,org:string,sid:string,uid:string):Promise<Row>{
  const r=(await tx.query(sql`SELECT version,effective_from,numerator,denominator FROM sku_unit_version WHERE org_id=${org} AND sku_id=${sid} AND unit_id=${uid} ORDER BY version DESC LIMIT 1`))[0];if(!r)throw new Error('Unit lacks mandatory version');return r;
}
async function projectProfile(tx:Transaction,org:string,pid:string):Promise<Row>{
  const r=(await tx.query(sql`SELECT project_id,kind,status,valid_from,valid_until_exclusive FROM project_profile WHERE org_id=${org} AND project_id=${id(pid)} AND kind IN ('BUSINESS','COMMON_POOL')`))[0];if(!r)fail(404);return r;
}
async function ownerGrant(tx:Transaction,sub:AuthenticatedSubject){return requireAccess(tx,sub,{orgId:sub.orgId,action:'master.sku.maintain'});}
async function linkGrant(tx:Transaction,sub:AuthenticatedSubject,pid:string){
  await requireAccess(tx,sub,{orgId:sub.orgId,action:'master.project.maintain'});
  const grant=await ownerGrant(tx,sub),project=await projectProfile(tx,sub.orgId,pid);return {grant,project};
}
async function projectGrant(tx:Transaction,sub:AuthenticatedSubject,pid:string,date:string){
  const grant=await authorize(tx,sub,{orgId:sub.orgId,action:'master.sku.read',projectIds:[id(pid)]});if(!grant)fail(404);
  const project=await projectProfile(tx,sub.orgId,pid);if(!effective(project,date))fail(404);
  // A real internal role eligible for this SAME project is required for the shared stock pool.
  if(project.kind==='COMMON_POOL'&&!grant.roles.some(r=>r!=='SALESPERSON'))fail(404);
  return {grant,kind:str(project,'kind')};
}
function skuProjection(tx:Transaction,g:AccessGrant,r:Row,scope?:{pid:string;kind:string}){
  return projectAuthorizedRecord(tx,g,{profile:scope?'MASTER_SKU':'MASTER_SKU_ADMIN',orgId:r.org_id,id:r.id,skuId:r.id,code:r.code,name:r.name,spec:r.spec,status:r.status,version:n(r,'version'),baseUnitId:r.base_unit_id,baseUnitVersion:n(r,'base_version'),
    ...(scope?{projectId:scope.pid,projectKind:scope.kind,linkStatus:r.link_status,linkVersion:n(r,'link_version'),linkValidFrom:r.link_from,linkValidUntilExclusive:r.link_until}:{}),});
}
function linkProjection(tx:Transaction,g:AccessGrant,r:Row,pid:string,kind:string){
  return Object.freeze({...skuProjection(tx,g,r),projectId:pid,projectKind:kind,linkStatus:str(r,'link_status'),linkVersion:formatInt64(n(r,'link_version')),linkValidFrom:str(r,'link_from'),linkValidUntilExclusive:nullable(r,'link_until')});
}
export async function listOwnedSkus(tx:Transaction,sub:AuthenticatedSubject,limit=20,after=''){
  page(limit,after);const g=await ownerGrant(tx,sub),org=sub.orgId;
  const rows=await tx.query(sql`SELECT id,org_id,code,name,spec,status,version,base_unit_id,base_version FROM sku WHERE org_id=${org} AND id>${after} ORDER BY id LIMIT ${limit}`);
  const count=(await tx.query(sql`SELECT COUNT(*) AS n FROM sku WHERE org_id=${org}`))[0];
  return {items:rows.map(r=>skuProjection(tx,g,r)),total:formatInt64(n(count??{},'n'))};
}
export async function readOwnedSku(tx:Transaction,sub:AuthenticatedSubject,sid:string){const g=await ownerGrant(tx,sub);return skuProjection(tx,g,await skuRow(tx,sub.orgId,sid));}
async function projectSkuRows(tx:Transaction,org:string,pid:string,date:string,after:string,limit:number,selected=''){
  return tx.query(sql`SELECT s.id,s.org_id,s.code,s.name,s.spec,s.status,s.version,s.base_unit_id,s.base_version,l.status AS link_status,l.version AS link_version,l.valid_from AS link_from,l.valid_until_exclusive AS link_until
    FROM project_sku l JOIN sku s ON s.org_id=l.org_id AND s.id=l.sku_id JOIN sku_unit_version b ON b.org_id=s.org_id AND b.sku_id=s.id AND b.unit_id=s.base_unit_id AND b.version=s.base_version
    WHERE l.org_id=${org} AND l.project_id=${pid} AND l.status='ACTIVE' AND s.status='ACTIVE' AND l.valid_from<=${date} AND (l.valid_until_exclusive IS NULL OR l.valid_until_exclusive>${date}) AND b.effective_from<=${date}
      AND s.id>${after} AND (${selected}='' OR s.id=${selected}) ORDER BY s.id LIMIT ${limit}`);
}
async function selectedSku(tx:Transaction,sub:AuthenticatedSubject,pid:string,sid:string,date:string){
  id(sid);const {grant,kind}=await projectGrant(tx,sub,pid,date),r=(await projectSkuRows(tx,sub.orgId,pid,date,'',1,sid))[0];if(!r)fail(404);return {grant,kind,sku:r};
}
export async function listProjectSkus(tx:Transaction,sub:AuthenticatedSubject,pid:string,limit=20,after=''){
  page(limit,after);const date=today(),{grant,kind}=await projectGrant(tx,sub,pid,date),org=sub.orgId;
  const rows=await projectSkuRows(tx,org,pid,date,after,limit);
  const count=(await tx.query(sql`SELECT COUNT(*) AS n FROM project_sku l JOIN sku s ON s.org_id=l.org_id AND s.id=l.sku_id JOIN sku_unit_version b ON b.org_id=s.org_id AND b.sku_id=s.id AND b.unit_id=s.base_unit_id AND b.version=s.base_version
    WHERE l.org_id=${org} AND l.project_id=${pid} AND l.status='ACTIVE' AND s.status='ACTIVE' AND l.valid_from<=${date} AND (l.valid_until_exclusive IS NULL OR l.valid_until_exclusive>${date}) AND b.effective_from<=${date}`))[0];
  return {items:rows.map(r=>skuProjection(tx,grant,r,{pid,kind})),total:formatInt64(n(count??{},'n'))};
}
export async function readProjectSku(tx:Transaction,sub:AuthenticatedSubject,pid:string,sid:string){
  const {grant,kind,sku}=await selectedSku(tx,sub,pid,sid,today());return skuProjection(tx,grant,sku,{pid,kind});
}
async function linkRows(tx:Transaction,org:string,pid:string,after:string,limit:number,selected=''){
  return tx.query(sql`SELECT s.id,s.org_id,s.code,s.name,s.spec,s.status,s.version,s.base_unit_id,s.base_version,l.status AS link_status,l.version AS link_version,l.valid_from AS link_from,l.valid_until_exclusive AS link_until
    FROM project_sku l JOIN sku s ON s.org_id=l.org_id AND s.id=l.sku_id WHERE l.org_id=${org} AND l.project_id=${pid} AND s.id>${after} AND (${selected}='' OR s.id=${selected}) ORDER BY s.id LIMIT ${limit}`);
}
export async function listOwnedSkuLinks(tx:Transaction,sub:AuthenticatedSubject,pid:string,limit=20,after=''){
  page(limit,after);const {grant,project}=await linkGrant(tx,sub,pid),org=sub.orgId,kind=str(project,'kind');
  const rows=await linkRows(tx,org,pid,after,limit),count=(await tx.query(sql`SELECT COUNT(*) AS n FROM project_sku WHERE org_id=${org} AND project_id=${pid}`))[0];
  return {items:rows.map(r=>linkProjection(tx,grant,r,pid,kind)),total:formatInt64(n(count??{},'n'))};
}
export async function readOwnedSkuLink(tx:Transaction,sub:AuthenticatedSubject,pid:string,sid:string){
  id(sid);const {grant,project}=await linkGrant(tx,sub,pid),r=(await linkRows(tx,sub.orgId,pid,'',1,sid))[0];if(!r)fail(404);return linkProjection(tx,grant,r,pid,str(project,'kind'));
}
async function unitRows(tx:Transaction,org:string,sid:string,date:string,after:string,limit:number,selected=''){
  // Empty trusted date denotes OWNER latest (including planned versions); ordinary reads pass actual business date.
  return tx.query(sql`SELECT u.id,u.org_id,u.sku_id,u.code,u.name,u.status,u.identity_version,s.base_unit_id,s.base_version,v.version AS unit_version,v.effective_from,v.numerator,v.denominator
    FROM sku_unit u JOIN sku s ON s.org_id=u.org_id AND s.id=u.sku_id JOIN sku_unit_version v ON v.org_id=u.org_id AND v.sku_id=u.sku_id AND v.unit_id=u.id
      AND v.version=(SELECT MAX(vv.version) FROM sku_unit_version vv WHERE vv.org_id=u.org_id AND vv.sku_id=u.sku_id AND vv.unit_id=u.id AND (${date}='' OR vv.effective_from<=${date}))
    WHERE u.org_id=${org} AND u.sku_id=${sid} AND u.id>${after} AND (${date}='' OR u.status='ACTIVE') AND (${selected}='' OR u.id=${selected}) ORDER BY u.id LIMIT ${limit}`);
}
async function unitCount(tx:Transaction,org:string,sid:string,date:string){
  const count=(await tx.query(sql`SELECT COUNT(*) AS n FROM sku_unit u WHERE u.org_id=${org} AND u.sku_id=${sid} AND (${date}='' OR u.status='ACTIVE') AND EXISTS(SELECT 1 FROM sku_unit_version v WHERE v.org_id=u.org_id AND v.sku_id=u.sku_id AND v.unit_id=u.id AND (${date}='' OR v.effective_from<=${date}))`))[0];return formatInt64(n(count??{},'n'));
}
function unitProjection(tx:Transaction,g:AccessGrant,r:Row,scope?:{pid:string;kind:string}){
  return projectAuthorizedRecord(tx,g,{profile:scope?'MASTER_SKU':'MASTER_SKU_ADMIN',orgId:r.org_id,id:r.id,unitId:r.id,skuId:r.sku_id,code:r.code,name:r.name,status:r.status,identityVersion:n(r,'identity_version'),isBaseUnit:r.id===r.base_unit_id,baseUnitId:r.base_unit_id,baseUnitVersion:n(r,'base_version'),unitVersion:n(r,'unit_version'),effectiveFrom:r.effective_from,numerator:n(r,'numerator'),denominator:n(r,'denominator'),...(scope?{projectId:scope.pid,projectKind:scope.kind}:{})});
}
export async function listOwnedUnits(tx:Transaction,sub:AuthenticatedSubject,sid:string,limit=20,after=''){
  page(limit,after);const grant=await ownerGrant(tx,sub),org=sub.orgId;await skuRow(tx,org,sid);
  const rows=await unitRows(tx,org,sid,'',after,limit);return {items:rows.map(r=>unitProjection(tx,grant,r)),total:await unitCount(tx,org,sid,'')};
}
export async function readOwnedUnit(tx:Transaction,sub:AuthenticatedSubject,sid:string,uid:string){
  id(uid);const grant=await ownerGrant(tx,sub),org=sub.orgId;await skuRow(tx,org,sid);
  const r=(await unitRows(tx,org,sid,'','',1,uid))[0];if(!r)fail(404);return unitProjection(tx,grant,r);
}
export async function listProjectUnits(tx:Transaction,sub:AuthenticatedSubject,pid:string,sid:string,limit=20,after=''){
  page(limit,after);const date=today(),{grant,kind}=await selectedSku(tx,sub,pid,sid,date),org=sub.orgId;
  const rows=await unitRows(tx,org,sid,date,after,limit);return {items:rows.map(r=>unitProjection(tx,grant,r,{pid,kind})),total:await unitCount(tx,org,sid,date)};
}
async function selectedUnit(tx:Transaction,sub:AuthenticatedSubject,pid:string,sid:string,uid:string,date:string){
  id(uid);const {grant,kind}=await selectedSku(tx,sub,pid,sid,date),r=(await unitRows(tx,sub.orgId,sid,date,'',1,uid))[0];if(!r)fail(404);return {grant,kind,row:r};
}
export async function readProjectUnit(tx:Transaction,sub:AuthenticatedSubject,pid:string,sid:string,uid:string){
  const {grant,kind,row}=await selectedUnit(tx,sub,pid,sid,uid,today());return unitProjection(tx,grant,row,{pid,kind});
}
function versionProjection(tx:Transaction,g:AccessGrant,r:Row){
  return projectAuthorizedRecord(tx,g,{profile:'MASTER_SKU_ADMIN',orgId:r.org_id,skuId:r.sku_id,unitId:r.unit_id,unitVersion:n(r,'version'),effectiveFrom:r.effective_from,numerator:n(r,'numerator'),denominator:n(r,'denominator')});
}
export async function listOwnedUnitVersions(tx:Transaction,sub:AuthenticatedSubject,sid:string,uid:string,limit=20,afterVersion='0'){
  page(limit,'');const after=integer(afterVersion,true),grant=await ownerGrant(tx,sub),org=sub.orgId;await skuRow(tx,org,sid);await unitRow(tx,org,sid,uid);
  const rows=await tx.query(sql`SELECT org_id,sku_id,unit_id,version,effective_from,numerator,denominator FROM sku_unit_version WHERE org_id=${org} AND sku_id=${sid} AND unit_id=${uid} AND version>${after} ORDER BY version LIMIT ${limit}`);
  const count=(await tx.query(sql`SELECT COUNT(*) AS n FROM sku_unit_version WHERE org_id=${org} AND sku_id=${sid} AND unit_id=${uid}`))[0];return {items:rows.map(r=>versionProjection(tx,grant,r)),total:formatInt64(n(count??{},'n'))};
}
export async function readOwnedUnitVersion(tx:Transaction,sub:AuthenticatedSubject,sid:string,uid:string,version:string){
  const v=integer(version),grant=await ownerGrant(tx,sub),org=sub.orgId;await skuRow(tx,org,sid);await unitRow(tx,org,sid,uid);
  const r=(await tx.query(sql`SELECT org_id,sku_id,unit_id,version,effective_from,numerator,denominator FROM sku_unit_version WHERE org_id=${org} AND sku_id=${sid} AND unit_id=${uid} AND version=${v}`))[0];if(!r)fail(404);return versionProjection(tx,grant,r);
}
/** Current business-day lookup only. No client date or fallback conversion. */
export async function convertProjectQuantity(tx:Transaction,sub:AuthenticatedSubject,pid:string,sid:string,uid:string,qtyE3:unknown,expectedUnitVersion:unknown){
  const qty=integer(qtyE3),expected=integer(expectedUnitVersion),{row:r}=await selectedUnit(tx,sub,pid,sid,uid,today());
  const v=n(r,'unit_version');if(v!==expected)fail(409);
  const a=n(r,'numerator'),b=n(r,'denominator');ratio(a,b);
  const product=qty*a;if(product%b!==0n)fail(422);const result=product/b;if(result<1n||result>MAX)fail(422);
  return Object.freeze({unitId:str(r,'id'),unitVersion:formatInt64(v),baseUnitId:str(r,'base_unit_id'),baseUnitVersion:formatInt64(n(r,'base_version')),numerator:formatInt64(a),denominator:formatInt64(b),qtyE3:formatInt64(qty),baseQtyE3:formatInt64(result)});
}

type Change={skuId:string;unitId:string|null;projectId:string|null;unitVersion:bigint|null;projectKind:string|null;beforeVersion:bigint;afterVersion:bigint;beforeStatus:string;afterStatus:string;mask:number};
function change(skuId:string,beforeVersion:bigint,afterVersion:bigint,beforeStatus:string,afterStatus:string,mask:number,extra:Partial<Pick<Change,'unitId'|'unitVersion'|'projectId'|'projectKind'>>={}):Change{
  return {skuId,beforeVersion,afterVersion,beforeStatus,afterStatus,mask,unitId:null,unitVersion:null,projectId:null,projectKind:null,...extra};
}
async function insertVersion(tx:Transaction,org:string,sid:string,uid:string,v:bigint,date:string,a:bigint,b:bigint){
  await tx.execute(sql`INSERT INTO sku_unit_version(org_id,sku_id,unit_id,version,effective_from,numerator,denominator) VALUES(${org},${sid},${uid},${v},${date},${a},${b})`);
}
async function createSku(tx:Transaction,org:string,f:Fields):Promise<Change>{
  const c=req(f,'code'),s=req(f,'status'),sid=randomUUID(),uid=randomUUID();
  if((await tx.query(sql`SELECT id FROM sku WHERE org_id=${org} AND code=${c}`)).length)fail(409);
  await tx.execute(sql`INSERT INTO sku(id,org_id,code,name,spec,status,version,base_unit_id,base_version) VALUES(${sid},${org},${c},${req(f,'name')},${req(f,'spec')},${s},1,${uid},1)`);
  await tx.execute(sql`INSERT INTO sku_unit(id,org_id,sku_id,code,name,status,identity_version,initial_version) VALUES(${uid},${org},${sid},${req(f,'baseUnitCode')},${req(f,'baseUnitName')},'ACTIVE',1,1)`);
  await insertVersion(tx,org,sid,uid,1n,req(f,'baseUnitEffectiveFrom'),1n,1n);
  return change(sid,0n,1n,'NONE',s,MASK.CODE|MASK.NAME|MASK.SPEC|MASK.STATUS|MASK.BASE|MASK.FROM|MASK.RATIO,{unitId:uid,unitVersion:1n});
}
async function patchSku(tx:Transaction,org:string,sid:string,f:Fields):Promise<Change>{
  const r=await skuRow(tx,org,sid),v=n(r,'version');if(v!==BigInt(req(f,'expectedVersion')))fail(409);
  const oldName=str(r,'name'),oldSpec=str(r,'spec'),oldStatus=str(r,'status'),name=patch(f,'name',oldName),spec=patch(f,'spec',oldSpec),s=patch(f,'status',oldStatus);
  const m=changed([[oldName,name,MASK.NAME],[oldSpec,spec,MASK.SPEC],[oldStatus,s,MASK.STATUS]]),next=nextVersion(v);
  if((await tx.query(sql`UPDATE sku SET name=${name},spec=${spec},status=${s},version=${next} WHERE org_id=${org} AND id=${sid} AND version=${v} RETURNING id`)).length!==1)fail(409);
  return change(sid,v,next,oldStatus,s,m);
}
async function createUnit(tx:Transaction,org:string,sid:string,f:Fields):Promise<Change>{
  const sku=await skuRow(tx,org,sid),base=await latest(tx,org,sid,str(sku,'base_unit_id')),c=req(f,'code'),s=req(f,'status'),date=req(f,'effectiveFrom'),uid=randomUUID();
  if(date<str(base,'effective_from'))fail(422);
  if((await tx.query(sql`SELECT id FROM sku_unit WHERE org_id=${org} AND sku_id=${sid} AND code=${c}`)).length)fail(409);
  await tx.execute(sql`INSERT INTO sku_unit(id,org_id,sku_id,code,name,status,identity_version,initial_version) VALUES(${uid},${org},${sid},${c},${req(f,'name')},${s},1,1)`);
  await insertVersion(tx,org,sid,uid,1n,date,BigInt(req(f,'numerator')),BigInt(req(f,'denominator')));
  return change(sid,0n,1n,'NONE',s,MASK.CODE|MASK.NAME|MASK.STATUS|MASK.FROM|MASK.RATIO,{unitId:uid,unitVersion:1n});
}
async function patchUnit(tx:Transaction,org:string,sid:string,uid:string,f:Fields):Promise<Change>{
  const sku=await skuRow(tx,org,sid),u=await unitRow(tx,org,sid,uid);if(uid===sku.base_unit_id)fail(422);
  const v=n(u,'identity_version');if(v!==BigInt(req(f,'expectedIdentityVersion')))fail(409);
  const old=str(u,'status'),s=req(f,'status'),mask=changed([[old,s,MASK.STATUS]]),next=nextVersion(v);
  if((await tx.query(sql`UPDATE sku_unit SET status=${s},identity_version=${next} WHERE org_id=${org} AND sku_id=${sid} AND id=${uid} AND identity_version=${v} RETURNING id`)).length!==1)fail(409);
  return change(sid,v,next,old,s,mask,{unitId:uid});
}
async function appendVersion(tx:Transaction,org:string,sid:string,uid:string,f:Fields):Promise<Change>{
  const sku=await skuRow(tx,org,sid),u=await unitRow(tx,org,sid,uid);if(uid===sku.base_unit_id)fail(422);
  const prev=await latest(tx,org,sid,uid),v=n(prev,'version');if(v!==BigInt(req(f,'expectedLatestVersion')))fail(409);
  const date=req(f,'effectiveFrom');if(date<=today()||date<=str(prev,'effective_from'))fail(422);
  const a=BigInt(req(f,'numerator')),b=BigInt(req(f,'denominator')),next=nextVersion(v),s=str(u,'status');
  await insertVersion(tx,org,sid,uid,next,date,a,b);
  return change(sid,v,next,s,s,MASK.FROM|MASK.RATIO,{unitId:uid,unitVersion:next});
}
async function writeLink(tx:Transaction,org:string,pid:string,sid:string,f:Fields,create:boolean):Promise<Change>{
  const p=await projectProfile(tx,org,pid),sku=await skuRow(tx,org,sid),kind=str(p,'kind');
  const r=(await tx.query(sql`SELECT status,valid_from,valid_until_exclusive,version FROM project_sku WHERE org_id=${org} AND project_id=${pid} AND sku_id=${sid}`))[0];
  if(create){
    if(r)fail(409);if(p.status!=='ACTIVE'||sku.status!=='ACTIVE')fail(422);
    const s=req(f,'status'),from=req(f,'validFrom'),end=endField(f);range(from,end);
    await tx.execute(sql`INSERT INTO project_sku(org_id,project_id,sku_id,status,valid_from,valid_until_exclusive,version) VALUES(${org},${pid},${sid},${s},${from},${end},1)`);
    return change(sid,0n,1n,'NONE',s,MASK.LINK|MASK.STATUS|MASK.FROM|MASK.UNTIL,{projectId:pid,projectKind:kind});
  }
  if(!r)fail(404);const v=n(r,'version');if(v!==BigInt(req(f,'expectedVersion')))fail(409);
  const old=str(r,'status'),oldFrom=str(r,'valid_from'),oldEnd=nullable(r,'valid_until_exclusive'),s=patch(f,'status',old),from=patch(f,'validFrom',oldFrom),end=Object.hasOwn(f,'validUntilExclusive')?endField(f):oldEnd;
  range(from,end);if(s==='ACTIVE'&&(p.status!=='ACTIVE'||sku.status!=='ACTIVE'))fail(422);
  const m=changed([[old,s,MASK.STATUS],[oldFrom,from,MASK.FROM],[oldEnd,end,MASK.UNTIL]]),next=nextVersion(v);
  if((await tx.query(sql`UPDATE project_sku SET status=${s},valid_from=${from},valid_until_exclusive=${end},version=${next} WHERE org_id=${org} AND project_id=${pid} AND sku_id=${sid} AND version=${v} RETURNING sku_id`)).length!==1)fail(409);
  return change(sid,v,next,old,s,m,{projectId:pid,projectKind:kind});
}
function receipt(op:SkuOperation,c:Pick<Change,'skuId'|'unitId'|'projectId'|'afterVersion'>,replayed:boolean){
  const versionType=op.startsWith('SKU_')?'SKU':op==='VERSION_APPEND'?'CONVERSION':op.startsWith('UNIT_')?'UNIT_IDENTITY':'PROJECT_LINK';
  return {id:versionType==='UNIT_IDENTITY'||versionType==='CONVERSION'?c.unitId:c.skuId,skuId:c.skuId,unitId:c.unitId,projectId:c.projectId,version:formatInt64(c.afterVersion),versionType,replayed};
}
/** All commands enter via verified session and owner privileges in the same transaction. */
export async function executeSkuCommand(tx:Transaction,sub:AuthenticatedSubject,op:SkuOperation,target:Target,body:unknown,key:unknown,requestId:string){
  const org=sub.orgId,actor=sub.userId;
  if(op==='LINK_CREATE'||op==='LINK_PATCH')await requireAccess(tx,sub,{orgId:org,action:'master.project.maintain'});
  await ownerGrant(tx,sub);
  if(typeof key!=='string'||key.length>128||!IDEM.test(key)||key.trim()!==key||!validId(requestId))fail(400);
  const f=normalize(op,body),pid=op==='LINK_CREATE'||op==='LINK_PATCH'?id(target.projectId):null,
    sid=op==='SKU_CREATE'?null:op==='LINK_CREATE'?id(f.skuId):id(target.skuId),uid=op==='UNIT_PATCH'||op==='VERSION_APPEND'?id(target.unitId):null;
  const hash=createHash('sha256').update(JSON.stringify({org,actor,op,pid,sid,uid,fields:f})).digest('hex');
  const prior=(await tx.query(sql`SELECT c.request_hash,a.sku_id,a.project_id,a.unit_id,a.after_version FROM sku_master_command c JOIN sku_master_audit_event a
    ON a.org_id=c.org_id AND a.actor_id=c.actor_id AND a.operation=c.operation AND a.id=c.audit_id WHERE c.org_id=${org} AND c.actor_id=${actor} AND c.operation=${op} AND c.idem_key=${key}`))[0];
  if(prior){if(prior.request_hash!==hash)fail(409);return receipt(op,{skuId:str(prior,'sku_id'),projectId:nullable(prior,'project_id'),unitId:nullable(prior,'unit_id'),afterVersion:n(prior,'after_version')},true);}
  let c:Change;
  switch(op){
    case 'SKU_CREATE':c=await createSku(tx,org,f);break;
    case 'SKU_PATCH':c=await patchSku(tx,org,id(sid),f);break;
    case 'UNIT_CREATE':c=await createUnit(tx,org,id(sid),f);break;
    case 'UNIT_PATCH':c=await patchUnit(tx,org,id(sid),id(uid),f);break;
    case 'VERSION_APPEND':c=await appendVersion(tx,org,id(sid),id(uid),f);break;
    case 'LINK_CREATE':case 'LINK_PATCH':c=await writeLink(tx,org,id(pid),id(sid),f,op==='LINK_CREATE');break;
    default:fail(400);
  }
  const audit=randomUUID();
  await tx.execute(sql`INSERT INTO sku_master_audit_event(id,org_id,actor_id,request_id,operation,project_id,sku_id,unit_id,unit_version,project_kind,before_version,after_version,before_status,after_status,changed_mask,occurred_ms)
    VALUES(${audit},${org},${actor},${requestId},${op},${c.projectId},${c.skuId},${c.unitId},${c.unitVersion},${c.projectKind},${c.beforeVersion},${c.afterVersion},${c.beforeStatus},${c.afterStatus},${c.mask},${BigInt(Date.now())})`);
  await tx.execute(sql`INSERT INTO sku_master_command(org_id,actor_id,operation,idem_key,request_hash,audit_id) VALUES(${org},${actor},${op},${key},${hash},${audit})`);
  return receipt(op,c,false);
}
