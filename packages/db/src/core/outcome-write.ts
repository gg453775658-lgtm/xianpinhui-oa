import {randomUUID} from 'node:crypto';
import type {AuthSessions} from '../session.js';
import type {Transaction} from '../connection.js';
import {isUniqueViolation} from '../connection.js';
import {authorize,loadEnabledSubject,type AuthenticatedSubject,type AccessGrant} from '../authorization.js';
import type {ActionCode} from '../role-catalog.js';
import {sql,type SqlStatement} from '../sql.js';
import {d2fail,d2id,d2key,d2moment,d2n,type D2Session} from './compliance-rule.js';
import {hasOutcomeSchema,lockOutcome} from './outcome-schema.js';
import {signatureHistory} from './signature-history.js';
import {signatureVisible} from './signature-write.js';
import {boundIds,type WarehouseScope} from './reservation-ledger.js';
import {stamp} from './reservation-policy.js';
import {RETURN_KIND,refusalInput,returnInput,decisionInput,canonicalRefusal,canonicalReturn,checkActualDate,checkOutcomeTime,eligibleSource,validateRemaining,returnPlan,outcomeHash,qtyTotal,lastOutcome,type Kind,type OutcomeOp,type OutcomeEvent,type OutcomeRequest,type Returned,type OutcomeBook,type ReturnPosting} from './outcome-facts.js';
import type {SignatureSource} from './signature-facts.js';
import type {EvidenceFixtureStore} from './evidence-storage.js';

export const sourceVisible=signatureVisible;
const actionFor=(kind:Kind,op:OutcomeOp):ActionCode=>kind==='REFUSAL'?
 (op==='REQUESTED'||op==='CANCELLED'?'delivery.refusal.request':'delivery.refusal.review'):
 (op==='REQUESTED'||op==='CANCELLED'?'stock.rejectedReturn.record':op==='POSTED'?'stock.rejectedReturn.post':'stock.rejectedReturn.review');
export async function outcomeGate(tx:Transaction,s:AuthenticatedSubject,w:WarehouseScope,kind:Kind):Promise<AccessGrant>{
 const g=await authorize(tx,s,{action:kind==='REFUSAL'?'delivery.refusal.read':'stock.rejectedReturn.read',orgId:s.orgId,projectIds:[w.projectId],warehouseIds:[w.warehouseId]});
 if(!g||!await hasOutcomeSchema(tx)||!(await tx.query(sql`SELECT a.warehouse_id FROM project_warehouse a JOIN project_profile p ON p.org_id=a.org_id AND p.project_id=a.project_id WHERE a.org_id=${w.orgId} AND a.project_id=${w.projectId} AND a.warehouse_id=${w.warehouseId} AND p.kind='BUSINESS'`)).length)d2fail(404);
 return g;
}
export async function outcomeCommandEligible(tx:Transaction,s:AuthenticatedSubject,w:WarehouseScope,kind:Kind,op:OutcomeOp,d:SignatureSource,q?:OutcomeRequest){
 const g=await authorize(tx,s,{action:actionFor(kind,op),orgId:s.orgId,projectIds:[w.projectId],warehouseIds:[w.warehouseId],...(q?{makerId:q.maker}:{}),...(q?.events[1]?{approverId:q.events[1].actor}:{})});
 return !!g&&sourceVisible(g,s,d)&&(op!=='CANCELLED'||s.userId===q?.maker);
}
export async function outcomeActorsCurrent(tx:Transaction,w:WarehouseScope,q:OutcomeRequest,post:boolean){
 const maker=await loadEnabledSubject(tx,w.orgId,q.maker);
 if(!maker||!await outcomeCommandEligible(tx,maker,w,q.kind,'REQUESTED',q.source))return false;
 if(!post)return true;
 const a=q.events[1];if(!a||a.op!=='APPROVED'||q.kind!=='RETURN')d2fail(503);
 const owner=await loadEnabledSubject(tx,w.orgId,a.actor);
 return !!owner&&await outcomeCommandEligible(tx,owner,w,q.kind,'APPROVED',q.source,q);
}
function family(q:SqlStatement,k:Kind){
 const prefix=k==='REFUSAL'?'delivery_refusal':'rejected_return';
 return {...q,sqlite:q.sqlite.replaceAll('/*FAMILY*/',prefix),postgres:q.postgres.replaceAll('/*FAMILY*/',prefix)};
}
function state(e:OutcomeEvent){return e.op==='REQUESTED'?'PENDING':e.op;}
function receipt(q:OutcomeRequest,e:OutcomeEvent,b:OutcomeBook,replayed:boolean){
 const p=e.op==='POSTED'?b.postings.get(q.id):null;if(e.op==='POSTED'&&!p)d2fail(503);
 return {id:q.id,dispatchId:q.source.id,...(q.kind==='REFUSAL'?{refusalId:q.id,actualRefusalDate:q.date,rejectedBaseQtyE3:String(q.qty)}:
  {returnRequestId:q.id,refusalId:q.parent.id,actualReturnDate:q.date,receivedBaseQtyE3:String(q.qty)}),
 version:String(e.version),status:state(e),operation:e.op,
 ...(p?{postingId:p.postingId,postedAt:stamp(e.ms),businessDay:e.day,qualityState:'QUARANTINE_RETURNED_INELIGIBLE',isSellable:false,
  returnedLayers:p.layers.map(l=>({returnedLayerId:l.id,refusalLineId:l.line.refusalLineId,lotId:l.line.lotId,transitLineId:l.line.transitLineId,returnedBaseQtyE3:String(l.line.qty)}))}:{}),replayed};
}
async function append(tx:Transaction,w:WarehouseScope,q:OutcomeRequest,e:OutcomeEvent){
 await tx.execute(family(sql`INSERT INTO /*FAMILY*/_event(request_id,version,actor_id,operation,reason,manual_reviewed,occurred_ms,business_day,trace) VALUES(${q.id},${e.version},${e.actor},${e.op},${e.reason},${['CONFIRMED','APPROVED','POSTED'].includes(e.op)?1:0},${e.ms},${e.day},${e.trace})`,q.kind));
 await tx.execute(family(sql`INSERT INTO /*FAMILY*/_command(org_id,project_id,warehouse_id,request_id,version,actor_id,operation,idem_key,request_hash,trace) VALUES(${w.orgId},${w.projectId},${w.warehouseId},${q.id},${e.version},${e.actor},${e.op},${e.key},${e.hash},${e.trace})`,q.kind));
}
function ensureProof(b:OutcomeBook,q:OutcomeRequest){
 if(q.kind==='REFUSAL'){
  if([...b.refusals.values()].some(x=>x.source===q.source&&x.id!==q.id&&x.proof===q.proof&&lastOutcome(x).op==='CONFIRMED'))d2fail(409);
 }else if([...b.postings.values()].some(x=>x.request.source===q.source&&x.request.id!==q.id&&x.request.proof===q.proof))d2fail(409);
}
async function create(tx:Transaction,w:WarehouseScope,q:OutcomeRequest,e:OutcomeEvent){
 const d=q.source,s=d.sale,common=sql`INSERT INTO /*FAMILY*/_request(id,org_id,project_id,warehouse_id,dispatch_id,reservation_id,sale_id,sale_line_id,customer_id,sku_id,base_unit_id,maker_id,expected_settlement_version,expected_resolution_version,actual_date,proof_kind,proof_reference,line_count,qty_e3,created_ms,trace)
 VALUES(${q.id},${w.orgId},${w.projectId},${w.warehouseId},${d.id},${d.reservation},${s.order},${s.id},${s.customer},${s.sku},${s.unit},${q.maker},${q.settlement},${q.resolution},${q.date},${q.kind==='REFUSAL'?'MANUAL_CUSTOMER_REFUSAL':'MANUAL_WAREHOUSE_RETURN'},${q.proof},${q.lines.length},${q.qty},${q.created},${q.trace})`;
 const row=family(common,q.kind);
 if(q.kind==='RETURN')await tx.execute({sqlite:row.sqlite.replace('trace)','trace,refusal_id)').replace(/\)$/,',?)'),postgres:row.postgres.replace('trace)','trace,refusal_id)').replace(/\)$/,',$'+(row.values.length+1)+')'),values:[...row.values,q.parent.id]});
 else await tx.execute(row);
 if(q.kind==='REFUSAL')for(const l of q.lines)await tx.execute(sql`INSERT INTO delivery_refusal_request_line(id,request_id,transit_line_id,position,qty_e3,reason) VALUES(${l.id},${q.id},${l.transitLineId},${d.transits.get(l.transitLineId)!.position},${l.qty},${l.reason})`);
 else for(const l of q.lines)await tx.execute(sql`INSERT INTO rejected_return_request_line(id,request_id,transit_line_id,position,qty_e3,refusal_line_id,lot_id) VALUES(${l.id},${q.id},${l.transitLineId},${d.transits.get(l.transitLineId)!.position},${l.qty},${l.refusalLineId},${l.lotId})`);
 await append(tx,w,q,e);
}
async function postReturn(tx:Transaction,w:WarehouseScope,q:Returned,e:OutcomeEvent,b:OutcomeBook){
 const plan=returnPlan(q),postingId=randomUUID(),sourceLineId=randomUUID(),d=q.source;
 const keys=[...new Set(plan.lines.map(x=>x.transit.layer))];
 const rows=await tx.query(boundIds(sql`SELECT id,receipt_id FROM cost_layer WHERE org_id=${w.orgId} AND project_id=${w.projectId} AND warehouse_id=${w.warehouseId} AND sku_id=${d.sale.sku} AND id IN (/*BOUND_IDS*/)`,keys));
 if(rows.length!==keys.length)d2fail(503);const original=new Map(rows.map(r=>[d2id(r.id),d2id(r.receipt_id)]));
 const p:ReturnPosting={request:q,event:e,postingId,sourceLineId,cost:plan.cost,layers:plan.lines.map(x=>{const goodsReceiptId=original.get(x.transit.layer);if(!goodsReceiptId)d2fail(503);return {...x,id:randomUUID(),request:q,event:e,goodsReceiptId,postingId};})};
 await tx.execute(sql`INSERT INTO doc_header(id,org_id,project_id,doc_type,doc_no,status,version,maker_id,approver_id) VALUES(${q.id},${w.orgId},${w.projectId},'REJECTED_RETURN',${'RTR-'+q.id},'APPROVED',1,${q.maker},${q.events[1]!.actor})`);
 await tx.execute(sql`INSERT INTO doc_line(id,org_id,project_id,header_id,line_no) VALUES(${sourceLineId},${w.orgId},${w.projectId},${q.id},1)`);
 await tx.execute(sql`INSERT INTO rejected_return_posting(request_id,org_id,project_id,warehouse_id,refusal_id,dispatch_id,posting_id,source_line_id,actor_id,proof_reference,qty_e3,cost_cents,occurred_ms,business_day,trace,request_hash) VALUES(${q.id},${w.orgId},${w.projectId},${w.warehouseId},${q.parent.id},${d.id},${postingId},${sourceLineId},${e.actor},${q.proof},${q.qty},${p.cost},${e.ms},${e.day},${e.trace},${e.hash})`);
 for(const l of p.layers)await tx.execute(sql`INSERT INTO rejected_return_post_line(returned_layer_id,request_id,refusal_line_id,transit_line_id,out_move_id,lot_id,original_layer_id,goods_receipt_id,qty_e3,before_qty,after_qty,before_cost,after_cost,cost_cents,bucket,movement_kind) VALUES(${l.id},${q.id},${l.line.refusalLineId},${l.transit.id},${l.transit.out},${l.transit.lot},${l.transit.layer},${l.goodsReceiptId},${l.line.qty},${l.before},${l.after},${l.beforeCost},${l.afterCost},${l.cost},'QUARANTINE','IN_RETURN_QUARANTINE')`);
 if(p.cost>0n){
  for(const [i,account,debit,credit] of [[1,'INVENTORY_ASSET',p.cost,0n],[2,'INVENTORY_IN_TRANSIT',0n,p.cost]] as const)await tx.execute(sql`INSERT INTO journal_line(id,posting_id,org_id,project_id,line_no,account_code,currency,debit_cents,credit_cents) VALUES(${randomUUID()},${postingId},${w.orgId},${w.projectId},${i},${account},'CNY',${debit},${credit})`);
  await tx.execute(sql`INSERT INTO journal_event(posting_id,org_id,project_id,line_count,total_cents) VALUES(${postingId},${w.orgId},${w.projectId},2,${p.cost})`);
 }
 await append(tx,w,q,e);
 await tx.execute(sql`INSERT INTO idempotency(posting_id,org_id,project_id,actor_id,operation,idem_key,request_hash) VALUES(${postingId},${w.orgId},${w.projectId},${e.actor},${RETURN_KIND},${e.key},${e.hash})`);
 await tx.execute(sql`INSERT INTO outbox(posting_id,org_id,project_id,topic) VALUES(${postingId},${w.orgId},${w.projectId},'POSTING_RECORDED')`);
 await tx.execute(sql`INSERT INTO posting_event(id,org_id,project_id,source_line_id,event_kind,occurrence,actor_id,business_day,posted_at,request_hash) VALUES(${postingId},${w.orgId},${w.projectId},${sourceLineId},${RETURN_KIND},${q.id},${e.actor},${e.day},${stamp(e.ms)},${e.hash})`);
 b.postings.set(q.id,p);return receipt(q,e,b,false);
}
async function prior(tx:Transaction,w:WarehouseScope,s:AuthenticatedSubject,kind:Kind,op:OutcomeOp,id:string|null,key:string,hash:string,b:OutcomeBook){
 const [p]=await tx.query(family(sql`SELECT request_id,version,request_hash FROM /*FAMILY*/_command WHERE org_id=${w.orgId} AND project_id=${w.projectId} AND warehouse_id=${w.warehouseId} AND actor_id=${s.userId} AND operation=${op} AND idem_key=${key}`,kind));
 if(!p)return null;if(p.request_hash!==hash||id&&id!==p.request_id)d2fail(409);
 const q=(kind==='REFUSAL'?b.refusals:b.returns).get(d2id(p.request_id));if(!q)d2fail(503);
 const e=q.events.find(x=>x.version===d2n(p,'version'));if(!e||e.hash!==hash||e.key!==key||e.actor!==s.userId||e.op!==op)d2fail(503);
 return receipt(q,e,b,true);
}
export class DeliveryOutcomes {
 constructor(readonly sessions:AuthSessions,readonly store:EvidenceFixtureStore,readonly clock:()=>number=Date.now){if(!sessions.matchesEvidenceFixture(store))throw Error('Outcome service requires bound fixture');}
 async mutate(a:D2Session,pid:string,wid:string,kind:Kind,op:OutcomeOp,target:string,body:unknown,rawKey:unknown,trace:string){
  d2id(pid);d2id(wid);d2id(target);d2id(trace);const key=d2key(rawKey);
  if(kind==='REFUSAL'&&!['REQUESTED','CONFIRMED','REJECTED','CANCELLED'].includes(op)||kind==='RETURN'&&op==='CONFIRMED')d2fail(400);
  const refInput=kind==='REFUSAL'&&op==='REQUESTED'?refusalInput(body):null,retInput=kind==='RETURN'&&op==='REQUESTED'?returnInput(body):null,decision=op!=='REQUESTED'?decisionInput(op,body):null;
  const work=(previous?:unknown)=>this.sessions.withWriteSession(a.channel,a.token,a.csrfToken,async(tx,s)=>{
   const w={orgId:s.orgId,projectId:pid,warehouseId:wid},g=await outcomeGate(tx,s,w,kind);
   const reference=op==='REQUESTED'?kind==='REFUSAL'?sql`SELECT sku_id,id AS dispatch_id FROM stock_dispatch WHERE id=${target} AND org_id=${w.orgId} AND project_id=${pid} AND warehouse_id=${wid}`:sql`SELECT sku_id,dispatch_id FROM delivery_refusal_request WHERE id=${target} AND org_id=${w.orgId} AND project_id=${pid} AND warehouse_id=${wid}`:
    family(sql`SELECT sku_id,dispatch_id FROM /*FAMILY*/_request WHERE id=${target} AND org_id=${w.orgId} AND project_id=${pid} AND warehouse_id=${wid}`,kind);
   const [r]=await tx.query(reference);if(!r)d2fail(404);
   const data=await signatureHistory(tx,w,[d2id(r.sku_id)]),d=data.sources.get(d2id(r.dispatch_id)),b=data.outcomes;
   if(!d||!b||!d.outcome)d2fail(503);if(!sourceVisible(g,s,d))d2fail(404);
   const q=op==='REQUESTED'?undefined:(kind==='REFUSAL'?b.refusals:b.returns).get(target);
   if(op!=='REQUESTED'&&!q)d2fail(503);
   if(op==='POSTED'&&q?.events[1]?.op!=='APPROVED'){
    if(!g.roles.includes('WAREHOUSE')||q?.maker===s.userId)d2fail(404);d2fail(409);
   }
   if(!await outcomeCommandEligible(tx,s,w,kind,op,d,q))d2fail(404);
   const parent=retInput?b.refusals.get(target):undefined;
   if(retInput&&!parent)d2fail(503);
   const command=refInput?{...refInput,picks:canonicalRefusal(d,refInput.picks)}:retInput?{...retInput,picks:canonicalReturn(parent!,retInput.picks)}:decision!;
   const sourceTarget=q?(q.kind==='REFUSAL'?d.id:q.parent.id):target,hash=outcomeHash(w,s.userId,kind,op,sourceTarget,q?.id??null,command);
   const old=await prior(tx,w,s,kind,op,q?.id??null,key,hash,b);if(old)return old;
   if(op==='POSTED'&&(await tx.query(sql`SELECT posting_id FROM idempotency WHERE org_id=${w.orgId} AND project_id=${pid} AND actor_id=${s.userId} AND operation=${RETURN_KIND} AND idem_key=${key}`)).length)d2fail(409);
   if(previous)throw previous;
   await lockOutcome(tx,d.id,d.outcome.version);
   const now=d2moment(this.clock);checkOutcomeTime(d,now,q?lastOutcome(q):undefined);
   const event=(version:bigint,reason:OutcomeEvent['reason']):OutcomeEvent=>({version,op,actor:s.userId,trace,ms:now.ms,day:now.day,reason,key,hash});
   if(refInput||retInput){
    const input=refInput??retInput!;eligibleSource(d,input);
    const base={id:randomUUID(),source:d,settlement:input.settlement,resolution:input.resolution,date:input.date,proof:input.proof,maker:s.userId,created:now.ms,trace,qty:qtyTotal(input.picks),events:[]};
    let fresh:OutcomeRequest;
    if(refInput){const picks=canonicalRefusal(d,refInput.picks);fresh={...base,kind:'REFUSAL',lines:picks.map(x=>({...x,id:randomUUID(),returned:0n}))};}
    else{if(!parent||!retInput||lastOutcome(parent).op!=='CONFIRMED')d2fail(422);const refs=new Map(parent.lines.map(x=>[x.id,x]));
     fresh={...base,kind:'RETURN',parent,lines:canonicalReturn(parent,retInput.picks).map(x=>({...x,id:randomUUID(),transitLineId:refs.get(x.refusalLineId)!.transitLineId}))};}
    checkActualDate(fresh,now.day);ensureProof(b,fresh);validateRemaining(fresh);
    const e=event(1n,null);await create(tx,w,fresh,e);return receipt(fresh,e,b,false);
   }
   if(!q||!decision)d2fail(503);
   const oldEvent=lastOutcome(q),post=op==='POSTED';
   if(decision.version!==oldEvent.version||(['POSTED','VOIDED'].includes(op)?oldEvent.op!=='APPROVED':oldEvent.op!=='REQUESTED'))d2fail(409);
   const e=event(oldEvent.version+1n,decision.reason);
   if(op==='CONFIRMED'||op==='APPROVED'||post){
    eligibleSource(d,q);if(post&&(decision.settlement!==q.settlement||decision.resolution!==q.resolution))d2fail(409);
    if(!await outcomeActorsCurrent(tx,w,q,post))d2fail(422);
    checkActualDate(q,now.day);ensureProof(b,q);validateRemaining(q);
    if(post){if(q.kind!=='RETURN')d2fail(503);return postReturn(tx,w,q,e,b);}
   }
   await append(tx,w,q,e);return receipt(q,e,b,false);
  });
  try{return await work();}catch(e){if(!isUniqueViolation(e))throw e;return work(e);}
 }
}
