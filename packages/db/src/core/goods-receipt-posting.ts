import {hasInvoiceSchema} from './invoice-reconcile/schema.js';
import {matchedForItems} from './invoice-reconcile/facts.js';
import {hasCashSchema,netCashAllocatedForItems} from './cash-allocation/balances.js';
import {createHash,randomUUID} from 'node:crypto';
import {allocateGoodsReceipt,GoodsAllocationError} from '@xph/domain';
import {isUniqueViolation,type Transaction} from '../connection.js';
import {authorize,projectAuthorizedRecord,type AccessGrant,type AuthenticatedSubject,type AccessRequest} from '../authorization.js';
import {AuthSessions} from '../session.js';
import {sql,type SqlStatement,type SqlValue} from '../sql.js';
import {d2fail,d2id,d2text,d2n,d2int,d2object,d2enum,d2key,d2moment,d2json,d2page,type D2Session,type Row,type TrustedD2Moment} from './compliance-rule.js';
import {revalidateGoodsReceiptSource} from './receipt-disposition.js';
import type {EvidenceFixtureStore} from './evidence-storage.js';

// Compose only locally built parameterized SQL fragments, never user SQL.
function selectSql(parts:TemplateStringsArray,...args:(SqlValue|SqlStatement)[]):SqlStatement{
  let sqlite=parts[0]??'',postgres=sqlite;const values:SqlValue[]=[];
  for(let i=0;i<args.length;i++){const a=args[i]!;
    if(a!==null&&typeof a==='object'){sqlite+=a.sqlite;postgres+=a.postgres.replace(/\$(\d+)/g,(_,j:string)=>'$'+(values.length+Number(j)));values.push(...a.values);}
    else{values.push(a);sqlite+='?';postgres+='$'+values.length;}
    sqlite+=parts[i+1]??'';postgres+=parts[i+1]??'';
  }return {sqlite,postgres,values};
}
const MIGRATION='20261230001400_core_goods_receipt_posting',KIND='GOODS_RECEIPT_POSTED';
const OWNED=['READY_OWNED_QUALIFIED','READY_OWNED_QUARANTINE'] as const;
const BUCKETS=['QUALIFIED','QUARANTINE'] as const;
type Bucket=typeof BUCKETS[number];
type Scope={readonly orgId:string;readonly projectId:string;readonly warehouseId:string};
type PostCommand={readonly id:string;readonly approval:bigint;readonly qty:bigint;readonly expectedPosted:bigint;readonly key:string};
type Identity={readonly did:string;readonly makerId:string;readonly approverId:string;readonly approval:bigint;readonly target:typeof OWNED[number];readonly qty:bigint};
const id=d2id,n=d2n,str=d2text;
const notSellable={currentSellabilityNotEvaluated:true,notFoodSafetyCertification:true};
async function requireSchema(tx:Transaction){
  if(!(await tx.query(sql`SELECT migration_name FROM _prisma_migrations WHERE migration_name=${MIGRATION} AND finished_at IS NOT NULL AND rolled_back_at IS NULL`)).length)d2fail(404);
}
function normalize(b:unknown,k:unknown):PostCommand{
  const r=d2object(b,['dispositionId','expectedApprovalVersion','qtyE3','expectedPostedQtyE3']);
  return {id:id(r.dispositionId),approval:d2int(r.expectedApprovalVersion),qty:d2int(r.qtyE3),expectedPosted:d2int(r.expectedPostedQtyE3,true),key:d2key(k)};
}
function hash(s:AuthenticatedSubject,w:Scope,c:PostCommand){return createHash('sha256').update(d2json([s.orgId,s.userId,KIND,w.projectId,w.warehouseId,c.id,c.approval,c.qty,c.expectedPosted])).digest('hex');}
async function identity(tx:Transaction,w:Scope,did:string):Promise<Identity>{
  const r=(await tx.query(sql`SELECT d.id,d.maker_id,d.qty_e3,d.target,e.actor_id AS approver_id,e.event_version
    FROM receipt_disposition d JOIN receipt_disposition_event e ON e.org_id=d.org_id AND e.project_id=d.project_id AND e.disposition_id=d.id AND e.operation='APPROVED'
    WHERE d.org_id=${w.orgId} AND d.project_id=${w.projectId} AND d.warehouse_id=${w.warehouseId} AND d.id=${did}
    AND d.target IN ('READY_OWNED_QUARANTINE','READY_OWNED_QUALIFIED')
    AND e.event_version=(SELECT MAX(ev.event_version) FROM receipt_disposition_event ev WHERE ev.org_id=d.org_id AND ev.project_id=d.project_id AND ev.disposition_id=d.id)`))[0];
  if(!r)d2fail(404);return {did:id(r.id),makerId:id(r.maker_id),approverId:id(r.approver_id),approval:n(r,'event_version'),target:d2enum(r.target,OWNED),qty:n(r,'qty_e3')};
}
async function grant(tx:Transaction,s:AuthenticatedSubject,w:Scope,action:AccessRequest['action'],i?:Identity):Promise<AccessGrant>{
  await requireSchema(tx);
  const result=await authorize(tx,s,{action,orgId:w.orgId,projectIds:[w.projectId],warehouseIds:[w.warehouseId],...(i?{makerId:i.makerId,approverId:i.approverId}:{})});
  if(!result)d2fail(404);return result;
}
async function payableGrant(tx:Transaction,s:AuthenticatedSubject,pid:string):Promise<AccessGrant>{
  await requireSchema(tx);
  const g=await authorize(tx,s,{action:'payable.read',orgId:s.orgId,projectIds:[pid]});if(!g)d2fail(404);return g;
}
async function postedDisposition(tx:Transaction,w:Scope,did:string):Promise<bigint>{
  return n((await tx.query(sql`SELECT COALESCE(SUM(g.qty_e3),0) AS n FROM goods_receipt g JOIN posting_event ep ON ep.org_id=g.org_id AND ep.project_id=g.project_id AND ep.id=g.posting_id AND ep.event_kind=${KIND}
    WHERE g.org_id=${w.orgId} AND g.project_id=${w.projectId} AND g.warehouse_id=${w.warehouseId} AND g.disposition_id=${did}`))[0]??{},'n');
}
async function postedPO(tx:Transaction,w:Scope,po:{poId:string;poVersion:bigint;poLineId:string}){
  // All earlier allocations of this exact approved PO line are causal facts.
  // A later request cannot use their cumulative quantity and backdate its costs.
  const r=(await tx.query(sql`SELECT COALESCE(SUM(g.qty_e3),0) AS n,MAX(g.posted_ms) AS max_ms,MAX(g.post_day) AS max_day
    FROM goods_receipt g JOIN posting_event ep ON ep.org_id=g.org_id AND ep.project_id=g.project_id AND ep.id=g.posting_id AND ep.event_kind=${KIND}
      AND ep.posted_at=g.posted_at AND ep.business_day=g.post_day
    WHERE g.org_id=${w.orgId} AND g.project_id=${w.projectId} AND g.po_id=${po.poId} AND g.po_content_version=${po.poVersion} AND g.po_line_id=${po.poLineId}`))[0]??{};
  const qty=n(r,'n'),lastMs=r.max_ms===null?null:n(r,'max_ms'),lastDay=r.max_day===null?null:str(r.max_day);
  if((lastMs===null)!==(lastDay===null)||(qty===0n)!==(lastMs===null))throw new Error('Invalid sealed goods source time');
  return {qty,lastMs,lastDay};
}
function receipt(r:Row,replayed:boolean){return {postingId:id(r.posting_id),receiptId:id(r.id),layerId:id(r.layer_id),qtyE3:n(r,'qty_e3').toString(),bucket:d2enum(r.bucket,BUCKETS),actualPostedAt:str(r.posted_at),replayed};}
type Result=ReturnType<typeof receipt>;
async function replay(tx:Transaction,s:AuthenticatedSubject,w:Scope,c:PostCommand,h:string):Promise<Result|null>{
  const row=(await tx.query(sql`SELECT g.*,i.request_hash AS command_hash FROM idempotency i JOIN posting_event ep ON ep.org_id=i.org_id AND ep.project_id=i.project_id AND ep.id=i.posting_id AND ep.event_kind=${KIND}
    JOIN goods_receipt g ON g.org_id=ep.org_id AND g.project_id=ep.project_id AND g.posting_id=ep.id
    WHERE i.org_id=${w.orgId} AND i.project_id=${w.projectId} AND i.actor_id=${s.userId} AND i.operation=${KIND} AND i.idem_key=${c.key}`))[0];
  if(!row)return null;
  if(row.warehouse_id!==w.warehouseId)d2fail(404);
  const i=await identity(tx,w,id(row.disposition_id));await grant(tx,s,w,'stock.receive',i);
  if(row.command_hash!==h)d2fail(409);
  if(row.disposition_id!==c.id||row.actor_id!==s.userId)throw new Error('Invalid historical goods receipt reference');
  return receipt(row,true);
}
async function prepare(tx:Transaction,s:AuthenticatedSubject,w:Scope,c:PostCommand,now:TrustedD2Moment){
  await requireSchema(tx);const i=await identity(tx,w,c.id);await grant(tx,s,w,'stock.receive',i);
  const h=hash(s,w,c),prior=await replay(tx,s,w,c,h);if(prior)return {kind:'REPLAY' as const,receipt:prior};
  if(i.approval!==c.approval)d2fail(409);
  const before=await postedDisposition(tx,w,c.id);if(before!==c.expectedPosted)d2fail(409);
  if(before>i.qty||c.qty>i.qty-before)d2fail(422);
  const current=await revalidateGoodsReceiptSource(tx,w,c.id,c.approval,now),priorSource=await postedPO(tx,w,current.po);
  if(priorSource.lastMs!==null&&priorSource.lastDay!==null&&(priorSource.lastMs>now.ms||priorSource.lastDay>now.day))d2fail(422);
  if(current.d.qty!==i.qty||current.final.actorId!==i.approverId||current.d.makerId!==i.makerId)throw new Error('Invalid goods source identity');
  let allocated:ReturnType<typeof allocateGoodsReceipt>;
  try{allocated=allocateGoodsReceipt({approvedQty:current.po.baseQty,gross:current.s.gross,net:current.s.net,tax:current.s.tax,previousQty:priorSource.qty,qty:c.qty,basis:current.proof.basis});}
  catch(e){if(e instanceof GoodsAllocationError)d2fail(422);throw e;}
  return {kind:'PLAN' as const,w,c,i,h,current,allocated,before,priorSource,now,actorId:s.userId,bucket:(i.target==='READY_OWNED_QUALIFIED'?'QUALIFIED':'QUARANTINE') as Bucket};
}
type Plan=Extract<Awaited<ReturnType<typeof prepare>>,{kind:'PLAN'}>;
function comparable(p:Plan){return d2json({...p,now:{day:p.now.day}});}
async function commit(tx:Transaction,p:Plan,requestId:string):Promise<Result>{
  const {w,c,i,h,current,allocated:a,before,now,actorId,bucket}=p,{d,s,po,proof}=current;
  const rid=randomUUID(),lineId=randomUUID(),postingId=randomUUID(),layerId=randomUUID(),moveId=randomUUID(),apId=randomUUID(),postedAt=new Date(Number(now.ms)).toISOString();
  const org=w.orgId,project=w.projectId,warehouse=w.warehouseId;
  // One typed immutable occurrence and a new genuine approved technical anchor.
  // Independent identities originate ONLY from the actual D2 application/approval.
  await tx.execute(sql`INSERT INTO doc_header(id,org_id,project_id,doc_type,doc_no,status,version,maker_id,approver_id)
    VALUES(${rid},${org},${project},'GOODS_RECEIPT',${'GR-'+rid},'APPROVED',1,${i.makerId},${i.approverId})`);
  await tx.execute(sql`INSERT INTO doc_line(id,org_id,project_id,header_id,line_no) VALUES(${lineId},${org},${project},${rid},1)`);
  await tx.execute(sql`INSERT INTO goods_receipt(id,org_id,project_id,warehouse_id,doc_type,source_line_id,line_no,maker_id,approver_id,actor_id,disposition_id,approval_version,approval_operation,receipt_id,receipt_content_version,split_id,po_id,po_content_version,po_line_id,sku_id,lot_id,supplier_id,base_unit_id,base_unit_version,policy_version,bucket,cost_basis,capture_day,post_day,posted_ms,posted_at,approved_qty_e3,qty_e3,disposition_before_e3,po_qty_e3,source_before_e3,source_after_e3,po_gross_cents,po_net_cents,po_tax_cents,gross_before,gross_after,net_before,net_after,gross_cents,net_cents,tax_cents,cost_cents,posting_id,layer_id,move_id,payable_id,request_id,request_hash)
    VALUES(${rid},${org},${project},${warehouse},'GOODS_RECEIPT',${lineId},1,${i.makerId},${i.approverId},${actorId},${d.id},${i.approval},'APPROVED',${s.receiptId},${s.contentVersion},${s.splitId},${po.poId},${po.poVersion},${po.poLineId},${s.skuId},${s.lotId},${s.supplierId},${s.baseUnitId},${s.baseUnitVersion},${d.policyVersion},${bucket},${proof.basis},${po.captureDay},${now.day},${now.ms},${postedAt},${i.qty},${c.qty},${before},${po.baseQty},${a.before},${a.after},${s.gross},${s.net},${s.tax},${a.grossBefore},${a.grossAfter},${a.netBefore},${a.netAfter},${a.gross},${a.net},${a.tax},${a.cost},${postingId},${layerId},${moveId},${apId},${requestId},${h})`);
  await tx.execute(sql`INSERT INTO cost_layer(id,org_id,project_id,receipt_id,posting_id,warehouse_id,stock_project_id,disposition_id,po_id,po_content_version,po_line_id,lot_id,sku_id,base_unit_id,base_unit_version,capture_day,post_day,qty_e3,bucket,cost_basis,gross_cents,net_cents,tax_cents,cost_cents)
    VALUES(${layerId},${org},${project},${rid},${postingId},${warehouse},${project},${d.id},${po.poId},${po.poVersion},${po.poLineId},${s.lotId},${s.skuId},${s.baseUnitId},${s.baseUnitVersion},${po.captureDay},${now.day},${c.qty},${bucket},${proof.basis},${a.gross},${a.net},${a.tax},${a.cost})`);
  await tx.execute(sql`INSERT INTO stock_move(id,org_id,project_id,receipt_id,posting_id,layer_id,warehouse_id,stock_project_id,direction,bucket,qty_e3,cost_cents)
    VALUES(${moveId},${org},${project},${rid},${postingId},${layerId},${warehouse},${project},'IN',${bucket},${c.qty},${a.cost})`);
  await tx.execute(sql`INSERT INTO open_item(id,org_id,project_id,receipt_id,posting_id,supplier_id,direction,currency,original_gross_cents,due_date,due_date_state)
    VALUES(${apId},${org},${project},${rid},${postingId},${s.supplierId},'AP','CNY',${a.gross},NULL,'UNCONFIRMED')`);
  const lines=[{code:'INVENTORY_ASSET',debit:a.cost,credit:0n},...(proof.basis==='NET_CENTS'&&a.tax>0n?[{code:'PURCHASE_TAX_CLEARING',debit:a.tax,credit:0n}]:[]),{code:'ACCOUNTS_PAYABLE',debit:0n,credit:a.gross}];
  for(let j=0;j<lines.length;j++){const l=lines[j]!;await tx.execute(sql`INSERT INTO journal_line(id,posting_id,org_id,project_id,line_no,account_code,currency,debit_cents,credit_cents)
    VALUES(${randomUUID()},${postingId},${org},${project},${j+1},${l.code},'CNY',${l.debit},${l.credit})`);}
  await tx.execute(sql`INSERT INTO journal_event(posting_id,org_id,project_id,line_count,total_cents) VALUES(${postingId},${org},${project},${lines.length},${a.gross})`);
  await tx.execute(sql`INSERT INTO idempotency(posting_id,org_id,project_id,actor_id,operation,idem_key,request_hash) VALUES(${postingId},${org},${project},${actorId},${KIND},${c.key},${h})`);
  await tx.execute(sql`INSERT INTO outbox(posting_id,org_id,project_id,topic) VALUES(${postingId},${org},${project},'POSTING_RECORDED')`);
  // Existing posting_event is the sole final seal; deferred FKs and exact DB
  // allocation/eligibility/child checks roll back the entire transaction on failure.
  await tx.execute(sql`INSERT INTO posting_event(id,org_id,project_id,source_line_id,event_kind,occurrence,actor_id,business_day,posted_at,request_hash)
    VALUES(${postingId},${org},${project},${lineId},${KIND},${rid},${actorId},${now.day},${postedAt},${h})`);
  return {postingId,receiptId:rid,layerId,qtyE3:c.qty.toString(),bucket,actualPostedAt:postedAt,replayed:false};
}
function sourceDto(tx:Transaction,g:AccessGrant,w:Scope,r:Row,posted:bigint){
  const approved=n(r,'qty_e3');if(posted<0n||posted>approved)throw new Error('Invalid goods source quantity');
  return projectAuthorizedRecord(tx,g,{profile:'RECEIPT_DISPOSITION',...w,id:id(r.id),dispositionId:id(r.id),approvalVersion:n(r,'event_version'),target:r.target,skuId:id(r.sku_id),lotId:r.lot_id,baseUnitId:id(r.base_unit_id),baseUnitVersion:n(r,'base_unit_version'),supplierId:id(r.supplier_id),approvedQtyE3:approved,postedQtyE3:posted,remainingQtyE3:approved-posted,currentReadinessNotEvaluated:true});
}
function grDto(tx:Transaction,g:AccessGrant,w:Scope,r:Row){return projectAuthorizedRecord(tx,g,{profile:'RECEIPT_DISPOSITION',...w,id:id(r.id),receiptId:id(r.id),postingId:id(r.posting_id),layerId:id(r.layer_id),dispositionId:id(r.disposition_id),approvalVersion:n(r,'approval_version'),qtyE3:n(r,'qty_e3'),bucket:r.bucket,actualPostedAt:r.posted_at,skuId:id(r.sku_id),lotId:id(r.lot_id),baseUnitId:id(r.base_unit_id),baseUnitVersion:n(r,'base_unit_version'),supplierId:id(r.supplier_id),status:'POSTED',currentReadinessNotEvaluated:true});}
function layerDto(tx:Transaction,g:AccessGrant,w:Scope,r:Row){return projectAuthorizedRecord(tx,g,{profile:'INVENTORY',...w,id:id(r.id),receiptId:id(r.receipt_id),postingId:id(r.posting_id),skuId:id(r.sku_id),lotId:id(r.lot_id),quantityE3:n(r,'actual_qty'),costCents:n(r,'actual_cost'),baseUnitId:id(r.base_unit_id),baseUnitVersion:n(r,'base_unit_version'),bucket:r.bucket,qualityState:r.bucket,productionDate:r.production_date,expiryDate:r.expiry_exclusive,receivedDate:r.capture_day,actualPostedAt:r.posted_at,...notSellable});}
function apDto(tx:Transaction,g:AccessGrant,org:string,pid:string,r:Row,paid:bigint,invoice:boolean,invoiced:bigint){const amount=n(r,'original_gross_cents');if(paid>amount||invoiced>amount)d2fail(503);return projectAuthorizedRecord(tx,g,{profile:'PAYABLE',orgId:org,projectId:pid,id:id(r.id),receiptId:id(r.receipt_id),postingId:id(r.posting_id),supplierId:id(r.supplier_id),direction:'AP',currency:'CNY',originalGrossCents:amount,payableCents:amount,paidCents:paid,outstandingCents:amount-paid,...(invoice?{invoicedCents:invoiced,uninvoicedCents:amount-invoiced}:{}),dueDate:null,dueDateState:'UNCONFIRMED',status:paid===amount?'CLOSED':'OPEN',actualPostedAt:r.posted_at});}
export class GoodsReceiptPosting{
  readonly #sessions:AuthSessions;readonly #store:EvidenceFixtureStore;readonly #clock:()=>number;
  constructor(sessions:AuthSessions,store:EvidenceFixtureStore,clock:()=>number=Date.now){
    if(!sessions.matchesEvidenceFixture(store)||typeof clock!=='function')throw new Error('Goods receipt requires its own isolated database and evidence store');this.#sessions=sessions;this.#store=store;this.#clock=clock;
  }
  async post(session:D2Session,pid:string,wid:string,body:unknown,key:unknown,requestId:string){
    id(pid);id(wid);id(requestId);const c=normalize(body,key);
    const write=<T>(work:(tx:Transaction,s:AuthenticatedSubject,w:Scope)=>Promise<T>)=>this.#sessions.withWriteSession(session.channel,session.token,session.csrfToken,(tx,s)=>work(tx,s,{orgId:s.orgId,projectId:pid,warehouseId:wid}));
    const first=await write((tx,s,w)=>prepare(tx,s,w,c,d2moment(this.#clock)));if(first.kind==='REPLAY')return first.receipt;
    for(const f of new Map(first.current.files.map(x=>[x.id,x])).values())await this.#store.readVerified(f);
    const finish=(err?:unknown)=>write(async(tx,s,w)=>{
      const fresh=await prepare(tx,s,w,c,d2moment(this.#clock));if(fresh.kind==='REPLAY')return fresh.receipt;
      if(fresh.now.ms<first.now.ms||comparable(first)!==comparable(fresh))d2fail(409);
      if(err!==undefined)throw err;return commit(tx,fresh,requestId);
    });
    try{return await finish();}catch(e){if(!isUniqueViolation(e))throw e;return finish(e);}
  }
  async list(session:D2Session,kind:'sources'|'receipts'|'inventory',pid:string,wid:string,limit:number,after:string,detail?:string){
    id(pid);id(wid);d2page(limit);if(after)id(after);if(detail!==undefined)id(detail);
    return this.#sessions.withReadSession(session.channel,session.token,async(tx,s)=>{
      const w={orgId:s.orgId,projectId:pid,warehouseId:wid},g=await grant(tx,s,w,kind==='inventory'?'inventory.read':'receipt.disposition.read');
      let rows:readonly Row[],total=0n;
      if(kind==='sources'){
        const base=selectSql`FROM receipt_disposition d JOIN receipt_disposition_event e ON e.org_id=d.org_id AND e.project_id=d.project_id AND e.disposition_id=d.id AND e.operation='APPROVED'
          JOIN receipt_arrival_fact f ON f.org_id=d.org_id AND f.project_id=d.project_id AND f.header_id=d.receipt_id AND f.content_version=d.receipt_content_version AND f.line_id=d.split_id
          JOIN receipt_arrival_revision_line l ON l.org_id=f.org_id AND l.project_id=f.project_id AND l.header_id=f.header_id AND l.content_version=f.content_version AND l.line_id=f.line_id
          WHERE d.org_id=${w.orgId} AND d.project_id=${pid} AND d.warehouse_id=${wid} AND d.target IN ('READY_OWNED_QUARANTINE','READY_OWNED_QUALIFIED')`;
        // All fragments are locally declared; user values stay parameterized.
        const select=selectSql`SELECT d.id,d.sku_id,d.qty_e3,d.target,e.event_version,f.lot_id,l.base_unit_id,l.base_unit_version,l.supplier_id ${base}`;
        rows=detail!==undefined?await tx.query(selectSql`${select} AND d.id=${detail}`):await tx.query(selectSql`${select} AND d.id>${after} ORDER BY d.id LIMIT ${limit}`);
        if(detail===undefined)total=n((await tx.query(selectSql`SELECT COUNT(*) AS n ${base}`))[0]??{},'n');
        const items=[];for(const r of rows)items.push(sourceDto(tx,g,w,r,await postedDisposition(tx,w,id(r.id))));
        if(detail!==undefined){if(items.length!==1)d2fail(404);return items[0]!;}return {items,total:total.toString()};
      }
      if(kind==='receipts'){
        const base=selectSql`FROM goods_receipt g JOIN posting_event ep ON ep.org_id=g.org_id AND ep.project_id=g.project_id AND ep.id=g.posting_id AND ep.event_kind=${KIND}
         WHERE g.org_id=${w.orgId} AND g.project_id=${pid} AND g.warehouse_id=${wid}`;
        rows=detail!==undefined?await tx.query(selectSql`SELECT g.* ${base} AND g.id=${detail}`):await tx.query(selectSql`SELECT g.* ${base} AND g.id>${after} ORDER BY g.id LIMIT ${limit}`);
        if(detail===undefined)total=n((await tx.query(selectSql`SELECT COUNT(*) AS n ${base}`))[0]??{},'n');
        const items=rows.map(r=>grDto(tx,g,w,r));
        if(detail!==undefined){if(items.length!==1)d2fail(404);return items[0]!;}return {items,total:total.toString()};
      }
      // Read-only inventory is derived from the actual immutable IN move and
      // matching layer, not a cached writable quantity or sale-eligibility claim.
      const base=selectSql`FROM cost_layer cl JOIN stock_move sm ON sm.org_id=cl.org_id AND sm.project_id=cl.project_id AND sm.receipt_id=cl.receipt_id AND sm.layer_id=cl.id AND sm.posting_id=cl.posting_id AND sm.direction='IN'
        JOIN posting_event ep ON ep.org_id=cl.org_id AND ep.project_id=cl.project_id AND ep.id=cl.posting_id AND ep.event_kind=${KIND}
        JOIN production_lot l ON l.org_id=cl.org_id AND l.id=cl.lot_id
        WHERE cl.org_id=${w.orgId} AND cl.project_id=${pid} AND cl.warehouse_id=${wid} AND sm.stock_project_id=cl.project_id AND sm.warehouse_id=cl.warehouse_id AND sm.bucket=cl.bucket`;
      const select=selectSql`SELECT cl.*,sm.qty_e3 AS actual_qty,sm.cost_cents AS actual_cost,ep.posted_at,l.production_date,l.expiry_exclusive ${base}`;
      rows=detail!==undefined?await tx.query(selectSql`${select} AND cl.id=${detail}`):await tx.query(selectSql`${select} AND cl.id>${after} ORDER BY cl.id LIMIT ${limit}`);
      if(detail===undefined)total=n((await tx.query(selectSql`SELECT COUNT(*) AS n ${base}`))[0]??{},'n');
      const items=rows.map(r=>layerDto(tx,g,w,r));
      if(detail!==undefined){if(items.length!==1)d2fail(404);return items[0]!;}return {items,total:total.toString()};
    });
  }
  async payables(session:D2Session,pid:string,limit:number,after:string,detail?:string){
    id(pid);d2page(limit);if(after)id(after);if(detail!==undefined)id(detail);
    return this.#sessions.withReadSession(session.channel,session.token,async(tx,s)=>{
      const g=await payableGrant(tx,s,pid),base=selectSql`FROM open_item ap JOIN posting_event ep ON ep.org_id=ap.org_id AND ep.project_id=ap.project_id AND ep.id=ap.posting_id AND ep.event_kind=${KIND}
        WHERE ap.org_id=${s.orgId} AND ap.project_id=${pid} AND ap.direction='AP'`;
      const rows=detail!==undefined?await tx.query(selectSql`SELECT ap.*,ep.posted_at ${base} AND ap.id=${detail}`):await tx.query(selectSql`SELECT ap.*,ep.posted_at ${base} AND ap.id>${after} ORDER BY ap.id LIMIT ${limit}`);
      if(detail!==undefined&&rows.length!==1)d2fail(404);
      const ids=rows.map(r=>id(r.id)),now=d2moment(this.#clock),scope={orgId:s.orgId,projectId:pid};
      const cash=ids.length>0&&await hasCashSchema(tx),invoice=ids.length>0&&await hasInvoiceSchema(tx);
      const paidPage=cash?await netCashAllocatedForItems(tx,scope,'AP',ids,now.ms):null,matchedPage=invoice?await matchedForItems(tx,scope,'AP',ids):null;
      const items=rows.map((r,i)=>{
       const k=ids[i]!,paid=paidPage?.get(k),matched=matchedPage?.get(k);if((cash&&paid===undefined)||(invoice&&matched===undefined))d2fail(503);
       return apDto(tx,g,s.orgId,pid,r,paid??0n,invoice,matched?.grossCents??0n);
      });
      if(detail!==undefined)return items[0]!;
      const total=n((await tx.query(selectSql`SELECT COUNT(*) AS n ${base}`))[0]??{},'n');return {items,total:total.toString()};
    });
  }
}
