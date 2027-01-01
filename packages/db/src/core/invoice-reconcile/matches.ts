import {randomUUID} from 'node:crypto';
import type {AuthSessions} from '../../session.js';
import type {Transaction} from '../../connection.js';
import {isUniqueViolation} from '../../connection.js';
import {sql} from '../../sql.js';
import {d2fail,d2id,d2key,d2moment,type D2Session} from '../compliance-rule.js';
import {matchInput,decisionInput,hashCommand,amountDto,type Operation} from './input.js';
import {matchRequest,requireInvoiceSchema,last,validateMatch,matchedForItem,type MatchRecord} from './facts.js';
import {append,decide,invoiceGrant,invoiceActionCandidates,prior,receipt,type EventContext,type Family} from './workflow.js';
import {invoiceItem,type Scope,type InvoiceFinanceSources} from './finance.js';
import {subtractInvoiceAmount} from '@xph/domain';
type MatchCandidate=ReturnType<typeof matchInput>;
const family=(q:{kind:'MATCH'|'REVERSE'}):Family=>q.kind==='MATCH'?'MATCH':'REVERSE';
async function create(tx:Transaction,w:Scope,id:string,p:MatchCandidate,c:EventContext){
 await tx.execute(sql`INSERT INTO invoice_match_request(id,org_id,project_id,maker_id,kind,line_count,created_ms,trace) VALUES(${id},${w.orgId},${w.projectId},${c.actor},${p.kind},${p.rows.length},${c.ms},${c.trace})`);
 for(const [i,l] of p.rows.entries())await tx.execute(sql`INSERT INTO invoice_match_line(id,org_id,project_id,request_id,position,invoice_line_id,item_kind,ar_id,ap_id,expected_source_version,gross_cents,net_cents,tax_cents,reversal_of_line_id)
 VALUES(${randomUUID()},${w.orgId},${w.projectId},${id},${i+1},${l.invoiceLineId},${l.itemKind},${l.itemKind==='AR'?l.itemId:null},${l.itemKind==='AP'?l.itemId:null},${l.expectedSourceVersion},${l.grossCents},${l.netCents},${l.taxCents},${l.reversalOfLineId})`);
 await append(tx,'MATCH',id,1n,'REQUESTED',c);
}
export class InvoiceMatches{
 constructor(readonly sessions:AuthSessions,readonly finance:InvoiceFinanceSources,readonly clock:()=>number=Date.now){}
 async request(session:D2Session,pid:string,body:unknown,rawKey:unknown,trace:string,original?:string){
  d2id(pid);d2id(trace);if(original!==undefined)d2id(original);
  const p=matchInput(body),key=d2key(rawKey),hash=hashCommand({pid,p,original:original??null});
  if((p.kind==='REVERSE')!==(original!==undefined))d2fail(422);
  const run=(retry:boolean)=>this.sessions.withWriteSession(session.channel,session.token,session.csrfToken,async(tx,s)=>{
   await requireInvoiceSchema(tx);const w={orgId:s.orgId,projectId:pid};await invoiceGrant(tx,s,[pid],family(p),'REQUESTED');
   if(original){
    const source=await matchRequest(tx,w,original);if(source.kind!=='MATCH'||last(source).op!=='POSTED'||p.rows.some(l=>!source.rows.some(k=>k.id===l.reversalOfLineId)))d2fail(422);
   }
   const previous=await prior(tx,'MATCH',s,'REQUESTED',key,hash);
   if(previous){const q=await matchRequest(tx,w,previous.id);await invoiceGrant(tx,s,[pid],family(q),'REQUESTED');return receipt(q,previous.version,true);}
   if(retry)d2fail(409);
   const now=d2moment(this.clock);await validateMatch(tx,w,p,this.finance,now.ms);
   const id=randomUUID(),ctx={...now,org:s.orgId,actor:s.userId,trace,key,hash,reason:null};
   await create(tx,w,id,p,ctx);return receipt(await matchRequest(tx,w,id),1n);
  });
  try{return await run(false);}catch(e){if(!isUniqueViolation(e))throw e;return run(true);}
 }
 async change(session:D2Session,pid:string,id:string,op:Exclude<Operation,'REQUESTED'>,body:unknown,rawKey:unknown,trace:string){
  d2id(pid);d2id(id);d2id(trace);const p=decisionInput(op,body),key=d2key(rawKey),hash=hashCommand({pid,id,op,p});
  const run=(retry:boolean)=>this.sessions.withWriteSession(session.channel,session.token,session.csrfToken,async(tx,s)=>{
   await requireInvoiceSchema(tx);const w={orgId:s.orgId,projectId:pid},q=await matchRequest(tx,w,id),f=family(q);
   await invoiceGrant(tx,s,[pid],f,'READ');await invoiceGrant(tx,s,[pid],f,op,q.maker,q.events.find(e=>e.op==='APPROVED')?.actor);
   const old=await prior(tx,'MATCH',s,op,key,hash,id);if(old)return receipt(q,old.version,true);if(retry)d2fail(409);
   const now=d2moment(this.clock);await decide(tx,s,f,[pid],q,op,p.version,now.ms);
   const locks=op==='POSTED'||op==='APPROVED'?await validateMatch(tx,w,q,this.finance,now.ms):[];
   const version=last(q).version+1n,ctx={...now,org:s.orgId,actor:s.userId,trace,key,hash,reason:p.reason};
   await append(tx,'MATCH',id,version,op,ctx);
   if(op==='POSTED'){
    for(const l of q.rows){
     if(q.kind==='MATCH')await tx.execute(sql`INSERT INTO invoice_match_post_line(line_id,org_id,project_id,request_id) VALUES(${l.id},${w.orgId},${pid},${id})`);
     else await tx.execute(sql`INSERT INTO invoice_match_reversal(line_id,org_id,project_id,request_id,original_line_id) VALUES(${l.id},${w.orgId},${pid},${id},${l.reversalOfLineId})`);
    }
    await tx.execute(sql`INSERT INTO invoice_match_posting(request_id,org_id,project_id,poster_id,posted_ms,book_day,trace) VALUES(${id},${w.orgId},${pid},${s.userId},${now.ms},${now.day},${trace})`);
    await this.finance.advanceOpenItems(tx,w,locks,now.ms);
   }
   return receipt(await matchRequest(tx,w,id),version);
  });
  try{return await run(false);}catch(e){if(!isUniqueViolation(e))throw e;return run(true);}
 }
 async read(session:D2Session,pid:string,id:string|undefined,limit:number,after:string){
  d2id(pid);if(id)d2id(id);if(after)d2id(after);
  return this.sessions.withReadSession(session.channel,session.token,async(tx,s)=>{
   await requireInvoiceSchema(tx);const w={orgId:s.orgId,projectId:pid};await invoiceGrant(tx,s,[pid],'MATCH','READ');
   const shape=async(q:MatchRecord)=>({...receipt(q,last(q).version),kind:q.kind,projectId:pid,...await invoiceActionCandidates(tx,s,[pid],family(q),q),lines:q.rows.map(l=>({id:l.id,invoiceLineId:l.invoiceLineId,itemKind:l.itemKind,itemId:l.itemId,expectedSourceVersion:String(l.expectedSourceVersion),reversalOfLineId:l.reversalOfLineId,...amountDto(l)}))});
   if(id){const q=await matchRequest(tx,w,id);await invoiceGrant(tx,s,[pid],family(q),'READ');return shape(q);}
   const rows=await tx.query(sql`SELECT id FROM invoice_match_request WHERE org_id=${s.orgId} AND project_id=${pid} AND id>${after} ORDER BY id LIMIT ${limit+1}`);
   const items=[];for(const r of rows.slice(0,limit)){const q=await matchRequest(tx,w,d2id(r.id));await invoiceGrant(tx,s,[pid],family(q),'READ');items.push(await shape(q));}
   return {items,nextAfter:rows.length>limit?items.at(-1)!.id:null};
  });
 }
 async source(session:D2Session,pid:string,kind:'AR'|'AP',id:string){
  d2id(pid);d2id(id);return this.sessions.withReadSession(session.channel,session.token,async(tx,s)=>{
   await requireInvoiceSchema(tx);await invoiceGrant(tx,s,[pid],'MATCH','READ');
   const w={orgId:s.orgId,projectId:pid},ref={kind,id},f=await invoiceItem(tx,w,ref,this.finance),matched=await matchedForItem(tx,w,ref);
   let available;try{available=subtractInvoiceAmount(f.effective,matched);}catch{d2fail(503);}
   return {id,itemKind:kind,projectId:pid,partyId:f.partyId,taxRateBps:String(f.taxRateBps),sourceVersion:String(f.sourceVersion),original:amountDto(f.original),recognized:amountDto(f.effective),matched:amountDto(matched),available:amountDto(available),cashAllocatedCents:String(f.cashAllocated),outstandingCents:String(f.outstanding),invoiceAllowanceIndependentOfCash:true};
  });
 }
}
