import {randomUUID} from 'node:crypto';
import type {AuthSessions} from '../../session.js';
import type {Transaction} from '../../connection.js';
import {isUniqueViolation} from '../../connection.js';
import {sql} from '../../sql.js';
import {d2fail,d2id,d2key,d2moment,d2enum,d2page,type D2Session} from '../compliance-rule.js';
import {paperInput,decisionInput,hashCommand,amountDto,i23Operations,type Operation} from './input.js';
import {paperRequest,projects,requireInvoiceSchema,validateRed,validParty,last,ticket,type PaperRecord} from './facts.js';
import {append,decide,invoiceGrant,invoiceActionCandidates,prior,receipt,type EventContext} from './workflow.js';
type PaperCandidate=ReturnType<typeof paperInput>;
function issuer(org:string,p:{direction:'PURCHASE'|'SALES';partyId:string}){
 return p.direction==='PURCHASE'?{issuerId:p.partyId,recipientId:org}:{issuerId:org,recipientId:p.partyId};
}
async function availability(tx:Transaction,org:string,p:PaperCandidate|PaperRecord,now:{ms:bigint;day:string}){
 if(p.issueDate>now.day)d2fail(422);
 for(const id of projects(p))await validParty(tx,org,id,p.partyId,p.direction,now.day);
 const ids=issuer(org,p);
 if((await tx.query(sql`SELECT request_id FROM invoice_record WHERE org_id=${org} AND issuer_id=${ids.issuerId} AND invoice_type=${p.invoiceType} AND invoice_number=${p.invoiceNumber} AND invoice_code=${p.invoiceCode}`)).length)d2fail(409);
 if(p.paperKind==='RED')await validateRed(tx,org,p,now.ms);
}
async function create(tx:Transaction,id:string,p:PaperCandidate,c:EventContext){
 const {issuerId,recipientId}=issuer(c.org,p);
 await tx.execute(sql`INSERT INTO invoice_record_request(id,org_id,party_id,issuer_id,recipient_id,direction,paper_kind,invoice_type,invoice_number,invoice_code,issue_date,red_invoice_ref,maker_id,created_ms,trace,line_count,gross_cents,net_cents,tax_cents)
 VALUES(${id},${c.org},${p.partyId},${issuerId},${recipientId},${p.direction},${p.paperKind},${p.invoiceType},${p.invoiceNumber},${p.invoiceCode},${p.issueDate},${p.redInvoiceRef},${c.actor},${c.ms},${c.trace},${p.rows.length},${p.grossCents},${p.netCents},${p.taxCents})`);
 for(const [i,l] of p.rows.entries())await tx.execute(sql`INSERT INTO invoice_record_line(id,org_id,request_id,project_id,position,tax_rate_bps,gross_cents,net_cents,tax_cents,red_of_line_id) VALUES(${randomUUID()},${c.org},${id},${l.projectId},${i+1},${l.taxRateBps},${l.grossCents},${l.netCents},${l.taxCents},${l.redOfLineId})`);
 await append(tx,'RECORD',id,1n,'REQUESTED',c);
}
export class PaperInvoices {
 constructor(readonly sessions:AuthSessions,readonly clock:()=>number=Date.now){}
 async request(session:D2Session,body:unknown,rawKey:unknown,trace:string){
  d2id(trace);const p=paperInput(body),key=d2key(rawKey),hash=hashCommand(p);
  const run=(retry:boolean)=>this.sessions.withWriteSession(session.channel,session.token,session.csrfToken,async(tx,s)=>{
   await requireInvoiceSchema(tx);const pids=projects(p);await invoiceGrant(tx,s,pids,'RECORD','REQUESTED');
   const previous=await prior(tx,'RECORD',s,'REQUESTED',key,hash);if(previous){const q=await paperRequest(tx,s.orgId,previous.id);await invoiceGrant(tx,s,projects(q),'RECORD','REQUESTED');return receipt(q,previous.version,true);}
   if(retry)d2fail(409);
   const now=d2moment(this.clock);await availability(tx,s.orgId,p,now);
   const id=randomUUID(),c={...now,org:s.orgId,actor:s.userId,trace,key,hash,reason:null};
   await create(tx,id,p,c);return receipt(await paperRequest(tx,s.orgId,id),1n);
  });
  try{return await run(false);}catch(e){if(!isUniqueViolation(e))throw e;return run(true);}
 }
 async change(session:D2Session,id:string,op:Exclude<Operation,'REQUESTED'>,body:unknown,rawKey:unknown,trace:string){
  d2id(id);d2id(trace);const p=decisionInput(op,body),key=d2key(rawKey),hash=hashCommand({id,op,p});
  const run=(retry:boolean)=>this.sessions.withWriteSession(session.channel,session.token,session.csrfToken,async(tx,s)=>{
   await requireInvoiceSchema(tx);const q=await paperRequest(tx,s.orgId,id),pids=projects(q),before=last(q);
   await invoiceGrant(tx,s,pids,'RECORD','READ');
   const approver=q.events.find(e=>e.op==='APPROVED')?.actor;
   await invoiceGrant(tx,s,pids,'RECORD',op,q.maker,approver);
   const previous=await prior(tx,'RECORD',s,op,key,hash,id);if(previous)return receipt(q,previous.version,true);
   if(retry)d2fail(409);
   const now=d2moment(this.clock);await decide(tx,s,'RECORD',pids,q,op,p.version,now.ms);
   if(op==='APPROVED'||op==='POSTED')await availability(tx,s.orgId,q,now);
   const version=before.version+1n,c={...now,org:s.orgId,actor:s.userId,trace,key,hash,reason:p.reason};
   await append(tx,'RECORD',id,version,op,c);
   if(op==='POSTED')await tx.execute(sql`INSERT INTO invoice_record(request_id,org_id,issuer_id,invoice_type,invoice_number,invoice_code,poster_id,posted_ms,book_day,trace) VALUES(${id},${s.orgId},${q.issuerId},${q.invoiceType},${q.invoiceNumber},${q.invoiceCode},${s.userId},${now.ms},${now.day},${trace})`);
   return receipt(await paperRequest(tx,s.orgId,id),version);
  });
  try{return await run(false);}catch(e){if(!isUniqueViolation(e))throw e;return run(true);}
 }
 async list(session:D2Session,limit:number,after:string,status?:string){
  d2page(limit);if(after)d2id(after);const wanted=status===undefined?'':d2enum(status,i23Operations);
  return this.sessions.withReadSession(session.channel,session.token,async(tx,s)=>{
   await requireInvoiceSchema(tx);
   // Never use a partial project permission to discover an organization's whole
   // multi-project invoice. Filter before LIMIT; the cursor is a visible ID.
   const roles=await tx.query(sql`SELECT ur.role_code FROM user_role ur JOIN role_permission rp ON rp.role_code=ur.role_code WHERE ur.org_id=${s.orgId} AND ur.user_id=${s.userId} AND rp.permission_code='invoice.register.read' AND ur.role_code IN ('OWNER','FINANCE')`);
   if(!roles.length)d2fail(404);
   const rows=await tx.query(sql`SELECT r.id FROM invoice_record_request r JOIN invoice_record_event e ON e.request_id=r.id AND e.version=(SELECT MAX(ev.version) FROM invoice_record_event ev WHERE ev.request_id=r.id)
    WHERE r.org_id=${s.orgId} AND r.id>${after} AND (${wanted}='' OR e.operation=${wanted})
    AND EXISTS(SELECT 1 FROM user_role ur JOIN role_permission rp ON rp.role_code=ur.role_code WHERE ur.org_id=r.org_id AND ur.user_id=${s.userId} AND rp.permission_code='invoice.register.read'
     AND (ur.role_code='OWNER' OR (ur.role_code='FINANCE' AND NOT EXISTS(SELECT 1 FROM invoice_record_line l WHERE l.request_id=r.id AND NOT EXISTS(SELECT 1 FROM project_member pm WHERE pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=l.project_id)))))
    ORDER BY r.id LIMIT ${limit+1}`);
   const items=[];
   for(const row of rows.slice(0,limit)){
    const q=await paperRequest(tx,s.orgId,d2id(row.id)),pids=projects(q),e=last(q);
    await invoiceGrant(tx,s,pids,'RECORD','READ');
    const reviewer=q.events.find(x=>x.op==='APPROVED')?.actor,candidates=await invoiceActionCandidates(tx,s,pids,'RECORD',q);
    items.push({...receipt(q,e.version),direction:q.direction,paperKind:q.paperKind,partyId:q.partyId,invoiceType:q.invoiceType,invoiceNumber:q.invoiceNumber,invoiceCode:q.invoiceCode||null,issueDate:q.issueDate,
     ...amountDto(q),projectCount:pids.length,makerId:q.maker,reviewerId:reviewer??null,...candidates});
   }
   return {items,nextAfter:rows.length>limit?items.at(-1)!.id:null};
  });
 }
 async detail(session:D2Session,id:string){
  d2id(id);return this.sessions.withReadSession(session.channel,session.token,async(tx,s)=>{
   await requireInvoiceSchema(tx);const q=await paperRequest(tx,s.orgId,id);await invoiceGrant(tx,s,projects(q),'RECORD','READ');
   const e=last(q);return {...receipt(q,e.version),direction:q.direction,paperKind:q.paperKind,partyId:q.partyId,invoiceType:q.invoiceType,invoiceNumber:q.invoiceNumber,invoiceCode:q.invoiceCode||null,issueDate:q.issueDate,redInvoiceRef:q.redInvoiceRef,...amountDto(q),lines:q.rows.map(l=>({id:l.id,projectId:l.projectId,taxRateBps:String(l.taxRateBps),redOfLineId:l.redOfLineId,...amountDto(l)}))};
  });
 }
 async projectList(session:D2Session,pid:string,limit:number,after:string){
  d2id(pid);if(after)d2id(after);return this.sessions.withReadSession(session.channel,session.token,async(tx,s)=>{
   await requireInvoiceSchema(tx);await invoiceGrant(tx,s,[pid],'RECORD','READ');
   const rows=await tx.query(sql`SELECT l.id,l.gross_cents,l.net_cents,l.tax_cents,l.tax_rate_bps,l.request_id,r.direction,r.paper_kind,r.invoice_type,r.invoice_number,r.invoice_code,r.issue_date,r.party_id,l.red_of_line_id FROM invoice_record_line l JOIN invoice_record p ON p.request_id=l.request_id JOIN invoice_record_request r ON r.id=l.request_id WHERE l.org_id=${s.orgId} AND l.project_id=${pid} AND l.id>${after} ORDER BY l.id LIMIT ${limit+1}`);
   const items=[];for(const r of rows.slice(0,limit)){
    const id=d2id(r.id),blue=r.paper_kind==='BLUE',amount=blue?await ticket(tx,{orgId:s.orgId,projectId:pid},id):null;
    items.push({id,recordId:d2id(r.request_id),projectId:pid,direction:r.direction,paperKind:r.paper_kind,invoiceType:r.invoice_type,invoiceNumber:r.invoice_number,invoiceCode:r.invoice_code||null,issueDate:r.issue_date,partyId:r.party_id,taxRateBps:String(r.tax_rate_bps),grossCents:String(r.gross_cents),netCents:String(r.net_cents),taxCents:String(r.tax_cents),redOfLineId:r.red_of_line_id,matched:amount?amountDto(amount.matched):null,remaining:amount?amountDto(amount.remaining):null,notActualTaxControl:true});
   }
   return {items,nextAfter:rows.length>limit?items.at(-1)!.id:null};
  });
 }
}
