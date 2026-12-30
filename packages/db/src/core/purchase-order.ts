import {createHash,randomUUID} from 'node:crypto';
import {fieldBigInt,isUniqueViolation,type Transaction} from '../connection.js';
import {sql} from '../sql.js';
import {authorize,projectAuthorizedRecord,type AuthenticatedSubject,type AccessGrant} from '../authorization.js';
import {AuthSessions,type SessionChannel} from '../session.js';

const MAX=(1n<<63n)-1n,MAX_VERSION=2147483647n;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const IDEM=/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;
const MIGRATION='20261230001000_core_purchase_order';
export const PURCHASE_REJECT_REASONS=Object.freeze(['QUANTITY_OR_UNIT','PRICE_OR_TAX','SUPPLIER_OR_WAREHOUSE','PLAN_DATE','OTHER_REVIEW'] as const);
export type PurchaseOperation='CREATE'|'REVISE'|'SUBMIT'|'APPROVE'|'REJECT';
type EventOp='CREATED'|'REVISED'|'SUBMIT'|'APPROVE'|'REJECT';
type State='DRAFT'|'SUBMITTED'|'APPROVED';
type Row=Readonly<Record<string,unknown>>;
export interface PurchaseSession{readonly channel:SessionChannel;readonly token:unknown;readonly csrfToken:unknown}
export class PurchaseError extends Error{
  constructor(readonly statusCode:400|404|409|422){super('Purchase request rejected');}
}
function fail(status:400|404|409|422):never{throw new PurchaseError(status);}
function id(v:unknown):string{if(typeof v!=='string'||!UUID.test(v))fail(400);return v;}
function key(v:unknown):string{if(typeof v!=='string'||!IDEM.test(v))fail(400);return v;}
function asString(v:unknown):string{if(typeof v!=='string')throw new Error('Invalid purchase storage');return v;}
function asNullable(v:unknown):string|null{return v===null?null:asString(v);}
function n(row:Row,k:string):bigint{return fieldBigInt(row[k]);}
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
function today():string{
  const p=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
  const part=(k:string)=>p.find(x=>x.type===k)?.value;return businessDate(part('year')+'-'+part('month')+'-'+part('day'));
}
function obj(v:unknown,fields:readonly string[],required:readonly string[]):Record<string,unknown>{
  if(v===null||typeof v!=='object'||Array.isArray(v))fail(400);const r=v as Record<string,unknown>;
  if(Object.keys(r).some(k=>!fields.includes(k))||required.some(k=>!Object.hasOwn(r,k)))fail(400);return r;
}
function state(v:unknown):State{if(v!=='DRAFT'&&v!=='SUBMITTED'&&v!=='APPROVED')throw new Error('Invalid purchase state');return v;}
function eventOp(op:PurchaseOperation):EventOp{return op==='CREATE'?'CREATED':op==='REVISE'?'REVISED':op;}
function eventValue(v:unknown):EventOp{if(!['CREATED','REVISED','SUBMIT','APPROVE','REJECT'].includes(asString(v)))throw new Error('Invalid purchase event');return v as EventOp;}
function reason(v:unknown):string{if(typeof v!=='string'||!(PURCHASE_REJECT_REASONS as readonly string[]).includes(v))fail(400);return v;}
function canonical(value:unknown):string{return JSON.stringify(value,(_k,v:unknown)=>typeof v==='bigint'?v.toString():v);}
const CONTENT_FIELDS=['supplierId','warehouseId','plannedDeliveryDate','lines'] as const;
const LINE_FIELDS=['skuId','unitId','expectedUnitVersion','qtyE3','expectedManufacturerId','purchasePriceE4','taxRateBps'] as const;
interface LineInput{readonly lineId:string|null;readonly skuId:string;readonly unitId:string;readonly expectedUnitVersion:bigint;readonly qtyE3:bigint;readonly expectedManufacturerId:string|null;readonly purchasePriceE4:bigint;readonly taxRateBps:bigint}
interface ContentInput{readonly supplierId:string;readonly warehouseId:string;readonly plannedDeliveryDate:string;readonly lines:readonly LineInput[]}
interface Command{readonly op:PurchaseOperation;readonly projectId:string;readonly poId:string|null;readonly expectedVersion:bigint|null;readonly content:ContentInput|null;readonly reason:string|null;readonly key:string}
function contentInput(r:Record<string,unknown>,revise:boolean):ContentInput{
  if(!Array.isArray(r.lines)||r.lines.length<1||r.lines.length>200)fail(422);
  const lines=r.lines.map(raw=>{
    const l=obj(raw,revise?['lineId',...LINE_FIELDS]:LINE_FIELDS,LINE_FIELDS.filter(x=>x!=='expectedManufacturerId'));
    return {lineId:l.lineId==null?null:id(l.lineId),skuId:id(l.skuId),unitId:id(l.unitId),expectedUnitVersion:positive(l.expectedUnitVersion),
      qtyE3:positive(l.qtyE3),expectedManufacturerId:l.expectedManufacturerId==null?null:id(l.expectedManufacturerId),
      purchasePriceE4:positive(l.purchasePriceE4),taxRateBps:positive(l.taxRateBps,true,10000n)};
  });
  const existing=lines.map(l=>l.lineId).filter((v):v is string=>v!==null);
  if(new Set(existing).size!==existing.length)fail(422);
  return {supplierId:id(r.supplierId),warehouseId:id(r.warehouseId),plannedDeliveryDate:businessDate(r.plannedDeliveryDate),lines};
}
function normalize(op:PurchaseOperation,projectId:unknown,poId:unknown,body:unknown,idemKey:unknown):Command{
  const project=id(projectId),k=key(idemKey);
  if(op==='CREATE'){
    const b=obj(body,CONTENT_FIELDS,CONTENT_FIELDS);
    return {op,projectId:project,poId:null,expectedVersion:null,content:contentInput(b,false),reason:null,key:k};
  }
  const target=id(poId);
  if(op==='REVISE'){
    const allowed=['expectedVersion',...CONTENT_FIELDS],b=obj(body,allowed,allowed);
    return {op,projectId:project,poId:target,expectedVersion:positive(b.expectedVersion,false,MAX_VERSION),content:contentInput(b,true),reason:null,key:k};
  }
  const fields=op==='REJECT'?['expectedVersion','reason']:['expectedVersion'],b=obj(body,fields,fields);
  return {op,projectId:project,poId:target,expectedVersion:positive(b.expectedVersion,false,MAX_VERSION),content:null,reason:op==='REJECT'?reason(b.reason):null,key:k};
}
function requestHash(s:AuthenticatedSubject,c:Command):string{
  return createHash('sha256').update(canonical([s.orgId,s.userId,c.projectId,c.poId,c.op,c.expectedVersion,c.content,c.reason])).digest('hex');
}
interface Order{readonly orgId:string;readonly projectId:string;readonly id:string;readonly makerId:string;readonly docNo:string;readonly status:State;readonly headerVersion:bigint;readonly lastEvent:EventOp;readonly lastRejectReason:string|null;readonly approvedBy:string|null;readonly lastContentVersion:bigint}
interface FrozenHeader{readonly projectKind:string;readonly projectName:string;readonly projectVersion:bigint;readonly supplierId:string;readonly supplierName:string;readonly supplierVersion:bigint;readonly supplierLinkVersion:bigint;readonly warehouseId:string;readonly warehouseName:string;readonly warehouseVersion:bigint;readonly warehouseLinkVersion:bigint;readonly plannedDeliveryDate:string}
interface FrozenLine{readonly lineId:string;readonly lineNo:bigint;readonly position:bigint;readonly skuId:string;readonly skuName:string;readonly skuVersion:bigint;readonly skuLinkVersion:bigint;readonly unitId:string;readonly unitName:string;readonly unitIdentityVersion:bigint;readonly unitVersion:bigint;readonly baseUnitId:string;readonly baseUnitName:string;readonly baseUnitVersion:bigint;readonly numerator:bigint;readonly denominator:bigint;readonly expectedManufacturerId:string|null;readonly expectedManufacturerName:string|null;readonly manufacturerVersion:bigint|null;readonly manufacturerChannelVersion:bigint|null;readonly qtyE3:bigint;readonly baseQtyE3:bigint;readonly purchasePriceE4:bigint;readonly taxRateBps:bigint;readonly grossCents:bigint;readonly netCents:bigint;readonly taxCents:bigint}
interface Snapshot extends FrozenHeader{readonly contentVersion:bigint;readonly createdHeaderVersion:bigint;readonly lineCount:bigint;readonly grossCents:bigint;readonly netCents:bigint;readonly taxCents:bigint}
interface FullSnapshot extends Snapshot{readonly lines:readonly FrozenLine[]}
function order(row:Row):Order{
  const status=state(row.status),lastEvent=eventValue(row.last_operation),approvedBy=status==='APPROVED'?id(row.approver_id):null;
  if(row.last_state!==status||(status==='APPROVED'?(lastEvent!=='APPROVE'||approvedBy!==row.last_actor):row.approver_id!==null))throw new Error('Unsealed purchase event');
  const lastRejectReason=lastEvent==='REJECT'&&status==='DRAFT'?reason(row.last_reason):null;
  return {orgId:id(row.org_id),projectId:id(row.project_id),id:id(row.id),makerId:id(row.maker_id),docNo:asString(row.doc_no),status,headerVersion:n(row,'version'),lastEvent,lastRejectReason,approvedBy,lastContentVersion:n(row,'last_content_version')};
}
function snapshotHeader(r:Row):FrozenHeader{return {projectKind:asString(r.project_kind),projectName:asString(r.project_name),projectVersion:n(r,'project_version'),
  supplierId:id(r.supplier_id),supplierName:asString(r.supplier_name),supplierVersion:n(r,'supplier_version'),supplierLinkVersion:n(r,'supplier_link_version'),
  warehouseId:id(r.warehouse_id),warehouseName:asString(r.warehouse_name),warehouseVersion:n(r,'warehouse_version'),warehouseLinkVersion:n(r,'warehouse_link_version'),plannedDeliveryDate:asString(r.planned_delivery_date)};}
function snapshot(r:Row):Snapshot{return {...snapshotHeader(r),contentVersion:n(r,'content_version'),createdHeaderVersion:n(r,'created_header_version'),lineCount:n(r,'line_count'),grossCents:n(r,'gross_cents'),netCents:n(r,'net_cents'),taxCents:n(r,'tax_cents')};}
function line(r:Row):FrozenLine{return {lineId:id(r.line_id),lineNo:n(r,'line_no'),position:n(r,'position'),skuId:id(r.sku_id),skuName:asString(r.sku_name),skuVersion:n(r,'sku_version'),skuLinkVersion:n(r,'sku_link_version'),
  unitId:id(r.unit_id),unitName:asString(r.unit_name),unitIdentityVersion:n(r,'unit_identity_version'),unitVersion:n(r,'unit_version'),
  baseUnitId:id(r.base_unit_id),baseUnitName:asString(r.base_unit_name),baseUnitVersion:n(r,'base_unit_version'),numerator:n(r,'numerator'),denominator:n(r,'denominator'),
  expectedManufacturerId:asNullable(r.expected_manufacturer_id),expectedManufacturerName:asNullable(r.expected_manufacturer_name),
  manufacturerVersion:r.manufacturer_version===null?null:n(r,'manufacturer_version'),manufacturerChannelVersion:r.manufacturer_channel_version===null?null:n(r,'manufacturer_channel_version'),
  qtyE3:n(r,'qty_e3'),baseQtyE3:n(r,'base_qty_e3'),purchasePriceE4:n(r,'purchase_price_e4'),taxRateBps:n(r,'tax_rate_bps'),
  grossCents:n(r,'gross_cents'),netCents:n(r,'net_cents'),taxCents:n(r,'tax_cents')};}

async function actualProject(tx:Transaction,s:AuthenticatedSubject,project:string):Promise<void>{
  // Previous real fixtures must remain usable, without pretending 01000 exists.
  if(!(await tx.query(sql`SELECT migration_name FROM _prisma_migrations WHERE migration_name=${MIGRATION} AND finished_at IS NOT NULL AND rolled_back_at IS NULL`)).length)fail(404);
  if(!(await tx.query(sql`SELECT project_id FROM project_profile WHERE org_id=${s.orgId} AND project_id=${project} AND kind IN ('BUSINESS','COMMON_POOL')`)).length)fail(404);
}
async function grant(tx:Transaction,s:AuthenticatedSubject,project:string,action:'purchase.read'|'purchase.create'|'purchase.approve',makerId?:string):Promise<AccessGrant>{
  await actualProject(tx,s,project);
  const g=await authorize(tx,s,{action,orgId:s.orgId,projectIds:[project],...(makerId===undefined?{}:{makerId})});
  if(!g)fail(404);return g;
}
async function makerWarehouse(tx:Transaction,s:AuthenticatedSubject,project:string,warehouses:readonly string[]):Promise<void>{
  // Both PURCHASE and the independent warehouse grant must be the actual same PURCHASER role.
  const p=await grant(tx,s,project,'purchase.create');
  const w=await authorize(tx,s,{action:'master.warehouse.read',orgId:s.orgId,projectIds:[project],warehouseIds:[...new Set(warehouses)]});
  if(!p.roles.includes('PURCHASER')||!w?.roles.includes('PURCHASER'))fail(404);
}
async function makerEligible(tx:Transaction,o:Order,warehouse:string):Promise<void>{
  // Real current role, action and both membership edges, not a principal minted for the historical maker.
  const rows=await tx.query(sql`SELECT u.id FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='PURCHASER'
    JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='purchase.create'
    JOIN role_permission wr ON wr.role_code=ur.role_code AND wr.permission_code='master.warehouse.read'
    JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=${o.projectId}
    JOIN warehouse_member wm ON wm.org_id=ur.org_id AND wm.user_id=ur.user_id AND wm.role_code=ur.role_code AND wm.warehouse_id=${warehouse}
    WHERE u.org_id=${o.orgId} AND u.id=${o.makerId} AND u.enabled=1`);
  if(rows.length!==1)fail(422);
}
async function getOrder(tx:Transaction,s:AuthenticatedSubject,pid:string,poId:string):Promise<Order>{
  const row=(await tx.query(sql`SELECT h.*,e.operation AS last_operation,e.reason AS last_reason,e.actor_id AS last_actor,e.after_state AS last_state,e.content_version AS last_content_version
    FROM purchase_order p JOIN doc_header h ON h.org_id=p.org_id AND h.project_id=p.project_id AND h.id=p.id AND h.doc_type=p.doc_type AND h.maker_id=p.maker_id
    JOIN purchase_order_event e ON e.org_id=h.org_id AND e.project_id=h.project_id AND e.header_id=h.id AND e.header_version=h.version
    WHERE p.org_id=${s.orgId} AND p.project_id=${pid} AND p.id=${poId}`))[0];
  if(!row)fail(404);return order(row);
}
async function getSnapshot(tx:Transaction,o:Order,version:bigint|null):Promise<FullSnapshot>{
  const r=(await tx.query(sql`SELECT * FROM purchase_order_revision WHERE org_id=${o.orgId} AND project_id=${o.projectId} AND header_id=${o.id}
     AND (${version===null?1:0}=1 OR content_version=${version??0n}) ORDER BY content_version DESC LIMIT 1`))[0];if(!r)fail(404);
  const h=snapshot(r),rows=await tx.query(sql`SELECT * FROM purchase_order_revision_line WHERE org_id=${o.orgId} AND project_id=${o.projectId} AND header_id=${o.id} AND content_version=${h.contentVersion} ORDER BY position`);
  if(BigInt(rows.length)!==h.lineCount)throw new Error('Invalid sealed purchase line count');return {...h,lines:rows.map(line)};
}
async function resolveHeader(tx:Transaction,o:Pick<Order,'orgId'|'projectId'>,c:Pick<ContentInput,'supplierId'|'warehouseId'|'plannedDeliveryDate'>,day:string):Promise<FrozenHeader>{
  if(c.plannedDeliveryDate<day)fail(422);
  const row=(await tx.query(sql`SELECT p.kind AS project_kind,p.name AS project_name,p.version AS project_version,
      s.id AS supplier_id,s.name AS supplier_name,s.version AS supplier_version,ps.version AS supplier_link_version,
      w.warehouse_id,w.name AS warehouse_name,w.version AS warehouse_version,pw.version AS warehouse_link_version
    FROM project_profile p JOIN project_supplier ps ON ps.org_id=p.org_id AND ps.project_id=p.project_id
    JOIN supplier s ON s.org_id=ps.org_id AND s.id=ps.supplier_id
    JOIN project_warehouse pw ON pw.org_id=p.org_id AND pw.project_id=p.project_id
    JOIN warehouse_profile w ON w.org_id=pw.org_id AND w.warehouse_id=pw.warehouse_id
    WHERE p.org_id=${o.orgId} AND p.project_id=${o.projectId} AND p.kind IN ('BUSINESS','COMMON_POOL')
     AND p.status='ACTIVE' AND p.valid_from<=${day} AND (p.valid_until_exclusive IS NULL OR p.valid_until_exclusive>${day})
     AND ps.supplier_id=${c.supplierId} AND ps.status='ACTIVE' AND ps.valid_from<=${day} AND (ps.valid_until_exclusive IS NULL OR ps.valid_until_exclusive>${day}) AND s.status='ACTIVE'
     AND pw.warehouse_id=${c.warehouseId} AND pw.status='ACTIVE' AND pw.valid_from<=${day} AND (pw.valid_until_exclusive IS NULL OR pw.valid_until_exclusive>${day})
     AND w.status='ACTIVE' AND w.valid_from<=${day} AND (w.valid_until_exclusive IS NULL OR w.valid_until_exclusive>${day})`))[0];
  if(!row)fail(404);return snapshotHeader({...row,planned_delivery_date:c.plannedDeliveryDate});
}
function halfUp(numerator:bigint,denominator:bigint):bigint{return (numerator+denominator/2n)/denominator;}
async function resolveLine(tx:Transaction,o:Pick<Order,'orgId'|'projectId'>,supplierId:string,l:LineInput,anchor:{lineId:string;lineNo:bigint;position:bigint},day:string):Promise<FrozenLine>{
  const r=(await tx.query(sql`SELECT s.id AS sku_id,s.name AS sku_name,s.version AS sku_version,ps.version AS sku_link_version,
      u.id AS unit_id,u.name AS unit_name,u.identity_version AS unit_identity_version,v.version AS unit_version,v.numerator,v.denominator,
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
  const unitVersion=n(r,'unit_version');if(unitVersion!==l.expectedUnitVersion)fail(409);
  let manufacturer:Row|null=null;
  if(l.expectedManufacturerId){
    manufacturer=(await tx.query(sql`SELECT m.id,m.name,m.version,sm.version AS channel_version FROM supplier_manufacturer sm
      JOIN manufacturer m ON m.org_id=sm.org_id AND m.id=sm.manufacturer_id
      WHERE sm.org_id=${o.orgId} AND sm.supplier_id=${supplierId} AND sm.manufacturer_id=${l.expectedManufacturerId}
      AND sm.status='ACTIVE' AND sm.valid_from<=${day} AND (sm.valid_until_exclusive IS NULL OR sm.valid_until_exclusive>${day}) AND m.status='ACTIVE'`))[0]??null;
    if(!manufacturer)fail(404);
  }
  const numerator=n(r,'numerator'),denominator=n(r,'denominator'),mult=l.qtyE3*numerator;
  if(numerator<=0n||denominator<=0n||mult%denominator!==0n)fail(422);
  const baseQtyE3=checked(mult/denominator);
  // Price is CNY * 10,000 per base unit, quantity is base units * 1,000; result CNY cents.
  const grossCents=checked(halfUp(baseQtyE3*l.purchasePriceE4,100000n));
  const netCents=checked(halfUp(grossCents*10000n,10000n+l.taxRateBps),true);
  const taxCents=checked(grossCents-netCents,true);
  return {...anchor,skuId:id(r.sku_id),skuName:asString(r.sku_name),skuVersion:n(r,'sku_version'),skuLinkVersion:n(r,'sku_link_version'),unitId:id(r.unit_id),unitName:asString(r.unit_name),
    unitIdentityVersion:n(r,'unit_identity_version'),unitVersion,baseUnitId:id(r.base_unit_id),baseUnitName:asString(r.base_unit_name),baseUnitVersion:n(r,'base_unit_version'),numerator,denominator,
    expectedManufacturerId:l.expectedManufacturerId,expectedManufacturerName:manufacturer?asString(manufacturer.name):null,manufacturerVersion:manufacturer?n(manufacturer,'version'):null,
    manufacturerChannelVersion:manufacturer?n(manufacturer,'channel_version'):null,qtyE3:l.qtyE3,baseQtyE3,purchasePriceE4:l.purchasePriceE4,taxRateBps:l.taxRateBps,grossCents,netCents,taxCents};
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
    lines.push(await resolveLine(tx,o,header.supplierId,l,{lineId,lineNo,position:BigInt(index+1)},day));
  }
  return {...header,contentVersion:prev?next(prev.contentVersion):1n,createdHeaderVersion:hv,...totals(lines),lines};
}
async function revalidate(tx:Transaction,o:Order,old:FullSnapshot,day:string):Promise<void>{
  const h=await resolveHeader(tx,o,old,day),lines:FrozenLine[]=[];
  for(const l of old.lines){
    lines.push(await resolveLine(tx,o,old.supplierId,{lineId:l.lineId,skuId:l.skuId,unitId:l.unitId,expectedUnitVersion:l.unitVersion,qtyE3:l.qtyE3,
      expectedManufacturerId:l.expectedManufacturerId,purchasePriceE4:l.purchasePriceE4,taxRateBps:l.taxRateBps},{lineId:l.lineId,lineNo:l.lineNo,position:l.position},day));
  }
  const ref={...h,contentVersion:old.contentVersion,createdHeaderVersion:old.createdHeaderVersion,...totals(lines),lines};
  if(canonical(ref)!==canonical(old))fail(409);
}
interface Receipt{readonly id:string;readonly event:EventOp;readonly status:State;readonly headerVersion:string;readonly contentVersion:string;readonly replayed:boolean}
function receipt(o:Order,ev:EventOp,status:State,hv:bigint,cv:bigint,replayed:boolean):Receipt{
  return {id:o.id,event:ev,status,headerVersion:hv.toString(),contentVersion:cv.toString(),replayed};
}
async function prior(tx:Transaction,s:AuthenticatedSubject,c:Command,hash:string,checkMismatch?:()=>Promise<void>):Promise<Receipt|null>{
  const row=(await tx.query(sql`SELECT e.header_id,e.header_version,e.content_version,e.operation,e.after_state,c.request_hash FROM purchase_order_command c JOIN purchase_order_event e
    ON e.org_id=c.org_id AND e.project_id=c.project_id AND e.header_id=c.header_id AND e.header_version=c.header_version AND e.actor_id=c.actor_id AND e.operation=c.operation
    WHERE c.org_id=${s.orgId} AND c.project_id=${c.projectId} AND c.actor_id=${s.userId} AND c.operation=${eventOp(c.op)} AND c.idem_key=${c.key}`))[0];
  if(!row)return null;
  const o=await getOrder(tx,s,c.projectId,id(row.header_id)),cv=n(row,'content_version'),snap=await getSnapshot(tx,o,cv);
  if(c.op==='CREATE'||c.op==='REVISE'||c.op==='SUBMIT'){
    if(o.makerId!==s.userId)fail(404);
    const warehouses=[snap.warehouseId];if(c.op==='REVISE')warehouses.push((await getSnapshot(tx,o,cv-1n)).warehouseId);
    await makerWarehouse(tx,s,c.projectId,warehouses);
  }else await grant(tx,s,c.projectId,'purchase.approve',o.makerId);
  if(row.request_hash!==hash){await checkMismatch?.();fail(409);}
  if(c.poId!==null&&c.poId!==row.header_id)throw new Error('Unexpected purchase replay identity');
  return receipt(o,eventValue(row.operation),state(row.after_state),n(row,'header_version'),cv,true);
}
async function insertSnapshot(tx:Transaction,o:Order,snap:FullSnapshot,operation:'CREATED'|'REVISED'):Promise<void>{
  for(const l of snap.lines){
    await tx.execute(sql`INSERT INTO purchase_order_revision_line(org_id,project_id,header_id,content_version,line_id,line_no,position,supplier_id,sku_id,sku_name,sku_version,sku_link_version,
      unit_id,unit_name,unit_identity_version,unit_version,base_unit_id,base_unit_name,base_unit_version,numerator,denominator,expected_manufacturer_id,expected_manufacturer_name,manufacturer_version,manufacturer_channel_version,
      qty_e3,base_qty_e3,purchase_price_e4,tax_rate_bps,gross_cents,net_cents,tax_cents)
      VALUES(${o.orgId},${o.projectId},${o.id},${snap.contentVersion},${l.lineId},${l.lineNo},${l.position},${snap.supplierId},${l.skuId},${l.skuName},${l.skuVersion},${l.skuLinkVersion},
        ${l.unitId},${l.unitName},${l.unitIdentityVersion},${l.unitVersion},${l.baseUnitId},${l.baseUnitName},${l.baseUnitVersion},${l.numerator},${l.denominator},${l.expectedManufacturerId},${l.expectedManufacturerName},${l.manufacturerVersion},${l.manufacturerChannelVersion},
        ${l.qtyE3},${l.baseQtyE3},${l.purchasePriceE4},${l.taxRateBps},${l.grossCents},${l.netCents},${l.taxCents})`);
    // New stable anchor must reference its pending typed line. Reused anchors remain completely immutable.
    if(!(await tx.query(sql`SELECT id FROM doc_line WHERE id=${l.lineId}`)).length)await tx.execute(sql`INSERT INTO doc_line(id,org_id,project_id,header_id,line_no) VALUES(${l.lineId},${o.orgId},${o.projectId},${o.id},${l.lineNo})`);
  }
  await tx.execute(sql`INSERT INTO purchase_order_revision(org_id,project_id,header_id,content_version,created_header_version,creation_operation,project_kind,project_name,project_version,
    supplier_id,supplier_name,supplier_version,supplier_link_version,warehouse_id,warehouse_name,warehouse_version,warehouse_link_version,planned_delivery_date,line_count,gross_cents,net_cents,tax_cents)
    VALUES(${o.orgId},${o.projectId},${o.id},${snap.contentVersion},${snap.createdHeaderVersion},${operation},${snap.projectKind},${snap.projectName},${snap.projectVersion},
      ${snap.supplierId},${snap.supplierName},${snap.supplierVersion},${snap.supplierLinkVersion},${snap.warehouseId},${snap.warehouseName},${snap.warehouseVersion},${snap.warehouseLinkVersion},${snap.plannedDeliveryDate},${snap.lineCount},${snap.grossCents},${snap.netCents},${snap.taxCents})`);
}
async function appendEvent(tx:Transaction,s:AuthenticatedSubject,c:Command,o:Order,hv:bigint,cv:bigint,before:State|'NONE',after:State,hash:string,requestId:string):Promise<Receipt>{
  const op=eventOp(c.op);
  await tx.execute(sql`INSERT INTO purchase_order_event(org_id,project_id,header_id,header_version,content_version,actor_id,operation,before_state,after_state,reason,request_id,occurred_ms)
    VALUES(${o.orgId},${o.projectId},${o.id},${hv},${cv},${s.userId},${op},${before},${after},${c.reason},${requestId},${BigInt(Date.now())})`);
  await tx.execute(sql`INSERT INTO purchase_order_command(org_id,project_id,header_id,header_version,actor_id,operation,idem_key,request_hash)
    VALUES(${o.orgId},${o.projectId},${o.id},${hv},${s.userId},${op},${c.key},${hash})`);
  const row=(await tx.query(sql`SELECT status,version FROM doc_header WHERE org_id=${o.orgId} AND project_id=${o.projectId} AND id=${o.id}`))[0];
  if(!row||row.status!==after||n(row,'version')!==hv)throw new Error('Purchase header transition not sealed');
  return receipt(o,op,after,hv,cv,false);
}
async function command(tx:Transaction,s:AuthenticatedSubject,c:Command,requestId:string,replayError?:unknown):Promise<Receipt>{
  await grant(tx,s,c.projectId,'purchase.read');
  const hash=requestHash(s,c),day=today();
  if(c.op==='CREATE'){
    const content=c.content!;await makerWarehouse(tx,s,c.projectId,[content.warehouseId]);
    const replay=await prior(tx,s,c,hash);if(replay)return replay;if(replayError!==undefined)throw replayError;
    const poId=randomUUID(),o:Order={orgId:s.orgId,projectId:c.projectId,id:poId,makerId:s.userId,docNo:'PO-'+poId,status:'DRAFT',headerVersion:1n,lastEvent:'CREATED',lastRejectReason:null,approvedBy:null,lastContentVersion:1n};
    const snap=await freeze(tx,o,content,null,1n,day);
    // Insert typed identity before a fresh technical anchor, never claim an old untyped header.
    await tx.execute(sql`INSERT INTO purchase_order(id,org_id,project_id,doc_type,maker_id,initial_header_version) VALUES(${o.id},${o.orgId},${o.projectId},'PURCHASE_ORDER',${o.makerId},1)`);
    await tx.execute(sql`INSERT INTO doc_header(id,org_id,project_id,doc_type,doc_no,status,version,maker_id,approver_id)
       VALUES(${o.id},${o.orgId},${o.projectId},'PURCHASE_ORDER',${o.docNo},'DRAFT',1,${o.makerId},NULL)`);
    await insertSnapshot(tx,o,snap,'CREATED');return appendEvent(tx,s,c,o,1n,1n,'NONE','DRAFT',hash,requestId);
  }
  const o=await getOrder(tx,s,c.projectId,c.poId!),cur=await getSnapshot(tx,o,null);
  if(c.op==='REVISE'||c.op==='SUBMIT'){
    await grant(tx,s,c.projectId,'purchase.create');if(o.makerId!==s.userId)fail(404);
    if(c.op==='REVISE')await makerWarehouse(tx,s,c.projectId,[c.content!.warehouseId]);
  }else await grant(tx,s,c.projectId,'purchase.approve',o.makerId);
  const checkCurrent=()=>makerWarehouse(tx,s,c.projectId,[cur.warehouseId,...(c.content?[c.content.warehouseId]:[])]);
  const ownWrite=c.op==='REVISE'||c.op==='SUBMIT';
  const replay=await prior(tx,s,c,hash,ownWrite?checkCurrent:undefined);if(replay)return replay;
  if(ownWrite)await checkCurrent();
  if(o.headerVersion!==c.expectedVersion)fail(409);if(replayError!==undefined)throw replayError;const hv=next(o.headerVersion);
  if(c.op==='REVISE'){
    if(o.status!=='DRAFT')fail(409);
    const snap=await freeze(tx,o,c.content!,cur,hv,day);await insertSnapshot(tx,o,snap,'REVISED');
    return appendEvent(tx,s,c,o,hv,snap.contentVersion,'DRAFT','DRAFT',hash,requestId);
  }
  if(c.op==='SUBMIT'){
    if(o.status!=='DRAFT')fail(409);await revalidate(tx,o,cur,day);
    return appendEvent(tx,s,c,o,hv,cur.contentVersion,'DRAFT','SUBMITTED',hash,requestId);
  }
  if(o.status!=='SUBMITTED')fail(409);
  if(c.op==='APPROVE'){
    await makerEligible(tx,o,cur.warehouseId);await revalidate(tx,o,cur,day);
    return appendEvent(tx,s,c,o,hv,cur.contentVersion,'SUBMITTED','APPROVED',hash,requestId);
  }
  // Safe rejection is possible even if a parent or the maker became inactive. No custody or money changes.
  return appendEvent(tx,s,c,o,hv,cur.contentVersion,'SUBMITTED','DRAFT',hash,requestId);
}

function headerDto(tx:Transaction,g:AccessGrant,o:Order,v:Snapshot,latestVersion:bigint,historical=false){
  if(o.lastContentVersion!==latestVersion)throw new Error('Purchase event content mismatch');
  return projectAuthorizedRecord(tx,g,{profile:'PURCHASE',orgId:o.orgId,projectId:o.projectId,id:o.id,makerId:o.makerId,docNo:o.docNo,
    ...(historical?{currentStatus:o.status,currentHeaderVersion:o.headerVersion}:{status:o.status,headerVersion:o.headerVersion}),
    contentVersion:v.contentVersion,createdHeaderVersion:v.createdHeaderVersion,isLatestContentVersion:v.contentVersion===latestVersion,
    projectKind:v.projectKind,projectName:v.projectName,projectVersion:v.projectVersion,supplierId:v.supplierId,supplierName:v.supplierName,supplierVersion:v.supplierVersion,supplierLinkVersion:v.supplierLinkVersion,
    plannedWarehouseId:v.warehouseId,warehouseName:v.warehouseName,warehouseVersion:v.warehouseVersion,warehouseLinkVersion:v.warehouseLinkVersion,plannedDeliveryDate:v.plannedDeliveryDate,
    lineCount:v.lineCount,grossCents:v.grossCents,netCents:v.netCents,taxCents:v.taxCents,notReceipt:true,notFoodSafetyApproval:true});
}
function lineDto(tx:Transaction,g:AccessGrant,o:Order,l:FrozenLine){
  return projectAuthorizedRecord(tx,g,{profile:'PURCHASE',orgId:o.orgId,projectId:o.projectId,lineId:l.lineId,lineNo:l.lineNo,position:l.position,
    skuId:l.skuId,skuName:l.skuName,skuVersion:l.skuVersion,skuLinkVersion:l.skuLinkVersion,unitId:l.unitId,unitName:l.unitName,unitIdentityVersion:l.unitIdentityVersion,unitVersion:l.unitVersion,
    baseUnitId:l.baseUnitId,baseUnitName:l.baseUnitName,baseUnitVersion:l.baseUnitVersion,numerator:l.numerator,denominator:l.denominator,
    expectedManufacturerId:l.expectedManufacturerId,expectedManufacturerName:l.expectedManufacturerName,manufacturerVersion:l.manufacturerVersion,manufacturerChannelVersion:l.manufacturerChannelVersion,
    qtyE3:l.qtyE3,baseQtyE3:l.baseQtyE3,purchasePriceE4:l.purchasePriceE4,taxRateBps:l.taxRateBps,grossCents:l.grossCents,netCents:l.netCents,taxCents:l.taxCents});
}
function detailDto(tx:Transaction,g:AccessGrant,o:Order,v:FullSnapshot,latestVersion:bigint,historical=false){
  const decision=projectAuthorizedRecord(tx,g,{profile:'PURCHASE',orgId:o.orgId,projectId:o.projectId,
    ...(historical?{currentLastEvent:o.lastEvent,currentLastRejectReason:o.lastRejectReason,currentApprovedBy:o.approvedBy}:{lastEvent:o.lastEvent,lastRejectReason:o.lastRejectReason,approvedBy:o.approvedBy})});
  return {...headerDto(tx,g,o,v,latestVersion,historical),...decision,lines:v.lines.map(l=>lineDto(tx,g,o,l))};
}
function limit(n:number):number{if(!Number.isInteger(n)||n<1||n>200)fail(400);return n;}
export class PurchaseOrders{
  readonly #sessions:AuthSessions;
  constructor(sessions:AuthSessions){if(!(sessions instanceof AuthSessions))throw new Error('Isolated purchase session service required');this.#sessions=sessions;}
  async mutate(a:PurchaseSession,op:PurchaseOperation,pid:string,poId:unknown,body:unknown,idemKey:unknown,requestId:string):Promise<Receipt>{
    id(requestId);const c=normalize(op,pid,poId,body,idemKey);
    const write=(replayError?:unknown)=>this.#sessions.withWriteSession(a.channel,a.token,a.csrfToken,(tx,s)=>command(tx,s,c,requestId,replayError));
    try{return await write();}catch(error){if(!isUniqueViolation(error))throw error;return write(error);}
  }
  async list(a:PurchaseSession,pid:string,rawLimit:number,after:string){
    id(pid);limit(rawLimit);if(after)id(after);
    return this.#sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
      const g=await grant(tx,s,pid,'purchase.read');
      const total=n((await tx.query(sql`SELECT COUNT(*) AS n FROM purchase_order WHERE org_id=${s.orgId} AND project_id=${pid}`))[0]??{},'n');
      const rows=await tx.query(sql`SELECT h.*,e.operation AS last_operation,e.reason AS last_reason,e.actor_id AS last_actor,e.after_state AS last_state,e.content_version AS last_content_version
    FROM purchase_order p JOIN doc_header h ON h.org_id=p.org_id AND h.project_id=p.project_id AND h.id=p.id AND h.doc_type=p.doc_type AND h.maker_id=p.maker_id
    JOIN purchase_order_event e ON e.org_id=h.org_id AND e.project_id=h.project_id AND e.header_id=h.id AND e.header_version=h.version
        WHERE p.org_id=${s.orgId} AND p.project_id=${pid} AND p.id>${after} ORDER BY p.id LIMIT ${rawLimit}`);
      const items=[];
      for(const row of rows){const o=order(row);const v=(await tx.query(sql`SELECT * FROM purchase_order_revision WHERE org_id=${o.orgId} AND project_id=${o.projectId} AND header_id=${o.id} ORDER BY content_version DESC LIMIT 1`))[0];if(!v)throw new Error('Unsealed purchase order');const snap=snapshot(v);items.push(headerDto(tx,g,o,snap,snap.contentVersion));}
      return {items,total:total.toString()};
    });
  }
  async latest(a:PurchaseSession,pid:string,poId:string){id(pid);id(poId);return this.#sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
    const g=await grant(tx,s,pid,'purchase.read'),o=await getOrder(tx,s,pid,poId),snap=await getSnapshot(tx,o,null);return detailDto(tx,g,o,snap,snap.contentVersion);
  });}
  async revisions(a:PurchaseSession,pid:string,poId:string,pageLimit:number,after:string){
    id(pid);id(poId);limit(pageLimit);const cursor=positive(after,true,MAX_VERSION);
    return this.#sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
      const g=await grant(tx,s,pid,'purchase.read'),o=await getOrder(tx,s,pid,poId);
      const total=n((await tx.query(sql`SELECT COUNT(*) AS n FROM purchase_order_revision WHERE org_id=${o.orgId} AND project_id=${o.projectId} AND header_id=${o.id}`))[0]??{},'n');
      const rows=await tx.query(sql`SELECT * FROM purchase_order_revision WHERE org_id=${o.orgId} AND project_id=${o.projectId} AND header_id=${o.id} AND content_version>${cursor} ORDER BY content_version LIMIT ${pageLimit}`);
      return {items:rows.map(r=>headerDto(tx,g,o,snapshot(r),total,true)),total:total.toString()};
    });
  }
  async revision(a:PurchaseSession,pid:string,poId:string,rawVersion:string){
    id(pid);id(poId);const version=positive(rawVersion,false,MAX_VERSION);return this.#sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
      const g=await grant(tx,s,pid,'purchase.read'),o=await getOrder(tx,s,pid,poId);
      const v=await getSnapshot(tx,o,version),latest=n((await tx.query(sql`SELECT MAX(content_version) AS n FROM purchase_order_revision WHERE org_id=${o.orgId} AND project_id=${o.projectId} AND header_id=${o.id}`))[0]??{},'n');
      return detailDto(tx,g,o,v,latest,true);
    });
  }
}
