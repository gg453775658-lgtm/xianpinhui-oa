import {supplierReceiptPerformance} from './supplier-receipt-performance.js';
import {createHash,randomUUID} from 'node:crypto';
import {ArrivalPlanningError,ARRIVAL_REJECTION_REASONS,ARRIVAL_REVIEW_RETURN_REASONS,normalizeReviewReturnReason,
  normalizeArrivalObservation,normalizeArrivalReportIdentity,shanghaiCaptureDay,evaluateReceiptSplitCandidate,evaluateSourceQuotaCandidate,
  evaluateArrivalRevisionCandidate,type NormalizedArrivalObservation} from '@xph/domain';
import {fieldBigInt,isUniqueViolation,type Transaction} from '../connection.js';
import {sql} from '../sql.js';
import {authorize,projectAuthorizedRecord,type AccessGrant,type AuthenticatedSubject} from '../authorization.js';
import {AuthSessions,type SessionChannel} from '../session.js';
import {currentBatchReportOptions} from './receipt-report-options.js';
import {eligibleReceiptManufacturers} from './receipt-manufacturer-options.js';

export {ARRIVAL_REJECTION_REASONS,ARRIVAL_REVIEW_RETURN_REASONS};
export const ARRIVAL_REPORT_TYPES=Object.freeze(['INSPECTION_REPORT','CONFORMITY_CERTIFICATE'] as const);
const MIGRATION='20261230001200_core_receipt_arrival',MAX=9223372036854775807n,MAX_VERSION=2147483647n;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PLACEHOLDER='00000000-0000-0000-0000-000000000000';
type Row=Readonly<Record<string,unknown>>;
type State='DRAFT'|'SUBMITTED'|'APPROVED';
type EventOp='CREATED'|'REVISED'|'SUBMIT'|'APPROVE'|'REVIEW_RETURN';
export type ReceiptArrivalOperation='CREATE'|'REVISE'|'SUBMIT'|'APPROVE'|'REVIEW_RETURN';
export interface ReceiptArrivalSession{readonly channel:SessionChannel;readonly token:unknown;readonly csrfToken:unknown}
type BusinessCode='SOURCE_MISMATCH'|'ALLOWANCE_EXCEEDED';
export class ReceiptArrivalError extends Error{ constructor(readonly statusCode:400|404|409|422,readonly businessCode:BusinessCode|null=null){super('Receipt arrival request rejected');} }
function business(code:BusinessCode):never{throw new ReceiptArrivalError(422,code);}
function fail(status:400|404|409|422):never{throw new ReceiptArrivalError(status);}
function id(v:unknown):string{if(typeof v!=='string'||v.length!==36||!UUID.test(v))fail(400);return v;}
function nullableId(v:unknown):string|null{return v===null?null:id(v);}
function str(v:unknown):string{if(typeof v!=='string')throw new Error('Invalid receipt arrival storage');return v;}
function nullable(v:unknown):string|null{return v===null?null:str(v);}
function n(r:Row,k:string):bigint{return fieldBigInt(r[k]);}
function integer(v:unknown,zero=false,max=MAX):bigint{
  if(typeof v!=='string'||v.length<1||v.length>19||!/^\d+$/.test(v))fail(400);
  const out=BigInt(v);if(out.toString()!==v)fail(400);
  if(out>max||(!zero&&out===0n))fail(422);return out;
}
function next(v:bigint):bigint{if(v>=MAX_VERSION)fail(409);return v+1n;}
function allowed(v:unknown,values:readonly string[]):string{if(typeof v!=='string'||!values.includes(v))fail(400);return v;}
function obj(v:unknown,required:readonly string[],optional:readonly string[]=[]):Record<string,unknown>{
  if(v===null||typeof v!=='object'||Array.isArray(v))fail(400);
  const proto=Object.getPrototypeOf(v),ks=Reflect.ownKeys(v);
  if((proto!==Object.prototype&&proto!==null)||required.some(k=>!Object.hasOwn(v,k))||
    ks.some(k=>typeof k!=='string'||(!required.includes(k)&&!optional.includes(k))||!Object.hasOwn(Object.getOwnPropertyDescriptor(v,k)??{},'value')))fail(400);
  return v as Record<string,unknown>;
}
function key(v:unknown):string{if(typeof v!=='string'||v.length<1||v.length>128||!/^[A-Za-z0-9][A-Za-z0-9_.:-]*$/.test(v)||/[\r\n]/.test(v))fail(400);return v;}
function status(v:unknown):State{if(v!=='DRAFT'&&v!=='SUBMITTED'&&v!=='APPROVED')throw new Error('Invalid receipt status');return v;}
function ev(op:ReceiptArrivalOperation):EventOp{return op==='CREATE'?'CREATED':op==='REVISE'?'REVISED':op;}
function event(v:unknown):EventOp{return allowed(v,['CREATED','REVISED','SUBMIT','APPROVE','REVIEW_RETURN']) as EventOp;}
function canonical(v:unknown):string{return JSON.stringify(v,(_k,value:unknown)=>typeof value==='bigint'?value.toString():value);}
function plan<T>(work:()=>T):T{try{return work();}catch(e){
  if(!(e instanceof ArrivalPlanningError))throw e;
  if(e.code==='LOT_SNAPSHOT_MISMATCH'||e.code==='INCONSISTENT_SUPPLIED_TOTAL')throw new Error('Inconsistent receipt source storage',{cause:e});
  if(e.code==='INVALID_INPUT')fail(400);
  if(e.code==='REVISION_MISMATCH'||e.code==='CROSS_DAY_CORRECTION_REQUIRED')fail(422);
  fail(422);
}}
interface ReportInput{readonly type:string;readonly recordId:string;readonly evidenceVersion:string}
interface ReportRef extends ReportInput{readonly recordedRevision:bigint;readonly recordedReviewState:string}
interface SplitInput{readonly splitId:string|null;readonly observation:NormalizedArrivalObservation;readonly reports:readonly ReportInput[]}
interface ContentInput{readonly supplierId:string|null;readonly splits:readonly SplitInput[]}
interface Command{readonly op:ReceiptArrivalOperation;readonly projectId:string;readonly warehouseId:string;readonly receiptId:string|null;readonly poId:string|null;readonly poVersion:bigint|null;readonly expectedVersion:bigint|null;readonly content:ContentInput|null;readonly reason:string|null;readonly acknowledge:boolean;readonly key:string}
function content(b:Record<string,unknown>,revise:boolean):ContentInput{
  const supplier=b.observedSupplierId==null?null:id(b.observedSupplierId);
  if(!Array.isArray(b.splits)||b.splits.length<1||b.splits.length>200)fail(422);
  const splits:SplitInput[]=b.splits.map(raw=>{
    const r=obj(raw,['sourceLineId','observedSkuId','baseUnitId','baseUnitVersion','arrivedBaseQtyE3','temporaryCustodyBaseQtyE3','immediateRejectedBaseQtyE3'],
      ['rejectionReason','actualManufacturerId','batchNo','productionDate','endDate','endBoundary','reports',...(revise?['splitId']:[])]);
    const splitId=r.splitId==null?null:id(r.splitId);
    // Distinguish malformed strings from numeric overflow before pure normalization.
    for(const f of ['baseUnitVersion','arrivedBaseQtyE3'])integer(r[f]);
    for(const f of ['temporaryCustodyBaseQtyE3','immediateRejectedBaseQtyE3'])integer(r[f],true);
    const observation=plan(()=>normalizeArrivalObservation({
      splitId:splitId??PLACEHOLDER,sourceLineId:r.sourceLineId,actualSupplierId:supplier,actualSkuId:r.observedSkuId,
      expectedBaseUnitId:r.baseUnitId,expectedBaseUnitVersion:r.baseUnitVersion,
      arrivedBaseQtyE3:r.arrivedBaseQtyE3,temporaryCustodyBaseQtyE3:r.temporaryCustodyBaseQtyE3,immediateRejectedBaseQtyE3:r.immediateRejectedBaseQtyE3,
      rejectionReason:r.rejectionReason??null,actualManufacturerId:r.actualManufacturerId??null,batchNo:r.batchNo??null,
      productionDate:r.productionDate??null,labelEndDate:r.endDate??null,labelEndBoundary:r.endBoundary??null,
    }));
    const reports:ReportInput[]=[];
    if(r.reports!==undefined){
      if(!Array.isArray(r.reports)||r.reports.length>2)fail(400);
      for(const value of r.reports){
        const a=obj(value,['type','recordId','version']);reports.push({type:allowed(a.type,ARRIVAL_REPORT_TYPES),recordId:id(a.recordId),evidenceVersion:integer(a.version).toString()});
      }
    }
    if(new Set(reports.map(a=>a.type)).size!==reports.length)fail(400);
    reports.sort((a,b)=>a.type<b.type?-1:a.type>b.type?1:0);
    return {splitId,observation,reports};
  });
  const ids=splits.map(x=>x.splitId).filter((v):v is string=>v!==null);if(new Set(ids).size!==ids.length)fail(422);
  return {supplierId:supplier,splits};
}
function normalize(op:ReceiptArrivalOperation,pid:unknown,wid:unknown,rid:unknown,body:unknown,idem:unknown):Command{
  const common={op,projectId:id(pid),warehouseId:id(wid),key:key(idem)};
  if(op==='CREATE'){
    const b=obj(body,['poId','expectedApprovedContentVersion','observedSupplierId','splits']);
    return {...common,receiptId:null,poId:id(b.poId),poVersion:integer(b.expectedApprovedContentVersion,false,MAX_VERSION),expectedVersion:null,content:content(b,false),reason:null,acknowledge:false};
  }
  const receiptId=id(rid);
  if(op==='REVISE'){
    const b=obj(body,['expectedVersion','observedSupplierId','splits'],['correctionReason']);
    const reason=b.correctionReason==null?null:allowed(b.correctionReason,['OBSERVATION_CORRECTION']);
    return {...common,receiptId,poId:null,poVersion:null,expectedVersion:integer(b.expectedVersion,false,MAX_VERSION),content:content(b,true),reason,acknowledge:false};
  }
  const b=obj(body,op==='REVIEW_RETURN'?['expectedVersion','reason']:['expectedVersion'],op==='APPROVE'?['acknowledgeRecorderEligibilityChanged']:[]);
  if(b.acknowledgeRecorderEligibilityChanged!==undefined&&typeof b.acknowledgeRecorderEligibilityChanged!=='boolean')fail(400);
  return {...common,receiptId,poId:null,poVersion:null,expectedVersion:integer(b.expectedVersion,false,MAX_VERSION),content:null,
    reason:op==='REVIEW_RETURN'?plan(()=>normalizeReviewReturnReason(b.reason)):null,acknowledge:b.acknowledgeRecorderEligibilityChanged===true};
}
function hash(s:AuthenticatedSubject,c:Command):string{return createHash('sha256').update(canonical([s.orgId,s.userId,c.projectId,c.warehouseId,c.op,c.receiptId,c.poId,c.poVersion,c.expectedVersion,c.content,c.reason,c.acknowledge])).digest('hex');}
type Scope={readonly orgId:string;readonly projectId:string;readonly warehouseId:string};
interface Source extends Scope{readonly poId:string;readonly approvedContentVersion:string;readonly poApprovalVersion:bigint;readonly docNo:string;readonly supplierId:string;readonly supplierName:string;readonly warehouseName:string}
interface SourceLine{readonly sourceLineId:string;readonly skuId:string;readonly skuName:string;readonly baseUnitId:string;readonly baseUnitName:string;readonly baseUnitVersion:string;readonly expectedManufacturerId:string|null;readonly expectedManufacturerName:string|null;readonly allowedBaseQtyE3:bigint;readonly confirmedArrivalBaseQtyE3:bigint;readonly confirmedCustodyBaseQtyE3:bigint;readonly confirmedRejectedBaseQtyE3:bigint}
interface Arrival extends Scope{readonly id:string;readonly makerId:string;readonly docNo:string;readonly poId:string;readonly poVersion:bigint;readonly poApprovalVersion:bigint;readonly supplierId:string;readonly captureDay:string;readonly capturedMs:bigint;readonly lastOccurredMs:bigint;readonly status:State;readonly headerVersion:bigint;readonly contentVersion:bigint;readonly lastEvent:EventOp;readonly lastReviewReturnReason:string|null;readonly approvedBy:string|null;readonly recorderEligibilityChanged:boolean}
interface SnapshotLine{readonly observation:NormalizedArrivalObservation;readonly lineNo:bigint;readonly position:bigint;readonly reports:readonly ReportRef[];readonly lotId:string|null;readonly lotIdentityState:string|null;readonly expiryAtArrival:string|null}
interface SnapshotHeader{readonly contentVersion:bigint;readonly createdHeaderVersion:bigint;readonly revisionDay:string;readonly correctionReason:string|null;readonly lineCount:bigint}
interface Snapshot extends SnapshotHeader{readonly lines:readonly SnapshotLine[]}
interface Receipt{readonly id:string;readonly event:EventOp;readonly status:State;readonly headerVersion:string;readonly contentVersion:string;readonly replayed:boolean}
function scopeFor(s:AuthenticatedSubject,pid:string,wid:string):Scope{return {orgId:s.orgId,projectId:pid,warehouseId:wid};}
async function grant(tx:Transaction,s:AuthenticatedSubject,where:Scope,action:'receipt.read'|'receipt.record'|'receipt.approve',makerId?:string):Promise<AccessGrant>{
  if(!(await tx.query(sql`SELECT migration_name FROM _prisma_migrations WHERE migration_name=${MIGRATION} AND finished_at IS NOT NULL AND rolled_back_at IS NULL`)).length)fail(404);
  if(!(await tx.query(sql`SELECT project_id FROM project_profile WHERE org_id=${where.orgId} AND project_id=${where.projectId} AND kind IN ('BUSINESS','COMMON_POOL')`)).length)fail(404);
  const g=await authorize(tx,s,{action,orgId:where.orgId,projectIds:[where.projectId],warehouseIds:[where.warehouseId],...(makerId===undefined?{}:{makerId})});
  if(!g)fail(404);return g;
}
async function recorderEligible(tx:Transaction,a:Arrival):Promise<boolean>{
  return (await tx.query(sql`SELECT u.id FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='WAREHOUSE'
    JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='receipt.record'
    JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=${a.projectId}
    JOIN warehouse_member wm ON wm.org_id=ur.org_id AND wm.user_id=ur.user_id AND wm.role_code=ur.role_code AND wm.warehouse_id=${a.warehouseId}
    WHERE u.org_id=${a.orgId} AND u.id=${a.makerId} AND u.enabled=1`)).length===1;
}
function source(row:Row):Source{
  return {orgId:id(row.org_id),projectId:id(row.project_id),warehouseId:id(row.warehouse_id),poId:id(row.id),docNo:str(row.doc_no),
    approvedContentVersion:n(row,'content_version').toString(),poApprovalVersion:n(row,'approval_version'),supplierId:id(row.supplier_id),supplierName:str(row.supplier_name),warehouseName:str(row.warehouse_name)};
}
async function getSource(tx:Transaction,w:Scope,poId:string):Promise<Source>{
  const r=(await tx.query(sql`SELECT h.org_id,h.project_id,h.id,h.doc_no,h.version AS approval_version,r.content_version,r.supplier_id,r.supplier_name,r.warehouse_id,r.warehouse_name
    FROM purchase_order po JOIN doc_header h ON h.org_id=po.org_id AND h.project_id=po.project_id AND h.id=po.id AND h.doc_type=po.doc_type AND h.maker_id=po.maker_id
    JOIN purchase_order_event e ON e.org_id=h.org_id AND e.project_id=h.project_id AND e.header_id=h.id AND e.header_version=h.version AND e.operation='APPROVE'
    JOIN purchase_order_revision r ON r.org_id=e.org_id AND r.project_id=e.project_id AND r.header_id=e.header_id AND r.content_version=e.content_version
    WHERE h.org_id=${w.orgId} AND h.project_id=${w.projectId} AND r.warehouse_id=${w.warehouseId} AND h.id=${poId} AND h.status='APPROVED'`))[0];
  if(!r)fail(404);return source(r);
}
function sourceLine(row:Row):SourceLine{
  const a=n(row,'allowed_qty'),x=n(row,'arrived_qty'),r=n(row,'rejected_qty'),c=n(row,'custody_qty');
  if(a<=0n||x<0n||x>a||r<0n||c<0n||r+c!==x)throw new Error('Invalid approved arrival totals');
  return {sourceLineId:id(row.line_id),skuId:id(row.sku_id),skuName:str(row.sku_name),baseUnitId:id(row.base_unit_id),baseUnitName:str(row.base_unit_name),baseUnitVersion:n(row,'base_unit_version').toString(),
    expectedManufacturerId:nullableId(row.expected_manufacturer_id),expectedManufacturerName:nullable(row.expected_manufacturer_name),
    allowedBaseQtyE3:a,confirmedArrivalBaseQtyE3:x,confirmedCustodyBaseQtyE3:c,confirmedRejectedBaseQtyE3:r};
}
async function getSourceLines(tx:Transaction,o:Source):Promise<readonly SourceLine[]>{
  const rows=await tx.query(sql`SELECT p.line_id,p.sku_id,p.sku_name,p.base_unit_id,p.base_unit_name,p.base_unit_version,p.expected_manufacturer_id,p.expected_manufacturer_name,p.base_qty_e3 AS allowed_qty,
      COALESCE(a.arrived_qty,0) AS arrived_qty,COALESCE(a.custody_qty,0) AS custody_qty,COALESCE(a.rejected_qty,0) AS rejected_qty
    FROM purchase_order_revision_line p LEFT JOIN (
      SELECT l.org_id,l.project_id,l.po_id,l.po_content_version,l.source_line_id,SUM(l.arrived_base_qty_e3) AS arrived_qty,SUM(l.custody_base_qty_e3) AS custody_qty,SUM(l.rejected_base_qty_e3) AS rejected_qty
      FROM receipt_arrival_fact f JOIN receipt_arrival_revision_line l ON l.org_id=f.org_id AND l.project_id=f.project_id AND l.header_id=f.header_id AND l.content_version=f.content_version AND l.line_id=f.line_id
      WHERE l.org_id=${o.orgId} AND l.project_id=${o.projectId} AND l.po_id=${o.poId} AND l.po_content_version=${BigInt(o.approvedContentVersion)}
      GROUP BY l.org_id,l.project_id,l.po_id,l.po_content_version,l.source_line_id
    ) a ON a.org_id=p.org_id AND a.project_id=p.project_id AND a.po_id=p.header_id AND a.po_content_version=p.content_version AND a.source_line_id=p.line_id
    WHERE p.org_id=${o.orgId} AND p.project_id=${o.projectId} AND p.header_id=${o.poId} AND p.content_version=${BigInt(o.approvedContentVersion)} ORDER BY p.position`);
  if(!rows.length||rows.length>200)throw new Error('Invalid approved source lines');return rows.map(sourceLine);
}
function suppliedSource(o:Source,l:SourceLine){
  return {orgId:o.orgId,projectId:o.projectId,warehouseId:o.warehouseId,poId:o.poId,approvedContentVersion:o.approvedContentVersion,
    sourceLineId:l.sourceLineId,supplierId:o.supplierId,skuId:l.skuId,baseUnitId:l.baseUnitId,baseUnitVersion:l.baseUnitVersion,expectedManufacturerId:l.expectedManufacturerId};
}
function rawObs(o:NormalizedArrivalObservation){const {normalizedExclusiveExpiry,...raw}=o;void normalizedExclusiveExpiry;return raw;}
function arrival(row:Row):Arrival{
  const st=status(row.status),op=event(row.last_operation);
  if(st!==row.last_state||(st==='APPROVED'?(op!=='APPROVE'||row.approver_id!==row.last_actor):row.approver_id!==null))throw new Error('Unsealed receipt header');
  return {orgId:id(row.org_id),projectId:id(row.project_id),warehouseId:id(row.warehouse_id),id:id(row.id),makerId:id(row.maker_id),docNo:str(row.doc_no),
    poId:id(row.po_id),poVersion:n(row,'po_content_version'),poApprovalVersion:n(row,'po_approval_version'),supplierId:id(row.supplier_id),captureDay:str(row.capture_day),capturedMs:n(row,'captured_ms'),lastOccurredMs:n(row,'last_occurred_ms'),
    status:st,headerVersion:n(row,'version'),contentVersion:n(row,'last_cv'),lastEvent:op,lastReviewReturnReason:op==='REVIEW_RETURN'?nullable(row.last_reason):null,
    approvedBy:st==='APPROVED'?id(row.approver_id):null,recorderEligibilityChanged:n(row,'recorder_eligibility_changed')===1n};
}
async function getArrival(tx:Transaction,w:Scope,rid:string):Promise<Arrival>{
  const row=(await tx.query(sql`SELECT a.id,a.org_id,a.project_id,a.warehouse_id,a.maker_id,a.po_id,a.po_content_version,a.po_approval_version,a.supplier_id,a.capture_day,a.captured_ms,
    h.doc_no,h.status,h.version,h.approver_id,e.operation AS last_operation,e.after_state AS last_state,e.actor_id AS last_actor,e.reason AS last_reason,e.content_version AS last_cv,e.recorder_eligibility_changed,e.occurred_ms AS last_occurred_ms
    FROM receipt_arrival a JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id AND h.doc_type=a.doc_type AND h.maker_id=a.maker_id
    JOIN receipt_arrival_event e ON e.org_id=h.org_id AND e.project_id=h.project_id AND e.header_id=h.id AND e.header_version=h.version
    WHERE a.org_id=${w.orgId} AND a.project_id=${w.projectId} AND a.warehouse_id=${w.warehouseId} AND a.id=${rid}`))[0];
  if(!row)fail(404);return arrival(row);
}
function observationFrom(r:Row):NormalizedArrivalObservation{
  const x=normalizeArrivalObservation({
    splitId:id(r.line_id),sourceLineId:id(r.source_line_id),actualSupplierId:id(r.supplier_id),actualSkuId:id(r.sku_id),
    expectedBaseUnitId:id(r.base_unit_id),expectedBaseUnitVersion:n(r,'base_unit_version').toString(),
    arrivedBaseQtyE3:n(r,'arrived_base_qty_e3').toString(),immediateRejectedBaseQtyE3:n(r,'rejected_base_qty_e3').toString(),temporaryCustodyBaseQtyE3:n(r,'custody_base_qty_e3').toString(),
    rejectionReason:nullable(r.rejection_reason),actualManufacturerId:nullableId(r.actual_manufacturer_id),batchNo:nullable(r.batch_no),
    productionDate:nullable(r.production_date),labelEndDate:nullable(r.label_end_date),labelEndBoundary:nullable(r.label_end_boundary),
  });
  if(x.normalizedExclusiveExpiry!==r.expiry_exclusive||x.batchNo!==r.batch_no)throw new Error('Invalid stored observation');return x;
}
function recordedRef(r:Row):ReportRef{
  return {type:allowed(r.type,ARRIVAL_REPORT_TYPES),recordId:id(r.record_id),evidenceVersion:n(r,'evidence_version').toString(),
    recordedRevision:n(r,'recorded_revision'),recordedReviewState:allowed(r.recorded_review_state,['SUBMITTED','APPROVED','REJECTED','REVOKED'])};
}
async function getSnapshotHeader(tx:Transaction,a:Arrival,cv:bigint):Promise<SnapshotHeader>{
  const row=(await tx.query(sql`SELECT content_version,created_header_version,revision_day,correction_reason,line_count FROM receipt_arrival_revision WHERE org_id=${a.orgId} AND project_id=${a.projectId} AND header_id=${a.id} AND content_version=${cv}`))[0];
  if(!row)fail(404);
  return {contentVersion:cv,createdHeaderVersion:n(row,'created_header_version'),revisionDay:str(row.revision_day),correctionReason:nullable(row.correction_reason),lineCount:n(row,'line_count')};
}
async function getSnapshot(tx:Transaction,a:Arrival,cv:bigint):Promise<Snapshot>{
  const head=await getSnapshotHeader(tx,a,cv);
  const rows=await tx.query(sql`SELECT l.*,f.lot_id,f.lot_identity_state,f.expiry_at_arrival
     FROM receipt_arrival_revision_line l LEFT JOIN receipt_arrival_fact f ON f.org_id=l.org_id AND f.project_id=l.project_id AND f.header_id=l.header_id AND f.content_version=l.content_version AND f.line_id=l.line_id
     WHERE l.org_id=${a.orgId} AND l.project_id=${a.projectId} AND l.header_id=${a.id} AND l.content_version=${cv} ORDER BY l.position`);
  const refs=await tx.query(sql`SELECT line_id,type,record_id,evidence_version,recorded_revision,recorded_review_state
    FROM receipt_arrival_report_ref WHERE org_id=${a.orgId} AND project_id=${a.projectId} AND header_id=${a.id} AND content_version=${cv} ORDER BY line_id,type`);
  if(!rows.length||BigInt(rows.length)!==head.lineCount)throw new Error('Unsealed receipt revision');
  const lines:SnapshotLine[]=rows.map(r=>({observation:observationFrom(r),lineNo:n(r,'line_no'),position:n(r,'position'),
    reports:refs.filter(x=>x.line_id===r.line_id).map(recordedRef),lotId:nullableId(r.lot_id),lotIdentityState:nullable(r.lot_identity_state),expiryAtArrival:nullable(r.expiry_at_arrival)}));
  if(lines.some(l=>(l.lotIdentityState!==null)!==(a.status==='APPROVED'&&cv===a.contentVersion)))throw new Error('Unsealed receipt approval');
  return {...head,lines};
}
async function sourceOf(tx:Transaction,a:Arrival):Promise<Source>{
  const o=await getSource(tx,a,a.poId);
  if(o.approvedContentVersion!==a.poVersion.toString()||o.poApprovalVersion!==a.poApprovalVersion||o.supplierId!==a.supplierId)throw new Error('Changed approved receipt source');return o;
}
function sourceFor(lines:readonly SourceLine[],obs:NormalizedArrivalObservation):SourceLine{
  const line=lines.find(x=>x.sourceLineId===obs.sourceLineId);if(!line)fail(404);return line;
}
function validateSource(o:Source,lines:readonly SourceLine[],observation:NormalizedArrivalObservation,a:Arrival):void{
  const l=sourceFor(lines,observation);
  if(observation.actualSupplierId!==o.supplierId||observation.actualSkuId!==l.skuId||observation.expectedBaseUnitId!==l.baseUnitId||observation.expectedBaseUnitVersion!==l.baseUnitVersion)business('SOURCE_MISMATCH');
  plan(()=>evaluateReceiptSplitCandidate(suppliedSource(o,l),rawObs(observation),{captureDay:a.captureDay,channelCheck:'UNVERIFIED',lotSnapshot:{kind:'NOT_CHECKED',fact:null}}));
}
function validateAllowance(o:Source,lines:readonly SourceLine[],observations:readonly NormalizedArrivalObservation[]):void{
  const ids=[...new Set(observations.map(x=>x.sourceLineId))].sort();
  for(const lid of ids){
    const ls=observations.filter(x=>x.sourceLineId===lid),first=ls[0];if(!first)throw new Error('Missing receipt source group');
    const l=sourceFor(lines,first);
    // The actual immutable fact aggregate was selected for this authorized source only.
    plan(()=>{
      try{return evaluateSourceQuotaCandidate({source:suppliedSource(o,l),approvedBaseQtyE3:l.allowedBaseQtyE3.toString(),confirmedOfferedBaseQtyE3:l.confirmedArrivalBaseQtyE3.toString()},ls.map(rawObs));}
      catch(error){if(error instanceof ArrivalPlanningError&&error.code==='QUOTA_EXCEEDED')business('ALLOWANCE_EXCEEDED');throw error;}
    });
  }
}
async function report(tx:Transaction,a:Arrival,o:NormalizedArrivalObservation,r:ReportInput):Promise<ReportRef>{
  if(o.actualManufacturerId===null||o.batchNo===null||o.productionDate===null)fail(404);
  const row=(await tx.query(sql`SELECT e.revision,e.after_state,v.batch_no AS actual_batch_no FROM evidence_record v
    JOIN evidence_version vv ON vv.org_id=v.org_id AND vv.project_id=v.project_id AND vv.record_id=v.id AND vv.version=${BigInt(r.evidenceVersion)}
    JOIN evidence_event e ON e.org_id=vv.org_id AND e.project_id=vv.project_id AND e.record_id=vv.record_id AND e.version=vv.version
      AND e.revision=(SELECT MAX(x.revision) FROM evidence_event x WHERE x.org_id=e.org_id AND x.project_id=e.project_id AND x.record_id=e.record_id AND x.version=e.version)
    WHERE v.org_id=${a.orgId} AND v.project_id=${a.projectId} AND v.id=${r.recordId} AND v.scope_kind='PRODUCTION_BATCH' AND v.type=${r.type}
      AND v.source_supplier_id=${a.supplierId} AND v.manufacturer_id=${o.actualManufacturerId} AND v.sku_id=${o.actualSkuId}
      AND v.batch_no=${o.batchNo} AND v.production_date=${o.productionDate} AND e.after_state IN ('SUBMITTED','APPROVED','REJECTED','REVOKED')`))[0];
  if(!row||row.actual_batch_no!==o.batchNo)fail(404);
  return {...r,recordedRevision:n(row,'revision'),recordedReviewState:str(row.after_state)};
}
async function recheckReports(tx:Transaction,a:Arrival,l:SnapshotLine):Promise<void>{
  for(const r of l.reports){
    await report(tx,a,l.observation,{type:r.type,recordId:r.recordId,evidenceVersion:r.evidenceVersion});
    if(!(await tx.query(sql`SELECT revision FROM evidence_event WHERE org_id=${a.orgId} AND project_id=${a.projectId} AND record_id=${r.recordId} AND version=${BigInt(r.evidenceVersion)} AND revision=${r.recordedRevision} AND after_state=${r.recordedReviewState}`)).length)throw new Error('Unsealed report reference');
  }
}
function revCandidate(a:Arrival,observations:readonly NormalizedArrivalObservation[]){
  return {orgId:a.orgId,projectId:a.projectId,warehouseId:a.warehouseId,poId:a.poId,approvedContentVersion:a.poVersion.toString(),supplierId:a.supplierId,
    captureDay:a.captureDay,captureAtUtc:new Date(Number(a.capturedMs)).toISOString(),splits:observations.map(rawObs)};
}
async function freeze(tx:Transaction,a:Arrival,src:Source,c:ContentInput,prior:Snapshot|null,headerVersion:bigint,day:string,reason:string|null):Promise<Snapshot>{
  const srcLines=await getSourceLines(tx,src),previous=new Map(prior?.lines.map(x=>[x.observation.splitId,x])??[]);
  // Every requested source line belongs to this actual approved plan before a business hint.
  for(const split of c.splits)sourceFor(srcLines,split.observation);
  if(c.supplierId!==a.supplierId)business('SOURCE_MISMATCH');
  let nextLineNo=n((await tx.query(sql`SELECT COALESCE(MAX(line_no),0) AS n FROM doc_line WHERE org_id=${a.orgId} AND project_id=${a.projectId} AND header_id=${a.id}`))[0]??{},'n');
  const lines:SnapshotLine[]=[];
  for(const l of c.splits){
    const old=l.splitId===null?null:previous.get(l.splitId);
    if(l.splitId!==null&&!old)fail(422);
    const splitId=old?.observation.splitId??randomUUID();
    const obs=Object.freeze({...l.observation,splitId});
    validateSource(src,srcLines,obs,a);
    if(obs.actualManufacturerId!==null&&!(await tx.query(sql`SELECT id FROM manufacturer WHERE org_id=${a.orgId} AND id=${obs.actualManufacturerId}`)).length)fail(404);
    const refs:ReportRef[]=[];for(const r of l.reports)refs.push(await report(tx,a,obs,r));
    if(!old)nextLineNo=next(nextLineNo);
    lines.push({observation:obs,lineNo:old?.lineNo??nextLineNo,position:BigInt(lines.length+1),reports:refs,lotId:null,lotIdentityState:null,expiryAtArrival:null});
  }
  if(prior)plan(()=>evaluateArrivalRevisionCandidate(revCandidate(a,prior.lines.map(x=>x.observation)),revCandidate(a,lines.map(x=>x.observation)),{revisionDay:day,reason}));
  validateAllowance(src,srcLines,lines.map(x=>x.observation));
  return {contentVersion:prior?next(prior.contentVersion):1n,createdHeaderVersion:headerVersion,revisionDay:day,correctionReason:reason,lineCount:BigInt(lines.length),lines};
}
async function insertSnapshot(tx:Transaction,a:Arrival,r:Snapshot,operation:'CREATED'|'REVISED'):Promise<void>{
  for(const l of r.lines){
    const o=l.observation;
    await tx.execute(sql`INSERT INTO receipt_arrival_revision_line(org_id,project_id,header_id,content_version,line_id,line_no,position,po_id,po_content_version,source_line_id,supplier_id,sku_id,base_unit_id,base_unit_version,arrived_base_qty_e3,rejected_base_qty_e3,custody_base_qty_e3,rejection_reason,actual_manufacturer_id,batch_no,production_date,label_end_date,label_end_boundary,expiry_exclusive)
      VALUES(${a.orgId},${a.projectId},${a.id},${r.contentVersion},${o.splitId},${l.lineNo},${l.position},${a.poId},${a.poVersion},${o.sourceLineId},${a.supplierId},${o.actualSkuId},${o.expectedBaseUnitId},${BigInt(o.expectedBaseUnitVersion)},${BigInt(o.arrivedBaseQtyE3)},${BigInt(o.immediateRejectedBaseQtyE3)},${BigInt(o.temporaryCustodyBaseQtyE3)},${o.rejectionReason},${o.actualManufacturerId},${o.batchNo},${o.productionDate},${o.labelEndDate},${o.labelEndBoundary},${o.normalizedExclusiveExpiry})`);
    if(!(await tx.query(sql`SELECT id FROM doc_line WHERE id=${o.splitId}`)).length)await tx.execute(sql`INSERT INTO doc_line(id,org_id,project_id,header_id,line_no) VALUES(${o.splitId},${a.orgId},${a.projectId},${a.id},${l.lineNo})`);
    for(const ref of l.reports)await tx.execute(sql`INSERT INTO receipt_arrival_report_ref(org_id,project_id,header_id,content_version,line_id,type,record_id,evidence_version,recorded_revision,recorded_review_state)
      VALUES(${a.orgId},${a.projectId},${a.id},${r.contentVersion},${o.splitId},${ref.type},${ref.recordId},${BigInt(ref.evidenceVersion)},${ref.recordedRevision},${ref.recordedReviewState})`);
  }
  await tx.execute(sql`INSERT INTO receipt_arrival_revision(org_id,project_id,header_id,content_version,created_header_version,creation_operation,revision_day,correction_reason,line_count)
    VALUES(${a.orgId},${a.projectId},${a.id},${r.contentVersion},${r.createdHeaderVersion},${operation},${r.revisionDay},${r.correctionReason},${r.lineCount})`);
}
async function channelVerified(tx:Transaction,a:Pick<Arrival,'orgId'|'projectId'|'supplierId'>,o:Pick<NormalizedArrivalObservation,'actualManufacturerId'|'actualSkuId'>,day:string):Promise<boolean>{
  if(o.actualManufacturerId===null)return false;
  return (await tx.query(sql`SELECT ch.manufacturer_id FROM supplier_manufacturer ch JOIN manufacturer mf ON mf.org_id=ch.org_id AND mf.id=ch.manufacturer_id
   JOIN supplier sp ON sp.org_id=ch.org_id AND sp.id=ch.supplier_id JOIN project_supplier ps ON ps.org_id=sp.org_id AND ps.supplier_id=sp.id AND ps.project_id=${a.projectId}
   JOIN project_sku sk ON sk.org_id=ch.org_id AND sk.project_id=${a.projectId} AND sk.sku_id=${o.actualSkuId}
   JOIN sku k ON k.org_id=sk.org_id AND k.id=sk.sku_id JOIN project_profile pr ON pr.org_id=ch.org_id AND pr.project_id=${a.projectId}
   WHERE ch.org_id=${a.orgId} AND ch.supplier_id=${a.supplierId} AND ch.manufacturer_id=${o.actualManufacturerId} AND mf.status='ACTIVE' AND sp.status='ACTIVE' AND k.status='ACTIVE'
   AND ch.status='ACTIVE' AND ch.valid_from<=${day} AND (ch.valid_until_exclusive IS NULL OR ch.valid_until_exclusive>${day})
   AND ps.status='ACTIVE' AND ps.valid_from<=${day} AND (ps.valid_until_exclusive IS NULL OR ps.valid_until_exclusive>${day})
   AND sk.status='ACTIVE' AND sk.valid_from<=${day} AND (sk.valid_until_exclusive IS NULL OR sk.valid_until_exclusive>${day})
   AND pr.status='ACTIVE' AND pr.valid_from<=${day} AND (pr.valid_until_exclusive IS NULL OR pr.valid_until_exclusive>${day})`)).length===1;
}
function lotSortKey(o:NormalizedArrivalObservation){return canonical([o.actualManufacturerId,o.actualSkuId,o.batchNo,o.sourceLineId,o.splitId]);}
async function approveFacts(tx:Transaction,a:Arrival,src:Source,snap:Snapshot,hv:bigint,day:string):Promise<void>{
  const srcLines=await getSourceLines(tx,src);validateAllowance(src,srcLines,snap.lines.map(x=>x.observation));
  // Stable lot identity order, then stable source-line order for actual DB quota generation.
  // A false absence is never authoritative: the actual company unique index and retry govern.
  const resolved:{line:SnapshotLine;lotId:string|null;lotIdentityState:string;expiryAtArrival:string}[]=[];
  for(const l of [...snap.lines].sort((x,y)=>lotSortKey(x.observation)<lotSortKey(y.observation)?-1:1)){
    const obs=l.observation,sourceLine=sourceFor(srcLines,obs);
    await recheckReports(tx,a,l);
    const c={captureDay:a.captureDay,channelCheck:await channelVerified(tx,a,obs,day)?'VERIFIED_IN_SUPPLIED_FACTS':'UNVERIFIED'};
    let decision=plan(()=>evaluateReceiptSplitCandidate(suppliedSource(src,sourceLine),rawObs(obs),{...c,lotSnapshot:{kind:'NOT_CHECKED',fact:null}}));
    let lotId:string|null=null;
    if(decision.lotActionCandidate==='LOOKUP_REQUIRED'){
      const row=(await tx.query(sql`SELECT id,org_id,manufacturer_id,sku_id,batch_no,production_date,expiry_exclusive FROM production_lot
       WHERE org_id=${a.orgId} AND manufacturer_id=${obs.actualManufacturerId} AND sku_id=${obs.actualSkuId} AND batch_no=${obs.batchNo}`))[0];
      decision=plan(()=>evaluateReceiptSplitCandidate(suppliedSource(src,sourceLine),rawObs(obs),{...c,lotSnapshot:row?{kind:'PRESENT',fact:{
        orgId:id(row.org_id),manufacturerId:id(row.manufacturer_id),skuId:id(row.sku_id),batchNo:str(row.batch_no),
        productionDate:str(row.production_date),exclusiveExpiry:str(row.expiry_exclusive),
      }}:{kind:'ABSENT',fact:null}}));
      if(decision.lotActionCandidate==='REUSE_IF_STILL_EQUAL'){if(!row)throw new Error('Missing lot');lotId=id(row.id);}
      if(decision.lotActionCandidate==='NEW_IF_STILL_ABSENT'){
        lotId=randomUUID();
        await tx.execute(sql`INSERT INTO production_lot(id,org_id,manufacturer_id,sku_id,batch_no,production_date,expiry_exclusive,origin_project_id,origin_header_id,origin_content_version,origin_line_id)
          VALUES(${lotId},${a.orgId},${obs.actualManufacturerId},${obs.actualSkuId},${obs.batchNo},${obs.productionDate},${obs.normalizedExclusiveExpiry},${a.projectId},${a.id},${snap.contentVersion},${obs.splitId})`);
      }
    }
    if(decision.lotIdentityCandidate===null)throw new Error('Unresolved company lot');
    resolved.push({line:l,lotId,lotIdentityState:decision.lotIdentityCandidate,expiryAtArrival:decision.expiryAtArrival});
  }
  const order=(x:typeof resolved[number])=>x.line.observation.sourceLineId+x.line.observation.splitId;
  for(const x of resolved.sort((a,b)=>order(a)<order(b)?-1:1)){
    await tx.execute(sql`INSERT INTO receipt_arrival_fact(org_id,project_id,header_id,content_version,line_id,approval_header_version,approval_operation,lot_id,lot_identity_state,expiry_at_arrival)
      VALUES(${a.orgId},${a.projectId},${a.id},${snap.contentVersion},${x.line.observation.splitId},${hv},'APPROVE',${x.lotId},${x.lotIdentityState},${x.expiryAtArrival})`);
  }
}
function commandReceipt(a:Arrival,event:EventOp,st:State,hv:bigint,cv:bigint,replayed:boolean):Receipt{
  return {id:a.id,event,status:st,headerVersion:hv.toString(),contentVersion:cv.toString(),replayed};
}
async function appendEvent(tx:Transaction,s:AuthenticatedSubject,c:Command,a:Arrival,hv:bigint,cv:bigint,before:State|'NONE',after:State,changed:boolean,requestHash:string,requestId:string,now:bigint):Promise<Receipt>{
  const op=ev(c.op);
  await tx.execute(sql`INSERT INTO receipt_arrival_event(org_id,project_id,header_id,header_version,content_version,actor_id,operation,before_state,after_state,reason,recorder_eligibility_changed,request_id,occurred_ms)
    VALUES(${a.orgId},${a.projectId},${a.id},${hv},${cv},${s.userId},${op},${before},${after},${c.reason},${changed?1:0},${requestId},${now})`);
  await tx.execute(sql`INSERT INTO receipt_arrival_command(org_id,project_id,header_id,header_version,actor_id,operation,idem_key,request_hash)
    VALUES(${a.orgId},${a.projectId},${a.id},${hv},${s.userId},${op},${c.key},${requestHash})`);
  const sealed=(await tx.query(sql`SELECT status,version FROM doc_header WHERE org_id=${a.orgId} AND project_id=${a.projectId} AND id=${a.id}`))[0];
  if(!sealed||sealed.status!==after||n(sealed,'version')!==hv)throw new Error('Receipt header transition not sealed');
  return commandReceipt(a,op,after,hv,cv,false);
}
async function replay(tx:Transaction,s:AuthenticatedSubject,w:Scope,c:Command,digest:string):Promise<Receipt|null>{
  const row=(await tx.query(sql`SELECT e.header_id,e.header_version,e.content_version,e.operation,e.after_state,k.request_hash FROM receipt_arrival_command k JOIN receipt_arrival_event e
    ON e.org_id=k.org_id AND e.project_id=k.project_id AND e.header_id=k.header_id AND e.header_version=k.header_version AND e.actor_id=k.actor_id AND e.operation=k.operation
    WHERE k.org_id=${w.orgId} AND k.project_id=${w.projectId} AND k.actor_id=${s.userId} AND k.operation=${ev(c.op)} AND k.idem_key=${c.key}`))[0];
  if(!row)return null;
  const a=await getArrival(tx,w,id(row.header_id));
  if(c.op==='APPROVE'||c.op==='REVIEW_RETURN')await grant(tx,s,w,'receipt.approve',a.makerId);
  else {await grant(tx,s,w,'receipt.record');if(a.makerId!==s.userId)fail(404);}
  if(row.request_hash!==digest)fail(409);
  if(c.receiptId!==null&&c.receiptId!==a.id)throw new Error('Invalid receipt replay');
  await getSnapshot(tx,a,n(row,'content_version'));
  return commandReceipt(a,event(row.operation),status(row.after_state),n(row,'header_version'),n(row,'content_version'),true);
}
async function command(tx:Transaction,s:AuthenticatedSubject,c:Command,requestId:string,now:bigint,day:string,replayOnlyError?:unknown):Promise<Receipt>{
  const w=scopeFor(s,c.projectId,c.warehouseId);await grant(tx,s,w,'receipt.read');
  const digest=hash(s,c);
  if(c.op==='CREATE'){
    await grant(tx,s,w,'receipt.record');
    const old=await replay(tx,s,w,c,digest);if(old)return old;if(replayOnlyError!==undefined)throw replayOnlyError;
    const src=await getSource(tx,w,c.poId!);if(BigInt(src.approvedContentVersion)!==c.poVersion)fail(409);
    const aid=randomUUID(),a:Arrival={...w,id:aid,makerId:s.userId,docNo:'RCP-'+aid,poId:src.poId,poVersion:BigInt(src.approvedContentVersion),poApprovalVersion:src.poApprovalVersion,supplierId:src.supplierId,captureDay:day,capturedMs:now,lastOccurredMs:now,status:'DRAFT',headerVersion:1n,contentVersion:1n,lastEvent:'CREATED',lastReviewReturnReason:null,approvedBy:null,recorderEligibilityChanged:false};
    const snap=await freeze(tx,a,src,c.content!,null,1n,day,null);
    await tx.execute(sql`INSERT INTO receipt_arrival(id,org_id,project_id,doc_type,maker_id,initial_header_version,po_id,po_content_version,po_approval_version,po_approval_operation,supplier_id,warehouse_id,capture_day,captured_ms)
      VALUES(${aid},${a.orgId},${a.projectId},'PURCHASE_RECEIPT',${a.makerId},1,${a.poId},${a.poVersion},${a.poApprovalVersion},'APPROVE',${a.supplierId},${a.warehouseId},${a.captureDay},${a.capturedMs})`);
    await tx.execute(sql`INSERT INTO doc_header(id,org_id,project_id,doc_type,doc_no,status,version,maker_id,approver_id) VALUES(${aid},${a.orgId},${a.projectId},'PURCHASE_RECEIPT',${a.docNo},'DRAFT',1,${a.makerId},NULL)`);
    await insertSnapshot(tx,a,snap,'CREATED');
    return appendEvent(tx,s,c,a,1n,1n,'NONE','DRAFT',false,digest,requestId,now);
  }
  const a=await getArrival(tx,w,c.receiptId!);
  if(c.op==='REVISE'||c.op==='SUBMIT'){await grant(tx,s,w,'receipt.record');if(a.makerId!==s.userId)fail(404);}
  else await grant(tx,s,w,'receipt.approve',a.makerId);
  const old=await replay(tx,s,w,c,digest);if(old)return old;
  if(a.headerVersion!==c.expectedVersion)fail(409);if(replayOnlyError!==undefined)throw replayOnlyError;
  if(now<a.capturedMs||now<a.lastOccurredMs)fail(422);
  const hv=next(a.headerVersion),cur=await getSnapshot(tx,a,a.contentVersion),src=await sourceOf(tx,a);
  if(c.op==='REVISE'){
    if(a.status!=='DRAFT')fail(409);
    const snap=await freeze(tx,a,src,c.content!,cur,hv,day,c.reason);
    await insertSnapshot(tx,a,snap,'REVISED');return appendEvent(tx,s,c,a,hv,snap.contentVersion,'DRAFT','DRAFT',false,digest,requestId,now);
  }
  if(c.op==='SUBMIT'){
    if(a.status!=='DRAFT')fail(409);
    const lines=await getSourceLines(tx,src);validateAllowance(src,lines,cur.lines.map(x=>x.observation));
    for(const l of cur.lines){validateSource(src,lines,l.observation,a);await recheckReports(tx,a,l);}
    return appendEvent(tx,s,c,a,hv,cur.contentVersion,'DRAFT','SUBMITTED',false,digest,requestId,now);
  }
  if(a.status!=='SUBMITTED')fail(409);
  if(c.op==='APPROVE'){
    const changed=!await recorderEligible(tx,a);if(changed&&!c.acknowledge)fail(422);
    await approveFacts(tx,a,src,cur,hv,day);
    return appendEvent(tx,s,c,a,hv,cur.contentVersion,'SUBMITTED','APPROVED',changed,digest,requestId,now);
  }
  return appendEvent(tx,s,c,a,hv,cur.contentVersion,'SUBMITTED','DRAFT',false,digest,requestId,now);
}
function dto(tx:Transaction,g:AccessGrant,w:Scope,data:Readonly<Record<string,unknown>>){
  // Only handcrafted fields, never an arbitrary row/PO price/evidence/private blob.
  return projectAuthorizedRecord(tx,g,{profile:'RECEIPT',orgId:w.orgId,projectId:w.projectId,warehouseId:w.warehouseId,...data});
}
const boundaries={notFoodSafetyApproval:true,notOwnershipConfirmation:true,notInventoryPosting:true} as const;
function sourceDto(tx:Transaction,g:AccessGrant,s:Source){
  return dto(tx,g,s,{id:s.poId,poId:s.poId,docNo:s.docNo,status:'APPROVED',approvedContentVersion:s.approvedContentVersion,poApprovalVersion:s.poApprovalVersion,supplierId:s.supplierId,supplierName:s.supplierName,warehouseName:s.warehouseName,...boundaries});
}
function sourceLineDto(tx:Transaction,g:AccessGrant,s:Source,l:SourceLine){return dto(tx,g,s,{
  sourceLineId:l.sourceLineId,skuId:l.skuId,skuName:l.skuName,baseUnitId:l.baseUnitId,baseUnitVersion:l.baseUnitVersion,baseUnitName:l.baseUnitName,
  expectedManufacturerId:l.expectedManufacturerId,expectedManufacturerName:l.expectedManufacturerName,
  allowedBaseQtyE3:l.allowedBaseQtyE3,confirmedArrivalBaseQtyE3:l.confirmedArrivalBaseQtyE3,
  confirmedCustodyBaseQtyE3:l.confirmedCustodyBaseQtyE3,confirmedRejectedBaseQtyE3:l.confirmedRejectedBaseQtyE3,
  remainingBaseQtyE3:l.allowedBaseQtyE3-l.confirmedArrivalBaseQtyE3,...boundaries,
});}
function arrivalDto(tx:Transaction,g:AccessGrant,a:Arrival,s:SnapshotHeader,historical=false){
  return dto(tx,g,a,{id:a.id,docNo:a.docNo,makerId:a.makerId,poId:a.poId,approvedContentVersion:a.poVersion,poApprovalVersion:a.poApprovalVersion,supplierId:a.supplierId,
    captureDay:a.captureDay,capturedAt:new Date(Number(a.capturedMs)).toISOString(),contentVersion:s.contentVersion,createdHeaderVersion:s.createdHeaderVersion,isLatestContentVersion:a.contentVersion===s.contentVersion,revisionDay:s.revisionDay,correctionReason:s.correctionReason,lineCount:s.lineCount,
    ...(historical?{currentStatus:a.status,currentHeaderVersion:a.headerVersion,currentLastEvent:a.lastEvent,currentLastReviewReturnReason:a.lastReviewReturnReason,currentApprovedBy:a.approvedBy,currentRecorderEligibilityChanged:a.recorderEligibilityChanged}:
      {status:a.status,headerVersion:a.headerVersion,lastEvent:a.lastEvent,lastReviewReturnReason:a.lastReviewReturnReason,approvedBy:a.approvedBy,recorderEligibilityChanged:a.recorderEligibilityChanged}),...boundaries});
}
function detail(tx:Transaction,g:AccessGrant,a:Arrival,s:Snapshot,historical=false){
  return {...arrivalDto(tx,g,a,s,historical),splits:s.lines.map(l=>{
    const o=l.observation;
    return {...dto(tx,g,a,{splitId:o.splitId,lineNo:l.lineNo,position:l.position,sourceLineId:o.sourceLineId,skuId:o.actualSkuId,baseUnitId:o.expectedBaseUnitId,baseUnitVersion:o.expectedBaseUnitVersion,
      arrivedBaseQtyE3:o.arrivedBaseQtyE3,temporaryCustodyBaseQtyE3:o.temporaryCustodyBaseQtyE3,immediateRejectedBaseQtyE3:o.immediateRejectedBaseQtyE3,rejectionReason:o.rejectionReason,
      actualManufacturerId:o.actualManufacturerId,batchNo:o.batchNo,productionDate:o.productionDate,labelEndDate:o.labelEndDate,labelEndBoundary:o.labelEndBoundary,normalizedExclusiveExpiry:o.normalizedExclusiveExpiry,
      lotId:l.lotId,lotIdentityState:l.lotIdentityState,expiryAtArrival:l.expiryAtArrival,reportCount:l.reports.length,...boundaries}),
      reports:l.reports.map(r=>{
        const projected=dto(tx,g,a,{recordId:r.recordId,version:r.evidenceVersion,type:r.type,recordedReviewState:r.recordedReviewState,physicalIntegrityNotRechecked:true,notFoodSafetyApproval:true});
        return {recordId:projected.recordId,version:projected.version,type:projected.type,recordedReviewState:projected.recordedReviewState,physicalIntegrityNotRechecked:projected.physicalIntegrityNotRechecked,notFoodSafetyApproval:projected.notFoodSafetyApproval};
      })};
  })};
}
function pageLimit(v:number):number{if(!Number.isInteger(v)||v<1||v>200)fail(400);return v;}
function field(e:unknown,k:string):unknown{return e!==null&&typeof e==='object'?(e as Record<string,unknown>)[k]:undefined;}
function lotRace(e:unknown):boolean{return field(e,'code')==='23505'&&field(e,'constraint')==='rda_lot_identity_uk';}
function commandRace(e:unknown):boolean{
  // Only exact newly created command uniqueness or same actual event object.
  if(!isUniqueViolation(e))return false;
  if(field(e,'code')==='23505')return ['rda_receiptarrivalcommand_pk','rda_cmd_event_uk','rda_receiptarrivalevent_pk'].includes(String(field(e,'constraint')));
  const message=String(field(e,'message'));return message.includes('UNIQUE constraint failed: receipt_arrival_command.')||message.includes('UNIQUE constraint failed: receipt_arrival_event.');
}
export class ReceiptArrivals{
  readonly #sessions:AuthSessions;readonly #clock:()=>number;
  constructor(sessions:AuthSessions,clock:()=>number=Date.now){if(!(sessions instanceof AuthSessions)||typeof clock!=='function')throw new Error('Isolated receipt session service required');this.#sessions=sessions;this.#clock=clock;}
  async supplierPerformance(a:ReceiptArrivalSession,pid:string,wid:string,from:unknown,through:unknown,supplier:unknown){
    return this.#sessions.withReadSession(a.channel,a.token,(tx,s)=>supplierReceiptPerformance(tx,s,pid,wid,from,through,supplier,this.#clock));
  }
  async mutate(a:ReceiptArrivalSession,op:ReceiptArrivalOperation,pid:string,wid:string,rid:unknown,body:unknown,idem:unknown,requestId:string):Promise<Receipt>{
    id(requestId);const c=normalize(op,pid,wid,rid,body,idem);
    const epoch=this.#clock();if(!Number.isSafeInteger(epoch)||epoch<0||epoch>253402185599999)throw new Error('Invalid trusted clock');
    const now=BigInt(epoch),day=shanghaiCaptureDay(new Date(epoch).toISOString());
    const write=(replayOnlyError?:unknown)=>this.#sessions.withWriteSession(a.channel,a.token,a.csrfToken,(tx,s)=>command(tx,s,c,requestId,now,day,replayOnlyError));
    for(let attempt=0;;attempt++){
      try{return await write();}catch(e){
        if(commandRace(e))return write(e);
        if(!lotRace(e)||attempt>=4)throw e;
      }
    }
  }
  async sources(a:ReceiptArrivalSession,pid:string,wid:string,limit:number,after:string){
    id(pid);id(wid);pageLimit(limit);if(after)id(after);
    return this.#sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
      const w=scopeFor(s,pid,wid),g=await grant(tx,s,w,'receipt.read');
      const total=n((await tx.query(sql`SELECT COUNT(*) AS n FROM purchase_order po JOIN doc_header h ON h.org_id=po.org_id AND h.project_id=po.project_id AND h.id=po.id AND h.doc_type=po.doc_type AND h.maker_id=po.maker_id
        JOIN purchase_order_event e ON e.org_id=h.org_id AND e.project_id=h.project_id AND e.header_id=h.id AND e.header_version=h.version AND e.operation='APPROVE'
        JOIN purchase_order_revision r ON r.org_id=e.org_id AND r.project_id=e.project_id AND r.header_id=e.header_id AND r.content_version=e.content_version
        WHERE po.org_id=${w.orgId} AND po.project_id=${pid} AND r.warehouse_id=${wid} AND h.status='APPROVED'`))[0]??{},'n');
      const rows=await tx.query(sql`SELECT h.org_id,h.project_id,h.id,h.doc_no,h.version AS approval_version,r.content_version,r.supplier_id,r.supplier_name,r.warehouse_id,r.warehouse_name
        FROM purchase_order po JOIN doc_header h ON h.org_id=po.org_id AND h.project_id=po.project_id AND h.id=po.id AND h.doc_type=po.doc_type AND h.maker_id=po.maker_id
        JOIN purchase_order_event e ON e.org_id=h.org_id AND e.project_id=h.project_id AND e.header_id=h.id AND e.header_version=h.version AND e.operation='APPROVE'
        JOIN purchase_order_revision r ON r.org_id=e.org_id AND r.project_id=e.project_id AND r.header_id=e.header_id AND r.content_version=e.content_version
        WHERE po.org_id=${w.orgId} AND po.project_id=${pid} AND r.warehouse_id=${wid} AND h.status='APPROVED' AND po.id>${after} ORDER BY po.id LIMIT ${limit}`);
      return {items:rows.map(row=>sourceDto(tx,g,source(row))),total:total.toString()};
    });
  }
  async source(a:ReceiptArrivalSession,pid:string,wid:string,poId:string){
    id(pid);id(wid);id(poId);return this.#sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
      const w=scopeFor(s,pid,wid),g=await grant(tx,s,w,'receipt.read'),src=await getSource(tx,w,poId);
      return {...sourceDto(tx,g,src),lines:(await getSourceLines(tx,src)).map(l=>sourceLineDto(tx,g,src,l))};
    });
  }
  async manufacturerOptions(a:ReceiptArrivalSession,pid:string,wid:string,poId:string,sourceLineId:string,
      approvedContentVersion:unknown,limit:number,after:string){
    id(pid);id(wid);id(poId);id(sourceLineId);if(after)id(after);pageLimit(limit);
    const version=integer(approvedContentVersion).toString();
    const epoch=this.#clock();if(!Number.isSafeInteger(epoch)||epoch<0||epoch>253402185599999)throw new Error('Invalid trusted clock');
    const day=shanghaiCaptureDay(new Date(epoch).toISOString());
    return this.#sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
      const w=scopeFor(s,pid,wid),read=await grant(tx,s,w,'receipt.read'),record=await grant(tx,s,w,'receipt.record');
      if(!read.roles.some(role=>record.roles.includes(role)))fail(404);
      const src=await getSource(tx,w,poId);if(src.approvedContentVersion!==version)fail(409);
      const line=(await getSourceLines(tx,src)).find(x=>x.sourceLineId===sourceLineId);if(!line)fail(404);
      const eligible=await eligibleReceiptManufacturers(tx,src,line.skuId,day,limit,after);
      return {items:eligible.items.map(m=>({...m,matchesExpectedManufacturer:line.expectedManufacturerId===null?null:m.manufacturerId===line.expectedManufacturerId,
        requiresVariationReview:line.expectedManufacturerId!==null&&m.manufacturerId!==line.expectedManufacturerId})),total:eligible.total};
    });
  }
  async reportOptions(a:ReceiptArrivalSession,pid:string,wid:string,poId:string,sourceLineId:string,
      approvedContentVersion:unknown,manufacturerId:unknown,batchNo:unknown,productionDate:unknown){
    id(pid);id(wid);id(poId);id(sourceLineId);const version=integer(approvedContentVersion).toString(),manufacturer=id(manufacturerId);
    const observed=plan(()=>normalizeArrivalReportIdentity(batchNo,productionDate));
    const epoch=this.#clock();if(!Number.isSafeInteger(epoch)||epoch<0||epoch>253402185599999)throw new Error('Invalid trusted clock');
    const day=shanghaiCaptureDay(new Date(epoch).toISOString());
    return this.#sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
      const w=scopeFor(s,pid,wid),read=await grant(tx,s,w,'receipt.read'),record=await grant(tx,s,w,'receipt.record');
      if(!read.roles.some(role=>record.roles.includes(role)))fail(404);
      const src=await getSource(tx,w,poId);
      if(src.approvedContentVersion!==version)fail(409);
      const line=(await getSourceLines(tx,src)).find(x=>x.sourceLineId===sourceLineId);if(!line)fail(404);
      if(observed.productionDate>day||(line.expectedManufacturerId!==null&&line.expectedManufacturerId!==manufacturer)||
        !await channelVerified(tx,src,{actualManufacturerId:manufacturer,actualSkuId:line.skuId},day))return {items:[]};
      return {items:await currentBatchReportOptions(tx,src,line.skuId,manufacturer,observed,day,BigInt(epoch))};
    });
  }
  async list(a:ReceiptArrivalSession,pid:string,wid:string,limit:number,after:string){
    id(pid);id(wid);pageLimit(limit);if(after)id(after);
    return this.#sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
      const w=scopeFor(s,pid,wid),g=await grant(tx,s,w,'receipt.read');
      const total=n((await tx.query(sql`SELECT COUNT(*) AS n FROM receipt_arrival WHERE org_id=${s.orgId} AND project_id=${pid} AND warehouse_id=${wid}`))[0]??{},'n');
      const rows=await tx.query(sql`SELECT id FROM receipt_arrival WHERE org_id=${s.orgId} AND project_id=${pid} AND warehouse_id=${wid} AND id>${after} ORDER BY id LIMIT ${limit}`);
      const items=[];for(const row of rows){const r=await getArrival(tx,w,id(row.id));items.push(arrivalDto(tx,g,r,await getSnapshotHeader(tx,r,r.contentVersion)));}
      return {items,total:total.toString()};
    });
  }
  async latest(a:ReceiptArrivalSession,pid:string,wid:string,rid:string){
    id(pid);id(wid);id(rid);return this.#sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
      const w=scopeFor(s,pid,wid),g=await grant(tx,s,w,'receipt.read'),r=await getArrival(tx,w,rid);
      return detail(tx,g,r,await getSnapshot(tx,r,r.contentVersion));
    });
  }
  async revisions(a:ReceiptArrivalSession,pid:string,wid:string,rid:string,limit:number,after:string){
    id(pid);id(wid);id(rid);pageLimit(limit);const cv=integer(after,true,MAX_VERSION);
    return this.#sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
      const w=scopeFor(s,pid,wid),g=await grant(tx,s,w,'receipt.read'),r=await getArrival(tx,w,rid);
      const rows=await tx.query(sql`SELECT content_version FROM receipt_arrival_revision WHERE org_id=${r.orgId} AND project_id=${pid} AND header_id=${r.id} AND content_version>${cv} ORDER BY content_version LIMIT ${limit}`);
      const items=[];for(const row of rows)items.push(arrivalDto(tx,g,r,await getSnapshotHeader(tx,r,n(row,'content_version')),true));
      return {items,total:r.contentVersion.toString()};
    });
  }
  async revision(a:ReceiptArrivalSession,pid:string,wid:string,rid:string,version:string){
    id(pid);id(wid);id(rid);const cv=integer(version,false,MAX_VERSION);
    return this.#sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
      const w=scopeFor(s,pid,wid),g=await grant(tx,s,w,'receipt.read'),r=await getArrival(tx,w,rid);
      return detail(tx,g,r,await getSnapshot(tx,r,cv),true);
    });
  }
}
