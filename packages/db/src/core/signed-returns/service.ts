import {hasCashSchema} from '../cash-allocation/balances.js';
import {lockOpenItems,advanceOpenItems,type GuardLock} from '../cash-allocation/guards.js';
import {randomUUID} from 'node:crypto';
import type {AuthSessions} from '../../session.js';
import type {Transaction} from '../../connection.js';
import {isUniqueViolation} from '../../connection.js';
import {authorize,loadEnabledSubject,type AuthenticatedSubject} from '../../authorization.js';
import {sql} from '../../sql.js';
import {d2fail,d2id,d2key,d2n,d2moment,d2page,type D2Session,type Row} from '../compliance-rule.js';
import type {EvidenceFixtureStore} from '../evidence-storage.js';
import type {WarehouseScope} from '../reservation-ledger.js';
import {idPage} from '../outcome-read.js';
import {hashCommand,stamp} from '../reservation-policy.js';
import {checkTime} from '../signature-facts.js';
import {signatureVisible} from '../signature-write.js';
import {hasSignedReturns} from './schema.js';
import {requestBody,decisionBody,requestKind,original,originOf,snapshot,amount,type Kind,type Op} from './facts.js';
import {readConsumption} from './consumption.js';
import {postSigned} from './post.js';

async function reader(tx:Transaction,s:AuthenticatedSubject,w:WarehouseScope){
 const g=await authorize(tx,s,{action:'delivery.signedReturn.read',orgId:w.orgId,projectIds:[w.projectId],warehouseIds:[w.warehouseId]});
 if(!g||!await hasSignedReturns(tx))d2fail(404);return g;
}
async function allowed(tx:Transaction,s:AuthenticatedSubject,w:WarehouseScope,kind:Kind,op:Op,maker?:string,owner?:string){
 const request=op==='REQUESTED'||op==='CANCELLED';
 const action=request?'delivery.signedReturn.request':op==='POSTED'?'delivery.signedReturn.post':'delivery.signedReturn.review';
 const g=await authorize(tx,s,{action,orgId:w.orgId,projectIds:[w.projectId],warehouseIds:[w.warehouseId],...(maker?{makerId:maker}:{}),...(owner?{approverId:owner}:{})});
 return !!g&&(!request||g.roles.includes(kind==='PHYSICAL_RETURN'?'WAREHOUSE':'FINANCE'))&&(op!=='CANCELLED'||s.userId===maker);
}
const opKind=(k:Kind)=>k==='PHYSICAL_RETURN'?'SIGNED_RETURN_POSTED':'SIGNED_VALUE_CORRECTION_POSTED';
function receipt(id:string,source:string,kind:Kind,op:Op,version:bigint,replayed:boolean,posting?:unknown){
 return {id,signatureId:source,kind,version:String(version),operation:op,status:op==='REQUESTED'?'PENDING':op,...(posting?{postingId:d2id(posting)}:{}),replayed};
}
export class SignedReturns{
 constructor(readonly sessions:AuthSessions,store:EvidenceFixtureStore,readonly clock:()=>number=Date.now){if(!sessions.matchesEvidenceFixture(store))throw Error('Signed returns need bound fixture');}
 async mutate(a:D2Session,pid:string,wid:string,op:Op,target:string,body:unknown,rawKey:unknown,trace:string){
  d2id(pid);d2id(wid);d2id(target);d2id(trace);const key=d2key(rawKey),input=op==='REQUESTED'?requestBody(body):null,decision=op==='REQUESTED'?null:decisionBody(body,op);
  const work=(retry?:unknown)=>this.sessions.withWriteSession(a.channel,a.token,a.csrfToken,async(tx,s)=>{
   const w={orgId:s.orgId,projectId:pid,warehouseId:wid},grant=await reader(tx,s,w);
   const [q]=input?[]:await tx.query(sql`SELECT * FROM signed_return_request WHERE id=${target} AND org_id=${s.orgId} AND project_id=${pid} AND warehouse_id=${wid}`);
   if(!input&&!q)d2fail(404);
   const signature=input?target:d2id(q!.signature_id),kind=input?.kind??q!.kind as Kind,o=await original(tx,w,signature);
   if(!signatureVisible(grant,s,o.request.source))d2fail(404);
   const events=q?await tx.query(sql`SELECT * FROM signed_return_event WHERE request_id=${target} ORDER BY version`):[],last=events.at(-1),
    maker=q?d2id(q.maker_id):undefined,owner=events[1]?.operation==='APPROVED'?d2id(events[1].actor_id):undefined;
   if(!await allowed(tx,s,w,kind,op,maker,owner))d2fail(404);
   const hash=hashCommand([w,s.userId,op,target,input??decision]);
   const [seen]=await tx.query(sql`SELECT c.*,h.posting_id FROM signed_return_command c LEFT JOIN signed_return_posting h ON c.operation='POSTED' AND h.request_id=c.request_id WHERE c.org_id=${w.orgId} AND c.project_id=${pid} AND c.warehouse_id=${wid} AND c.actor_id=${s.userId} AND c.operation=${op} AND c.idem_key=${key}`);
   if(seen){if(seen.request_hash!==hash)d2fail(409);return receipt(d2id(seen.request_id),signature,kind,op,d2n(seen,'version'),true,seen.posting_id);}
   if(op==='POSTED'&&(await tx.query(sql`SELECT posting_id FROM idempotency WHERE org_id=${w.orgId} AND project_id=${pid} AND actor_id=${s.userId} AND operation=${opKind(kind)} AND idem_key=${key}`)).length)d2fail(409);
   if(retry)throw retry;
   const source=originOf(o),current=await snapshot(tx,source,true),now=d2moment(this.clock);
   checkTime(o.request.source,now,o.event);if(now.ms<current.lastMs)d2fail(409);
   let cashLocks:readonly GuardLock[]=[];if(op==='POSTED'&&o.receivableId&&await hasCashSchema(tx))cashLocks=await lockOpenItems(tx,w,[{kind:'AR',id:o.receivableId}],now.ms);
   const id=input?randomUUID():target,v=input?1n:decision!.version+1n;
   let plan:ReturnType<typeof amount>|undefined;
   if(input){
    if(input.expected!==current.version)d2fail(409);if(input.date<o.request.actualDate||input.date>now.day)d2fail(422);
    amount(source,current.history,requestKind(kind,input.picks),await readConsumption(tx,w,o.receivableId));
    await tx.execute(sql`INSERT INTO signed_return_request(id,org_id,project_id,warehouse_id,signature_id,original_posting_id,customer_id,sku_id,sale_line_id,maker_id,trace,kind,expected_version,actual_date,proof_reference,line_count,created_ms) VALUES(${id},${w.orgId},${pid},${wid},${signature},${o.postingId},${o.request.source.sale.customer},${o.request.source.sale.sku},${o.request.source.sale.id},${s.userId},${trace},${kind},${input.expected},${input.date},${input.proof},${input.picks.length},${now.ms})`);
    for(const l of input.picks)await tx.execute(sql`INSERT INTO signed_return_request_line(request_id,signature_id,transit_line_id,lot_id,qty_e3) VALUES(${id},${signature},${l.id},${l.lotId},${l.qty})`);
   }else{
    if(!q||!last||!decision)d2fail(503);
    if(d2n(last,'version')!==decision.version||((op==='APPROVED'||op==='REJECTED'||op==='CANCELLED')?last.operation!=='REQUESTED':last.operation!=='APPROVED'))d2fail(409);
    if(op==='POSTED'||op==='APPROVED'){
     if(d2n(q,'expected_version')!==current.version||op==='POSTED'&&decision.expected!==current.version)d2fail(409);
     const m=await loadEnabledSubject(tx,s.orgId,maker!);if(!m||!await allowed(tx,m,w,kind,'REQUESTED'))d2fail(409);
     if(op==='POSTED'){
      const ow=await loadEnabledSubject(tx,s.orgId,owner!);if(!ow||!await allowed(tx,ow,w,kind,'APPROVED',maker))d2fail(409);
      const [dupe]=await tx.query(sql`SELECT request_id FROM signed_return_posting WHERE signature_id=${signature} AND proof_reference=${String(q.proof_reference)}`);if(dupe)d2fail(409);
     }
     const ls=await tx.query(sql`SELECT * FROM signed_return_request_line WHERE request_id=${target} ORDER BY transit_line_id`);
     if(BigInt(ls.length)!==d2n(q,'line_count'))d2fail(503);
     plan=amount(source,current.history,requestKind(kind,ls.map(l=>({id:d2id(l.transit_line_id),lotId:d2id(l.lot_id),qty:d2n(l,'qty_e3')}))),await readConsumption(tx,w,o.receivableId));
    }
   }
   await tx.execute(sql`INSERT INTO signed_return_event(request_id,actor_id,trace,operation,version,occurred_ms,business_day,reason) VALUES(${id},${s.userId},${trace},${op},${v},${now.ms},${now.day},${decision?.reason??null})`);
   await tx.execute(sql`INSERT INTO signed_return_command(request_id,org_id,project_id,warehouse_id,actor_id,trace,operation,version,idem_key,request_hash) VALUES(${id},${s.orgId},${pid},${wid},${s.userId},${trace},${op},${v},${key},${hash})`);
   if(op==='POSTED'){if(!q||!plan||!owner)d2fail(503);await postSigned(tx,w,q,o,owner,s.userId,trace,key,hash,now,plan);if(cashLocks.length)await advanceOpenItems(tx,w,cashLocks,now.ms);}
   const [sealed]=op==='POSTED'?await tx.query(sql`SELECT posting_id FROM signed_return_posting WHERE request_id=${id}`):[];
   return receipt(id,signature,kind,op,v,false,sealed?.posting_id);
  });
  try{return await work();}catch(e){if(isUniqueViolation(e))return work(e);throw e;}
 }
 async read(a:D2Session,pid:string,wid:string,sources:boolean,id?:string,limit=50,after=''){
  d2id(pid);d2id(wid);d2page(limit);if(id)d2id(id);if(after)d2id(after);
  return this.sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
   const w={orgId:s.orgId,projectId:pid,warehouseId:wid},g=await reader(tx,s,w),own=g.roles.every(x=>x==='SALESPERSON')?s.userId:'';
   const query=sources?sql`SELECT h.request_id AS id FROM delivery_signature_posting h JOIN s19_dispatch_source src ON src.dispatch_id=h.dispatch_id WHERE h.org_id=${w.orgId} AND h.project_id=${pid} AND h.warehouse_id=${wid} AND (${own}='' OR src.requester_id=${own})`:
    sql`SELECT q.id FROM signed_return_request q JOIN delivery_signature_posting h ON h.request_id=q.signature_id JOIN s19_dispatch_source src ON src.dispatch_id=h.dispatch_id WHERE q.org_id=${w.orgId} AND q.project_id=${pid} AND q.warehouse_id=${wid} AND (${own}='' OR src.requester_id=${own})`;
   const page=await idPage(tx,query,id,limit,after),items=[];
   const financial=g.roles.some(r=>r==='OWNER'||r==='FINANCE')&&!!await authorize(tx,s,{action:'project.ledger.read',orgId:w.orgId,projectIds:[pid]});
   for(const row of page.rows){
    const k=d2id(row.id),[q]=sources?[]:await tx.query(sql`SELECT r.*,e.operation,e.version,e.occurred_ms FROM signed_return_request r JOIN signed_return_event e ON e.request_id=r.id WHERE r.id=${k} ORDER BY e.version DESC LIMIT 1`);
    if(!sources&&!q)d2fail(503);const sig=sources?k:d2id(q!.signature_id),o=await original(tx,w,sig),source=originOf(o),c=await snapshot(tx,source),now=d2moment(this.clock);
    checkTime(o.request.source,now,o.event);if(c.lastMs>now.ms)d2fail(409);
    const common={id:k,signatureId:sig,projectId:pid,warehouseId:wid,customerId:o.request.source.sale.customer,skuId:o.request.source.sale.sku,correctionVersion:String(c.version)};
    if(sources)items.push({...common,actualReceiptDate:o.request.actualDate,allocations:source.fragments.map(f=>({transitLineId:f.id,lotId:f.lotId,signedBaseQtyE3:String(f.qty),remainingReturnBaseQtyE3:String(f.qty-(c.history.physical.get(f.id)??0n))})),...(financial?{originalGrossCents:String(source.gross),recognizedNetCents:String(source.gross-c.physicalGross-c.valueGross)}:{})});
    else {
     const [h]=await tx.query(sql`SELECT * FROM signed_return_posting WHERE request_id=${k}`),lines=await tx.query(sql`SELECT * FROM signed_return_request_line WHERE request_id=${k} ORDER BY transit_line_id`),r=q as Row;
     items.push({...common,kind:r.kind,status:r.operation==='REQUESTED'?'PENDING':r.operation,version:String(d2n(r,'version')),actualDate:r.actual_date,proofReference:r.proof_reference,updatedAt:stamp(d2n(r,'occurred_ms')),allocations:lines.map(l=>({transitLineId:l.transit_line_id,lotId:l.lot_id,returnedBaseQtyE3:String(d2n(l,'qty_e3'))})),...(h?{postingId:h.posting_id,priorCorrectionId:h.prior_correction_id,...(financial?{grossCents:String(d2n(h,'gross_cents')),netCents:String(d2n(h,'net_cents')),taxCents:String(d2n(h,'tax_cents')),costCents:String(d2n(h,'cost_cents'))}:{})}:{})});
    }
   }
   return id?{item:items[0]}:{items,total:page.total};
  });
 }
}
