import type {StockBook} from './dispatch-history.js';
import {heldLedger,sameTransactionStockBook} from './reservation-ledger.js';
import {hasHoldSchema} from './reservation-policy.js';
import {unreserved} from './reservation-planning.js';
import {planFefoCandidate,FEFO_MAX_LAYERS,type FefoCandidateScope,type FefoCandidateLayer} from '@xph/domain';
import {authorize,projectAuthorizedRecord,type AccessGrant,type AuthenticatedSubject} from '../authorization.js';
import type {Transaction} from '../connection.js';
import {AuthSessions} from '../session.js';
import {sql} from '../sql.js';
import {d2fail,d2id,d2date,d2n,d2int,d2enum,d2moment,d2json,type D2Session,type Row,type TrustedD2Moment} from './compliance-rule.js';
import {revalidatePostedInventoryQuality,type PostedInventoryQualitySource,type DispatchProofRef} from './receipt-disposition.js';
import type {Attachment} from './evidence-attachment.js';
import type {EvidenceFixtureStore} from './evidence-storage.js';

const MIGRATION='20261230001500_core_customer_grade',MAX=9223372036854775807n;
type Scope={readonly orgId:string;readonly projectId:string;readonly warehouseId:string};
type Request={readonly kind:'DETAIL'|'FEFO';readonly id:string;readonly requested:bigint|null}|{readonly kind:'PICKS';readonly id:string;readonly requested:null;readonly ids:readonly string[]};
type WarehouseScope=Scope&{readonly projectKind:'BUSINESS'|'COMMON_POOL';readonly active:boolean;readonly scopeFingerprint:string};
type SkuScope=FefoCandidateScope&{readonly active:boolean;readonly scopeFingerprint:string};
type Reason='QUARANTINE'|'EXPIRED'|'REVIEW_REQUIRED';
type Layer=PostedInventoryQualitySource&{readonly inMoveId:string;readonly costCents:bigint;readonly id:string;readonly postedAt:string};
type Checked={readonly proofRefs:readonly DispatchProofRef[];readonly dispatched:bigint;readonly onHand:bigint;readonly reserved:bigint;readonly available:bigint;readonly historyComplete:boolean;readonly layer:Layer;readonly eligible:boolean;readonly reason:Reason|null;readonly fingerprint:string;readonly files:readonly Attachment[]};
type Plan={readonly ledgerGeneration:bigint|null;readonly ledgerTime:bigint;readonly heldOnLines:readonly (readonly [string,bigint])[];readonly request:Request;readonly scope:SkuScope;readonly layers:readonly Checked[];readonly complete:boolean;readonly sampledIds:readonly string[];readonly files:readonly Attachment[];readonly moment:TrustedD2Moment};
const labels={snapshotOnly:true,notReservation:true,notDispatch:true,noNewPosting:true,customerShelfLifeNotEvaluated:true,notFoodSafetyCertification:true} as const;
const id=d2id,n=d2n;
function storedId(v:unknown){try{return id(v);}catch{d2fail(503);}}
function storedDay(v:unknown){try{return d2date(v);}catch{d2fail(503);}}
function storedBucket(v:unknown){if(v!=='QUALIFIED'&&v!=='QUARANTINE')d2fail(503);return v;}
function storedText(v:unknown){if(typeof v!=='string'||v.length===0)d2fail(503);return v;}
function storedQty(r:Row,k:string,zero=false){let z:bigint;try{z=n(r,k);}catch{d2fail(503);}if(z<0n||z>MAX||!zero&&z===0n)d2fail(503);return z;}
function active(r:Row,prefix:string,day:string){const end=r[prefix+'_until'];return r[prefix+'_status']==='ACTIVE'&&storedDay(r[prefix+'_from'])<=day&&(end===null||storedDay(end)>day);}
async function grant(tx:Transaction,s:AuthenticatedSubject,w:Scope){
  if((await tx.query(sql`SELECT migration_name FROM _prisma_migrations WHERE migration_name=${MIGRATION} AND finished_at IS NOT NULL AND rolled_back_at IS NULL`)).length!==1)d2fail(404);
  const g=await authorize(tx,s,{action:'inventory.read',orgId:s.orgId,projectIds:[w.projectId],warehouseIds:[w.warehouseId]});if(!g)d2fail(404);return g;
}
async function warehouseScope(tx:Transaction,w:Scope,now:TrustedD2Moment):Promise<WarehouseScope>{
  const rows=await tx.query(sql`SELECT pr.kind,pr.status AS pr_status,pr.valid_from AS pr_from,pr.valid_until_exclusive AS pr_until,pr.version AS pr_version,
    pw.status AS pw_status,pw.valid_from AS pw_from,pw.valid_until_exclusive AS pw_until,pw.version AS pw_version,
    wh.status AS wh_status,wh.valid_from AS wh_from,wh.valid_until_exclusive AS wh_until,wh.version AS wh_version
    FROM project_profile pr JOIN project_warehouse pw ON pw.org_id=pr.org_id AND pw.project_id=pr.project_id
    JOIN warehouse_profile wh ON wh.org_id=pw.org_id AND wh.warehouse_id=pw.warehouse_id
    WHERE pr.org_id=${w.orgId} AND pr.project_id=${w.projectId} AND pw.warehouse_id=${w.warehouseId} AND pr.kind IN ('BUSINESS','COMMON_POOL')`);
  const r=rows[0];if(rows.length!==1||!r)d2fail(404);
  return {...w,projectKind:d2enum(r.kind,['BUSINESS','COMMON_POOL'] as const),active:active(r,'pr',now.day)&&active(r,'pw',now.day)&&active(r,'wh',now.day),scopeFingerprint:d2json(r)};
}
async function skuScope(tx:Transaction,w:WarehouseScope,skuId:string,now:TrustedD2Moment):Promise<SkuScope>{
  const rows=await tx.query(sql`SELECT ps.status AS ps_status,ps.valid_from AS ps_from,ps.valid_until_exclusive AS ps_until,ps.version AS ps_version,
    sk.status AS sku_status,sk.version AS sku_version,sk.base_unit_id,sk.base_version,
    u.id AS unit_id,u.status AS unit_status,u.initial_version,u.identity_version,
    uv.version AS unit_version,uv.effective_from,uv.numerator,uv.denominator,
    (SELECT MAX(z.version) FROM sku_unit_version z WHERE z.org_id=sk.org_id AND z.sku_id=sk.id AND z.unit_id=sk.base_unit_id AND z.effective_from<=${now.day}) AS effective_version
    FROM project_sku ps JOIN sku sk ON sk.org_id=ps.org_id AND sk.id=ps.sku_id
    LEFT JOIN sku_unit u ON u.org_id=sk.org_id AND u.sku_id=sk.id AND u.id=sk.base_unit_id
    LEFT JOIN sku_unit_version uv ON uv.org_id=u.org_id AND uv.sku_id=u.sku_id AND uv.unit_id=u.id AND uv.version=sk.base_version
    WHERE ps.org_id=${w.orgId} AND ps.project_id=${w.projectId} AND ps.sku_id=${skuId}`);
  const r=rows[0];if(rows.length!==1||!r)d2fail(404);
  const baseUnitId=storedId(r.base_unit_id);
  if(r.unit_id!==baseUnitId||storedQty(r,'base_version')!==1n||storedQty(r,'initial_version')!==1n||
      storedQty(r,'unit_version')!==1n||storedQty(r,'numerator')!==1n||storedQty(r,'denominator')!==1n)d2fail(503);
  const baseCurrent=r.effective_version!==null&&storedQty(r,'effective_version')===1n&&storedDay(r.effective_from)<=now.day&&r.unit_status==='ACTIVE';
  return {orgId:w.orgId,projectId:w.projectId,warehouseId:w.warehouseId,projectKind:w.projectKind,skuId,baseUnitId,baseUnitVersion:1n,
    active:w.active&&active(r,'ps',now.day)&&r.sku_status==='ACTIVE'&&baseCurrent,scopeFingerprint:d2json([w.scopeFingerprint,r])};
}
async function scopeLayers(tx:Transaction,w:Scope,sku:string){
  // Start from actual immutable layers, not an INNER JOIN that could hide a
  // broken relationship. A sealed receipt missing its layer is also detected.
  if((await tx.query(sql`SELECT g.id FROM goods_receipt g WHERE g.org_id=${w.orgId} AND g.project_id=${w.projectId} AND g.warehouse_id=${w.warehouseId} AND g.sku_id=${sku}
    AND NOT EXISTS(SELECT 1 FROM cost_layer c WHERE c.org_id=g.org_id AND c.project_id=g.project_id AND c.id=g.layer_id AND c.receipt_id=g.id AND c.posting_id=g.posting_id AND c.warehouse_id=g.warehouse_id AND c.sku_id=g.sku_id) LIMIT 1`)).length)d2fail(503);
  return (await tx.query(sql`SELECT id FROM cost_layer WHERE org_id=${w.orgId} AND project_id=${w.projectId} AND warehouse_id=${w.warehouseId} AND sku_id=${sku} ORDER BY id LIMIT ${FEFO_MAX_LAYERS+1}`)).map(r=>storedId(r.id));
}
async function findDetail(tx:Transaction,w:Scope,lid:string){
  const r=(await tx.query(sql`SELECT sku_id FROM cost_layer WHERE org_id=${w.orgId} AND project_id=${w.projectId} AND warehouse_id=${w.warehouseId} AND id=${lid}`))[0];
  if(!r){if((await tx.query(sql`SELECT id FROM goods_receipt WHERE org_id=${w.orgId} AND project_id=${w.projectId} AND warehouse_id=${w.warehouseId} AND layer_id=${lid} LIMIT 1`)).length)d2fail(503);d2fail(404);}
  return storedId(r.sku_id);
}
async function loadLayer(tx:Transaction,w:SkuScope,lid:string):Promise<Layer>{
  const rows=await tx.query(sql`SELECT c.id,c.receipt_id,c.posting_id,c.stock_project_id,c.disposition_id,c.po_id,c.po_content_version,c.po_line_id,c.lot_id,c.sku_id,c.base_unit_id,c.base_unit_version,c.capture_day,c.post_day,c.qty_e3,c.cost_cents,c.bucket,
    g.id AS gr_id,g.layer_id AS gr_layer_id,g.warehouse_id AS gr_warehouse,g.posting_id AS gr_posting,g.move_id,g.disposition_id AS gr_disposition,g.approval_version,g.maker_id,g.approver_id,
    g.receipt_id AS d1_id,g.receipt_content_version,g.split_id,g.po_id AS gr_po_id,g.po_content_version AS gr_po_version,g.po_line_id AS gr_po_line,g.sku_id AS gr_sku,g.lot_id AS gr_lot,g.supplier_id,
    g.base_unit_id AS gr_unit,g.base_unit_version AS gr_unit_version,g.policy_version,g.bucket AS gr_bucket,g.capture_day AS gr_capture,g.post_day AS gr_day,g.posted_ms,g.posted_at,g.qty_e3 AS gr_qty,g.source_line_id,g.actor_id,
    m.id AS mv_id,m.receipt_id AS mv_receipt,m.posting_id AS mv_posting,m.warehouse_id AS mv_warehouse,m.stock_project_id AS mv_project,m.layer_id AS mv_layer,m.direction,m.bucket AS mv_bucket,m.qty_e3 AS mv_qty,m.cost_cents AS mv_cost,
    ep.id AS ep_id,ep.event_kind,ep.occurrence,ep.source_line_id AS ep_line,ep.actor_id AS ep_actor,ep.business_day,ep.posted_at AS ep_time,
    l.id AS company_lot,l.manufacturer_id,l.sku_id AS lot_sku,l.batch_no,l.production_date,l.expiry_exclusive
    FROM cost_layer c
    LEFT JOIN goods_receipt g ON g.org_id=c.org_id AND g.project_id=c.project_id AND g.id=c.receipt_id
    LEFT JOIN stock_move m ON m.org_id=c.org_id AND m.project_id=c.project_id AND m.layer_id=c.id
    LEFT JOIN posting_event ep ON ep.org_id=c.org_id AND ep.project_id=c.project_id AND ep.id=c.posting_id
    LEFT JOIN production_lot l ON l.org_id=c.org_id AND l.id=c.lot_id
    WHERE c.org_id=${w.orgId} AND c.project_id=${w.projectId} AND c.warehouse_id=${w.warehouseId} AND c.sku_id=${w.skuId} AND c.id=${lid}`);
  const r=rows[0];if(rows.length!==1||!r)d2fail(503);
  if(r.gr_id!==r.receipt_id||r.gr_id===null||r.gr_layer_id!==r.id||r.gr_warehouse!==w.warehouseId||r.gr_posting!==r.posting_id||r.stock_project_id!==w.projectId||
      r.gr_disposition!==r.disposition_id||r.gr_po_id!==r.po_id||storedQty(r,'gr_po_version')!==storedQty(r,'po_content_version')||r.gr_po_line!==r.po_line_id||
      r.gr_sku!==w.skuId||r.gr_lot!==r.lot_id||r.base_unit_id!==w.baseUnitId||r.gr_unit!==w.baseUnitId||storedQty(r,'base_unit_version')!==1n||storedQty(r,'gr_unit_version')!==1n||
      r.gr_capture!==r.capture_day||r.gr_day!==r.post_day||r.gr_bucket!==r.bucket||
      r.mv_id===null||r.mv_id!==r.move_id||r.mv_receipt!==r.receipt_id||r.mv_posting!==r.posting_id||r.mv_layer!==r.id||r.mv_warehouse!==w.warehouseId||r.mv_project!==w.projectId||r.direction!=='IN'||r.mv_bucket!==r.bucket||
      r.ep_id===null||r.ep_id!==r.posting_id||r.event_kind!=='GOODS_RECEIPT_POSTED'||r.occurrence!==r.gr_id||r.ep_line!==r.source_line_id||r.ep_actor!==r.actor_id||r.business_day!==r.post_day||r.ep_time!==r.posted_at||
      r.company_lot===null||r.company_lot!==r.lot_id||r.lot_sku!==w.skuId)d2fail(503);
  const qty=storedQty(r,'qty_e3');if(storedQty(r,'cost_cents')!==storedQty(r,'mv_cost')||qty!==storedQty(r,'gr_qty')||qty!==storedQty(r,'mv_qty'))d2fail(503);
  const postedMs=storedQty(r,'posted_ms',true);
  if(postedMs>253402185599999n)d2fail(503);
  const posted=d2moment(()=>Number(postedMs)),postedAt=new Date(Number(postedMs)).toISOString(),captureDay=storedDay(r.capture_day),productionDate=storedDay(r.production_date),expiryExclusive=storedDay(r.expiry_exclusive);
  if(posted.day!==r.post_day||postedAt!==r.posted_at||captureDay>posted.day||productionDate>captureDay||productionDate>=expiryExclusive)d2fail(503);
  return {id:lid,inMoveId:storedId(r.mv_id),costCents:storedQty(r,'cost_cents'),dispositionId:storedId(r.disposition_id),approvalVersion:storedQty(r,'approval_version'),makerId:storedId(r.maker_id),approverId:storedId(r.approver_id),
    receiptId:storedId(r.d1_id),contentVersion:storedQty(r,'receipt_content_version'),splitId:storedId(r.split_id),poId:storedId(r.po_id),poVersion:storedQty(r,'po_content_version'),poLineId:storedId(r.po_line_id),
    skuId:w.skuId,lotId:storedId(r.lot_id),manufacturerId:storedId(r.manufacturer_id),batchNo:storedText(r.batch_no),supplierId:storedId(r.supplier_id),baseUnitId:w.baseUnitId,baseUnitVersion:1n,
    policyVersion:storedQty(r,'policy_version'),bucket:storedBucket(r.bucket),qty,captureDay,productionDate,expiryExclusive,posted,postedAt};
}
function uniqueFiles(checked:readonly Checked[]){
  const all=new Map<string,Attachment>();
  for(const row of checked)for(const file of row.files){const old=all.get(file.id);if(old&&d2json(old)!==d2json(file))d2fail(503);all.set(file.id,file);}
  return [...all.values()].sort((a,b)=>a.id===b.id?0:a.id<b.id?-1:1);
}
export async function inspectStock(tx:Transaction,w:Scope,req:Request,now:TrustedD2Moment,verified?:StockBook):Promise<Plan>{
  const warehouse=await warehouseScope(tx,w,now),skuId=req.kind==='DETAIL'?await findDetail(tx,w,req.id):req.id,scope=await skuScope(tx,warehouse,skuId,now);
  const ledger=verified?sameTransactionStockBook(tx,{...w,skuId},verified):await hasHoldSchema(tx)?await heldLedger(tx,{...w,skuId}):null;
  // Immutable terminals are never undone. When the trusted clock predates a
  // recorded quantity event there is no valid present-time availability to show.
  if(req.kind==='DETAIL'&&ledger&&ledger.lastEventMs>now.ms)d2fail(409);
  const seal={ledgerGeneration:ledger?.generation??null,ledgerTime:ledger?.lastEventMs??0n,heldOnLines:[...new Set([...(ledger?.lines.keys()??[]),...(ledger?.sentLines.keys()??[])])].map(k=>[k,(ledger?.lines.get(k)??0n)+(ledger?.sentLines.get(k)??0n)] as const)};
  const ids=req.kind==='DETAIL'?[req.id]:req.kind==='PICKS'?[...req.ids]:await scopeLayers(tx,w,skuId);
  if(ids.length>FEFO_MAX_LAYERS)return {...seal,request:req,scope,layers:[],complete:false,sampledIds:ids,files:[],moment:now};
  const layers:Checked[]=[];
  for(const k of ids){
    const layer=await loadLayer(tx,scope,k),current=await revalidatePostedInventoryQuality(tx,w,layer,now,scope.active);
    const dispatched=ledger?.out.get(k)?.qty??0n,onHand=unreserved(layer.qty,dispatched),reserved=ledger?.layers.get(k)??0n;layers.push({layer,proofRefs:current.proofRefs,dispatched,onHand,reserved,available:unreserved(onHand,reserved),historyComplete:current.historyComplete,eligible:current.eligible,reason:current.reason,fingerprint:d2json([current.history,current.check]),files:current.files});
  }
  const complete=req.kind==='DETAIL'||(seal.ledgerTime<=now.ms&&layers.every(l=>l.historyComplete));
  return {...seal,request:req,scope,layers,complete,sampledIds:ids,files:complete?uniqueFiles(layers):[],moment:now};
}
export function stockPlanFingerprint(p:Plan){return d2json({...p,moment:{day:p.moment.day}});}
function shape(tx:Transaction,g:AccessGrant,p:Plan):Readonly<Record<string,unknown>>{
  const {scope:s,moment:m}=p,common={profile:'INVENTORY',orgId:s.orgId,projectId:s.projectId,warehouseId:s.warehouseId,projectKind:s.projectKind,skuId:s.skuId,baseUnitId:s.baseUnitId,baseUnitVersion:s.baseUnitVersion,
    checkedAtUTC:new Date(Number(m.ms)).toISOString(),businessDay:m.day,...labels};
  if(p.request.kind==='DETAIL'){
    const c=p.layers[0];if(!p.complete||!c||p.layers.length!==1)d2fail(503);const l=c.layer;
    return projectAuthorizedRecord(tx,g,{...common,id:l.id,lotId:l.lotId,historicalBucket:l.bucket,quantityE3:l.qty,...(p.ledgerGeneration===null?{}:{reservedBaseQtyE3:c.reserved,availableBaseQtyE3:c.available,onHandBaseQtyE3:c.onHand,dispatchedBaseQtyE3:c.dispatched}),productionDate:l.productionDate,expiryExclusive:l.expiryExclusive,captureDay:l.captureDay,
      eligibility:c.eligible?'ELIGIBLE_FOR_CANDIDATE':'INELIGIBLE',reason:c.reason});
  }
  const requested=p.request.requested!;
  const layers:FefoCandidateLayer[]=p.layers.map(c=>({...s,stockProjectId:s.projectId,layerId:c.layer.id,lotId:c.layer.lotId,candidateBaseQtyE3:c.available,captureDay:c.layer.captureDay,expiryExclusive:c.layer.expiryExclusive,
    historicalBucket:c.layer.bucket,evaluation:c.eligible?'VERIFIED_ELIGIBLE':'NOT_ELIGIBLE',evaluatedDay:m.day}));
  const value=planFefoCandidate({scope:s,trustedDay:m.day,requestedBaseQtyE3:requested,completeAuthorizedScan:p.complete,layers});
  const summary=projectAuthorizedRecord(tx,g,{...common,status:value.status,reason:s.active?null:'REVIEW_REQUIRED',requestedBaseQtyE3:requested,allocatedBaseQtyE3:value.plannedBaseQtyE3,shortageBaseQtyE3:value.unplannedBaseQtyE3});
  const allocations=value.allocations.map(a=>projectAuthorizedRecord(tx,g,{profile:'INVENTORY',orgId:s.orgId,projectId:s.projectId,warehouseId:s.warehouseId,layerId:a.layerId,lotId:a.lotId,baseQtyE3:a.baseQtyE3,expiryExclusive:a.expiryExclusive,captureDay:a.captureDay}));
  return {...summary,allocations};
}
export class FefoCandidates {
  readonly #sessions:AuthSessions;readonly #store:EvidenceFixtureStore;readonly #clock:()=>number;
  constructor(sessions:AuthSessions,store:EvidenceFixtureStore,clock:()=>number=Date.now){
    if(!sessions.matchesEvidenceFixture(store)||typeof clock!=='function')throw new Error('FEFO requires a real isolated evidence-bound database');this.#sessions=sessions;this.#store=store;this.#clock=clock;
  }
  eligibility(session:D2Session,pid:string,wid:string,lid:string){return this.#read(session,id(pid),id(wid),{kind:'DETAIL',id:id(lid),requested:null});}
  candidates(session:D2Session,pid:string,wid:string,sku:string,qty:unknown){return this.#read(session,id(pid),id(wid),{kind:'FEFO',id:id(sku),requested:d2int(qty)});}
  async #read(session:D2Session,pid:string,wid:string,req:Request){
    const first=await this.#sessions.withReadSession(session.channel,session.token,async(tx,subject)=>{
      const w={orgId:subject.orgId,projectId:pid,warehouseId:wid};await grant(tx,subject,w);return inspectStock(tx,w,req,d2moment(this.#clock));
    });
    // No write-capable business command or storage mutation. Real original
    // verification is sequential, globally deduplicated; bytes never retained.
    for(const file of first.files)await this.#store.readVerified(file);
    return this.#sessions.withReadSession(session.channel,session.token,async(tx,subject)=>{
      const w={orgId:subject.orgId,projectId:pid,warehouseId:wid},g=await grant(tx,subject,w);
      const final=await inspectStock(tx,w,req,d2moment(this.#clock));
      if(final.moment.ms<first.moment.ms||stockPlanFingerprint(final)!==stockPlanFingerprint(first))d2fail(409);
      return shape(tx,g,final);
    });
  }
}
