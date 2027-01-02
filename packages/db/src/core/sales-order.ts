import {createHash,randomUUID} from 'node:crypto';
import {scopeDraft,type Target,type Selection} from '../delivery/order-draft/scoped-plan.js';
import {DraftAccessError} from '../delivery/order-draft/capability.js';
import {DraftRuleError} from '@xph/domain';
import {fieldBigInt,isUniqueViolation,type Transaction} from '../connection.js';
import {sql} from '../sql.js';
import {authorize,loadEnabledSubject,projectAuthorizedRecord,type AuthenticatedSubject,type AccessGrant} from '../authorization.js';
import {AuthSessions,type SessionChannel} from '../session.js';
import {d2moment,type TrustedD2Moment} from './compliance-rule.js';

const MAX=(1n<<63n)-1n,MAX_VERSION=2147483647n;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const IDEM=/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;
const MIGRATION='20261230001600_core_manual_sales_order';
export const SALES_REJECT_REASONS=Object.freeze(['QUANTITY_OR_UNIT','PRICE_OR_TAX','CUSTOMER_OR_PROJECT','PLANNED_DATE_OR_WAREHOUSE','OTHER_REVIEW'] as const);
export type SalesOperation='CREATE'|'REVISE'|'SUBMIT'|'APPROVE'|'REJECT';
type EventOp='CREATED'|'REVISED'|'SUBMIT'|'APPROVE'|'REJECT';
type State='DRAFT'|'SUBMITTED'|'APPROVED';
type Row=Readonly<Record<string,unknown>>;
export interface SalesSession{readonly channel:SessionChannel;readonly token:unknown;readonly csrfToken:unknown}
export class SalesError extends Error{
  constructor(readonly statusCode:400|404|409|422|503){super('Sales request rejected');}
}
function fail(status:400|404|409|422|503):never{throw new SalesError(status);}
function id(v:unknown):string{if(typeof v!=='string'||!UUID.test(v))fail(400);return v;}
function key(v:unknown):string{if(typeof v!=='string'||!IDEM.test(v))fail(400);return v;}
function asString(v:unknown):string{if(typeof v!=='string')fail(503);return v;}
export const SALES_BASIS_PATTERN='^SO-MAN-20[0-9]{2}-(?!000000$)[0-9]{6}$';
const BASIS=new RegExp(SALES_BASIS_PATTERN);
function basis(v:unknown):string{if(typeof v!=='string'||v.length!==18||!BASIS.test(v))fail(400);return v;}
function n(row:Row,k:string):bigint{return fieldBigInt(row[k]);}
function decoded<T>(read:()=>T):T{try{return read();}catch{fail(503);}}
function positive(v:unknown,allowZero=false,maximum=MAX):bigint{
  if(typeof v!=='string'||!(/^(0|[1-9][0-9]*)$/).test(v))fail(400);
  if(v.length>19)fail(422);const value=BigInt(v);
  if(value>maximum||(!allowZero&&value===0n))fail(422);return value;
}
function checked(n:bigint,allowZero=false):bigint{if(n<0n||(!allowZero&&n===0n)||n>MAX)fail(422);return n;}
function next(v:bigint):bigint{if(v>=MAX_VERSION)fail(409);return v+1n;}
function businessDate(v:unknown):string{
  if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))fail(422);
  const y=Number(v.slice(0,4)),m=Number(v.slice(5,7)),d=Number(v.slice(8,10));
  const days=[31,y%4===0&&(y%100!==0||y%400===0)?29:28,31,30,31,30,31,31,30,31,30,31];
  if(y<1||m<1||m>12||d<1||d>(days[m-1]??0))fail(422);return v;
}

function obj(v:unknown,fields:readonly string[],required:readonly string[]):Record<string,unknown>{
  if(v===null||typeof v!=='object'||Array.isArray(v))fail(400);const r=v as Record<string,unknown>;
  if(Object.keys(r).some(k=>!fields.includes(k))||required.some(k=>!Object.hasOwn(r,k)))fail(400);return r;
}
function state(v:unknown):State{if(v!=='DRAFT'&&v!=='SUBMITTED'&&v!=='APPROVED')fail(503);return v;}
function eventOp(op:SalesOperation):EventOp{return op==='CREATE'?'CREATED':op==='REVISE'?'REVISED':op;}
function eventValue(v:unknown):EventOp{if(!['CREATED','REVISED','SUBMIT','APPROVE','REJECT'].includes(asString(v)))fail(503);return v as EventOp;}
function reason(v:unknown):string{if(typeof v!=='string'||!(SALES_REJECT_REASONS as readonly string[]).includes(v))fail(400);return v;}
function canonical(value:unknown):string{return JSON.stringify(value,(_k,v:unknown)=>typeof v==='bigint'?v.toString():v!==null&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a<b?-1:a>b?1:0)):v);}
function businessLines(v:FullSnapshot){return {...v,contentVersion:null,createdHeaderVersion:null,lines:v.lines.map(l=>({...l,lineNo:null,lineId:null}))};}
const CONTENT_FIELDS=['basisReference','customerId','plannedWarehouseId','plannedDeliveryDate','lines'] as const;
const LINE_FIELDS=['skuId','unitId','expectedUnitVersion','qtyE3','salesPriceE4','taxRateBps'] as const;
interface LineInput{readonly lineId:string|null;readonly skuId:string;readonly unitId:string;readonly expectedUnitVersion:bigint;readonly qtyE3:bigint;readonly salesPriceE4:bigint;readonly taxRateBps:bigint}
interface ContentInput{readonly basisReference:string;readonly customerId:string;readonly plannedWarehouseId:string;readonly plannedDeliveryDate:string;readonly lines:readonly LineInput[]}
interface Command{readonly op:SalesOperation;readonly projectId:string;readonly soId:string|null;readonly expectedVersion:bigint|null;readonly content:ContentInput|null;readonly reason:string|null;readonly key:string}
function contentInput(r:Record<string,unknown>,revise:boolean):ContentInput{
  if(!Array.isArray(r.lines)||r.lines.length<1||r.lines.length>200)fail(422);
  const lines=r.lines.map(raw=>{
    const l=obj(raw,revise?['lineId',...LINE_FIELDS]:LINE_FIELDS,LINE_FIELDS);
    return {lineId:l.lineId==null?null:id(l.lineId),skuId:id(l.skuId),unitId:id(l.unitId),expectedUnitVersion:positive(l.expectedUnitVersion),
      qtyE3:positive(l.qtyE3),
      salesPriceE4:positive(l.salesPriceE4),taxRateBps:positive(l.taxRateBps,true,10000n)};
  });
  const existing=lines.map(l=>l.lineId).filter((v):v is string=>v!==null);
  if(new Set(existing).size!==existing.length)fail(422);
  return {basisReference:basis(r.basisReference),customerId:id(r.customerId),plannedWarehouseId:id(r.plannedWarehouseId),plannedDeliveryDate:businessDate(r.plannedDeliveryDate),lines};
}
function normalize(op:SalesOperation,projectId:unknown,soId:unknown,body:unknown,idemKey:unknown):Command{
  const project=id(projectId),k=key(idemKey);
  if(op==='CREATE'){
    const b=obj(body,CONTENT_FIELDS,CONTENT_FIELDS);
    return {op,projectId:project,soId:null,expectedVersion:null,content:contentInput(b,false),reason:null,key:k};
  }
  const target=id(soId);
  if(op==='REVISE'){
    const allowed=['expectedVersion',...CONTENT_FIELDS],b=obj(body,allowed,allowed);
    return {op,projectId:project,soId:target,expectedVersion:positive(b.expectedVersion,false,MAX_VERSION),content:contentInput(b,true),reason:null,key:k};
  }
  const fields=op==='REJECT'?['expectedVersion','reason']:['expectedVersion'],b=obj(body,fields,fields);
  return {op,projectId:project,soId:target,expectedVersion:positive(b.expectedVersion,false,MAX_VERSION),content:null,reason:op==='REJECT'?reason(b.reason):null,key:k};
}
function requestHash(s:AuthenticatedSubject,c:Command):string{
  return createHash('sha256').update(canonical([s.orgId,s.userId,c.projectId,c.soId,c.op,c.expectedVersion,c.content,c.reason])).digest('hex');
}
interface Order{readonly orgId:string;readonly projectId:string;readonly id:string;readonly makerId:string;readonly source:string;readonly channel:string;readonly docNo:string;readonly status:State;readonly headerVersion:bigint;readonly lastEvent:EventOp;readonly lastRejectReason:string|null;readonly approvedBy:string|null;readonly lastContentVersion:bigint}
interface FrozenHeader{readonly basisReference:string;readonly projectKind:string;readonly projectName:string;readonly projectVersion:bigint;readonly customerId:string;readonly customerName:string;readonly customerVersion:bigint;readonly customerLinkVersion:bigint;readonly plannedWarehouseId:string;readonly warehouseName:string;readonly warehouseVersion:bigint;readonly warehouseLinkVersion:bigint;readonly plannedDeliveryDate:string}
interface FrozenLine{readonly lineId:string;readonly lineNo:bigint;readonly position:bigint;readonly skuId:string;readonly skuName:string;readonly skuVersion:bigint;readonly skuLinkVersion:bigint;readonly unitId:string;readonly unitName:string;readonly unitEffectiveFrom:string;readonly unitIdentityVersion:bigint;readonly unitVersion:bigint;readonly baseUnitId:string;readonly baseUnitName:string;readonly baseUnitVersion:bigint;readonly numerator:bigint;readonly denominator:bigint;readonly qtyE3:bigint;readonly baseQtyE3:bigint;readonly salesPriceE4:bigint;readonly taxRateBps:bigint;readonly grossCents:bigint;readonly netCents:bigint;readonly taxCents:bigint}
interface Snapshot extends FrozenHeader{readonly contentVersion:bigint;readonly createdHeaderVersion:bigint;readonly lineCount:bigint;readonly grossCents:bigint;readonly netCents:bigint;readonly taxCents:bigint}
interface FullSnapshot extends Snapshot{readonly lines:readonly FrozenLine[]}
function order(row:Row):Order{
  const status=state(row.status),lastEvent=eventValue(row.last_operation),approvedBy=status==='APPROVED'?id(row.approver_id):null;
  if(row.last_state!==status||(status==='APPROVED'?(lastEvent!=='APPROVE'||approvedBy!==row.last_actor):row.approver_id!==null))fail(503);
  const lastRejectReason=lastEvent==='REJECT'&&status==='DRAFT'?reason(row.last_reason):null;
  return {orgId:id(row.org_id),projectId:id(row.project_id),id:id(row.id),makerId:id(row.maker_id),source:asString(row.source),channel:asString(row.channel),docNo:asString(row.doc_no),status,headerVersion:n(row,'version'),lastEvent,lastRejectReason,approvedBy,lastContentVersion:n(row,'last_content_version')};
}
function savedBasis(value:unknown):string { if(typeof value==='string'&&value.startsWith('SO-SRC-')&&UUID.test(value.slice(7)))return value;return basis(value);}
function snapshotHeader(r:Row):FrozenHeader{return {basisReference:decoded(()=>savedBasis(r.basis_reference)),projectKind:asString(r.project_kind),projectName:asString(r.project_name),projectVersion:n(r,'project_version'),
  customerId:id(r.customer_id),customerName:asString(r.customer_name),customerVersion:n(r,'customer_version'),customerLinkVersion:n(r,'customer_link_version'),
  plannedWarehouseId:id(r.warehouse_id),warehouseName:asString(r.warehouse_name),warehouseVersion:n(r,'warehouse_version'),warehouseLinkVersion:n(r,'warehouse_link_version'),plannedDeliveryDate:asString(r.planned_delivery_date)};}
function snapshot(r:Row):Snapshot{return {...snapshotHeader(r),contentVersion:n(r,'content_version'),createdHeaderVersion:n(r,'created_header_version'),lineCount:n(r,'line_count'),grossCents:n(r,'gross_cents'),netCents:n(r,'net_cents'),taxCents:n(r,'tax_cents')};}
function line(r:Row):FrozenLine{return {lineId:id(r.line_id),lineNo:n(r,'line_no'),position:n(r,'position'),skuId:id(r.sku_id),skuName:asString(r.sku_name),skuVersion:n(r,'sku_version'),skuLinkVersion:n(r,'sku_link_version'),
  unitId:id(r.unit_id),unitName:asString(r.unit_name),unitEffectiveFrom:asString(r.unit_effective_from),unitIdentityVersion:n(r,'unit_identity_version'),unitVersion:n(r,'unit_version'),
  baseUnitId:id(r.base_unit_id),baseUnitName:asString(r.base_unit_name),baseUnitVersion:n(r,'base_unit_version'),numerator:n(r,'numerator'),denominator:n(r,'denominator'),
  qtyE3:n(r,'qty_e3'),baseQtyE3:n(r,'base_qty_e3'),salesPriceE4:n(r,'sales_price_e4'),taxRateBps:n(r,'tax_rate_bps'),
  grossCents:n(r,'gross_cents'),netCents:n(r,'net_cents'),taxCents:n(r,'tax_cents')};}

async function actualProject(tx:Transaction,s:AuthenticatedSubject,project:string):Promise<void>{
  // Previous real fixtures must remain usable, without pretending 01600 exists.
  if(!(await tx.query(sql`SELECT migration_name FROM _prisma_migrations WHERE migration_name=${MIGRATION} AND finished_at IS NOT NULL AND rolled_back_at IS NULL`)).length)fail(404);
  if(!(await tx.query(sql`SELECT project_id FROM project_profile WHERE org_id=${s.orgId} AND project_id=${project} AND kind ='BUSINESS'`)).length)fail(404);
}
async function grant(tx:Transaction,s:AuthenticatedSubject,project:string,action:'sales.read'|'sales.create'|'sales.approve',makerId?:string):Promise<AccessGrant>{
  await actualProject(tx,s,project);
  const g=await authorize(tx,s,{action,orgId:s.orgId,projectIds:[project],...(makerId===undefined?{}:{makerId})});
  if(!g)fail(404);return g;
}
export async function makerWarehouse(tx:Transaction,s:AuthenticatedSubject,project:string,warehouses:readonly string[]):Promise<void>{
  // Both SALES and the independent warehouse grant must be the actual same SALESPERSON role.
  const p=await grant(tx,s,project,'sales.create');
  for(const action of ['master.project.read','master.customer.read','master.sku.read'] as const){const read=await authorize(tx,s,{action,orgId:s.orgId,projectIds:[project]});if(!read?.roles.includes('SALESPERSON'))fail(404);}
  const w=await authorize(tx,s,{action:'master.warehouse.read',orgId:s.orgId,projectIds:[project],warehouseIds:[...new Set(warehouses)]});
  if(!p.roles.includes('SALESPERSON')||!w?.roles.includes('SALESPERSON'))fail(404);
}
async function makerEligible(tx:Transaction,o:Order,warehouse:string):Promise<void>{
  // Real current role, action and both membership edges, not a principal minted for the historical maker.
  const rows=await tx.query(sql`SELECT u.id FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='SALESPERSON'
    JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='sales.create'
    JOIN role_permission wr ON wr.role_code=ur.role_code AND wr.permission_code='master.warehouse.read'
    JOIN role_permission cp ON cp.role_code=ur.role_code AND cp.permission_code='master.customer.read'
    JOIN role_permission sp ON sp.role_code=ur.role_code AND sp.permission_code='master.sku.read'
    JOIN role_permission pp ON pp.role_code=ur.role_code AND pp.permission_code='master.project.read'
    JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=${o.projectId}
    JOIN warehouse_member wm ON wm.org_id=ur.org_id AND wm.user_id=ur.user_id AND wm.role_code=ur.role_code AND wm.warehouse_id=${warehouse}
    WHERE u.org_id=${o.orgId} AND u.id=${o.makerId} AND u.enabled=1`);
  if(rows.length!==1)fail(422);
}
async function getOrder(tx:Transaction,s:AuthenticatedSubject,pid:string,soId:string):Promise<Order>{
  const row=(await tx.query(sql`SELECT h.*,p.source,p.channel,e.operation AS last_operation,e.reason AS last_reason,e.actor_id AS last_actor,e.after_state AS last_state,e.content_version AS last_content_version
    FROM sales_order p JOIN doc_header h ON h.org_id=p.org_id AND h.project_id=p.project_id AND h.id=p.id AND h.doc_type=p.doc_type AND h.maker_id=p.maker_id
    JOIN sales_order_event e ON e.org_id=h.org_id AND e.project_id=h.project_id AND e.header_id=h.id AND e.header_version=h.version
    WHERE p.org_id=${s.orgId} AND p.project_id=${pid} AND p.id=${soId}`))[0];
  if(!row){const typed=(await tx.query(sql`SELECT id FROM sales_order WHERE org_id=${s.orgId} AND project_id=${pid} AND id=${soId}`))[0];fail(typed?503:404);}return decoded(()=>order(row));
}
async function getSnapshot(tx:Transaction,o:Order,version:bigint|null):Promise<FullSnapshot>{
  const r=(await tx.query(sql`SELECT * FROM sales_order_revision WHERE org_id=${o.orgId} AND project_id=${o.projectId} AND header_id=${o.id}
     AND (${version===null?1:0}=1 OR content_version=${version??0n}) ORDER BY content_version DESC LIMIT 1`))[0];if(!r)fail(version===null?503:404);
  const h=decoded(()=>snapshot(r)),rows=await tx.query(sql`SELECT * FROM sales_order_revision_line WHERE org_id=${o.orgId} AND project_id=${o.projectId} AND header_id=${o.id} AND content_version=${h.contentVersion} ORDER BY position`);
  const loaded=decoded(()=>rows.map(line)),sum=decoded(()=>totals(loaded));if(!loaded.length||BigInt(rows.length)!==h.lineCount||sum.grossCents!==h.grossCents||sum.netCents!==h.netCents||sum.taxCents!==h.taxCents)fail(503);return {...h,lines:loaded};
}
export async function resolveHeader(tx:Transaction,o:Pick<Order,'orgId'|'projectId'>,c:Pick<ContentInput,'basisReference'|'customerId'|'plannedWarehouseId'|'plannedDeliveryDate'>,day:string):Promise<FrozenHeader>{
  if(c.plannedDeliveryDate<day)fail(422);
  const row=(await tx.query(sql`SELECT p.kind AS project_kind,p.name AS project_name,p.version AS project_version,
      s.id AS customer_id,s.name AS customer_name,s.version AS customer_version,ps.version AS customer_link_version,
      w.warehouse_id,w.name AS warehouse_name,w.version AS warehouse_version,pw.version AS warehouse_link_version
    FROM project_profile p JOIN project_customer ps ON ps.org_id=p.org_id AND ps.project_id=p.project_id
    JOIN customer s ON s.org_id=ps.org_id AND s.id=ps.customer_id
    JOIN project_warehouse pw ON pw.org_id=p.org_id AND pw.project_id=p.project_id
    JOIN warehouse_profile w ON w.org_id=pw.org_id AND w.warehouse_id=pw.warehouse_id
    WHERE p.org_id=${o.orgId} AND p.project_id=${o.projectId} AND p.kind ='BUSINESS'
     AND p.status='ACTIVE' AND p.valid_from<=${day} AND (p.valid_until_exclusive IS NULL OR p.valid_until_exclusive>${day})
     AND ps.customer_id=${c.customerId} AND ps.status='ACTIVE' AND ps.valid_from<=${day} AND (ps.valid_until_exclusive IS NULL OR ps.valid_until_exclusive>${day}) AND s.status='ACTIVE'
     AND pw.warehouse_id=${c.plannedWarehouseId} AND pw.status='ACTIVE' AND pw.valid_from<=${day} AND (pw.valid_until_exclusive IS NULL OR pw.valid_until_exclusive>${day})
     AND w.status='ACTIVE' AND w.valid_from<=${day} AND (w.valid_until_exclusive IS NULL OR w.valid_until_exclusive>${day})`))[0];
  if(!row)fail(404);return snapshotHeader({...row,basis_reference:c.basisReference,planned_delivery_date:c.plannedDeliveryDate});
}
function halfUp(numerator:bigint,denominator:bigint):bigint{return (numerator+denominator/2n)/denominator;}
export async function pricedUnitRow(tx:Transaction,o:Pick<Order,'orgId'|'projectId'>,l:Pick<LineInput,'skuId'|'unitId'>,day:string):Promise<Row>{
  const r=(await tx.query(sql`SELECT s.id AS sku_id,s.name AS sku_name,s.version AS sku_version,ps.version AS sku_link_version,
      u.id AS unit_id,u.name AS unit_name,u.identity_version AS unit_identity_version,v.version AS unit_version,v.effective_from AS unit_effective_from,v.numerator,v.denominator,
      s.base_unit_id,b.name AS base_unit_name,s.base_version AS base_unit_version
    FROM project_sku ps JOIN sku s ON s.org_id=ps.org_id AND s.id=ps.sku_id
      JOIN sku_unit u ON u.org_id=s.org_id AND u.sku_id=s.id AND u.id=${l.unitId}
      JOIN sku_unit_version v ON v.org_id=u.org_id AND v.sku_id=u.sku_id AND v.unit_id=u.id
        AND v.version=(SELECT MAX(vv.version) FROM sku_unit_version vv WHERE vv.org_id=u.org_id AND vv.sku_id=u.sku_id AND vv.unit_id=u.id AND vv.effective_from<=${day})
      JOIN sku_unit b ON b.org_id=s.org_id AND b.sku_id=s.id AND b.id=s.base_unit_id
      JOIN sku_unit_version bv ON bv.org_id=s.org_id AND bv.sku_id=s.id AND bv.unit_id=s.base_unit_id AND bv.version=s.base_version AND bv.effective_from<=${day}
    WHERE ps.org_id=${o.orgId} AND ps.project_id=${o.projectId} AND ps.sku_id=${l.skuId}
      AND ps.status='ACTIVE' AND ps.valid_from<=${day} AND (ps.valid_until_exclusive IS NULL OR ps.valid_until_exclusive>${day}) AND s.status='ACTIVE' AND u.status='ACTIVE' AND b.status='ACTIVE'`))[0];
  if(!r)fail(404);
  return r;
}
async function resolveLine(tx:Transaction,o:Pick<Order,'orgId'|'projectId'>,l:LineInput,anchor:{lineId:string;lineNo:bigint;position:bigint},day:string):Promise<FrozenLine>{
  const r=await pricedUnitRow(tx,o,l,day);
  const unitVersion=n(r,'unit_version');if(unitVersion!==l.expectedUnitVersion)fail(409);
  const numerator=n(r,'numerator'),denominator=n(r,'denominator'),mult=l.qtyE3*numerator;
  if(numerator<=0n||denominator<=0n||mult%denominator!==0n)fail(422);
  const baseQtyE3=checked(mult/denominator);
  // Price is CNY * 10,000 per base unit, quantity is base units * 1,000; result CNY cents.
  const grossCents=checked(halfUp(baseQtyE3*l.salesPriceE4,100000n));
  const netCents=checked(halfUp(grossCents*10000n,10000n+l.taxRateBps),true);
  const taxCents=checked(grossCents-netCents,true);
  return {...anchor,skuId:id(r.sku_id),skuName:asString(r.sku_name),skuVersion:n(r,'sku_version'),skuLinkVersion:n(r,'sku_link_version'),unitId:id(r.unit_id),unitName:asString(r.unit_name),
    unitEffectiveFrom:asString(r.unit_effective_from),unitIdentityVersion:n(r,'unit_identity_version'),unitVersion,baseUnitId:id(r.base_unit_id),baseUnitName:asString(r.base_unit_name),baseUnitVersion:n(r,'base_unit_version'),numerator,denominator,
    qtyE3:l.qtyE3,baseQtyE3,salesPriceE4:l.salesPriceE4,taxRateBps:l.taxRateBps,grossCents,netCents,taxCents};
}
function totals(lines:readonly FrozenLine[]){return {lineCount:BigInt(lines.length),grossCents:checked(lines.reduce((a,l)=>a+l.grossCents,0n)),
  netCents:checked(lines.reduce((a,l)=>a+l.netCents,0n),true),taxCents:checked(lines.reduce((a,l)=>a+l.taxCents,0n),true)};}
async function freeze(tx:Transaction,o:Order,c:ContentInput,prev:FullSnapshot|null,hv:bigint,day:string):Promise<FullSnapshot>{
  const header=await resolveHeader(tx,o,c,day),lines:FrozenLine[]=[];
  const prior=new Map(prev?.lines.map(l=>[l.lineId,l])??[]);
  let last=prev?n((await tx.query(sql`SELECT COALESCE(MAX(line_no),0) AS n FROM doc_line WHERE org_id=${o.orgId} AND project_id=${o.projectId} AND header_id=${o.id}`))[0]??{},'n'):0n;
  for(const [index,l] of c.lines.entries()){
    let lineId:string,lineNo:bigint;
    if(l.lineId){
      const old=prior.get(l.lineId);if(!old)fail(404);
      lineId=old.lineId;lineNo=old.lineNo;
    }else{last=next(last);lineId=randomUUID();lineNo=last;}
    lines.push(await resolveLine(tx,o,l,{lineId,lineNo,position:BigInt(index+1)},day));
  }
  return {...header,contentVersion:prev?next(prev.contentVersion):1n,createdHeaderVersion:hv,...totals(lines),lines};
}
/** Re-price only an actual persisted linked draft, never edit the historic
 * price or substitute a manual order. This shares the original approved
 * pricing adapter and the actual maker's current feature/project/warehouse
 * authorization at the normal submit and independent approve boundaries. */
async function revalidateLinkedPrice(tx:Transaction,o:Order,old:FullSnapshot,moment:TrustedD2Moment){
 if(o.source==='MANUAL')return;
 if(o.source!=='INTERNAL_PROXY'&&o.source!=='SMART_TEXT'&&o.source!=='DELIVERY_FILE'&&o.source!=='SMART_IMAGE')fail(503);
 const rows=await tx.query(sql`SELECT d.source_kind,d.source_object_id,d.source_version,d.actor_id,d.customer_id,d.warehouse_id FROM delivery_order_source d
  JOIN sales_order a ON a.org_id=d.org_id AND a.project_id=d.project_id AND a.id=d.header_id AND a.source=d.source_kind AND a.source_object_id=d.source_object_id AND a.source_version=d.source_version
  WHERE d.org_id=${o.orgId} AND d.project_id=${o.projectId} AND d.header_id=${o.id}`);
 const link=rows[0];if(rows.length!==1||!link||link.source_kind!==o.source||link.actor_id!==o.makerId||link.customer_id!==old.customerId||link.warehouse_id!==old.plannedWarehouseId||old.basisReference!=='SO-SRC-'+link.source_object_id)fail(503);
 const sourceId=decoded(()=>id(link.source_object_id)),version=n(link,'source_version').toString();
 const bound=await tx.query(sql`SELECT line_id,line_ref,rule_id,rule_version FROM delivery_order_line_price WHERE org_id=${o.orgId} AND project_id=${o.projectId} AND header_id=${o.id} AND content_version=${old.contentVersion}`);
 if(bound.length!==old.lines.length)fail(503);const byId=new Map(bound.map(r=>[decoded(()=>id(r.line_id)),r]));if(byId.size!==bound.length)fail(503);
 const maker=await loadEnabledSubject(tx,o.orgId,o.makerId);if(!maker)fail(409);
 // Same ordinary project/SKU coordination point as effective-price approval.
 if(tx.dialect==='postgres')for(const sku of [...new Set(old.lines.map(l=>l.skuId))].sort()){
  if((await tx.query(sql`SELECT sku_id FROM project_sku WHERE org_id=${o.orgId} AND project_id=${o.projectId} AND sku_id=${sku} FOR UPDATE`)).length!==1)fail(409);
 }
 const picks=old.lines.map(l=>{const b=byId.get(l.lineId);if(!b)fail(503);return {lineRef:decoded(()=>id(b.line_ref)),skuId:l.skuId,unitId:l.unitId,qtyE3:l.qtyE3.toString()};});
 let plan:Awaited<ReturnType<typeof scopeDraft>>['plan'];
 try{({plan}=await scopeDraft(tx,maker,o.source,sourceId,version,{projectId:o.projectId,warehouseId:old.plannedWarehouseId,customerId:old.customerId,deliveryDate:old.plannedDeliveryDate},picks,moment));}
 catch(e){if(e instanceof DraftRuleError||e instanceof DraftAccessError&&e.statusCode!==503)fail(409);throw e;}
 if(plan.lines.length!==old.lines.length||plan.grossCents!==old.grossCents.toString()||plan.netCents!==old.netCents.toString()||plan.taxCents!==old.taxCents.toString())fail(409);
 for(const [i,l] of old.lines.entries()){
  const q=plan.lines[i]!,b=byId.get(l.lineId)!,v=q.quote;
  if(q.lineRef!==b.line_ref||v.ruleId!==b.rule_id||v.ruleVersion!==n(b,'rule_version').toString()||
   q.skuId!==l.skuId||q.skuVersion!==l.skuVersion.toString()||q.unitId!==l.unitId||q.unitVersion!==l.unitVersion.toString()||
   q.qtyE3!==l.qtyE3.toString()||q.unitNumerator!==l.numerator.toString()||q.unitDenominator!==l.denominator.toString()||
   v.baseUnitId!==l.baseUnitId||v.baseUnitVersion!==l.baseUnitVersion.toString()||v.baseQtyE3!==l.baseQtyE3.toString()||
   v.priceE4!==l.salesPriceE4.toString()||v.taxRateBps!==l.taxRateBps.toString()||v.grossCents!==l.grossCents.toString()||
   v.netCents!==l.netCents.toString()||v.taxCents!==l.taxCents.toString())fail(409);
 }
}
async function revalidate(tx:Transaction,o:Order,old:FullSnapshot,moment:TrustedD2Moment):Promise<void>{
  const day=moment.day;
  const h=await resolveHeader(tx,o,old,day),lines:FrozenLine[]=[];
  for(const l of old.lines){
    lines.push(await resolveLine(tx,o,{lineId:l.lineId,skuId:l.skuId,unitId:l.unitId,expectedUnitVersion:l.unitVersion,qtyE3:l.qtyE3,
      salesPriceE4:l.salesPriceE4,taxRateBps:l.taxRateBps},{lineId:l.lineId,lineNo:l.lineNo,position:l.position},day));
  }
  const ref={...h,contentVersion:old.contentVersion,createdHeaderVersion:old.createdHeaderVersion,...totals(lines),lines};
  if(canonical(ref)!==canonical(old))fail(409);
  await revalidateLinkedPrice(tx,o,old,moment);
}
export interface Receipt{readonly id:string;readonly event:EventOp;readonly status:State;readonly headerVersion:string;readonly contentVersion:string;readonly replayed:boolean}
function receipt(o:Order,ev:EventOp,status:State,hv:bigint,cv:bigint,replayed:boolean):Receipt{
  return {id:o.id,event:ev,status,headerVersion:hv.toString(),contentVersion:cv.toString(),replayed};
}
async function prior(tx:Transaction,s:AuthenticatedSubject,c:Command,hash:string,checkMismatch?:()=>Promise<void>):Promise<Receipt|null>{
  const row=(await tx.query(sql`SELECT e.header_id,e.header_version,e.content_version,e.operation,e.after_state,c.request_hash FROM sales_order_command c JOIN sales_order_event e
    ON e.org_id=c.org_id AND e.project_id=c.project_id AND e.header_id=c.header_id AND e.header_version=c.header_version AND e.actor_id=c.actor_id AND e.operation=c.operation
    WHERE c.org_id=${s.orgId} AND c.project_id=${c.projectId} AND c.actor_id=${s.userId} AND c.operation=${eventOp(c.op)} AND c.idem_key=${c.key}`))[0];
  if(!row)return null;
  const o=await getOrder(tx,s,c.projectId,id(row.header_id)),cv=n(row,'content_version'),snap=await getSnapshot(tx,o,cv);
  if(c.op==='CREATE'||c.op==='REVISE'||c.op==='SUBMIT'){
    if(o.makerId!==s.userId)fail(404);
    const warehouses=[snap.plannedWarehouseId];if(c.op==='REVISE')warehouses.push((await getSnapshot(tx,o,cv-1n)).plannedWarehouseId);
    await makerWarehouse(tx,s,c.projectId,warehouses);
  }else await grant(tx,s,c.projectId,'sales.approve',o.makerId);
  if(row.request_hash!==hash){await checkMismatch?.();fail(409);}
  if(c.soId!==null&&c.soId!==row.header_id)fail(503);
  return receipt(o,eventValue(row.operation),state(row.after_state),n(row,'header_version'),cv,true);
}
async function insertSnapshot(tx:Transaction,o:Order,snap:FullSnapshot,operation:'CREATED'|'REVISED'):Promise<void>{
  for(const l of snap.lines){
    await tx.execute(sql`INSERT INTO sales_order_revision_line(org_id,project_id,header_id,content_version,line_id,line_no,position,customer_id,sku_id,sku_name,sku_version,sku_link_version,
      unit_id,unit_name,unit_identity_version,unit_version,base_unit_id,base_unit_name,base_unit_version,numerator,denominator,unit_effective_from,
      qty_e3,base_qty_e3,sales_price_e4,tax_rate_bps,gross_cents,net_cents,tax_cents)
      VALUES(${o.orgId},${o.projectId},${o.id},${snap.contentVersion},${l.lineId},${l.lineNo},${l.position},${snap.customerId},${l.skuId},${l.skuName},${l.skuVersion},${l.skuLinkVersion},
        ${l.unitId},${l.unitName},${l.unitIdentityVersion},${l.unitVersion},${l.baseUnitId},${l.baseUnitName},${l.baseUnitVersion},${l.numerator},${l.denominator},${l.unitEffectiveFrom},
        ${l.qtyE3},${l.baseQtyE3},${l.salesPriceE4},${l.taxRateBps},${l.grossCents},${l.netCents},${l.taxCents})`);
    // New stable anchor must reference its pending typed line. Reused anchors remain completely immutable.
    if(!(await tx.query(sql`SELECT id FROM doc_line WHERE id=${l.lineId}`)).length)await tx.execute(sql`INSERT INTO doc_line(id,org_id,project_id,header_id,line_no) VALUES(${l.lineId},${o.orgId},${o.projectId},${o.id},${l.lineNo})`);
  }
  await tx.execute(sql`INSERT INTO sales_order_revision(org_id,project_id,header_id,content_version,created_header_version,creation_operation,project_kind,project_name,project_version,
    customer_id,customer_name,customer_version,customer_link_version,warehouse_id,warehouse_name,warehouse_version,warehouse_link_version,basis_reference,planned_delivery_date,line_count,gross_cents,net_cents,tax_cents)
    VALUES(${o.orgId},${o.projectId},${o.id},${snap.contentVersion},${snap.createdHeaderVersion},${operation},${snap.projectKind},${snap.projectName},${snap.projectVersion},
      ${snap.customerId},${snap.customerName},${snap.customerVersion},${snap.customerLinkVersion},${snap.plannedWarehouseId},${snap.warehouseName},${snap.warehouseVersion},${snap.warehouseLinkVersion},${snap.basisReference},${snap.plannedDeliveryDate},${snap.lineCount},${snap.grossCents},${snap.netCents},${snap.taxCents})`);
}
async function appendEvent(tx:Transaction,s:AuthenticatedSubject,c:Command,o:Order,hv:bigint,cv:bigint,before:State|'NONE',after:State,hash:string,requestId:string,moment:TrustedD2Moment):Promise<Receipt>{
  const op=eventOp(c.op);
  await tx.execute(sql`INSERT INTO sales_order_event(org_id,project_id,header_id,header_version,content_version,actor_id,operation,before_state,after_state,reason,request_id,occurred_ms)
    VALUES(${o.orgId},${o.projectId},${o.id},${hv},${cv},${s.userId},${op},${before},${after},${c.reason},${requestId},${moment.ms})`);
  await tx.execute(sql`INSERT INTO sales_order_command(org_id,project_id,header_id,header_version,actor_id,operation,idem_key,request_hash)
    VALUES(${o.orgId},${o.projectId},${o.id},${hv},${s.userId},${op},${c.key},${hash})`);
  const row=(await tx.query(sql`SELECT status,version FROM doc_header WHERE org_id=${o.orgId} AND project_id=${o.projectId} AND id=${o.id}`))[0];
  if(!row||row.status!==after||n(row,'version')!==hv)fail(503);
  return receipt(o,op,after,hv,cv,false);
}
interface SourceEvidence{readonly kind:'INTERNAL_PROXY'|'SMART_TEXT'|'DELIVERY_FILE'|'SMART_IMAGE';readonly id:string;readonly version:bigint;readonly fingerprint:string;
 readonly rows:readonly {ref:string;ruleId:string;ruleVersion:string;grossCents:string;netCents:string;taxCents:string}[]}
async function createCoreDraft(tx:Transaction,s:AuthenticatedSubject,c:Command,requestId:string,channel:SessionChannel,moment:TrustedD2Moment,hash:string,external:SourceEvidence|null){
 const content=c.content!,day=moment.day;
    const soId=randomUUID(),o:Order={orgId:s.orgId,projectId:c.projectId,id:soId,makerId:s.userId,source:external?.kind??'MANUAL',channel,docNo:'SO-'+soId,status:'DRAFT',headerVersion:1n,lastEvent:'CREATED',lastRejectReason:null,approvedBy:null,lastContentVersion:1n};
    const snap=await freeze(tx,o,content,null,1n,day);
    // Insert typed identity before a fresh technical anchor, never claim an old untyped header.
    if(external){
      await tx.execute(sql`INSERT INTO sales_order(id,org_id,project_id,doc_type,maker_id,initial_header_version,source,channel,source_object_id,source_version)
        VALUES(${o.id},${o.orgId},${o.projectId},'SALES_ORDER',${o.makerId},1,${external.kind},${channel},${external.id},${external.version})`);
    }else await tx.execute(sql`INSERT INTO sales_order(id,org_id,project_id,doc_type,maker_id,initial_header_version,source,channel) VALUES(${o.id},${o.orgId},${o.projectId},'SALES_ORDER',${o.makerId},1,'MANUAL',${channel})`);
    await tx.execute(sql`INSERT INTO doc_header(id,org_id,project_id,doc_type,doc_no,status,version,maker_id,approver_id)
       VALUES(${o.id},${o.orgId},${o.projectId},'SALES_ORDER',${o.docNo},'DRAFT',1,${o.makerId},NULL)`);
    await insertSnapshot(tx,o,snap,'CREATED');
    if(external){
      await tx.execute(sql`INSERT INTO delivery_order_source(org_id,project_id,source_kind,source_object_id,source_version,header_id,actor_id,warehouse_id,customer_id,fingerprint,created_ms)
        VALUES(${o.orgId},${o.projectId},${external.kind},${external.id},${external.version},${o.id},${s.userId},${snap.plannedWarehouseId},${snap.customerId},${external.fingerprint},${moment.ms})`);
      for(const [i,l] of external.rows.entries()){
        const actual=snap.lines[i];if(!actual||l.grossCents!==actual.grossCents.toString()||l.netCents!==actual.netCents.toString()||l.taxCents!==actual.taxCents.toString())fail(409);
        await tx.execute(sql`INSERT INTO delivery_order_line_price(org_id,project_id,header_id,content_version,line_id,line_ref,rule_id,rule_version)
        VALUES(${o.orgId},${o.projectId},${o.id},1,${actual.lineId},${l.ref},${l.ruleId},${BigInt(l.ruleVersion)})`);
      }
    }
    return appendEvent(tx,s,c,o,1n,1n,'NONE','DRAFT',hash,requestId,moment);
}
async function command(tx:Transaction,s:AuthenticatedSubject,c:Command,requestId:string,channel:SessionChannel,moment:TrustedD2Moment,replayError?:unknown):Promise<Receipt>{
  await grant(tx,s,c.projectId,'sales.read');
  if(moment.ms<946656000000n)fail(422);const hash=requestHash(s,c),day=moment.day;
  if(c.op==='CREATE'){
    const content=c.content!;await makerWarehouse(tx,s,c.projectId,[content.plannedWarehouseId]);
    const replay=await prior(tx,s,c,hash);if(replay)return replay;if(replayError!==undefined)throw replayError;
    return createCoreDraft(tx,s,c,requestId,channel,moment,hash,null);
  }
  const o=await getOrder(tx,s,c.projectId,c.soId!),cur=await getSnapshot(tx,o,null);
  if(c.op==='REVISE'||c.op==='SUBMIT'){
    await grant(tx,s,c.projectId,'sales.create');if(o.makerId!==s.userId)fail(404);
    if(c.op==='REVISE'&&o.source!=='MANUAL')fail(409); // A manual price override cannot replace scoped approved price terms.
    if(c.op==='REVISE')await makerWarehouse(tx,s,c.projectId,[c.content!.plannedWarehouseId]);
  }else await grant(tx,s,c.projectId,'sales.approve',o.makerId);
  const checkCurrent=()=>makerWarehouse(tx,s,c.projectId,[cur.plannedWarehouseId,...(c.content?[c.content.plannedWarehouseId]:[])]);
  const ownWrite=c.op==='REVISE'||c.op==='SUBMIT';
  const replay=await prior(tx,s,c,hash,ownWrite?checkCurrent:undefined);if(replay)return replay;
  if(ownWrite)await checkCurrent();
  const last=(await tx.query(sql`SELECT occurred_ms FROM sales_order_event WHERE org_id=${o.orgId} AND project_id=${o.projectId} AND header_id=${o.id} AND header_version=${o.headerVersion}`))[0];if(!last)fail(503);if(moment.ms<n(last,'occurred_ms'))fail(409);
  if(o.headerVersion!==c.expectedVersion)fail(409);if(replayError!==undefined)throw replayError;const hv=next(o.headerVersion);
  if(c.op==='REVISE'){
    if(o.status!=='DRAFT')fail(409);
    const snap=await freeze(tx,o,c.content!,cur,hv,day);if(canonical(businessLines(snap))===canonical(businessLines(cur)))fail(409);await insertSnapshot(tx,o,snap,'REVISED');
    return appendEvent(tx,s,c,o,hv,snap.contentVersion,'DRAFT','DRAFT',hash,requestId,moment);
  }
  if(c.op==='SUBMIT'){
    if(o.status!=='DRAFT'||o.lastEvent==='REJECT')fail(409);await revalidate(tx,o,cur,moment);
    return appendEvent(tx,s,c,o,hv,cur.contentVersion,'DRAFT','SUBMITTED',hash,requestId,moment);
  }
  if(o.status!=='SUBMITTED')fail(409);
  if(c.op==='APPROVE'){
    await makerEligible(tx,o,cur.plannedWarehouseId);await revalidate(tx,o,cur,moment);
    return appendEvent(tx,s,c,o,hv,cur.contentVersion,'SUBMITTED','APPROVED',hash,requestId,moment);
  }
  // Safe rejection is possible even if a parent or the maker became inactive. No custody or money changes.
  return appendEvent(tx,s,c,o,hv,cur.contentVersion,'SUBMITTED','DRAFT',hash,requestId,moment);
}

function headerDto(tx:Transaction,g:AccessGrant,o:Order,v:Snapshot,latestVersion:bigint,historical=false){
  if(o.lastContentVersion!==latestVersion)fail(503);
  return projectAuthorizedRecord(tx,g,{profile:'SALES',orgId:o.orgId,projectId:o.projectId,id:o.id,makerId:o.makerId,source:o.source,channel:o.channel,docNo:o.docNo,
    ...(historical?{currentStatus:o.status,currentHeaderVersion:o.headerVersion}:{status:o.status,headerVersion:o.headerVersion}),
    contentVersion:v.contentVersion,createdHeaderVersion:v.createdHeaderVersion,isLatestContentVersion:v.contentVersion===latestVersion,
    projectKind:v.projectKind,projectName:v.projectName,projectVersion:v.projectVersion,customerId:v.customerId,customerName:v.customerName,customerVersion:v.customerVersion,customerLinkVersion:v.customerLinkVersion,
    plannedWarehouseId:v.plannedWarehouseId,warehouseName:v.warehouseName,warehouseVersion:v.warehouseVersion,warehouseLinkVersion:v.warehouseLinkVersion,basisType:o.source==='MANUAL'?'MANUAL_ORDER_TERMS':'APPROVED_PRICE_RULES',basisReference:v.basisReference,plannedDeliveryDate:v.plannedDeliveryDate,
    lineCount:v.lineCount,grossCents:v.grossCents,netCents:v.netCents,taxCents:v.taxCents,notReserved:true,notDispatched:true,notPosted:true});
}
function lineDto(tx:Transaction,g:AccessGrant,o:Order,l:FrozenLine){
  return projectAuthorizedRecord(tx,g,{profile:'SALES',orgId:o.orgId,projectId:o.projectId,lineId:l.lineId,lineNo:l.lineNo,position:l.position,
    skuId:l.skuId,skuName:l.skuName,skuVersion:l.skuVersion,skuLinkVersion:l.skuLinkVersion,unitId:l.unitId,unitName:l.unitName,unitEffectiveFrom:l.unitEffectiveFrom,unitIdentityVersion:l.unitIdentityVersion,unitVersion:l.unitVersion,
    baseUnitId:l.baseUnitId,baseUnitName:l.baseUnitName,baseUnitVersion:l.baseUnitVersion,numerator:l.numerator,denominator:l.denominator,
    
    qtyE3:l.qtyE3,baseQtyE3:l.baseQtyE3,salesPriceE4:l.salesPriceE4,taxRateBps:l.taxRateBps,grossCents:l.grossCents,netCents:l.netCents,taxCents:l.taxCents});
}
function detailDto(tx:Transaction,g:AccessGrant,o:Order,v:FullSnapshot,latestVersion:bigint,historical=false){
  const decision=projectAuthorizedRecord(tx,g,{profile:'SALES',orgId:o.orgId,projectId:o.projectId,
    ...(historical?{currentLastEvent:o.lastEvent,currentLastRejectReason:o.lastRejectReason,currentApprovedBy:o.approvedBy}:{lastEvent:o.lastEvent,lastRejectReason:o.lastRejectReason,approvedBy:o.approvedBy})});
  return {...headerDto(tx,g,o,v,latestVersion,historical),...decision,lines:v.lines.map(l=>lineDto(tx,g,o,l))};
}
function limit(n:number):number{if(!Number.isInteger(n)||n<1||n>200)fail(400);return n;}
export class SalesOrders{
  readonly #sessions:AuthSessions;readonly #clock:()=>number;
  constructor(sessions:AuthSessions,clock:()=>number=Date.now){if(!(sessions instanceof AuthSessions))throw new Error('Isolated sales session service required');this.#sessions=sessions;this.#clock=clock;}
  async mutate(a:SalesSession,op:SalesOperation,pid:string,soId:unknown,body:unknown,idemKey:unknown,requestId:string):Promise<Receipt>{
    id(requestId);const c=normalize(op,pid,soId,body,idemKey);
    const write=(replayError?:unknown)=>this.#sessions.withWriteSession(a.channel,a.token,a.csrfToken,(tx,s)=>command(tx,s,c,requestId,a.channel,d2moment(this.#clock),replayError));
    try{return await write();}catch(error){if(!isUniqueViolation(error))throw error;return write(error);}
  }
  async list(a:SalesSession,pid:string,rawLimit:number,after:string){
    id(pid);limit(rawLimit);if(after)id(after);
    return this.#sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
      const g=await grant(tx,s,pid,'sales.read');
      const total=n((await tx.query(sql`SELECT COUNT(*) AS n FROM sales_order WHERE org_id=${s.orgId} AND project_id=${pid}`))[0]??{},'n');
      const rows=await tx.query(sql`SELECT r.*,h.*,p.source,p.channel,e.operation AS last_operation,e.reason AS last_reason,e.actor_id AS last_actor,e.after_state AS last_state,e.content_version AS last_content_version
    FROM sales_order p LEFT JOIN doc_header h ON h.org_id=p.org_id AND h.project_id=p.project_id AND h.id=p.id AND h.doc_type=p.doc_type AND h.maker_id=p.maker_id
    LEFT JOIN sales_order_event e ON e.org_id=h.org_id AND e.project_id=h.project_id AND e.header_id=h.id AND e.header_version=h.version
    LEFT JOIN sales_order_revision r ON r.org_id=p.org_id AND r.project_id=p.project_id AND r.header_id=p.id AND r.content_version=(SELECT MAX(t.content_version) FROM sales_order_revision t WHERE t.org_id=p.org_id AND t.project_id=p.project_id AND t.header_id=p.id)
        WHERE p.org_id=${s.orgId} AND p.project_id=${pid} AND p.id>${after} ORDER BY p.id LIMIT ${rawLimit}`);
      const items=rows.map(row=>{if(row.content_version==null)fail(503);const o=decoded(()=>order(row)),snap=decoded(()=>snapshot(row));return headerDto(tx,g,o,snap,snap.contentVersion);});
      return {items,total:total.toString()};
    });
  }
  async latest(a:SalesSession,pid:string,soId:string){id(pid);id(soId);return this.#sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
    const g=await grant(tx,s,pid,'sales.read'),o=await getOrder(tx,s,pid,soId),snap=await getSnapshot(tx,o,null);return detailDto(tx,g,o,snap,snap.contentVersion);
  });}
  async revisions(a:SalesSession,pid:string,soId:string,pageLimit:number,after:string){
    id(pid);id(soId);limit(pageLimit);const cursor=positive(after,true,MAX_VERSION);
    return this.#sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
      const g=await grant(tx,s,pid,'sales.read'),o=await getOrder(tx,s,pid,soId);
      const total=n((await tx.query(sql`SELECT COUNT(*) AS n FROM sales_order_revision WHERE org_id=${o.orgId} AND project_id=${o.projectId} AND header_id=${o.id}`))[0]??{},'n');
      const rows=await tx.query(sql`SELECT * FROM sales_order_revision WHERE org_id=${o.orgId} AND project_id=${o.projectId} AND header_id=${o.id} AND content_version>${cursor} ORDER BY content_version LIMIT ${pageLimit}`);
      return {items:rows.map(r=>headerDto(tx,g,o,snapshot(r),total,true)),total:total.toString()};
    });
  }
  async revision(a:SalesSession,pid:string,soId:string,rawVersion:string){
    id(pid);id(soId);const version=positive(rawVersion,false,MAX_VERSION);return this.#sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
      const g=await grant(tx,s,pid,'sales.read'),o=await getOrder(tx,s,pid,soId);
      const v=await getSnapshot(tx,o,version),latest=n((await tx.query(sql`SELECT MAX(content_version) AS n FROM sales_order_revision WHERE org_id=${o.orgId} AND project_id=${o.projectId} AND header_id=${o.id}`))[0]??{},'n');
      return detailDto(tx,g,o,v,latest,true);
    });
  }
}

/** Internal only: no source/actor/price/status field is exposed on the manual HTTP route.
 * Re-resolve all inputs in this same transaction before making exactly one normal Core DRAFT.
 */
export async function createLinkedDraft(tx:Transaction,s:AuthenticatedSubject,channel:SessionChannel,moment:TrustedD2Moment,requestId:string,
 kind:'INTERNAL_PROXY'|'SMART_TEXT'|'DELIVERY_FILE'|'SMART_IMAGE',sourceId:string,version:string,target:Target,picks:readonly Selection[],fingerprint:string,expectedPlanDigest:string){
 if(typeof fingerprint!=='string'||!/^[0-9a-f]{64}$/.test(fingerprint))fail(400);
 const {plan}=await scopeDraft(tx,s,kind,sourceId,version,target,picks,moment);
 const planDigest=createHash('sha256').update(JSON.stringify(plan)).digest('hex');if(planDigest!==expectedPlanDigest)fail(409);
 const old=(await tx.query(sql`SELECT actor_id,fingerprint,header_id FROM delivery_order_source WHERE org_id=${s.orgId} AND project_id=${target.projectId} AND source_kind=${kind} AND source_object_id=${sourceId} AND source_version=${BigInt(version)}`))[0];
 if(old){if(old.actor_id!==s.userId)fail(404);if(old.fingerprint!==fingerprint)fail(409);return {id:id(old.header_id),event:'CREATED' as const,status:'DRAFT' as const,headerVersion:'1',contentVersion:'1',replayed:true};}
 const content:ContentInput={basisReference:'SO-SRC-'+sourceId,customerId:target.customerId,plannedWarehouseId:target.warehouseId,plannedDeliveryDate:target.deliveryDate,
 lines:plan.lines.map(l=>({lineId:null,skuId:l.skuId,unitId:l.unitId,expectedUnitVersion:BigInt(l.unitVersion),qtyE3:BigInt(l.qtyE3),salesPriceE4:BigInt(l.quote.priceE4),taxRateBps:BigInt(l.quote.taxRateBps)}))};
 const c:Command={op:'CREATE',projectId:target.projectId,soId:null,expectedVersion:null,content,reason:null,key:kind+':'+sourceId+':'+version};
 return createCoreDraft(tx,s,c,id(requestId),channel,moment,fingerprint,{id:sourceId,version:BigInt(version),fingerprint,kind,rows:plan.lines.map(l=>({ref:l.lineRef,ruleId:l.quote.ruleId,
 ruleVersion:l.quote.ruleVersion,grossCents:l.quote.grossCents,netCents:l.quote.netCents,taxCents:l.quote.taxCents}))});
}
