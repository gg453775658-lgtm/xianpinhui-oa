import {createHash,randomUUID} from 'node:crypto';
import {type Transaction} from '../../connection.js';
import {authorize,loadEnabledSubject,type AuthenticatedSubject} from '../../authorization.js';
import type {ActionCode} from '../../role-catalog.js';
import {sql,type SqlStatement} from '../../sql.js';
import {d2fail,d2id,d2key,d2json,d2object,d2date,d2enum,d2int,d2n,d2text,d2moment,type Row,type TrustedD2Moment} from '../compliance-rule.js';
import {checkedCashSum,CashAmountError,type CashDirection} from '@xph/domain';
export type CashType='RECORD'|'ALLOCATION';
export type Mutation='REQUESTED'|'APPROVED'|'REJECTED'|'CANCELLED'|'VOIDED'|'POSTED';
export const Reasons=['PROOF_NOT_CONFIRMED','WRONG_REFERENCE','WRONG_AMOUNT','STALE_SOURCE','OTHER_REVIEW'] as const;
export interface Event {id:string;version:bigint;actor:string;operation:Mutation;reason:string|null;ms:bigint;day:string}
const mutations=['REQUESTED','APPROVED','REJECTED','CANCELLED','VOIDED','POSTED'] as const;
export type Decision={version:bigint;reason:string|null;manualReviewed:boolean};
export function decision(op:Mutation,body:unknown):Decision{
 const r=d2object(body,op==='APPROVED'||op==='POSTED'?['expectedVersion','manualReviewed']:['expectedVersion','reason']);
 if((op==='APPROVED'||op==='POSTED')&&r.manualReviewed!==true)d2fail(422);
 return {version:d2int(r.expectedVersion),reason:op==='APPROVED'||op==='POSTED'?null:d2enum(r.reason,Reasons),manualReviewed:r.manualReviewed===true};
}
export function parseEvent(r:Row):Event{return {id:d2id(r.id),version:d2n(r,'version'),actor:d2id(r.actor_id),operation:d2enum(r.operation,mutations),reason:r.reason===null?null:d2text(r.reason),ms:d2n(r,'occurred_ms'),day:d2date(r.business_day)};}
export function makeEvent(s:AuthenticatedSubject,op:Mutation,version:bigint,now:TrustedD2Moment,reason:string|null):Event{return {id:randomUUID(),version,actor:s.userId,operation:op,reason,ms:now.ms,day:now.day};}
export function checkedTotal(values:readonly bigint[]){try{return checkedCashSum(values);}catch(e){if(e instanceof CashAmountError)d2fail(422);throw e;}}
export function proofRef(v:unknown){if(typeof v!=='string'||!/^CASH-MAN-20[0-9]{2}-[0-9]{6}$/.test(v)||v.endsWith('000000'))d2fail(400);return v;}
export function digest(...values:unknown[]){return createHash('sha256').update(d2json(values),'utf8').digest('hex');}
export function receipt(requestId:string,e:Event,replayed:boolean){return {id:requestId,eventId:e.id,operation:e.operation,version:e.version.toString(),status:e.operation==='REQUESTED'?'PENDING_REVIEW':e.operation,businessDay:e.day,postedAt:e.operation==='POSTED'?new Date(Number(e.ms)).toISOString():null,replayed,bankTransferExecuted:false};}
export function cashTime(clock:()=>number){const now=d2moment(clock);if(now.ms<946656000000n)d2fail(422);return now;}
export function lastEvent(events:readonly Event[]){if(!events.length)d2fail(503);return events[events.length-1]!;}
export function assertEventHistory(events:readonly Event[],maker:string,created:bigint){
 let prev:Event|undefined;for(const e of events){if(e.version!==BigInt(events.indexOf(e)+1)||e.ms<(prev?.ms??created)||(!prev&&(e.operation!=='REQUESTED'||e.actor!==maker||e.ms!==created)))d2fail(503);
 if(prev&&!transition(prev,e.operation))d2fail(503);prev=e;}
}
export function transition(e:Event,op:Mutation){return e.operation==='REQUESTED'&&['APPROVED','REJECTED','CANCELLED'].includes(op)||e.operation==='APPROVED'&&['POSTED','VOIDED'].includes(op);}
export function nextEvent(s:AuthenticatedSubject,op:Mutation,prev:Event,d:Decision,now:TrustedD2Moment){if(prev.version!==d.version||!transition(prev,op)||now.ms<prev.ms)d2fail(409);return makeEvent(s,op,prev.version+1n,now,d.reason);}
export function action(type:CashType,isReverse:boolean,op:'read'|'request'|'review'|'post'):ActionCode{
 if(type==='RECORD')return ('cash.registration.'+op) as ActionCode;
 return (isReverse&&op!=='read'?'cash.allocation.reverse.'+op:'cash.allocation.'+op) as ActionCode;
}
async function allowsAll(tx:Transaction,s:AuthenticatedSubject,projects:readonly string[],a:ActionCode,maker?:string,reviewer?:string){
 if(!projects.length)return false;
 let same:readonly string[]|undefined;
 for(let n=0;n<projects.length;n+=32){
  const grant=await authorize(tx,s,{action:a,orgId:s.orgId,projectIds:projects.slice(n,n+32),...(maker?{makerId:maker}:{}),...(reviewer?{approverId:reviewer}:{})});
  if(!grant)return false;same=same===undefined?grant.roles:same.filter(role=>grant.roles.some(x=>x===role));if(!same.length)return false;
 }
 return !!same?.length;
}
export async function requireGrant(tx:Transaction,s:AuthenticatedSubject,projects:readonly string[],a:ActionCode,maker?:string,reviewer?:string){
 if(!await allowsAll(tx,s,projects,a,maker,reviewer))d2fail(404);
}
export async function currentActors(tx:Transaction,s:AuthenticatedSubject,projects:readonly string[],type:CashType,reverse:boolean,maker:string,reviewer?:string){
 const m=await loadEnabledSubject(tx,s.orgId,maker);if(!m||!await allowsAll(tx,m,projects,action(type,reverse,'request')))d2fail(422);
 if(reviewer){const r=await loadEnabledSubject(tx,s.orgId,reviewer);if(!r||!await allowsAll(tx,r,projects,action(type,reverse,'review'),maker))d2fail(422);}
}
/** Current counterpart relationship is resolved from real org/project master data. */
export async function partyScope(tx:Transaction,orgId:string,projectId:string,partyId:string,direction:CashDirection,day:string,allowInactive=false){
 const [r]=await tx.query(direction==='RECEIPT'?sql`SELECT p.status AS project_status,p.kind,p.valid_from AS project_from,p.valid_until_exclusive AS project_until,l.status AS link_status,l.valid_from AS link_from,l.valid_until_exclusive AS link_until,c.status AS party_status FROM project_customer l JOIN customer c ON c.org_id=l.org_id AND c.id=l.customer_id JOIN project_profile p ON p.org_id=l.org_id AND p.project_id=l.project_id WHERE l.org_id=${orgId} AND l.project_id=${projectId} AND l.customer_id=${partyId}`:
 sql`SELECT p.status AS project_status,p.kind,p.valid_from AS project_from,p.valid_until_exclusive AS project_until,l.status AS link_status,l.valid_from AS link_from,l.valid_until_exclusive AS link_until,c.status AS party_status FROM project_supplier l JOIN supplier c ON c.org_id=l.org_id AND c.id=l.supplier_id JOIN project_profile p ON p.org_id=l.org_id AND p.project_id=l.project_id WHERE l.org_id=${orgId} AND l.project_id=${projectId} AND l.supplier_id=${partyId}`);
 if(!r||r.kind!=='BUSINESS'&&r.kind!=='COMMON_POOL')d2fail(404);
 if(!allowInactive&&(r.project_status!=='ACTIVE'||r.link_status!=='ACTIVE'||r.party_status!=='ACTIVE'||d2text(r.project_from)>day||d2text(r.link_from)>day||(r.project_until!==null&&d2text(r.project_until)<=day)||(r.link_until!==null&&d2text(r.link_until)<=day)))d2fail(422);
}
export function scopedAction(op:Mutation,maker:string,reviewer?:string):{verb:'request'|'review'|'post';maker?:string;reviewer?:string}{
 if(op==='CANCELLED'||op==='REQUESTED')return {verb:'request'};
 if(op==='POSTED'){if(!reviewer)d2fail(409);return {verb:'post',maker,reviewer};}
 return {verb:'review',maker};
}
export function key(v:unknown){return d2key(v);}
export function recordQuery(tx:Transaction,s:AuthenticatedSubject,op:Mutation,idem:string):Promise<readonly Row[]>{return tx.query(sql`SELECT c.request_id,c.request_hash,e.* FROM cash_record_command c JOIN cash_record_event e ON e.request_id=c.request_id AND e.id=c.event_id WHERE c.org_id=${s.orgId} AND c.actor_id=${s.userId} AND c.operation=${op} AND c.idem_key=${idem}`);}
export function allocationQuery(tx:Transaction,s:AuthenticatedSubject,projectId:string,op:Mutation,idem:string):Promise<readonly Row[]>{return tx.query(sql`SELECT c.request_id,c.request_hash,e.* FROM cash_allocation_command c JOIN cash_allocation_event e ON e.request_id=c.request_id AND e.id=c.event_id WHERE c.org_id=${s.orgId} AND c.project_id=${projectId} AND c.actor_id=${s.userId} AND c.operation=${op} AND c.idem_key=${idem}`);}
export async function appendEvent(tx:Transaction,s:AuthenticatedSubject,type:CashType,projectId:string|null,requestId:string,e:Event,idem:string,hash:string){
 const a=[requestId,e.id,e.version,e.actor,e.operation,e.reason,e.ms,e.day] as const;
 if(type==='RECORD'){
  await tx.execute(sql`INSERT INTO cash_record_event(request_id,id,version,actor_id,operation,reason,occurred_ms,business_day) VALUES(${a[0]},${a[1]},${a[2]},${a[3]},${a[4]},${a[5]},${a[6]},${a[7]})`);
  await tx.execute(sql`INSERT INTO cash_record_command(org_id,actor_id,operation,idem_key,request_hash,request_id,event_id) VALUES(${s.orgId},${s.userId},${e.operation},${idem},${hash},${requestId},${e.id})`);
 }else{
  if(!projectId)d2fail(503);
  await tx.execute(sql`INSERT INTO cash_allocation_event(request_id,id,version,actor_id,operation,reason,occurred_ms,business_day) VALUES(${a[0]},${a[1]},${a[2]},${a[3]},${a[4]},${a[5]},${a[6]},${a[7]})`);
  await tx.execute(sql`INSERT INTO cash_allocation_command(org_id,project_id,actor_id,operation,idem_key,request_hash,request_id,event_id) VALUES(${s.orgId},${projectId},${s.userId},${e.operation},${idem},${hash},${requestId},${e.id})`);
 }
}
export function forUpdate(tx:Transaction,q:SqlStatement){return tx.dialect==='postgres'?{...q,postgres:q.postgres+' FOR UPDATE'}:q;}
