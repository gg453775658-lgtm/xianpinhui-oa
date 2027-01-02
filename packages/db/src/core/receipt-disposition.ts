import {createHash,randomUUID} from 'node:crypto';
import {fieldBigInt,isUniqueViolation,type Transaction} from '../connection.js';
import {AuthorizationDenied,authorize,projectAuthorizedRecord,type AccessGrant,type AuthenticatedSubject} from '../authorization.js';
import {AuthSessions} from '../session.js';
import {sql} from '../sql.js';
import {fromRow,type Attachment} from './evidence-attachment.js';
import {type EvidenceFixtureStore} from './evidence-storage.js';
import {currentReceiptEvidenceOptions} from './receipt-report-options.js';
import {D2Error,d2fail,d2id,d2text,d2n,d2int,d2enum,d2object,d2key,d2moment,d2json,d2page,requireD2Schema,
  POLICY_SLOTS,requiredSlots,policyCurrent,noLaterThan,readCurrentPolicy,readApprovedPolicyVersion,type TrustedD2Moment,type CurrentPolicy,type PolicySlot,type CostBasis,type D2Session,type Row} from './compliance-rule.js';

export const DISPOSITION_TARGETS=Object.freeze(['REJECTED','READY_OWNED_QUARANTINE','READY_OWNED_QUALIFIED'] as const);
export const DISPOSITION_REASONS=Object.freeze(['QUALITY_FAILED','TITLE_NOT_CONFIRMED','SOURCE_OR_POLICY_NOT_ACCEPTABLE','OTHER_REJECTION'] as const);
export const TITLE_PROOF_KINDS=Object.freeze(['PURCHASE_CONTRACT_TITLE_TRANSFER','SIGNED_DELIVERY_ACCEPTANCE'] as const);
export const PHYSICAL_CHECK='CHECKED_NO_BLOCKING_PHYSICAL_DEFECT';
const OPERATIONS=['SUBMITTED','QUALITY_REVIEWED','FINANCE_REVIEWED','APPROVED','REJECTED'] as const;
export type DispositionOperation=typeof OPERATIONS[number];
type Target=typeof DISPOSITION_TARGETS[number];
type Action='receipt.disposition.read'|'receipt.record'|'receipt.disposition.quality.review'|'receipt.disposition.finance.review'|'receipt.approve';
interface Scope{orgId:string;projectId:string;warehouseId:string}
interface Ref{slot:PolicySlot;recordId:string;version:bigint}
interface Source extends Scope{receiptId:string;contentVersion:bigint;splitId:string;skuId:string;lotId:string|null;manufacturerId:string|null;supplierId:string;batchNo:string|null;productionDate:string|null;expiry:string|null;baseUnitId:string;baseUnitVersion:bigint;custody:bigint;identity:string;approvalMs:bigint;price:bigint;gross:bigint;net:bigint;tax:bigint}
interface Event{version:bigint;actorId:string;operation:DispositionOperation;reason:string|null;physicalCheck:string|null;holdBatch:boolean|null;holdDays:boolean|null;ms:bigint}
interface Disposition extends Scope {id:string;receiptId:string;contentVersion:bigint;splitId:string;skuId:string;makerId:string;qty:bigint;target:Target;policyVersion:bigint|null;rejectionReason:string|null;createdMs:bigint;events:readonly Event[]}
interface ProofInput{kind:typeof TITLE_PROOF_KINDS[number];ref:string;attachmentId:string}
interface Proof extends ProofInput{attachment:Attachment;basis:CostBasis}
interface Check{slot:PolicySlot;outcome:'CURRENT_APPROVED_VERIFIED'|'BATCH_REPORT_MISSING_OR_NOT_CURRENT_APPROVED';recordId:string|null;version:bigint|null;revision:bigint|null;attachment:Attachment|null}
interface Quality{checks:readonly Check[];holdBatch:boolean;holdDays:boolean}
interface Command{op:DispositionOperation;w:Scope;id:string|null;source:null|{receiptId:string;contentVersion:bigint;splitId:string;qty:bigint;target:Target;policyVersion:bigint|null;refs:readonly Ref[];rejectionReason:string|null};expected:bigint|null;proof:ProofInput|null;reason:string|null;key:string}
interface Receipt{id:string;event:DispositionOperation;status:string;version:string;replayed:boolean}
interface Plan{kind:'PLAN';d:Disposition;s:Source;actorId:string;now:{ms:bigint;day:string};next:bigint;policy:CurrentPolicy|null;quality:Quality|null;proof:Proof|null;hash:string}
type Ready={kind:'REPLAY';receipt:Receipt};
const MAX=9223372036854775807n;
const n=d2n,id=d2id,str=d2text;
const optional=(v:unknown)=>v===null?null:str(v),optionalId=(v:unknown)=>v===null?null:id(v);
const bit=(v:unknown)=>v===null?null:fieldBigInt(v)===1n;
function state(e:DispositionOperation){return e==='APPROVED'?'APPROVED':e==='REJECTED'?'REJECTED':'SUBMITTED';}
function action(op:DispositionOperation):Action{return op==='SUBMITTED'?'receipt.record':op==='QUALITY_REVIEWED'?'receipt.disposition.quality.review':op==='FINANCE_REVIEWED'?'receipt.disposition.finance.review':'receipt.approve';}
function normalize(op:DispositionOperation,w:Scope,dispositionId:unknown,input:unknown,keyValue:unknown):Command{
  const key=d2key(keyValue);
  if(op==='SUBMITTED'){
    const b=d2object(input,['receiptId','contentVersion','splitId','qtyE3','target'],['expectedPolicyVersion','evidenceRefs','rejectionReason']);
    const target=d2enum(b.target,DISPOSITION_TARGETS),owned=target!=='REJECTED';
    if(owned&&(!Object.hasOwn(b,'expectedPolicyVersion')||Object.hasOwn(b,'rejectionReason'))||!owned&&(Object.hasOwn(b,'expectedPolicyVersion')||Object.hasOwn(b,'evidenceRefs')||!Object.hasOwn(b,'rejectionReason')))d2fail(400);
    const refs:Ref[]=[];
    if(owned&&b.evidenceRefs!==undefined){
      if(!Array.isArray(b.evidenceRefs)||b.evidenceRefs.length>5)d2fail(400);
      for(const raw of b.evidenceRefs){const r=d2object(raw,['slot','recordId','version']);refs.push({slot:d2enum(r.slot,POLICY_SLOTS),recordId:id(r.recordId),version:d2int(r.version)});}
      if(new Set(refs.map(r=>r.slot)).size!==refs.length)d2fail(400);
      refs.sort((a,b)=>a.slot<b.slot?-1:a.slot>b.slot?1:0);
    }
    return {op,w,id:null,source:{receiptId:id(b.receiptId),contentVersion:d2int(b.contentVersion,false,2147483647n),splitId:id(b.splitId),qty:d2int(b.qtyE3),target,policyVersion:owned?d2int(b.expectedPolicyVersion):null,refs,rejectionReason:owned?null:d2enum(b.rejectionReason,DISPOSITION_REASONS)},expected:null,proof:null,reason:null,key};
  }
  const keys=op==='QUALITY_REVIEWED'?['expectedVersion','physicalCheck']:op==='FINANCE_REVIEWED'?['expectedVersion','titleAndCostConfirmed','proofKind','proofRef','attachmentId']:op==='REJECTED'?['expectedVersion','reason']:['expectedVersion'];
  const b=d2object(input,keys);
  if(op==='QUALITY_REVIEWED'&&b.physicalCheck!==PHYSICAL_CHECK||op==='FINANCE_REVIEWED'&&b.titleAndCostConfirmed!==true)d2fail(422);
  return {op,w,id:id(dispositionId),source:null,expected:d2int(b.expectedVersion),proof:op==='FINANCE_REVIEWED'?{kind:d2enum(b.proofKind,TITLE_PROOF_KINDS),ref:d2key(b.proofRef),attachmentId:id(b.attachmentId)}:null,reason:op==='REJECTED'?d2enum(b.reason,DISPOSITION_REASONS):null,key};
}
function digest(s:AuthenticatedSubject,c:Command){return createHash('sha256').update(d2json([s.orgId,s.userId,c.w,c.op,c.id,c.source,c.expected,c.proof,c.reason])).digest('hex');}
async function grant(tx:Transaction,s:AuthenticatedSubject,w:Scope,a:Action,makerId?:string):Promise<AccessGrant>{
  await requireD2Schema(tx);
  if(!(await tx.query(sql`SELECT project_id FROM project_profile WHERE org_id=${w.orgId} AND project_id=${w.projectId} AND kind IN ('BUSINESS','COMMON_POOL')`)).length)d2fail(404);
  const g=await authorize(tx,s,{action:a,orgId:w.orgId,projectIds:[w.projectId],warehouseIds:[w.warehouseId],...(makerId===undefined?{}:{makerId})});
  if(!g)d2fail(404);return g;
}
async function eligible(tx:Transaction,w:Scope,actorId:string,role:'WAREHOUSE'|'ADMIN'|'FINANCE',a:Action):Promise<boolean>{
  return (await tx.query(sql`SELECT u.id FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code=${role}
    JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code=${a}
    JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=${w.projectId}
    JOIN warehouse_member wm ON wm.org_id=ur.org_id AND wm.user_id=ur.user_id AND wm.role_code=ur.role_code AND wm.warehouse_id=${w.warehouseId}
    WHERE u.org_id=${w.orgId} AND u.id=${actorId} AND u.enabled=1`)).length===1;
}
async function source(tx:Transaction,w:Scope,rid:string,cv:bigint,split:string):Promise<Source>{
  const r=(await tx.query(sql`SELECT l.*,f.lot_id,f.lot_identity_state,ae.occurred_ms AS approval_ms,p.purchase_price_e4,p.gross_cents,p.net_cents,p.tax_cents
    FROM receipt_arrival a JOIN receipt_arrival_fact f ON f.org_id=a.org_id AND f.project_id=a.project_id AND f.header_id=a.id
    JOIN receipt_arrival_revision_line l ON l.org_id=f.org_id AND l.project_id=f.project_id AND l.header_id=f.header_id AND l.content_version=f.content_version AND l.line_id=f.line_id
    JOIN receipt_arrival_event ae ON ae.org_id=f.org_id AND ae.project_id=f.project_id AND ae.header_id=f.header_id AND ae.content_version=f.content_version AND ae.header_version=f.approval_header_version AND ae.operation=f.approval_operation AND ae.operation='APPROVE'
    JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id AND h.status='APPROVED'
    JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id
    WHERE a.org_id=${w.orgId} AND a.project_id=${w.projectId} AND a.warehouse_id=${w.warehouseId} AND a.id=${rid} AND f.content_version=${cv} AND f.line_id=${split}`))[0];
  if(!r)d2fail(404);
  const out={...w,receiptId:rid,contentVersion:cv,splitId:split,skuId:id(r.sku_id),lotId:optionalId(r.lot_id),manufacturerId:optionalId(r.actual_manufacturer_id),
    supplierId:id(r.supplier_id),batchNo:optional(r.batch_no),productionDate:optional(r.production_date),expiry:optional(r.expiry_exclusive),baseUnitId:id(r.base_unit_id),baseUnitVersion:n(r,'base_unit_version'),
    custody:n(r,'custody_base_qty_e3'),identity:str(r.lot_identity_state),approvalMs:n(r,'approval_ms'),price:n(r,'purchase_price_e4'),gross:n(r,'gross_cents'),net:n(r,'net_cents'),tax:n(r,'tax_cents')};
  if(out.custody<0n||out.price<=0n||out.gross<=0n||out.net<0n||out.tax<0n||out.net+out.tax!==out.gross)throw new Error('Invalid immutable receipt source');
  return out;
}
async function totals(tx:Transaction,s:Source){
  const rows=await tx.query(sql`SELECT d.target,SUM(d.qty_e3) AS qty FROM receipt_disposition d JOIN receipt_disposition_event e ON e.org_id=d.org_id AND e.project_id=d.project_id AND e.disposition_id=d.id AND e.operation='APPROVED'
    WHERE d.org_id=${s.orgId} AND d.project_id=${s.projectId} AND d.receipt_id=${s.receiptId} AND d.receipt_content_version=${s.contentVersion} AND d.split_id=${s.splitId} GROUP BY d.target`);
  let rejected=0n,quarantine=0n,qualified=0n;
  for(const r of rows){const q=n(r,'qty');if(q<0n)throw new Error('Invalid disposition totals');switch(d2enum(r.target,DISPOSITION_TARGETS)){case 'REJECTED':rejected=q;break;case 'READY_OWNED_QUARANTINE':quarantine=q;break;case 'READY_OWNED_QUALIFIED':qualified=q;}}
  const remaining=s.custody-rejected-quarantine-qualified;if(remaining<0n)throw new Error('Invalid disposition allowance');
  return {rejected,quarantine,qualified,remaining};
}
async function currentSource(tx:Transaction,s:Source,day:string):Promise<void>{
  if(s.identity!=='IDENTIFIED'||s.lotId===null||s.manufacturerId===null||s.expiry===null||s.expiry<=day||s.batchNo===null||s.productionDate===null)d2fail(422);
  const row=await tx.query(sql`SELECT pr.project_id FROM project_profile pr
    JOIN project_sku ps ON ps.org_id=pr.org_id AND ps.project_id=pr.project_id AND ps.sku_id=${s.skuId}
    JOIN sku sk ON sk.org_id=ps.org_id AND sk.id=ps.sku_id
    JOIN project_warehouse pw ON pw.org_id=pr.org_id AND pw.project_id=pr.project_id AND pw.warehouse_id=${s.warehouseId}
    JOIN warehouse_profile w ON w.org_id=pw.org_id AND w.warehouse_id=pw.warehouse_id
    JOIN project_supplier sp ON sp.org_id=pr.org_id AND sp.project_id=pr.project_id AND sp.supplier_id=${s.supplierId}
    JOIN supplier su ON su.org_id=sp.org_id AND su.id=sp.supplier_id
    JOIN supplier_manufacturer ch ON ch.org_id=sp.org_id AND ch.supplier_id=sp.supplier_id AND ch.manufacturer_id=${s.manufacturerId}
    JOIN manufacturer mf ON mf.org_id=ch.org_id AND mf.id=ch.manufacturer_id
    JOIN production_lot lt ON lt.org_id=pr.org_id AND lt.id=${s.lotId} AND lt.manufacturer_id=mf.id AND lt.sku_id=sk.id AND lt.batch_no=${s.batchNo} AND lt.production_date=${s.productionDate} AND lt.expiry_exclusive=${s.expiry}
    WHERE pr.org_id=${s.orgId} AND pr.project_id=${s.projectId} AND pr.kind IN ('BUSINESS','COMMON_POOL')
    AND pr.status='ACTIVE' AND pr.valid_from<=${day} AND (pr.valid_until_exclusive IS NULL OR pr.valid_until_exclusive>${day})
    AND ps.status='ACTIVE' AND ps.valid_from<=${day} AND (ps.valid_until_exclusive IS NULL OR ps.valid_until_exclusive>${day}) AND sk.status='ACTIVE'
    AND pw.status='ACTIVE' AND pw.valid_from<=${day} AND (pw.valid_until_exclusive IS NULL OR pw.valid_until_exclusive>${day})
    AND w.status='ACTIVE' AND w.valid_from<=${day} AND (w.valid_until_exclusive IS NULL OR w.valid_until_exclusive>${day})
    AND sp.status='ACTIVE' AND sp.valid_from<=${day} AND (sp.valid_until_exclusive IS NULL OR sp.valid_until_exclusive>${day}) AND su.status='ACTIVE'
    AND ch.status='ACTIVE' AND ch.valid_from<=${day} AND (ch.valid_until_exclusive IS NULL OR ch.valid_until_exclusive>${day}) AND mf.status='ACTIVE'`);
  if(row.length!==1)d2fail(422);
}
function parseEvent(r:Row):Event{return {version:n(r,'event_version'),actorId:id(r.actor_id),operation:d2enum(r.operation,OPERATIONS),reason:optional(r.reason),physicalCheck:optional(r.physical_check),holdBatch:bit(r.hold_batch),holdDays:bit(r.hold_days),ms:n(r,'occurred_ms')};}
async function disposition(tx:Transaction,w:Scope,did:string):Promise<Disposition>{
  const r=(await tx.query(sql`SELECT * FROM receipt_disposition WHERE org_id=${w.orgId} AND project_id=${w.projectId} AND warehouse_id=${w.warehouseId} AND id=${did}`))[0];
  if(!r)d2fail(404);
  const events=(await tx.query(sql`SELECT * FROM receipt_disposition_event WHERE org_id=${w.orgId} AND project_id=${w.projectId} AND disposition_id=${did} ORDER BY event_version`)).map(parseEvent);
  if(events.length<1||events.length>4||events[0]?.operation!=='SUBMITTED')throw new Error('Invalid disposition lifecycle');
  return {...w,id:did,receiptId:id(r.receipt_id),contentVersion:n(r,'receipt_content_version'),splitId:id(r.split_id),skuId:id(r.sku_id),makerId:id(r.maker_id),qty:n(r,'qty_e3'),target:d2enum(r.target,DISPOSITION_TARGETS),policyVersion:r.policy_version===null?null:n(r,'policy_version'),rejectionReason:optional(r.rejection_reason),createdMs:n(r,'created_ms'),events};
}
function event(d:Disposition,op:DispositionOperation){return d.events.find(e=>e.operation===op);}
async function referenced(tx:Transaction,s:Source,ref:Ref,now:TrustedD2Moment,future:404|422){
  const r=(await tx.query(sql`SELECT r.scope_kind,r.type,r.source_supplier_id,r.manufacturer_id,r.sku_id,r.batch_no,r.production_date,v.version,v.issued_on,v.valid_from,v.end_exclusive,
      v.attachment_id,v.maker_id,ev.after_state,ev.revision,ev.occurred_ms AS evidence_event_ms,ma.created_ms AS material_created_ms,
      (SELECT MAX(x.version) FROM evidence_version x WHERE x.org_id=v.org_id AND x.project_id=v.project_id AND x.record_id=v.record_id) AS latest_version
    FROM evidence_record r JOIN evidence_version v ON v.org_id=r.org_id AND v.project_id=r.project_id AND v.record_id=r.id
    JOIN evidence_event ev ON ev.org_id=v.org_id AND ev.project_id=v.project_id AND ev.record_id=v.record_id AND ev.version=v.version
    JOIN attachment ma ON ma.org_id=v.org_id AND ma.project_id=v.project_id AND ma.id=v.attachment_id AND ma.uploader_id=v.maker_id
    WHERE r.org_id=${s.orgId} AND r.project_id=${s.projectId} AND r.id=${ref.recordId} AND v.version=${ref.version}
    ORDER BY ev.revision DESC LIMIT 1`))[0];
  if(!r||r.source_supplier_id!==s.supplierId||r.after_state==='DRAFT')d2fail(404);
  const match=ref.slot==='SUPPLIER_BUSINESS_LICENSE'?r.scope_kind==='SUPPLIER_SUBJECT'&&r.type==='BUSINESS_LICENSE'&&r.manufacturer_id===null:
    ref.slot==='MANUFACTURER_BUSINESS_LICENSE'||ref.slot==='MANUFACTURER_SC_LICENSE'?r.scope_kind==='MANUFACTURER_SUBJECT'&&r.type===(ref.slot==='MANUFACTURER_SC_LICENSE'?'SC_LICENSE':'BUSINESS_LICENSE')&&r.manufacturer_id===s.manufacturerId:
    r.scope_kind==='PRODUCTION_BATCH'&&r.type===(ref.slot==='BATCH_INSPECTION_REPORT'?'INSPECTION_REPORT':'CONFORMITY_CERTIFICATE')&&r.manufacturer_id===s.manufacturerId&&r.sku_id===s.skuId&&r.batch_no===s.batchNo&&r.production_date===s.productionDate;
  if(!match)d2fail(404);
  if(!noLaterThan(n(r,'evidence_event_ms'),now))d2fail(future);
  if(future===422&&!noLaterThan(n(r,'material_created_ms'),now))d2fail(422);return r;
}
async function attachment(tx:Transaction,w:Scope,aid:string):Promise<Attachment>{
  const r=(await tx.query(sql`SELECT * FROM attachment WHERE org_id=${w.orgId} AND project_id=${w.projectId} AND id=${aid}`))[0];if(!r)d2fail(404);return fromRow(r);
}
async function refs(tx:Transaction,d:Disposition):Promise<Ref[]>{
  return (await tx.query(sql`SELECT slot,record_id,evidence_version FROM receipt_disposition_report_ref WHERE org_id=${d.orgId} AND project_id=${d.projectId} AND disposition_id=${d.id} ORDER BY slot`)).map(r=>({slot:d2enum(r.slot,POLICY_SLOTS),recordId:id(r.record_id),version:n(r,'evidence_version')}));
}
function civilDays(a:string,b:string){return Math.round((Date.parse(a+'T00:00:00Z')-Date.parse(b+'T00:00:00Z'))/86400000);}
async function quality(tx:Transaction,d:Disposition,s:Source,p:CurrentPolicy,now:TrustedD2Moment):Promise<Quality>{
  const day=now.day,selected=await refs(tx,d),checks:Check[]=[];
  for(const slot of requiredSlots(p)){
    const ref=selected.find(r=>r.slot===slot),r=ref?await referenced(tx,s,ref,now,422):null;
    if(ref&&r&&r.after_state==='APPROVED'&&n(r,'latest_version')===ref.version&&typeof r.issued_on==='string'&&r.issued_on<=day&&typeof r.valid_from==='string'&&r.valid_from<=day&&typeof r.end_exclusive==='string'&&r.end_exclusive>day){
      const a=await attachment(tx,s,id(r.attachment_id));if(a.uploaderId!==r.maker_id)d2fail(503);
      if(!noLaterThan(BigInt(a.createdMs),now))d2fail(422);
      checks.push({slot,outcome:'CURRENT_APPROVED_VERIFIED',recordId:ref.recordId,version:ref.version,revision:n(r,'revision'),attachment:a});
    }else{
      if(!slot.startsWith('BATCH_')||d.target!=='READY_OWNED_QUARANTINE'||p.allowOwnedQuarantine!==true)d2fail(422);
      checks.push({slot,outcome:'BATCH_REPORT_MISSING_OR_NOT_CURRENT_APPROVED',recordId:null,version:null,revision:null,attachment:null});
    }
  }
  const holdBatch=checks.some(c=>c.outcome!=='CURRENT_APPROVED_VERIFIED'),holdDays=civilDays(s.expiry!,day)<p.minimumRemainingDays!;
  if(d.target==='READY_OWNED_QUALIFIED'&&(holdBatch||holdDays)||d.target==='READY_OWNED_QUARANTINE'&&(p.allowOwnedQuarantine!==true||!holdBatch&&!holdDays))d2fail(422);
  return {checks,holdBatch,holdDays};
}
async function title(tx:Transaction,d:Disposition,p:CurrentPolicy,input:ProofInput|null,now:TrustedD2Moment):Promise<Proof>{
  let selected=input;
  if(!selected){
    const r=(await tx.query(sql`SELECT * FROM receipt_disposition_title_proof WHERE org_id=${d.orgId} AND project_id=${d.projectId} AND disposition_id=${d.id}`))[0];
    if(!r)d2fail(422);
    if(r.cost_basis!==p.costBasis||r.uploader_id===null)d2fail(422);
    selected={kind:d2enum(r.proof_kind,TITLE_PROOF_KINDS),ref:str(r.proof_ref),attachmentId:id(r.attachment_id)};
  }
  const a=await attachment(tx,d,selected.attachmentId);
  if(!noLaterThan(BigInt(a.createdMs),now))d2fail(422);
  if((await tx.query(sql`SELECT 1 FROM evidence_version WHERE org_id=${d.orgId} AND project_id=${d.projectId} AND attachment_id=${a.id} LIMIT 1`)).length)d2fail(422);
  if(p.costBasis===null)throw new Error('Invalid policy basis');
  return {...selected,attachment:a,basis:p.costBasis};
}
async function previousQuality(tx:Transaction,d:Disposition,q:Quality,which:'QUALITY_REVIEWED'|'APPROVED'='QUALITY_REVIEWED'):Promise<void>{
  const e=event(d,which);if(!e||e.holdBatch!==q.holdBatch||e.holdDays!==q.holdDays)d2fail(409);
  const rows=await tx.query(sql`SELECT * FROM receipt_disposition_evidence_check WHERE org_id=${d.orgId} AND project_id=${d.projectId} AND disposition_id=${d.id} AND event_version=${e.version}`);
  if(rows.length!==q.checks.length||q.checks.some(c=>!rows.some(r=>r.slot===c.slot&&r.outcome===c.outcome&&r.record_id===c.recordId&&(r.evidence_version===null?null:n(r,'evidence_version'))===c.version&&(r.evidence_revision===null?null:n(r,'evidence_revision'))===c.revision&&r.attachment_id===(c.attachment?.id??null)&&r.uploader_id===(c.attachment?.uploaderId??null))))d2fail(409);
}
/** Only OA014 after an actual stock.receive grant may call this internal read-only
 * helper, inside the same authenticated transaction. No second quality/pricing rule,
 * no modification to a historical disposition, no raw bytes/HTTP projection here. */
export async function revalidateGoodsReceiptSource(tx:Transaction,w:Scope,did:string,approvalVersion:bigint,now:TrustedD2Moment){
  const d=await disposition(tx,w,did),final=d.events.at(-1),qevent=event(d,'QUALITY_REVIEWED'),fevent=event(d,'FINANCE_REVIEWED');
  if(!final||final.operation!=='APPROVED'||d.target==='REJECTED'||d.policyVersion===null||!qevent||!fevent)d2fail(422);
  if(final.version!==approvalVersion)d2fail(409);
  if(new Set([d.makerId,qevent.actorId,fevent.actorId,final.actorId]).size!==4||d.events.some(e=>!noLaterThan(e.ms,now)))d2fail(422);
  const owner=await tx.query(sql`SELECT u.id FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='OWNER'
    JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='receipt.approve'
    WHERE u.org_id=${w.orgId} AND u.id=${final.actorId} AND u.enabled=1`);
  if(owner.length!==1||!await eligible(tx,w,d.makerId,'WAREHOUSE','receipt.record')||
      !await eligible(tx,w,qevent.actorId,'ADMIN','receipt.disposition.quality.review')||
      !await eligible(tx,w,fevent.actorId,'FINANCE','receipt.disposition.finance.review'))d2fail(422);
  const s=await source(tx,w,d.receiptId,d.contentVersion,d.splitId);
  if(s.skuId!==d.skuId||!noLaterThan(s.approvalMs,now)||s.net<=0n)d2fail(422);
  const p=await current(tx,s,d.policyVersion,now);
  const q=await quality(tx,d,s,p,now);await previousQuality(tx,d,q);await previousQuality(tx,d,q,'APPROVED');
  const proof=await title(tx,d,p,null,now);
  // Exact original approved PO content and line, not a fresh estimate or inferred quantity.
  const rows=await tx.query(sql`SELECT l.po_id,l.po_content_version,l.source_line_id,a.capture_day,p.base_qty_e3,p.gross_cents,p.net_cents,p.tax_cents,pe.occurred_ms AS po_approval_ms
    FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id
    JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id
    JOIN doc_header h ON h.org_id=p.org_id AND h.project_id=p.project_id AND h.id=p.header_id AND h.status='APPROVED'
    JOIN purchase_order_event pe ON pe.org_id=h.org_id AND pe.project_id=h.project_id AND pe.header_id=h.id AND pe.header_version=h.version AND pe.content_version=p.content_version AND pe.operation='APPROVE'
    WHERE l.org_id=${w.orgId} AND l.project_id=${w.projectId} AND l.header_id=${s.receiptId} AND l.content_version=${s.contentVersion} AND l.line_id=${s.splitId}`);
  const po=rows[0];
  if(rows.length!==1||!po||!noLaterThan(n(po,'po_approval_ms'),now)||n(po,'gross_cents')!==s.gross||n(po,'net_cents')!==s.net||n(po,'tax_cents')!==s.tax)d2fail(422);
  return {d,s,p,q,proof,final,po:{poId:id(po.po_id),poVersion:n(po,'po_content_version'),poLineId:id(po.source_line_id),baseQty:n(po,'base_qty_e3'),captureDay:str(po.capture_day),approvalMs:n(po,'po_approval_ms')},files:[...q.checks.flatMap(c=>c.attachment?[c.attachment]:[]),proof.attachment]};
}
/** OA014-B only: genuine sealed historic goods receipt provenance, after
 * inventory.read in the same transaction. Historical approval identities are
 * immutable facts, not current employee assignments or a new ownership decision.
 * The existing OA014-A write revalidation above remains unchanged. */
export interface DispatchProofRef {slot:PolicySlot|'TITLE';recordId:string|null;version:bigint|null;revision:bigint|null;attachment:Attachment}
export interface PostedInventoryQualitySource {
  readonly dispositionId:string;readonly approvalVersion:bigint;readonly makerId:string;readonly approverId:string;
  readonly receiptId:string;readonly contentVersion:bigint;readonly splitId:string;
  readonly poId:string;readonly poVersion:bigint;readonly poLineId:string;
  readonly skuId:string;readonly lotId:string;readonly manufacturerId:string;readonly batchNo:string;
  readonly supplierId:string;readonly baseUnitId:string;readonly baseUnitVersion:bigint;readonly policyVersion:bigint;
  readonly bucket:'QUALIFIED'|'QUARANTINE';readonly qty:bigint;readonly captureDay:string;
  readonly productionDate:string;readonly expiryExclusive:string;readonly posted:TrustedD2Moment;
}
// At an instant shared by independent tables, millisecond equality does not
// establish an ordering. A candidate cut is a prefix of this one document's
// real monotone *revision* sequence; timestamps themselves need not be monotone.
// SQL reduces the unlimited event history to four compact boundaries per slot.
type SealUse='SUBMITTED'|'VERIFIED'|'MISSING';
function firstPossibleCut(r:Row,prior:bigint,use:SealUse,dateValid:boolean,sealedRevision:bigint|null):bigint|null{
  const last=n(r,'last_revision'),count=n(r,'event_count'),lo=n(r,'required_through'),
    hi=r.first_future===null?last:n(r,'first_future')-1n,
    submit=r.submit_revision===null?null:n(r,'submit_revision'),approved=r.approve_revision===null?null:n(r,'approve_revision');
  if(last<=0n||count!==last||submit===null||lo<0n||hi<0n||lo>last||hi>last)d2fail(503);
  if(use==='VERIFIED'&&(approved===null||approved!==sealedRevision||!dateValid))d2fail(503);
  if(lo>hi)return null; // revision/clock disagree: no temporal verdict, never stock shortage.
  let lower=lo>prior?lo:prior;if(submit>lower)lower=submit; // original reference cannot be DRAFT.
  if(lower>hi)d2fail(503);
  if(use==='SUBMITTED')return lower;
  const stop=[r.revoke_revision,r.new_version_revision].filter(v=>v!==null).map(fieldBigInt)
    .reduce((v,next)=>next<v?next:v,last+1n);
  if(use==='VERIFIED'){
    const k=approved!>lower?approved!:lower;if(k>hi||k>=stop)d2fail(503);return k;
  }
  // The all-null sealed result is possible iff there was a non-DRAFT cut
  // outside the interval where that exact selected version was latest and approved.
  if(!dateValid||approved===null||lower<approved||lower>=stop)return lower;
  if(stop<=hi)return stop;
  d2fail(503);
}
export async function revalidatePostedInventoryQuality(tx:Transaction,w:Scope,x:PostedInventoryQualitySource,now:TrustedD2Moment,scopeCurrent:boolean){
  // A scoped sealed GR's missing immutable source is corruption, not a normal
  // shortage or a private lookup of another project.
  let d:Disposition,s:Source;
  try{d=await disposition(tx,w,x.dispositionId);s=await source(tx,w,d.receiptId,d.contentVersion,d.splitId);}
  catch(e){if(e instanceof D2Error&&[400,404].includes(e.statusCode)||e instanceof TypeError||e instanceof Error&&['Invalid D2 storage','Invalid immutable receipt source','Invalid disposition lifecycle'].includes(e.message))d2fail(503);throw e;}
  const final=d.events.at(-1),qevent=event(d,'QUALITY_REVIEWED'),fevent=event(d,'FINANCE_REVIEWED');
  if(!final||final.operation!=='APPROVED'||d.events.length!==4||!qevent||!fevent||
      final.version!==x.approvalVersion||final.actorId!==x.approverId||d.makerId!==x.makerId||d.events[0]?.actorId!==d.makerId||d.events[0]?.ms!==d.createdMs||
      qevent.physicalCheck!==PHYSICAL_CHECK||new Set([d.makerId,qevent.actorId,fevent.actorId,final.actorId]).size!==4||
      d.events.some((e,i)=>e.version!==BigInt(i+1)||!noLaterThan(e.ms,x.posted)||(i>0&&e.ms<d.events[i-1]!.ms))||
      d.target!=='READY_OWNED_'+x.bucket||d.policyVersion!==x.policyVersion||d.qty<x.qty||
      d.receiptId!==x.receiptId||d.contentVersion!==x.contentVersion||d.splitId!==x.splitId||d.skuId!==x.skuId||
      s.skuId!==x.skuId||s.lotId!==x.lotId||s.supplierId!==x.supplierId||s.baseUnitId!==x.baseUnitId||s.baseUnitVersion!==x.baseUnitVersion||
      !noLaterThan(s.approvalMs,x.posted)||s.custody<d.qty||s.approvalMs>d.events[0]!.ms)d2fail(503);
  const po=(await tx.query(sql`SELECT l.po_id,l.po_content_version,l.source_line_id,a.capture_day,a.captured_ms,pe.occurred_ms AS po_approval_ms
    FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id
    JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id
    JOIN doc_header h ON h.org_id=p.org_id AND h.project_id=p.project_id AND h.id=p.header_id AND h.status='APPROVED'
    JOIN purchase_order_event pe ON pe.org_id=h.org_id AND pe.project_id=h.project_id AND pe.header_id=h.id AND pe.header_version=h.version AND pe.content_version=p.content_version AND pe.operation='APPROVE'
    WHERE l.org_id=${w.orgId} AND l.project_id=${w.projectId} AND l.header_id=${s.receiptId} AND l.content_version=${s.contentVersion} AND l.line_id=${s.splitId}`));
  const src=po[0];
  if(po.length!==1||!src||src.po_id!==x.poId||n(src,'po_content_version')!==x.poVersion||src.source_line_id!==x.poLineId||src.capture_day!==x.captureDay||
      !noLaterThan(n(src,'po_approval_ms'),x.posted)||!noLaterThan(n(src,'captured_ms'),x.posted)||n(src,'po_approval_ms')>n(src,'captured_ms')||n(src,'captured_ms')>s.approvalMs)d2fail(503);
  if(s.manufacturerId!==null&&s.manufacturerId!==x.manufacturerId||s.batchNo!==null&&s.batchNo!==x.batchNo||
      s.productionDate!==null&&s.productionDate!==x.productionDate||s.expiry!==null&&s.expiry!==x.expiryExclusive)d2fail(503);
  // Read the exact original approved policy, not the live head. Every normal
  // ineligible outcome still depends on a coherent sealed historical chain.
  // Later revocation, replacement, expiry or departure cannot rewrite it.
  let historic:CurrentPolicy,history:string,historyComplete=true;
  try{
  const original=await readApprovedPolicyVersion(tx,{orgId:w.orgId,projectId:w.projectId,skuId:s.skuId},x.policyVersion);
  if(!original||original.version!==x.policyVersion||original.state!=='ACTIVE'||original.approvedMs>d.createdMs||
      [...d.events.map(e=>e.ms),x.posted.ms].some(ms=>!policyCurrent(original,d2moment(()=>Number(ms)))||original.replacedMs!==null&&original.replacedMs<ms))d2fail(503);
  historic=original;
  const slots=requiredSlots(historic),historicalRefs=await tx.query(sql`SELECT rr.slot,rr.record_id,rr.evidence_version,r.id AS bound_record,r.scope_kind,r.type,r.source_supplier_id,r.manufacturer_id,r.sku_id,r.batch_no,r.production_date,
      ev.version AS bound_version,ev.attachment_id AS version_attachment,ev.maker_id AS version_maker,ev.issued_on,ev.valid_from,ev.end_exclusive,e0.occurred_ms AS version_created_ms,
      a.id,a.org_id,a.project_id,a.uploader_id,a.object_key,a.sha256,a.byte_length,a.mime,a.created_ms,a.status
    FROM receipt_disposition_report_ref rr
    LEFT JOIN evidence_record r ON r.org_id=rr.org_id AND r.project_id=rr.project_id AND r.id=rr.record_id
    LEFT JOIN evidence_version ev ON ev.org_id=rr.org_id AND ev.project_id=rr.project_id AND ev.record_id=rr.record_id AND ev.version=rr.evidence_version
    LEFT JOIN evidence_event e0 ON e0.org_id=ev.org_id AND e0.project_id=ev.project_id AND e0.record_id=ev.record_id AND e0.version=ev.version AND e0.revision=ev.created_revision AND e0.operation='VERSION_CREATED'
    LEFT JOIN attachment a ON a.org_id=ev.org_id AND a.project_id=ev.project_id AND a.id=ev.attachment_id AND a.uploader_id=ev.maker_id
    WHERE rr.org_id=${w.orgId} AND rr.project_id=${w.projectId} AND rr.disposition_id=${d.id} ORDER BY rr.slot`);
  const bound=new Map<PolicySlot,{recordId:string;version:bigint;descriptor:Attachment;row:Row}>();
  for(const r of historicalRefs){
    const slot=r.slot;
    if(typeof slot!=='string'||!slots.includes(slot as PolicySlot)||bound.has(slot as PolicySlot)||r.bound_record!==r.record_id||
        r.bound_version===null||n(r,'bound_version')!==n(r,'evidence_version')||typeof r.id!=='string'||r.id!==r.version_attachment||r.uploader_id!==r.version_maker||
        r.org_id!==w.orgId||r.project_id!==w.projectId||r.version_created_ms===null||n(r,'created_ms')>n(r,'version_created_ms')||n(r,'version_created_ms')>d.createdMs||r.source_supplier_id!==s.supplierId)d2fail(503);
    const actualScope=slot==='SUPPLIER_BUSINESS_LICENSE'?r.scope_kind==='SUPPLIER_SUBJECT'&&r.type==='BUSINESS_LICENSE'&&r.manufacturer_id===null&&r.sku_id===null&&r.batch_no===null&&r.production_date===null:
      slot==='MANUFACTURER_BUSINESS_LICENSE'||slot==='MANUFACTURER_SC_LICENSE'?r.scope_kind==='MANUFACTURER_SUBJECT'&&r.type===(slot==='MANUFACTURER_SC_LICENSE'?'SC_LICENSE':'BUSINESS_LICENSE')&&r.manufacturer_id===s.manufacturerId&&r.sku_id===null&&r.batch_no===null&&r.production_date===null:
      r.scope_kind==='PRODUCTION_BATCH'&&r.type===(slot==='BATCH_INSPECTION_REPORT'?'INSPECTION_REPORT':'CONFORMITY_CERTIFICATE')&&r.manufacturer_id===s.manufacturerId&&r.sku_id===s.skuId&&r.batch_no===s.batchNo&&r.production_date===s.productionDate;
    if(!actualScope)d2fail(503);
    bound.set(slot as PolicySlot,{recordId:id(r.record_id),version:n(r,'evidence_version'),descriptor:fromRow(r),row:r});
  }
  const timeline=await tx.query(sql`SELECT rr.slot AS timeline_slot,t.step,COUNT(ev.revision) AS event_count,MAX(ev.revision) AS last_revision,
      MAX(CASE WHEN ev.occurred_ms<t.at_ms THEN ev.revision ELSE 0 END) AS required_through,
      MIN(CASE WHEN ev.occurred_ms>t.at_ms THEN ev.revision END) AS first_future,
      MIN(CASE WHEN ev.version=rr.evidence_version AND ev.operation='SUBMITTED' THEN ev.revision END) AS submit_revision,
      MIN(CASE WHEN ev.version=rr.evidence_version AND ev.operation='APPROVED' THEN ev.revision END) AS approve_revision,
      MIN(CASE WHEN ev.version=rr.evidence_version AND ev.operation='REVOKED' THEN ev.revision END) AS revoke_revision,
      MIN(CASE WHEN ev.version>rr.evidence_version AND ev.operation='VERSION_CREATED' THEN ev.revision END) AS new_version_revision
    FROM receipt_disposition_report_ref rr LEFT JOIN evidence_event ev ON ev.org_id=rr.org_id AND ev.project_id=rr.project_id AND ev.record_id=rr.record_id
    CROSS JOIN (SELECT 0 AS step,CAST(${d.createdMs} AS BIGINT) AS at_ms UNION ALL SELECT 1,CAST(${qevent.ms} AS BIGINT)
      UNION ALL SELECT 2,CAST(${final.ms} AS BIGINT) UNION ALL SELECT 3,CAST(${x.posted.ms} AS BIGINT)) t
    WHERE rr.org_id=${w.orgId} AND rr.project_id=${w.projectId} AND rr.disposition_id=${d.id}
    GROUP BY rr.slot,t.step ORDER BY rr.slot,t.step`);
  if(timeline.length!==bound.size*4)d2fail(503);
  const lastCut=new Map<PolicySlot,bigint>();
  const checkCut=(slot:PolicySlot,step:number,use:SealUse,day:string,revision:bigint|null)=>{
    const ref=bound.get(slot),rows=timeline.filter(r=>r.timeline_slot===slot&&n(r,'step')===BigInt(step));
    if(!ref||rows.length!==1)d2fail(503);
    const rr=ref.row,valid=typeof rr.issued_on==='string'&&rr.issued_on<=day&&typeof rr.valid_from==='string'&&rr.valid_from<=day&&typeof rr.end_exclusive==='string'&&rr.end_exclusive>day;
    const cut=firstPossibleCut(rows[0]!,lastCut.get(slot)??0n,use,valid,revision);
    if(cut===null)historyComplete=false;else lastCut.set(slot,cut);
  };
  for(const slot of bound.keys())checkCut(slot,0,'SUBMITTED','',null);
  const sealed=await tx.query(sql`SELECT ec.event_version,ec.slot,ec.actor_id,ec.operation,ec.outcome,ec.checked_day,ec.record_id,ec.evidence_version,ec.evidence_revision,ec.attachment_id,ec.uploader_id,
    ee.revision AS bound_revision,ee.occurred_ms AS evidence_approved_ms
    FROM receipt_disposition_evidence_check ec
    LEFT JOIN evidence_event ee ON ee.org_id=ec.org_id AND ee.project_id=ec.project_id AND ee.record_id=ec.record_id AND ee.version=ec.evidence_version AND ee.revision=ec.evidence_revision AND ee.operation='APPROVED' AND ee.after_state='APPROVED'
    WHERE ec.org_id=${w.orgId} AND ec.project_id=${w.projectId} AND ec.disposition_id=${d.id} ORDER BY ec.event_version,ec.slot`);
  if(sealed.length!==slots.length*2)d2fail(503);
  const pair:unknown[]=[];
  for(const e of [qevent,final]){
    const dayAtReview=d2moment(()=>Number(e.ms)).day,group=sealed.filter(r=>n(r,'event_version')===e.version);
    if(group.length!==slots.length)d2fail(503);
    const normalized:unknown[]=[],missingSlots:PolicySlot[]=[];
    for(const slot of slots){
      const matches=group.filter(r=>r.slot===slot),r=matches[0],ref=bound.get(slot);
      if(matches.length!==1||!r||r.actor_id!==e.actorId||r.operation!==e.operation||r.checked_day!==dayAtReview)d2fail(503);
      if(r.outcome==='CURRENT_APPROVED_VERIFIED'){
        if(!ref||r.record_id!==ref.recordId||r.evidence_version===null||n(r,'evidence_version')!==ref.version||r.evidence_revision===null||
            r.attachment_id!==ref.descriptor.id||r.uploader_id!==ref.descriptor.uploaderId||r.bound_revision===null||n(r,'bound_revision')!==n(r,'evidence_revision')||
            r.evidence_approved_ms===null||n(ref.row,'version_created_ms')>n(r,'evidence_approved_ms')||n(r,'evidence_approved_ms')>e.ms||
            typeof ref.row.issued_on!=='string'||ref.row.issued_on>dayAtReview||typeof ref.row.valid_from!=='string'||ref.row.valid_from>dayAtReview||
            typeof ref.row.end_exclusive!=='string'||ref.row.end_exclusive<=dayAtReview)d2fail(503);
      }else if(r.outcome==='BATCH_REPORT_MISSING_OR_NOT_CURRENT_APPROVED'){
        if(x.bucket!=='QUARANTINE'||historic.allowOwnedQuarantine!==true||!slot.startsWith('BATCH_')||
            [r.record_id,r.evidence_version,r.evidence_revision,r.attachment_id,r.uploader_id,r.bound_revision,r.evidence_approved_ms].some(v=>v!==null))d2fail(503);
        missingSlots.push(slot);
      }else d2fail(503);
      if(ref){
        const use=r.outcome==='CURRENT_APPROVED_VERIFIED'?'VERIFIED':'MISSING',revision=r.evidence_revision===null?null:n(r,'evidence_revision');
        checkCut(slot,e===qevent?1:2,use,dayAtReview,revision);
        if(e===final)checkCut(slot,3,use,x.posted.day,revision);
      }
      normalized.push([slot,r.outcome,r.record_id,r.evidence_version===null?null:n(r,'evidence_version'),r.evidence_revision===null?null:n(r,'evidence_revision'),r.attachment_id,r.uploader_id]);
    }
    const holdBatch=missingSlots.length>0,holdDays=s.expiry===null||civilDays(s.expiry,dayAtReview)<historic.minimumRemainingDays!;
    if(e.holdBatch!==holdBatch||e.holdDays!==holdDays||e===final&&(s.expiry===null||civilDays(s.expiry,x.posted.day)<historic.minimumRemainingDays!)!==holdDays||x.bucket==='QUALIFIED'&&(holdBatch||holdDays)||
        x.bucket==='QUARANTINE'&&(historic.allowOwnedQuarantine!==true||!holdBatch&&!holdDays))d2fail(503);
    pair.push([normalized,holdBatch,holdDays]);
  }
  if(d2json(pair[0])!==d2json(pair[1]))d2fail(503);
  const proofRows=await tx.query(sql`SELECT t.event_version,t.actor_id,t.operation,t.proof_kind,t.proof_ref,t.attachment_id AS title_attachment,t.uploader_id AS title_uploader,t.cost_basis,t.confirmed,
    a.id,a.org_id,a.project_id,a.uploader_id,a.object_key,a.sha256,a.byte_length,a.mime,a.created_ms,a.status
    FROM receipt_disposition_title_proof t LEFT JOIN attachment a ON a.org_id=t.org_id AND a.project_id=t.project_id AND a.id=t.attachment_id AND a.uploader_id=t.uploader_id
    WHERE t.org_id=${w.orgId} AND t.project_id=${w.projectId} AND t.disposition_id=${d.id}`);
  const pr=proofRows[0];
  if(proofRows.length!==1||!pr||n(pr,'event_version')!==fevent.version||pr.actor_id!==fevent.actorId||pr.operation!=='FINANCE_REVIEWED'||
      !TITLE_PROOF_KINDS.some(k=>k===pr.proof_kind)||typeof pr.proof_ref!=='string'||!pr.proof_ref||pr.cost_basis!==historic.costBasis||n(pr,'confirmed')!==1n||
      pr.org_id!==w.orgId||pr.project_id!==w.projectId||typeof pr.id!=='string'||pr.id!==pr.title_attachment||pr.uploader_id!==pr.title_uploader||n(pr,'created_ms')>fevent.ms)d2fail(503);
  const historicalTitle=fromRow(pr);
  history=d2json([d.id,d.policyVersion,d.events,s.receiptId,s.contentVersion,s.splitId,s.approvalMs,src,historic,historicalRefs,timeline,pair,historicalTitle,pr.proof_kind,pr.proof_ref]);
  }catch{
    // No request input or authorization is evaluated inside this block: a malformed
    // stored UUID/descriptor, missing association or unreadable history is one
    // verification failure, never a client 400/404 or normal stock shortfall.
    d2fail(503);
  }
  const waiting=(reason:'QUARANTINE'|'EXPIRED'|'REVIEW_REQUIRED')=>({eligible:false as const,reason,history,historyComplete,files:[] as Attachment[],proofRefs:[] as DispatchProofRef[],check:null});
  if(x.bucket==='QUARANTINE')return waiting('QUARANTINE');
  if(x.expiryExclusive<=now.day)return waiting('EXPIRED');
  if(!historyComplete||!scopeCurrent||!noLaterThan(x.posted.ms,now)||s.identity!=='IDENTIFIED'||s.manufacturerId===null||s.batchNo===null||s.productionDate===null||s.expiry===null)return waiting('REVIEW_REQUIRED');
  // Only the same actual currently approved policy and same latest required
  // evidence identities/versions are eligible. Never peek into a newer draft.
  let p:CurrentPolicy;
  try{p=await current(tx,s,x.policyVersion,now);}
  catch(e){if(e instanceof D2Error&&[404,409,422].includes(e.statusCode))return waiting('REVIEW_REQUIRED');throw e;}
  const policySignature=(v:CurrentPolicy)=>d2json([v.orgId,v.projectId,v.skuId,v.version,v.requestId,v.decisionId,v.approvedMs,v.state,v.requiredSupplierSubjectTypes,v.requiredManufacturerSubjectTypes,v.requiredBatchTypes,v.minimumRemainingDays,v.validUntilExclusive,v.allowOwnedQuarantine,v.costBasis]);
  if(policySignature(p)!==policySignature(historic))d2fail(503);
  try{
    const q=await quality(tx,d,s,p,now);await previousQuality(tx,d,q);await previousQuality(tx,d,q,'APPROVED');
    const proof=await title(tx,d,p,null,now);
    const proofRefs:DispatchProofRef[]=q.checks.map(c=>{if(!c.attachment||!c.recordId||!c.version||!c.revision)d2fail(503);return {slot:c.slot,recordId:c.recordId,version:c.version,revision:c.revision,attachment:c.attachment};});
    proofRefs.push({slot:'TITLE',recordId:null,version:null,revision:null,attachment:proof.attachment});
    return {eligible:true as const,reason:null,history,historyComplete,proofRefs,files:[...q.checks.flatMap(c=>c.attachment?[c.attachment]:[]),proof.attachment],check:d2json([p,q,proof])};
  }catch(e){if(e instanceof D2Error&&[404,409,422].includes(e.statusCode))return waiting('REVIEW_REQUIRED');throw e;}
}

function receipt(did:string,e:DispositionOperation,version:bigint,replayed:boolean):Receipt{return {id:did,event:e,status:state(e),version:version.toString(),replayed};}
async function replay(tx:Transaction,s:AuthenticatedSubject,c:Command,hash:string):Promise<Ready|null>{
  const w=c.w,r=(await tx.query(sql`SELECT c.disposition_id,c.event_version,c.request_hash FROM receipt_disposition_command c JOIN receipt_disposition_event e
    ON e.org_id=c.org_id AND e.project_id=c.project_id AND e.disposition_id=c.disposition_id AND e.event_version=c.event_version AND e.actor_id=c.actor_id AND e.operation=c.operation
    WHERE c.org_id=${w.orgId} AND c.project_id=${w.projectId} AND c.actor_id=${s.userId} AND c.operation=${c.op} AND c.idem_key=${c.key}`))[0];
  if(!r)return null;
  const d=await disposition(tx,w,id(r.disposition_id));
  await grant(tx,s,w,action(c.op),c.op==='SUBMITTED'?undefined:d.makerId);
  if(c.op==='SUBMITTED'&&d.makerId!==s.userId)d2fail(404);
  if(r.request_hash!==hash)d2fail(409);
  if(c.id!==null&&c.id!==d.id)throw new Error('Invalid historical disposition receipt');
  return {kind:'REPLAY',receipt:receipt(d.id,c.op,n(r,'event_version'),true)};
}
async function writeEvent(tx:Transaction,c:Command,actorId:string,did:string,ver:bigint,ms:bigint,requestId:string,hash:string,q:Quality|null):Promise<Receipt>{
  const w=c.w;await tx.execute(sql`INSERT INTO receipt_disposition_event(org_id,project_id,disposition_id,event_version,actor_id,operation,reason,physical_check,hold_batch,hold_days,occurred_ms,request_id)
    VALUES(${w.orgId},${w.projectId},${did},${ver},${actorId},${c.op},${c.reason},${c.op==='QUALITY_REVIEWED'?PHYSICAL_CHECK:null},${q===null?null:q.holdBatch?1:0},${q===null?null:q.holdDays?1:0},${ms},${requestId})`);
  await tx.execute(sql`INSERT INTO receipt_disposition_command(org_id,project_id,disposition_id,event_version,actor_id,operation,idem_key,request_hash)
    VALUES(${w.orgId},${w.projectId},${did},${ver},${actorId},${c.op},${c.key},${hash})`);
  return receipt(did,c.op,ver,false);
}
async function current(tx:Transaction,s:Source,expected:bigint,now:TrustedD2Moment){
  const p=await readCurrentPolicy(tx,{orgId:s.orgId,projectId:s.projectId,skuId:s.skuId});if(!policyCurrent(p,now)||p.version!==expected)d2fail(422);await currentSource(tx,s,now.day);return p;
}
async function create(tx:Transaction,a:AuthenticatedSubject,c:Command,requestId:string,now:{ms:bigint;day:string},err?:unknown):Promise<Receipt>{
  const w=c.w,x=c.source!;await grant(tx,a,w,'receipt.record');const src=await source(tx,w,x.receiptId,x.contentVersion,x.splitId);
  const hash=digest(a,c),old=await replay(tx,a,c,hash);if(old)return old.receipt;
  if(!noLaterThan(src.approvalMs,now))d2fail(422);
  if((await totals(tx,src)).remaining<x.qty)d2fail(422);
  if(x.target!=='REJECTED'){
    const p=await current(tx,src,x.policyVersion!,now);
    if(x.target==='READY_OWNED_QUARANTINE'&&p.allowOwnedQuarantine!==true)d2fail(422);
    for(const ref of x.refs){if(!requiredSlots(p).includes(ref.slot))d2fail(422);await referenced(tx,src,ref,now,404);}
  }
  if(err!==undefined)throw err;
  const did=randomUUID();
  await tx.execute(sql`INSERT INTO receipt_disposition(id,org_id,project_id,warehouse_id,receipt_id,receipt_content_version,split_id,sku_id,maker_id,qty_e3,target,policy_version,rejection_reason,created_ms,initial_version,initial_operation)
    VALUES(${did},${w.orgId},${w.projectId},${w.warehouseId},${src.receiptId},${src.contentVersion},${src.splitId},${src.skuId},${a.userId},${x.qty},${x.target},${x.policyVersion},${x.rejectionReason},${now.ms},1,'SUBMITTED')`);
  for(const ref of x.refs)await tx.execute(sql`INSERT INTO receipt_disposition_report_ref(org_id,project_id,disposition_id,slot,record_id,evidence_version)
    VALUES(${w.orgId},${w.projectId},${did},${ref.slot},${ref.recordId},${ref.version})`);
  return writeEvent(tx,c,a.userId,did,1n,now.ms,requestId,hash,null);
}
async function prepare(tx:Transaction,a:AuthenticatedSubject,c:Command,now:{ms:bigint;day:string}):Promise<Plan|Ready>{
  const w=c.w,d=await disposition(tx,w,c.id!);await grant(tx,a,w,action(c.op),d.makerId);
  const hash=digest(a,c),old=await replay(tx,a,c,hash);if(old)return old;
  const last=d.events.at(-1)!;
  if(last.version!==c.expected||last.version>=MAX||state(last.operation)!=='SUBMITTED'||event(d,c.op))d2fail(409);
  if(now.ms<last.ms)d2fail(422);
  const src=await source(tx,w,d.receiptId,d.contentVersion,d.splitId);if(src.skuId!==d.skuId)throw new Error('Invalid immutable disposition source');
  if(!noLaterThan(src.approvalMs,now))d2fail(422);
  let p:CurrentPolicy|null=null,q:Quality|null=null,t:Proof|null=null;
  const eQ=event(d,'QUALITY_REVIEWED'),eF=event(d,'FINANCE_REVIEWED');
  if(c.op!=='REJECTED'){
    if((await totals(tx,src)).remaining<d.qty)d2fail(422);
    if(c.op==='APPROVED'&&!await eligible(tx,w,d.makerId,'WAREHOUSE','receipt.record'))d2fail(422);
    if(d.target==='REJECTED'){if(c.op!=='APPROVED')d2fail(422);}
    else{
      p=await current(tx,src,d.policyVersion!,now);
      if(c.op==='QUALITY_REVIEWED'){if(eF?.actorId===a.userId)d2fail(404);q=await quality(tx,d,src,p,now);}
      else if(c.op==='FINANCE_REVIEWED'){if(eQ?.actorId===a.userId)d2fail(404);t=await title(tx,d,p,c.proof,now);}
      else if(c.op==='APPROVED'){
        if(!eQ||!eF)d2fail(422);
        if(new Set([d.makerId,eQ.actorId,eF.actorId,a.userId]).size!==4)d2fail(404);
        if(!await eligible(tx,w,eQ.actorId,'ADMIN','receipt.disposition.quality.review')||!await eligible(tx,w,eF.actorId,'FINANCE','receipt.disposition.finance.review'))d2fail(422);
        q=await quality(tx,d,src,p,now);await previousQuality(tx,d,q);t=await title(tx,d,p,null,now);
      }
    }
  }
  return {kind:'PLAN',d,s:src,actorId:a.userId,now,next:last.version+1n,policy:p,quality:q,proof:t,hash};
}
function comparable(p:Plan){return d2json({...p,now:{day:p.now.day}});}
async function commit(tx:Transaction,c:Command,p:Plan,requestId:string):Promise<Receipt>{
  const w=c.w,d=p.d;
  if(p.quality)for(const ch of p.quality.checks){
    await tx.execute(sql`INSERT INTO receipt_disposition_evidence_check(org_id,project_id,disposition_id,event_version,slot,actor_id,operation,outcome,checked_day,record_id,evidence_version,evidence_revision,attachment_id,uploader_id)
      VALUES(${w.orgId},${w.projectId},${d.id},${p.next},${ch.slot},${p.actorId},${c.op},${ch.outcome},${p.now.day},${ch.recordId},${ch.version},${ch.revision},${ch.attachment?.id??null},${ch.attachment?.uploaderId??null})`);
  }
  if(c.op==='FINANCE_REVIEWED'){
    const t=p.proof!;
    await tx.execute(sql`INSERT INTO receipt_disposition_title_proof(org_id,project_id,disposition_id,event_version,actor_id,operation,proof_kind,proof_ref,attachment_id,uploader_id,cost_basis,confirmed)
      VALUES(${w.orgId},${w.projectId},${d.id},${p.next},${p.actorId},'FINANCE_REVIEWED',${t.kind},${t.ref},${t.attachment.id},${t.attachment.uploaderId},${t.basis},1)`);
  }
  return writeEvent(tx,c,p.actorId,d.id,p.next,p.now.ms,requestId,p.hash,p.quality);
}
const notCurrent={currentReadinessNotEvaluated:true,notInventory:true,notPosted:true,notFoodSafetyCertification:true};
async function dto(tx:Transaction,a:AuthenticatedSubject,g:AccessGrant,d:Disposition){
  const s=await source(tx,d,d.receiptId,d.contentVersion,d.splitId),last=d.events.at(-1)!,q=event(d,'QUALITY_REVIEWED'),f=event(d,'FINANCE_REVIEWED'),final=event(d,'APPROVED')??event(d,'REJECTED');
  const r=(await tx.query(sql`SELECT attachment_id,cost_basis FROM receipt_disposition_title_proof WHERE org_id=${d.orgId} AND project_id=${d.projectId} AND disposition_id=${d.id}`))[0];
  let titleAttachmentId:string|undefined;
  if(r&&g.roles.includes('OWNER')&&await authorize(tx,a,{action:'evidence.attachment.read',orgId:d.orgId,projectIds:[d.projectId]}))titleAttachmentId=id(r.attachment_id);
  const checks=q?(await tx.query(sql`SELECT slot,outcome FROM receipt_disposition_evidence_check WHERE org_id=${d.orgId} AND project_id=${d.projectId} AND disposition_id=${d.id} AND event_version=${q.version} ORDER BY slot`)).map(ch=>projectAuthorizedRecord(tx,g,{profile:'RECEIPT_DISPOSITION',orgId:d.orgId,projectId:d.projectId,warehouseId:d.warehouseId,slot:ch.slot,outcome:ch.outcome})):[];
  return {...projectAuthorizedRecord(tx,g,{profile:'RECEIPT_DISPOSITION',orgId:d.orgId,projectId:d.projectId,warehouseId:d.warehouseId,id:d.id,receiptId:d.receiptId,contentVersion:d.contentVersion,splitId:d.splitId,skuId:d.skuId,lotId:s.lotId,baseUnitId:s.baseUnitId,baseUnitVersion:s.baseUnitVersion,supplierId:s.supplierId,target:d.target,qtyE3:d.qty,policyVersion:d.policyVersion,makerId:d.makerId,status:state(last.operation),version:last.version,lastEvent:last.operation,
    qualityReviewerId:q?.actorId??null,financeReviewerId:f?.actorId??null,ownerReviewerId:final?.actorId??null,rejectionReason:d.rejectionReason,reason:last.reason,createdAt:new Date(Number(d.createdMs)).toISOString(),decidedAt:final?new Date(Number(final.ms)).toISOString():null,physicalCheck:q?.physicalCheck??null,
    holdBatchReport:q?.holdBatch??null,holdRemainingDays:q?.holdDays??null,titleAndCostConfirmed:!!r,costBasis:r?.cost_basis??null,...(titleAttachmentId?{titleAttachmentId}:{}),...notCurrent}),evidenceChecks:checks};
}
export class ReceiptDispositions{
  readonly #sessions:AuthSessions;readonly #store:EvidenceFixtureStore;readonly #clock:()=>number;
  constructor(sessions:AuthSessions,store:EvidenceFixtureStore,clock:()=>number=Date.now){
    if(!sessions.matchesEvidenceFixture(store)||typeof clock!=='function')throw new Error('Disposition must use its own isolated database and evidence store');
    this.#sessions=sessions;this.#store=store;this.#clock=clock;
  }
  async mutate(a:D2Session,op:DispositionOperation,pid:string,wid:string,did:unknown,body:unknown,key:unknown,requestId:string){
    id(pid);id(wid);id(requestId);
    const write=<T>(work:(tx:Transaction,s:AuthenticatedSubject,c:Command)=>Promise<T>)=>this.#sessions.withWriteSession(a.channel,a.token,a.csrfToken,(tx,s)=>work(tx,s,normalize(op,{orgId:s.orgId,projectId:pid,warehouseId:wid},did,body,key)));
    if(op==='SUBMITTED'){
      const work=(err?:unknown)=>write((tx,s,c)=>create(tx,s,c,requestId,d2moment(this.#clock),err));
      try{return await work();}catch(e){if(!isUniqueViolation(e))throw e;return work(e);}
    }
    const first=await write((tx,s,c)=>prepare(tx,s,c,d2moment(this.#clock)));if(first.kind==='REPLAY')return first.receipt;
    const objects=[...(first.quality?.checks.flatMap(x=>x.attachment?[x.attachment]:[])??[]),...(first.proof?[first.proof.attachment]:[])];
    for(const o of new Map(objects.map(v=>[v.id,v])).values())await this.#store.readVerified(o);
    const work=(err?:unknown)=>write(async(tx,s,c)=>{
      const fresh=await prepare(tx,s,c,d2moment(this.#clock));if(fresh.kind==='REPLAY')return fresh.receipt;
      if(fresh.now.ms<first.now.ms||comparable(first)!==comparable(fresh))d2fail(409);
      if(err!==undefined)throw err;return commit(tx,c,fresh,requestId);
    });
    try{return await work();}catch(e){if(!isUniqueViolation(e))throw e;return work(e);}
  }
  async list(a:D2Session,pid:string,wid:string,limit:number,after:string,did?:string){
    id(pid);id(wid);d2page(limit);if(after)id(after);if(did!==undefined)id(did);
    return this.#sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
      const w={orgId:s.orgId,projectId:pid,warehouseId:wid},g=await grant(tx,s,w,'receipt.disposition.read');if(did!==undefined)return dto(tx,s,g,await disposition(tx,w,did));
      const total=n((await tx.query(sql`SELECT COUNT(*) AS n FROM receipt_disposition WHERE org_id=${w.orgId} AND project_id=${pid} AND warehouse_id=${wid}`))[0]??{},'n');
      const rows=await tx.query(sql`SELECT id FROM receipt_disposition WHERE org_id=${w.orgId} AND project_id=${pid} AND warehouse_id=${wid} AND id>${after} ORDER BY id LIMIT ${limit}`);
      const items=[];for(const r of rows)items.push(await dto(tx,s,g,await disposition(tx,w,id(r.id))));return {items,total:total.toString()};
    });
  }
  /** Discover current ADMIN quality work without granting warehouse-master
   * access. Scope/status filters define the count and cursor, never a caller-
   * supplied role or warehouse selection. No food-safety assertion is made. */
  async myQualityTasks(a:D2Session,limit=50,after=''){
    d2page(limit);if(after)id(after);
    return this.#sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
      await requireD2Schema(tx);
      const subject=await tx.query(sql`SELECT r.user_id FROM user_role r
        JOIN role_permission rd ON rd.role_code=r.role_code AND rd.permission_code='receipt.disposition.read'
        JOIN role_permission rv ON rv.role_code=r.role_code AND rv.permission_code='receipt.disposition.quality.review'
        WHERE r.org_id=${s.orgId} AND r.user_id=${s.userId} AND r.role_code='ADMIN'`);
      if(subject.length!==1)throw new AuthorizationDenied();
      const pending=sql`SELECT d.id,d.project_id,d.warehouse_id FROM receipt_disposition d
        JOIN project_profile pp ON pp.org_id=d.org_id AND pp.project_id=d.project_id AND pp.kind IN ('BUSINESS','COMMON_POOL')
        JOIN project p ON p.org_id=d.org_id AND p.id=d.project_id
        JOIN warehouse w ON w.org_id=d.org_id AND w.id=d.warehouse_id
        JOIN project_member pm ON pm.org_id=d.org_id AND pm.project_id=d.project_id AND pm.user_id=${s.userId} AND pm.role_code='ADMIN'
        JOIN warehouse_member wm ON wm.org_id=d.org_id AND wm.warehouse_id=d.warehouse_id AND wm.user_id=pm.user_id AND wm.role_code=pm.role_code
        JOIN app_user maker ON maker.org_id=d.org_id AND maker.id=d.maker_id
        WHERE d.org_id=${s.orgId} AND d.maker_id<>${s.userId}
          AND d.target IN ('READY_OWNED_QUALIFIED','READY_OWNED_QUARANTINE')
          AND EXISTS(SELECT 1 FROM receipt_disposition_event e WHERE e.org_id=d.org_id AND e.project_id=d.project_id AND e.disposition_id=d.id AND e.event_version=1 AND e.operation='SUBMITTED')
          AND NOT EXISTS(SELECT 1 FROM receipt_disposition_event e WHERE e.org_id=d.org_id AND e.project_id=d.project_id AND e.disposition_id=d.id
            AND (e.operation IN ('QUALITY_REVIEWED','APPROVED','REJECTED') OR (e.operation='FINANCE_REVIEWED' AND e.actor_id=${s.userId})))`;
      const [count]=await tx.query({sqlite:'SELECT COUNT(*) AS n FROM ('+pending.sqlite+') tasks',postgres:'SELECT COUNT(*) AS n FROM ('+pending.postgres+') tasks',values:pending.values});
      if(!count)d2fail(503);
      const len=pending.values.length;
      const rows=await tx.query({sqlite:'SELECT * FROM ('+pending.sqlite+') tasks WHERE id>? ORDER BY id LIMIT ?',postgres:'SELECT * FROM ('+pending.postgres+') tasks WHERE id>$'+(len+1)+' ORDER BY id LIMIT $'+(len+2),values:[...pending.values,after,limit]});
      const items=[];
      for(const r of rows){
        try{
          const w={orgId:s.orgId,projectId:id(r.project_id),warehouseId:id(r.warehouse_id)},d=await disposition(tx,w,id(r.id));
          const read=await grant(tx,s,w,'receipt.disposition.read'),review=await grant(tx,s,w,'receipt.disposition.quality.review',d.makerId);
          const last=d.events.at(-1)!,first=d.events[0];
          if(!read.roles.includes('ADMIN')||!review.roles.includes('ADMIN')||d.target==='REJECTED'||
            state(last.operation)!=='SUBMITTED'||event(d,'QUALITY_REVIEWED')||first?.actorId!==d.makerId||
            first.ms!==d.createdMs||first.version!==1n||d.createdMs<0n||d.createdMs>253402300799999n||
            d.events.length>2||d.events.length===2&&(last.operation!=='FINANCE_REVIEWED'||last.actorId===s.userId||
              last.actorId===d.makerId||last.version!==2n||last.ms<first.ms))d2fail(503);
          const origin=await source(tx,w,d.receiptId,d.contentVersion,d.splitId);
          if(origin.skuId!==d.skuId||origin.approvalMs>d.createdMs)d2fail(503);
          items.push({dispositionId:d.id,projectId:w.projectId,warehouseId:w.warehouseId,version:last.version.toString(),
            target:d.target,createdAt:new Date(Number(d.createdMs)).toISOString(),taskKind:'RECEIPT_QUALITY_REVIEW',status:'PENDING_REVIEW',currentReadinessNotEvaluated:true});
        }catch{d2fail(503);}
      }
      return {items,total:n(count,'n').toString()};
    });
  }
  async evidenceOptions(a:D2Session,pid:string,wid:string,rid:string,splitId:string,contentVersion:unknown){
    id(pid);id(wid);id(rid);id(splitId);const cv=d2int(contentVersion,false,2147483647n);
    const now=d2moment(this.#clock);
    return this.#sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
      const w={orgId:s.orgId,projectId:pid,warehouseId:wid},read=await grant(tx,s,w,'receipt.disposition.read'),record=await grant(tx,s,w,'receipt.record');
      if(!read.roles.some(role=>record.roles.includes(role)))d2fail(404);
      const src=await source(tx,w,rid,cv,splitId);const remaining=await totals(tx,src);
      if(!noLaterThan(src.approvalMs,now)||remaining.remaining<=0n)d2fail(422);
      const policy=await readCurrentPolicy(tx,{orgId:w.orgId,projectId:pid,skuId:src.skuId});if(!policyCurrent(policy,now))d2fail(422);
      await currentSource(tx,src,now.day);
      if(src.manufacturerId===null||src.batchNo===null||src.productionDate===null)d2fail(422);
      const slots=requiredSlots(policy),candidates=await currentReceiptEvidenceOptions(tx,src,src.skuId,src.manufacturerId,
        {batchNo:src.batchNo,productionDate:src.productionDate},now.day,now.ms,false);
      return {policyVersion:policy.version.toString(),requiredSlots:slots,items:candidates.filter(x=>slots.includes(x.slot)),currentReadinessNotEvaluated:true};
    });
  }
  async source(a:D2Session,pid:string,wid:string,rid:string){
    id(pid);id(wid);id(rid);
    return this.#sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
      const w={orgId:s.orgId,projectId:pid,warehouseId:wid},g=await grant(tx,s,w,'receipt.disposition.read');
      const rows=await tx.query(sql`SELECT f.content_version,f.line_id FROM receipt_arrival a JOIN receipt_arrival_fact f ON f.org_id=a.org_id AND f.project_id=a.project_id AND f.header_id=a.id
        WHERE a.org_id=${w.orgId} AND a.project_id=${pid} AND a.warehouse_id=${wid} AND a.id=${rid} ORDER BY f.line_id LIMIT 201`);
      if(!rows.length)d2fail(404);if(rows.length>200)throw new Error('Invalid source split count');
      const splits=[];for(const r of rows){
        const x=await source(tx,w,rid,n(r,'content_version'),id(r.line_id)),t=await totals(tx,x);
        splits.push(projectAuthorizedRecord(tx,g,{profile:'RECEIPT_DISPOSITION',...w,receiptId:rid,contentVersion:x.contentVersion,splitId:x.splitId,skuId:x.skuId,lotId:x.lotId,baseUnitId:x.baseUnitId,baseUnitVersion:x.baseUnitVersion,supplierId:x.supplierId,temporaryCustodyBaseQtyE3:x.custody,approvedRejectedBaseQtyE3:t.rejected,approvedQuarantineBaseQtyE3:t.quarantine,approvedQualifiedBaseQtyE3:t.qualified,remainingTemporaryBaseQtyE3:t.remaining,...notCurrent}));
      }return {receiptId:rid,splits,...notCurrent};
    });
  }
}

// C-B5A-01: verify the current supply channel using the sealed original arrival facts.
// This reads eligibility only. It does not reclassify or alter a posted receipt.
export async function recheckSupplyChannel(tx:Transaction,w:Scope,l:PostedInventoryQualitySource,now:TrustedD2Moment){
  const src=await source(tx,w,l.receiptId,l.contentVersion,l.splitId);
  try{await currentSource(tx,src,now.day);return true;}
  catch(e){if(e instanceof D2Error&&e.statusCode===422)return false;throw e;}
}
