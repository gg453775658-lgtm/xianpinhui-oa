import {randomUUID} from 'node:crypto';
import type {AuthSessions} from '../session.js';
import type {Transaction} from '../connection.js';
import {isUniqueViolation} from '../connection.js';
import {authorize,loadEnabledSubject,type AuthenticatedSubject,type AccessGrant} from '../authorization.js';
import {sql} from '../sql.js';
import type {ActionCode} from '../role-catalog.js';
import {d2fail,d2id,d2key,d2moment,d2n,type D2Session} from './compliance-rule.js';
import {signatureHistory} from './signature-history.js';
import {SIG_KIND,hasSignatureSchema,requestCommand,decisionCommand,canonicalPicks,commandHash,validReceiptDate,acceptedQuantity,currentPlan,matchesResolution,checkTime,last,status,type SignatureBook,type SignatureSource,type SigRequest,type SigEvent,type SignatureOp,type SignaturePlan} from './signature-facts.js';
import {stamp} from './reservation-policy.js';
import {lockOutcome} from './outcome-schema.js';
import {outcomeCurrent,transitCurrent} from './outcome-facts.js';
import type {WarehouseScope} from './reservation-ledger.js';
import type {EvidenceFixtureStore} from './evidence-storage.js';

export async function signatureGate(tx:Transaction,s:AuthenticatedSubject,w:WarehouseScope):Promise<AccessGrant>{
 const g=await authorize(tx,s,{action:'delivery.signature.read',orgId:s.orgId,projectIds:[w.projectId],warehouseIds:[w.warehouseId]});
 if(!g||!await hasSignatureSchema(tx)||!(await tx.query(sql`SELECT a.warehouse_id FROM project_warehouse a JOIN project_profile p ON p.org_id=a.org_id AND p.project_id=a.project_id WHERE a.org_id=${w.orgId} AND a.project_id=${w.projectId} AND a.warehouse_id=${w.warehouseId} AND p.kind='BUSINESS'`)).length)d2fail(404);
 return g;
}
export const signatureVisible=(g:AccessGrant,s:AuthenticatedSubject,d:SignatureSource)=>g.roles.some(r=>r!=='SALESPERSON')||d.requester===s.userId;
const actionFor=(op:SignatureOp):ActionCode=>op==='REQUESTED'||op==='CANCELLED'?'delivery.sign':op==='POSTED'?'delivery.signature.post':'delivery.signature.review';
async function commandEligible(tx:Transaction,s:AuthenticatedSubject,w:WarehouseScope,op:SignatureOp,source:SignatureSource,q?:SigRequest){
 const g=await authorize(tx,s,{action:actionFor(op),orgId:s.orgId,projectIds:[w.projectId],warehouseIds:[w.warehouseId],...(q?{makerId:q.maker}:{}),...(q?.events[1]?{approverId:q.events[1].actor}:{})});
 return !!g&&(!g.roles.every(x=>x==='SALESPERSON')||source.requester===s.userId)&&(op!=='CANCELLED'||s.userId===q?.maker);
}
async function allowedCommand(tx:Transaction,s:AuthenticatedSubject,w:WarehouseScope,op:SignatureOp,source:SignatureSource,q?:SigRequest){
 // Before an actual approval there is no legitimate approver to supply to
 // POST authorization. Only the current scoped finance reader can learn this
 // workflow-state conflict; all other actors still receive a private denial.
 if(op==='POSTED'&&q?.events[1]?.op!=='APPROVED'){
  const read=await authorize(tx,s,{action:'delivery.signature.read',orgId:s.orgId,projectIds:[w.projectId],warehouseIds:[w.warehouseId]});
  if(!read?.roles.includes('FINANCE')||q?.maker===s.userId)d2fail(404);d2fail(409);
 }
 if(!await commandEligible(tx,s,w,op,source,q))d2fail(404);
}
/** Only live read-authorization facts; no identity is returned to callers.
 * Approved-but-unposted work cannot be recognized on a stale participant's authority. */
export async function signatureActorsCurrent(tx:Transaction,w:WarehouseScope,q:SigRequest,post:boolean){
 const maker=await loadEnabledSubject(tx,w.orgId,q.maker);if(!maker||!await commandEligible(tx,maker,w,'REQUESTED',q.source))return false;
 if(!post)return true;const a=q.events[1];if(!a||a.op!=='APPROVED')d2fail(503);
 const owner=await loadEnabledSubject(tx,w.orgId,a.actor);return !!owner&&await commandEligible(tx,owner,w,'APPROVED',q.source,q);
}
function receipt(q:SigRequest,e:SigEvent,b:SignatureBook,replayed:boolean){
 const p=e.op==='POSTED'?b.postings.get(q.id):null;
 if(e.op==='POSTED'&&!p)d2fail(503);
 return {id:q.id,signatureId:q.id,dispatchId:q.source.id,version:String(e.version),status:status(e.op),operation:e.op,actualReceiptDate:q.actualDate,
  acceptedBaseQtyE3:String(q.qty),recognitionState:p?(p.receivableId?'RECEIVABLE_RECOGNIZED':'ZERO_VALUE_NO_RECEIVABLE'):'NOT_POSTED',
  receivableCreated:!!p?.receivableId,...(p?{receivableId:p.receivableId,settlementVersion:String(p.settlement),saleRecognitionVersion:String(p.recognition),postedAt:stamp(e.ms),businessDay:e.day}:{}),replayed};
}
async function append(tx:Transaction,w:WarehouseScope,q:SigRequest,e:SigEvent){
 await tx.execute(sql`INSERT INTO delivery_signature_event(signature_id,version,actor_id,operation,reason,manual_reviewed,occurred_ms,business_day,trace) VALUES(${q.id},${e.version},${e.actor},${e.op},${e.reason},${['APPROVED','POSTED'].includes(e.op)?1:0},${e.ms},${e.day},${e.trace})`);
 await tx.execute(sql`INSERT INTO delivery_signature_command(org_id,project_id,warehouse_id,signature_id,version,actor_id,operation,idem_key,request_hash,trace) VALUES(${w.orgId},${w.projectId},${w.warehouseId},${q.id},${e.version},${e.actor},${e.op},${e.key},${e.hash},${e.trace})`);
}
function ensureProofUnique(b:SignatureBook,q:SigRequest){
 if([...b.postings.values()].some(p=>p.request.source.id===q.source.id&&p.request.proof===q.proof&&p.request.id!==q.id))d2fail(409);
}
function ensureRemaining(q:SigRequest){
 const source=q.source;
 if(q.qty>source.qty-source.signed-(source.outcome?.rejected??0n)||q.qty>source.sale.qty-source.sale.signed||q.picks.some(p=>{const t=source.transits.get(p.transitLineId);return !t||p.qty>t.qty-t.signed-transitCurrent(t).rejected;}))d2fail(422);
}
function planFor(q:SigRequest){
 ensureRemaining(q);try{return currentPlan(q.source,q.picks);}catch{d2fail(422);}
}
async function writePosted(tx:Transaction,w:WarehouseScope,b:SignatureBook,q:SigRequest,e:SigEvent,plan:SignaturePlan){
 const post=randomUUID(),line=randomUUID(),ar=plan.sale.gross>0n?randomUUID():null,s=q.source,sale=s.sale,a=plan.sale,reviewer=q.events[1]!.actor;
 await tx.execute(sql`INSERT INTO doc_header(id,org_id,project_id,doc_type,doc_no,status,version,maker_id,approver_id) VALUES(${q.id},${w.orgId},${w.projectId},'DELIVERY_SIGNATURE',${'SIGN-'+q.id},'APPROVED',1,${q.maker},${reviewer})`);
 await tx.execute(sql`INSERT INTO doc_line(id,org_id,project_id,header_id,line_no) VALUES(${line},${w.orgId},${w.projectId},${q.id},1)`);
 await tx.execute(sql`INSERT INTO delivery_signature_posting(request_id,org_id,project_id,warehouse_id,dispatch_id,sale_line_id,proof_reference,posting_id,source_line_id,actor_id,settlement_version,recognition_version,qty_e3,before_qty,after_qty,gross_before,gross_after,net_before,net_after,gross_cents,net_cents,tax_cents,cost_cents,business_day,occurred_ms,trace,request_hash)
 VALUES(${q.id},${w.orgId},${w.projectId},${w.warehouseId},${s.id},${sale.id},${q.proof},${post},${line},${e.actor},${s.version+1n},${sale.version+1n},${plan.qty},${a.before},${a.after},${a.grossBefore},${a.grossAfter},${a.netBefore},${a.netAfter},${a.gross},${a.net},${a.tax},${plan.cost},${e.day},${e.ms},${e.trace},${e.hash})`);
 for(const m of plan.lines)await tx.execute(sql`INSERT INTO delivery_signature_post_line(request_id,transit_line_id,out_move_id,lot_id,qty_e3,before_qty,after_qty,before_cost,after_cost,cost_cents) VALUES(${q.id},${m.transit.id},${m.transit.out},${m.transit.lot},${m.qty},${m.before},${m.after},${m.beforeCost},${m.afterCost},${m.cost})`);
 if(ar)await tx.execute(sql`INSERT INTO receivable_open_item(id,org_id,project_id,customer_id,signature_id,posting_id,original_gross_cents,direction,currency,due_date,due_date_state) VALUES(${ar},${w.orgId},${w.projectId},${sale.customer},${q.id},${post},${a.gross},'AR','CNY',NULL,'UNCONFIRMED')`);
 for(const j of plan.journal.rows)await tx.execute(sql`INSERT INTO journal_line(id,posting_id,org_id,project_id,line_no,account_code,currency,debit_cents,credit_cents) VALUES(${randomUUID()},${post},${w.orgId},${w.projectId},${j.position},${j.account},'CNY',${j.debit},${j.credit})`);
 if(plan.journal.total>0n)await tx.execute(sql`INSERT INTO journal_event(posting_id,org_id,project_id,line_count,total_cents) VALUES(${post},${w.orgId},${w.projectId},${plan.journal.rows.length},${plan.journal.total})`);
 await append(tx,w,q,e);
 await tx.execute(sql`INSERT INTO idempotency(posting_id,org_id,project_id,actor_id,operation,idem_key,request_hash) VALUES(${post},${w.orgId},${w.projectId},${e.actor},${SIG_KIND},${e.key},${e.hash})`);
 await tx.execute(sql`INSERT INTO outbox(posting_id,org_id,project_id,topic) VALUES(${post},${w.orgId},${w.projectId},'POSTING_RECORDED')`);
 await tx.execute(sql`INSERT INTO posting_event(id,org_id,project_id,source_line_id,event_kind,occurrence,actor_id,business_day,posted_at,request_hash) VALUES(${post},${w.orgId},${w.projectId},${line},${SIG_KIND},${q.id},${e.actor},${e.day},${stamp(e.ms)},${e.hash})`);
 b.postings.set(q.id,{request:q,event:e,postingId:post,lineId:line,receivableId:ar,settlement:s.version+1n,recognition:sale.version+1n,plan});
 return receipt(q,e,b,false);
}
async function priorCommand(tx:Transaction,w:WarehouseScope,s:AuthenticatedSubject,op:SignatureOp,key:string,hash:string,id:string|null,b:SignatureBook){
 const [p]=await tx.query(sql`SELECT signature_id,version,request_hash FROM delivery_signature_command WHERE org_id=${w.orgId} AND project_id=${w.projectId} AND warehouse_id=${w.warehouseId} AND actor_id=${s.userId} AND operation=${op} AND idem_key=${key}`);
 if(!p)return null;if(hash!==p.request_hash||id&&id!==p.signature_id)d2fail(409);
 const q=b.requests.get(d2id(p.signature_id));if(!q)d2fail(503);const e=q.events.find(x=>x.version===d2n(p,'version'));
 if(!e||e.key!==key||e.hash!==hash||e.actor!==s.userId||e.op!==op)d2fail(503);
 return receipt(q,e,b,true);
}
export class DeliverySignatures {
 constructor(readonly sessions:AuthSessions,readonly store:EvidenceFixtureStore,readonly clock:()=>number=Date.now){if(!sessions.matchesEvidenceFixture(store))throw Error('Signature service requires bound fixture');}
 async mutate(a:D2Session,pid:string,wid:string,op:SignatureOp,target:string,body:unknown,rawKey:unknown,trace:string){
  d2id(pid);d2id(wid);d2id(target);d2id(trace);const key=d2key(rawKey);
  const input=op==='REQUESTED'?requestCommand(body):null,decision=op!=='REQUESTED'?decisionCommand(op,body):null;
  const work=(previousError?:unknown)=>this.sessions.withWriteSession(a.channel,a.token,a.csrfToken,async(tx,s)=>{
   const w={orgId:s.orgId,projectId:pid,warehouseId:wid},g=await signatureGate(tx,s,w);
   const [ref]=op==='REQUESTED'?await tx.query(sql`SELECT sku_id,id AS dispatch_id FROM stock_dispatch WHERE id=${target} AND org_id=${w.orgId} AND project_id=${pid} AND warehouse_id=${wid}`):
    await tx.query(sql`SELECT sku_id,dispatch_id FROM delivery_signature_request WHERE id=${target} AND org_id=${w.orgId} AND project_id=${pid} AND warehouse_id=${wid}`);
   if(!ref)d2fail(404);
   const b=await signatureHistory(tx,w,[d2id(ref.sku_id)]),source=b.sources.get(d2id(ref.dispatch_id)),q=op==='REQUESTED'?undefined:b.requests.get(target);
   if(!source||op!=='REQUESTED'&&!q)d2fail(503);if(!signatureVisible(g,s,source))d2fail(404);
   await allowedCommand(tx,s,w,op,source,q);
   const args=input?{...input,picks:canonicalPicks(source,input.picks)}:decision!,hash=commandHash(w,s.userId,op,source.id,q?.id??null,args);
   const old=await priorCommand(tx,w,s,op,key,hash,q?.id??null,b);if(old)return old;
   if(op==='POSTED'&&(await tx.query(sql`SELECT posting_id FROM idempotency WHERE org_id=${w.orgId} AND project_id=${pid} AND actor_id=${s.userId} AND operation=${SIG_KIND} AND idem_key=${key}`)).length)d2fail(409);
   if(previousError)throw previousError;
   if(source.outcome)await lockOutcome(tx,source.id,source.outcome.version);
   const now=d2moment(this.clock);checkTime(source,now,q?last(q):undefined);
   const event=(v:bigint,reason:SigEvent['reason']):SigEvent=>({version:v,op,actor:s.userId,trace,ms:now.ms,day:now.day,reason,key,hash});
   if(input&&'picks' in args){
    if(input.settlement!==source.version||!matchesResolution(source,input.resolution??0n))d2fail(409);validReceiptDate(source,input.actualDate,now.day,args.picks);
    const newRequest:SigRequest={id:randomUUID(),source,settlement:input.settlement,resolution:input.resolution??0n,actualDate:input.actualDate,proof:input.proof,maker:s.userId,created:now.ms,trace,qty:acceptedQuantity(args.picks),lineCount:args.picks.length,picks:args.picks,events:[]};
    ensureProofUnique(b,newRequest);ensureRemaining(newRequest);const e=event(1n,null);await this.create(tx,w,newRequest,e);return receipt(newRequest,e,b,false);
   }
   if(!q||!decision)d2fail(503);const before=last(q);
   if(decision.version!==before.version||(op==='VOIDED'||op==='POSTED'?before.op!=='APPROVED':before.op!=='REQUESTED'))d2fail(409);
   const e=event(before.version+1n,decision.reason);
   if(op==='APPROVED'||op==='POSTED'){
    if(q.settlement!==source.version||!matchesResolution(source,q.resolution))d2fail(409);
    if(op==='POSTED'&&(decision.settlement!==source.version||decision.recognition!==source.sale.version||(decision.resolution??0n)!==outcomeCurrent(source)))d2fail(409);
    if(!await signatureActorsCurrent(tx,w,q,op==='POSTED'))d2fail(422);ensureProofUnique(b,q);validReceiptDate(source,q.actualDate,now.day,q.picks);
    ensureRemaining(q);if(op==='POSTED')return writePosted(tx,w,b,q,e,planFor(q));
   }
   await append(tx,w,q,e);return receipt(q,e,b,false);
  });
  try{return await work();}catch(e){if(!isUniqueViolation(e))throw e;return work(e);}
 }
 private async create(tx:Transaction,w:WarehouseScope,q:SigRequest,e:SigEvent){
  const d=q.source,s=d.sale;
  const request=sql`INSERT INTO delivery_signature_request(id,org_id,project_id,warehouse_id,dispatch_id,reservation_id,sale_id,sale_line_id,customer_id,sku_id,base_unit_id,maker_id,sale_approval_version,sale_content_version,expected_settlement_version,actual_receipt_date,proof_kind,proof_reference,line_count,qty_e3,created_ms,trace)
 VALUES(${q.id},${w.orgId},${w.projectId},${w.warehouseId},${d.id},${d.reservation},${s.order},${s.id},${s.customer},${s.sku},${s.unit},${q.maker},${s.approval},${s.content},${q.settlement},${q.actualDate},'MANUAL_CUSTOMER_ACK',${q.proof},${q.lineCount},${q.qty},${q.created},${q.trace})`;
  if(d.outcome){const column='trace)',add='trace,expected_resolution_version)';await tx.execute({sqlite:request.sqlite.replace(column,add).replace(/\)$/,',?)'),postgres:request.postgres.replace(column,add).replace(/\)$/,',$'+(request.values.length+1)+')'),values:[...request.values,q.resolution]});}
  else await tx.execute(request);
  for(const p of q.picks)await tx.execute(sql`INSERT INTO delivery_signature_request_line(signature_id,transit_line_id,position,qty_e3) VALUES(${q.id},${p.transitLineId},${d.transits.get(p.transitLineId)!.position},${p.qty})`);
  await append(tx,w,q,e);
 }
}
