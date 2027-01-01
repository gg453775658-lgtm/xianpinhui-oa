import {randomUUID} from 'node:crypto';
import type {CashDirection} from '@xph/domain';
import {isUniqueViolation,type Transaction} from '../../connection.js';
import {type AuthenticatedSubject} from '../../authorization.js';
import type {AuthSessions} from '../../session.js';
import {sql} from '../../sql.js';
import {d2date,d2enum,d2fail,d2id,d2int,d2n,d2object,d2page,d2text,type D2Session} from '../compliance-rule.js';
import {cashPartFacts,hasCashSchema,type Scope} from './balances.js';
import {advanceOpenItems,lockCashParts,type GuardLock} from './guards.js';
import {action,appendEvent,assertEventHistory,cashTime,checkedTotal,currentActors,decision,digest,forUpdate,key,lastEvent,makeEvent,nextEvent,parseEvent,partyScope,proofRef,receipt,recordQuery,requireGrant,scopedAction,type Event,type Mutation} from './common.js';
import {sealCashJournal} from './journal.js';
type Part={id:string;projectId:string;amount:bigint;corrects:string|null};
type RecordFact={id:string;orgId:string;kind:'REGISTER'|'CORRECT';direction:CashDirection;partyId:string;proof:string;actualDate:string;total:bigint;maker:string;created:bigint;corrects:string|null;parts:Part[];events:Event[]};
type Input={kind:'REGISTER'|'CORRECT';direction:CashDirection;partyId:string;proof:string;actualDate:string;total:bigint;parts:Part[];corrects:string|null};
function parsePart(raw:unknown):Part{
 const r=d2object(raw,['projectId','amountCents']);
 return {id:randomUUID(),projectId:d2id(r.projectId),amount:d2int(r.amountCents),corrects:null};
}
function inputRecord(body:unknown):Input{
 const r=d2object(body,['direction','partyId','proofReference','actualDate','totalCents','parts']);
 if(!Array.isArray(r.parts)||r.parts.length<1||r.parts.length>200)d2fail(422);
 const parts=r.parts.map(parsePart).sort((a,b)=>a.projectId.localeCompare(b.projectId)),total=d2int(r.totalCents);
 if(new Set(parts.map(p=>p.projectId)).size!==parts.length||checkedTotal(parts.map(p=>p.amount))!==total)d2fail(422);
 return {kind:'REGISTER',direction:d2enum(r.direction,['RECEIPT','PAYMENT'] as const),partyId:d2id(r.partyId),proof:proofRef(r.proofReference),actualDate:d2date(r.actualDate),total,parts,corrects:null};
}
function projects(q:Pick<RecordFact,'parts'>){return q.parts.map(p=>p.projectId);}
async function fetchRecord(tx:Transaction,orgId:string,id:string,write=false):Promise<RecordFact>{
 const query=sql`SELECT * FROM cash_record_request WHERE org_id=${orgId} AND id=${id}`;
 const [r]=await tx.query(write?forUpdate(tx,query):query);if(!r)d2fail(404);
 const parts=(await tx.query(sql`SELECT * FROM cash_record_part WHERE org_id=${orgId} AND request_id=${id} ORDER BY project_id`)).map(p=>({id:d2id(p.id),projectId:d2id(p.project_id),amount:d2n(p,'amount_cents'),corrects:p.corrects_part_id===null?null:d2id(p.corrects_part_id)}));
 const events=(await tx.query(sql`SELECT * FROM cash_record_event WHERE request_id=${id} ORDER BY version`)).map(parseEvent);
 const q:RecordFact={id,orgId,kind:d2enum(r.kind,['REGISTER','CORRECT'] as const),direction:d2enum(r.direction,['RECEIPT','PAYMENT'] as const),partyId:d2id(r.party_id),proof:d2text(r.proof_reference),actualDate:d2date(r.actual_date),total:d2n(r,'total_cents'),maker:d2id(r.maker_id),created:d2n(r,'created_ms'),corrects:r.corrects_record_id===null?null:d2id(r.corrects_record_id),parts,events};
 if(parts.length!==Number(d2n(r,'part_count'))||checkedTotal(parts.map(p=>p.amount))!==q.total)d2fail(503);assertEventHistory(events,q.maker,q.created);
 return q;
}
async function correctionInput(tx:Transaction,s:AuthenticatedSubject,id:string,body:unknown):Promise<Input>{
 const r=d2object(body,['proofReference','actualDate']);const original=await fetchRecord(tx,s.orgId,id,true);
 await requireGrant(tx,s,projects(original),action('RECORD',false,'request'));
 if(original.kind!=='REGISTER'||lastEvent(original.events).operation!=='POSTED')d2fail(422);
 return {kind:'CORRECT',direction:original.direction,partyId:original.partyId,proof:proofRef(r.proofReference),actualDate:d2date(r.actualDate),total:original.total,corrects:id,parts:original.parts.map(p=>({id:randomUUID(),projectId:p.projectId,amount:p.amount,corrects:p.id}))};
}
async function grantAction(tx:Transaction,s:AuthenticatedSubject,q:RecordFact,op:Mutation){
 const g=scopedAction(op,q.maker,q.events[1]?.actor);await requireGrant(tx,s,projects(q),action('RECORD',false,g.verb),g.maker,g.reviewer);
 if((op==='REQUESTED'||op==='CANCELLED')&&q.maker!==s.userId)d2fail(404);
}
async function validate(tx:Transaction,s:AuthenticatedSubject,q:Input,day:string,nowMs:bigint,lock=false){
 if(q.actualDate>day)d2fail(422);
 const locked:{w:Scope;locks:readonly GuardLock[]}[]=[];
 for(const p of q.parts){
  await partyScope(tx,s.orgId,p.projectId,q.partyId,q.direction,day,q.kind==='CORRECT');
  if(q.kind==='CORRECT'){
   if(!p.corrects)d2fail(503);const w={orgId:s.orgId,projectId:p.projectId};
   if(lock)locked.push({w,locks:await lockCashParts(tx,w,[p.corrects],nowMs)});
   const actual=await cashPartFacts(tx,w,p.corrects,nowMs);
   if(actual.corrected||actual.recordId!==q.corrects||actual.partyId!==q.partyId||actual.direction!==q.direction||actual.amountCents!==p.amount||actual.remainingCents!==actual.amountCents||actual.postedMs>nowMs)d2fail(409);
  }
 }
 return locked;
}
function normalized(q:Input){return [q.kind,q.direction,q.partyId,q.proof,q.actualDate,q.total,q.corrects,q.parts.map(p=>[p.projectId,p.amount,p.corrects])];}
async function save(tx:Transaction,s:AuthenticatedSubject,q:Input,e:Event,idem:string,h:string){
 const id=randomUUID();
 await tx.execute(sql`INSERT INTO cash_record_request(id,org_id,kind,direction,party_id,proof_reference,actual_date,total_cents,part_count,maker_id,created_ms,corrects_record_id) VALUES(${id},${s.orgId},${q.kind},${q.direction},${q.partyId},${q.proof},${q.actualDate},${q.total},${q.parts.length},${s.userId},${e.ms},${q.corrects})`);
 for(const p of q.parts)await tx.execute(sql`INSERT INTO cash_record_part(id,request_id,org_id,project_id,amount_cents,corrects_part_id) VALUES(${p.id},${id},${s.orgId},${p.projectId},${p.amount},${p.corrects})`);
 await appendEvent(tx,s,'RECORD',null,id,e,idem,h);return receipt(id,e,false);
}
async function post(tx:Transaction,s:AuthenticatedSubject,q:RecordFact,e:Event,idem:string,h:string){
 const specs=[];
 for(const p of q.parts){
  const postingId=randomUUID(),headerId=randomUUID(),sourceLineId=randomUUID();
  await tx.execute(sql`INSERT INTO cash_record_posting(part_id,request_id,org_id,project_id,posting_id,source_line_id,actor_id,event_id,amount_cents,corrects_part_id) VALUES(${p.id},${q.id},${q.orgId},${p.projectId},${postingId},${sourceLineId},${e.actor},${e.id},${p.amount},${p.corrects})`);
  specs.push({orgId:q.orgId,projectId:p.projectId,postingId,headerId,sourceLineId,occurrence:p.id,direction:q.direction,kind:q.kind,maker:q.maker,reviewer:q.events[1]!.actor,event:e,cents:p.amount,idem,hash:h});
 }
 await appendEvent(tx,s,'RECORD',null,q.id,e,idem,h);
 for(const spec of specs)await sealCashJournal(tx,spec);
}
function recordShape(q:RecordFact,nowMs:bigint){const e=lastEvent(q.events);if(e.ms>nowMs)d2fail(409);return {...receipt(q.id,e,false),kind:q.kind,direction:q.direction,partyId:q.partyId,proofReference:q.proof,actualDate:q.actualDate,totalCents:q.total.toString(),correctsRecordId:q.corrects,parts:q.parts.map(p=>({id:p.id,projectId:p.projectId,amountCents:p.amount.toString(),correctsPartId:p.corrects})),makerId:q.maker,reviewerId:q.events[1]?.operation==='APPROVED'?q.events[1].actor:null};}
export class CashRecords{
 constructor(readonly sessions:AuthSessions,readonly clock:()=>number=Date.now){}
 async mutate(a:D2Session,op:Mutation,id:string|null,body:unknown,rawKey:unknown,corrects:string|null=null){
  const idem=key(rawKey);if(id)d2id(id);if(corrects)d2id(corrects);
  const work=(retry?:unknown)=>this.sessions.withWriteSession(a.channel,a.token,a.csrfToken,async(tx,s)=>{
   if(!await hasCashSchema(tx))d2fail(404);const now=cashTime(this.clock);
   const input=op==='REQUESTED'?(corrects?await correctionInput(tx,s,corrects,body):inputRecord(body)):null;
   const d=op==='REQUESTED'?null:decision(op,body),q=id?await fetchRecord(tx,s.orgId,id,true):null;
   if(input)await requireGrant(tx,s,projects(input),action('RECORD',false,'request'));else if(q)await grantAction(tx,s,q,op);else d2fail(400);
   const h=digest(s.orgId,s.userId,op,id,input?normalized(input):d);
   const [prior]=await recordQuery(tx,s,op,idem);
   if(prior){const historic=await fetchRecord(tx,s.orgId,d2id(prior.request_id));await grantAction(tx,s,historic,op);if(prior.request_hash!==h)d2fail(409);return receipt(historic.id,parseEvent(prior),true);}
   if(retry!==undefined)d2fail(409);
   if(input){await validate(tx,s,input,now.day,now.ms);const duplicates=await tx.query(sql`SELECT id FROM cash_record_request WHERE org_id=${s.orgId} AND proof_reference=${input.proof}`);if(duplicates.length)d2fail(409);return save(tx,s,input,makeEvent(s,op,1n,now,null),idem,h);}
   if(!q||!d)d2fail(400);
   const e=nextEvent(s,op,lastEvent(q.events),d,now);
   let locked:{w:Scope;locks:readonly GuardLock[]}[]=[];
   if(op==='APPROVED'||op==='POSTED'){
    await currentActors(tx,s,projects(q),'RECORD',false,q.maker,op==='POSTED'?q.events[1]?.actor:undefined);
    locked=await validate(tx,s,q,now.day,now.ms,op==='POSTED');
   }
   if(op==='POSTED'){await post(tx,s,q,e,idem,h);for(const x of locked)await advanceOpenItems(tx,x.w,x.locks,now.ms);}
   else await appendEvent(tx,s,'RECORD',null,q.id,e,idem,h);
   return receipt(q.id,e,false);
  });
  try{return await work();}catch(e){if(!isUniqueViolation(e))throw e;return work(e);}
 }
 async read(a:D2Session,id?:string,limit=50,after=''){
  d2page(limit);if(id)d2id(id);if(after)d2id(after);
  return this.sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
   if(!await hasCashSchema(tx))d2fail(404);
   if(id){const q=await fetchRecord(tx,s.orgId,id);await requireGrant(tx,s,projects(q),action('RECORD',false,'read'));return {item:recordShape(q,cashTime(this.clock).ms)};}
   // Do not count or expose inaccessible multi-project heads. Only actual
   // authenticated grant coverage determines the returned collection.
   const out:ReturnType<typeof recordShape>[]=[];let cursor=after;const nowMs=cashTime(this.clock).ms;
   for(;;){
    const rows=await tx.query(sql`SELECT id FROM cash_record_request WHERE org_id=${s.orgId} AND id>${cursor} ORDER BY id LIMIT 200`);
    for(const r of rows){cursor=d2id(r.id);const q=await fetchRecord(tx,s.orgId,cursor);try{await requireGrant(tx,s,projects(q),action('RECORD',false,'read'));}catch(e){if(e instanceof Error&&'statusCode'in e&&e.statusCode===404)continue;throw e;}if(out.length<limit)out.push(recordShape(q,nowMs));else return {items:out,nextAfter:out.at(-1)?.id??null};}
    if(rows.length<200)break;
   }
   return {items:out,nextAfter:null};
  });
 }
 async parts(a:D2Session,projectId:string,id?:string,limit=50,after=''){
  d2id(projectId);d2page(limit);if(id)d2id(id);if(after)d2id(after);
  return this.sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
   if(!await hasCashSchema(tx))d2fail(404);const w={orgId:s.orgId,projectId};
   await requireGrant(tx,s,[projectId],action('RECORD',false,'read'));
   const rows=await tx.query(id?sql`SELECT p.id FROM cash_record_part p JOIN cash_record_request r ON r.id=p.request_id AND r.kind='REGISTER' JOIN cash_record_posting h ON h.part_id=p.id JOIN posting_event e ON e.id=h.posting_id WHERE p.id=${id} AND p.org_id=${w.orgId} AND p.project_id=${projectId}`:sql`SELECT p.id FROM cash_record_part p JOIN cash_record_request r ON r.id=p.request_id AND r.kind='REGISTER' JOIN cash_record_posting h ON h.part_id=p.id JOIN posting_event e ON e.id=h.posting_id WHERE p.org_id=${w.orgId} AND p.project_id=${projectId} AND p.id>${after} ORDER BY p.id LIMIT ${limit+1}`);
   if(id&&rows.length!==1)d2fail(404);
   const items=[];for(const r of rows.slice(0,limit)){const p=await cashPartFacts(tx,w,d2id(r.id),cashTime(this.clock).ms);items.push({id:p.id,projectId,recordId:p.recordId,partyId:p.partyId,direction:p.direction,amountCents:p.amountCents.toString(),remainingCents:p.remainingCents.toString(),corrected:p.corrected,bankTransferExecuted:false});}
   return id?{item:items[0]}:{items,nextAfter:rows.length>limit?items.at(-1)?.id??null:null};
  });
 }
}
