import type {Transaction} from '../../connection.js';
import {sql} from '../../sql.js';
import {authorize,loadEnabledSubject,type AuthenticatedSubject} from '../../authorization.js';
import type {ActionCode} from '../../role-catalog.js';
import {d2fail,d2id,d2n} from '../compliance-rule.js';
import type {Operation,Reason} from './input.js';
import {last,type Event} from './facts.js';
export type Family='RECORD'|'MATCH'|'REVERSE';
const action=(family:Family,op:Operation|'READ'):ActionCode=>{
 const prefix=family==='RECORD'?'invoice.register':family==='MATCH'?'invoice.match':'invoice.match.reverse';
 const suffix=op==='READ'?'read':op==='REQUESTED'||op==='CANCELLED'?'request':op==='POSTED'?'post':'review';
 return (prefix+'.'+suffix) as ActionCode;
};
export async function invoiceGrant(tx:Transaction,s:AuthenticatedSubject,pids:readonly string[],family:Family,op:Operation|'READ',maker?:string,approver?:string) {
 if(!await authorize(tx,s,{action:action(family,op),orgId:s.orgId,projectIds:pids,...(maker!==undefined?{makerId:maker}:{}),...(approver!==undefined?{approverId:approver}:{})}))d2fail(404);
 if(op==='CANCELLED'&&maker!==s.userId)d2fail(404);
}
/** Presentation candidates only. Actual decision commands independently
 * re-check versions, current source amounts and all transaction invariants. */
export async function invoiceActionCandidates(tx:Transaction,s:AuthenticatedSubject,pids:readonly string[],family:Family,q:{maker:string;events:readonly Event[]}){
 const op=last(q).op,none={reviewCandidate:false,postCandidate:false};
 if(op!=='REQUESTED'&&op!=='APPROVED')return none;
 const scope={orgId:s.orgId,projectIds:pids},maker=await loadEnabledSubject(tx,s.orgId,q.maker);
 if(!maker||!await authorize(tx,maker,{action:action(family,'REQUESTED'),...scope}))return none;
 if(op==='REQUESTED')return {...none,reviewCandidate:!!await authorize(tx,s,{action:action(family,'APPROVED'),...scope,makerId:q.maker})};
 const reviewer=q.events.find(e=>e.op==='APPROVED')?.actor;if(!reviewer)return none;
 const owner=await loadEnabledSubject(tx,s.orgId,reviewer);
 if(!owner||!await authorize(tx,owner,{action:action(family,'APPROVED'),...scope,makerId:q.maker}))return none;
 return {...none,postCandidate:!!await authorize(tx,s,{action:action(family,'POSTED'),...scope,makerId:q.maker,approverId:reviewer})};
}
export async function decide(tx:Transaction,s:AuthenticatedSubject,family:Family,pids:readonly string[],q:{maker:string;events:readonly Event[]},op:Operation,version:bigint,ms:bigint){
 const before=last(q),owner=q.events.find(e=>e.op==='APPROVED')?.actor;
 if(op==='POSTED'&&!owner){await invoiceGrant(tx,s,pids,family,'READ');d2fail(409);}
 await invoiceGrant(tx,s,pids,family,op,q.maker,owner);
 if(before.version!==version||ms<before.ms||(op==='VOIDED'||op==='POSTED'?before.op!=='APPROVED':before.op!=='REQUESTED'))d2fail(409);
 if(op==='APPROVED'||op==='POSTED'){
  const m=await loadEnabledSubject(tx,s.orgId,q.maker);
  if(!m)d2fail(422);
  await invoiceGrant(tx,m,pids,family,'REQUESTED');
  if(op==='POSTED'){
   const approver=owner?await loadEnabledSubject(tx,s.orgId,owner):null;if(!approver)d2fail(422);
   await invoiceGrant(tx,approver,pids,family,'APPROVED',q.maker);
  }
 }
}
export type EventContext={org:string;actor:string;trace:string;ms:bigint;day:string;key:string;hash:string;reason:Reason|null};
export async function append(tx:Transaction,record:'RECORD'|'MATCH',id:string,version:bigint,op:Operation,c:EventContext){
 if(record==='RECORD'){
  await tx.execute(sql`INSERT INTO invoice_record_event(request_id,version,actor_id,operation,occurred_ms,business_day,trace,manual_reviewed,posted_record_ref,reason) VALUES(${id},${version},${c.actor},${op},${c.ms},${c.day},${c.trace},${op==='APPROVED'||op==='POSTED'?1:0},${op==='POSTED'?id:null},${c.reason})`);
  await tx.execute(sql`INSERT INTO invoice_record_command(org_id,request_id,version,actor_id,operation,idem_key,request_hash,trace) VALUES(${c.org},${id},${version},${c.actor},${op},${c.key},${c.hash},${c.trace})`);
 }else{
  await tx.execute(sql`INSERT INTO invoice_match_event(request_id,version,actor_id,operation,occurred_ms,business_day,trace,manual_reviewed,posted_record_ref,reason) VALUES(${id},${version},${c.actor},${op},${c.ms},${c.day},${c.trace},${op==='APPROVED'||op==='POSTED'?1:0},${op==='POSTED'?id:null},${c.reason})`);
  await tx.execute(sql`INSERT INTO invoice_match_command(org_id,request_id,version,actor_id,operation,idem_key,request_hash,trace) VALUES(${c.org},${id},${version},${c.actor},${op},${c.key},${c.hash},${c.trace})`);
 }
}
export async function prior(tx:Transaction,record:'RECORD'|'MATCH',s:AuthenticatedSubject,op:Operation,key:string,hash:string,target?:string){
 const rows=record==='RECORD'?await tx.query(sql`SELECT request_id,version,request_hash FROM invoice_record_command WHERE org_id=${s.orgId} AND actor_id=${s.userId} AND operation=${op} AND idem_key=${key}`):
 await tx.query(sql`SELECT request_id,version,request_hash FROM invoice_match_command WHERE org_id=${s.orgId} AND actor_id=${s.userId} AND operation=${op} AND idem_key=${key}`);
 if(!rows.length)return null;if(rows.length!==1)d2fail(503);const r=rows[0]!,id=d2id(r.request_id);
 if(r.request_hash!==hash||target!==undefined&&target!==id)d2fail(409);
 return {id,version:d2n(r,'version')};
}
export function receipt(q:{id:string;events:readonly Event[]},version:bigint,replayed=false){
 const e=q.events.find(e=>e.version===version);if(!e)d2fail(503);
 return {id:q.id,version:String(e.version),status:e.op,operation:e.op,occurredAt:new Date(Number(e.ms)).toISOString(),businessDay:e.day,replayed,notActualTaxControl:true};
}
