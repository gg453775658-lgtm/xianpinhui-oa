import {randomUUID} from 'node:crypto';
import {checkCashAllocation,CashAmountError,type CashDirection} from '@xph/domain';
import {isUniqueViolation,type Transaction} from '../../connection.js';
import type {AuthenticatedSubject} from '../../authorization.js';
import type {AuthSessions} from '../../session.js';
import {sql} from '../../sql.js';
import {d2date,d2enum,d2fail,d2id,d2int,d2n,d2object,d2page,type D2Session} from '../compliance-rule.js';
import {cashPartFacts,hasCashSchema,openItemFacts,type Scope,type ItemKind} from './balances.js';
import {advanceOpenItems,lockCashParts,lockOpenItems,type GuardLock} from './guards.js';
import {action,allocationQuery,appendEvent,assertEventHistory,cashTime,checkedTotal,currentActors,decision,digest,forUpdate,key,lastEvent,makeEvent,nextEvent,parseEvent,partyScope,proofRef,receipt,requireGrant,scopedAction,type Event,type Mutation} from './common.js';
import {sealCashJournal} from './journal.js';
type Line={id:string;partId:string;kind:ItemKind;itemId:string;amount:bigint;original:string|null};
type Draft={kind:'ALLOCATE'|'REVERSE';direction:CashDirection;partyId:string;proof:string;actualDate:string;amount:bigint;lines:Line[];reverseOf:string|null};
type Fact=Draft&Scope&{id:string;maker:string;created:bigint;events:Event[]};
function parseLine(raw:unknown):Line{const r=d2object(raw,['cashPartId','itemKind','itemId','amountCents']);return {id:randomUUID(),partId:d2id(r.cashPartId),kind:d2enum(r.itemKind,['AR','AP'] as const),itemId:d2id(r.itemId),amount:d2int(r.amountCents),original:null};}
function originalInput(body:unknown):Draft{
 const r=d2object(body,['direction','partyId','proofReference','actualDate','lines']);
 if(!Array.isArray(r.lines)||!r.lines.length||r.lines.length>200)d2fail(422);
 const direction=d2enum(r.direction,['RECEIPT','PAYMENT'] as const),lines=r.lines.map(parseLine).sort((a,b)=>(a.partId+a.itemId).localeCompare(b.partId+b.itemId));
 if(new Set(lines.map(l=>l.partId+':'+l.kind+':'+l.itemId)).size!==lines.length||lines.some(l=>l.kind!==(direction==='RECEIPT'?'AR':'AP')))d2fail(422);
 return {kind:'ALLOCATE',direction,partyId:d2id(r.partyId),proof:proofRef(r.proofReference),actualDate:d2date(r.actualDate),amount:checkedTotal(lines.map(l=>l.amount)),lines,reverseOf:null};
}
async function getFact(tx:Transaction,w:Scope,id:string,write=false):Promise<Fact>{
 const query=sql`SELECT * FROM cash_allocation_request WHERE org_id=${w.orgId} AND project_id=${w.projectId} AND id=${id}`,[r]=await tx.query(write?forUpdate(tx,query):query);
 if(!r)d2fail(404);
 const lines=(await tx.query(sql`SELECT * FROM cash_allocation_line WHERE request_id=${id} ORDER BY position`)).map(l=>({id:d2id(l.id),partId:d2id(l.part_id),kind:d2enum(l.item_kind,['AR','AP'] as const),itemId:d2id(l.item_id),amount:d2n(l,'amount_cents'),original:l.original_line_id===null?null:d2id(l.original_line_id)}));
 const events=(await tx.query(sql`SELECT * FROM cash_allocation_event WHERE request_id=${id} ORDER BY version`)).map(parseEvent);
 const q:Fact={...w,id,kind:d2enum(r.kind,['ALLOCATE','REVERSE'] as const),direction:d2enum(r.direction,['RECEIPT','PAYMENT'] as const),partyId:d2id(r.party_id),proof:proofRef(r.proof_reference),actualDate:d2date(r.actual_date),amount:d2n(r,'amount_cents'),reverseOf:r.reverse_of===null?null:d2id(r.reverse_of),maker:d2id(r.maker_id),created:d2n(r,'created_ms'),lines,events};
 if(lines.length!==Number(d2n(r,'line_count'))||checkedTotal(lines.map(l=>l.amount))!==q.amount)d2fail(503);assertEventHistory(events,q.maker,q.created);return q;
}
async function reversedInput(tx:Transaction,s:AuthenticatedSubject,w:Scope,id:string,body:unknown):Promise<Draft>{
 const q=await getFact(tx,w,id,true);
 await requireGrant(tx,s,[w.projectId],action('ALLOCATION',true,'request'));
 if(q.kind!=='ALLOCATE'||lastEvent(q.events).operation!=='POSTED')d2fail(422);
 const r=d2object(body,['proofReference','actualDate','lines']);if(!Array.isArray(r.lines)||!r.lines.length||r.lines.length>200)d2fail(422);
 const lines:Line[]=[];
 for(const raw of r.lines){const x=d2object(raw,['originalLineId','amountCents']),original=d2id(x.originalLineId),prior=q.lines.find(l=>l.id===original);if(!prior)d2fail(404);lines.push({...prior,id:randomUUID(),original,amount:d2int(x.amountCents)});}
 lines.sort((a,b)=>a.original!.localeCompare(b.original!));if(new Set(lines.map(l=>l.original)).size!==lines.length)d2fail(422);
 return {kind:'REVERSE',direction:q.direction,partyId:q.partyId,proof:proofRef(r.proofReference),actualDate:d2date(r.actualDate),amount:checkedTotal(lines.map(l=>l.amount)),lines,reverseOf:id};
}
async function grantAction(tx:Transaction,s:AuthenticatedSubject,q:Fact,op:Mutation){
 const g=scopedAction(op,q.maker,q.events[1]?.actor);
 await requireGrant(tx,s,[q.projectId],action('ALLOCATION',q.kind==='REVERSE',g.verb),g.maker,g.reviewer);
 if((op==='REQUESTED'||op==='CANCELLED')&&s.userId!==q.maker)d2fail(404);
}
function group(lines:readonly Line[],ref:(l:Line)=>string){const map=new Map<string,Line[]>();for(const l of lines){const k=ref(l),items=map.get(k)??[];items.push(l);map.set(k,items);}return map;}
function within(balance:bigint,amounts:bigint[]){try{return checkCashAllocation(balance,amounts);}catch(e){if(e instanceof CashAmountError)d2fail(422);throw e;}}
async function remainingOriginal(tx:Transaction,w:Scope,q:Draft,l:Line){
 if(!l.original||!q.reverseOf)d2fail(503);
 const [r]=await tx.query(sql`SELECT x.amount_cents,x.part_id,x.item_kind,x.item_id FROM cash_allocation_post_line x JOIN cash_allocation_posting h ON h.request_id=x.request_id AND h.kind='ALLOCATE' JOIN posting_event e ON e.id=h.posting_id WHERE x.request_id=${q.reverseOf} AND x.id=${l.original} AND x.org_id=${w.orgId} AND x.project_id=${w.projectId}`);
 if(!r||r.part_id!==l.partId||r.item_kind!==l.kind||r.item_id!==l.itemId)d2fail(404);
 const reversals=await tx.query(sql`SELECT x.amount_cents FROM cash_allocation_reversal x JOIN cash_allocation_post_line l ON l.id=x.reversal_line_id JOIN cash_allocation_posting h ON h.request_id=l.request_id AND h.kind='REVERSE' JOIN posting_event e ON e.id=h.posting_id WHERE x.original_line_id=${l.original} AND l.org_id=${w.orgId} AND l.project_id=${w.projectId}`);
 const rest=d2n(r,'amount_cents')-reversals.reduce((sum,x)=>sum+d2n(x,'amount_cents'),0n);if(rest<0n)d2fail(503);return rest;
}
async function validate(tx:Transaction,w:Scope,q:Draft,day:string,nowMs:bigint,takeLocks=false){
 if(q.actualDate>day)d2fail(422);
 await partyScope(tx,w.orgId,w.projectId,q.partyId,q.direction,day,q.kind==='REVERSE');
 const byItem=group(q.lines,l=>l.kind+':'+l.itemId),byPart=group(q.lines,l=>l.partId);
 let guards:readonly GuardLock[]=[];
 if(takeLocks){
  const items=await lockOpenItems(tx,w,q.lines.map(l=>({kind:l.kind,id:l.itemId})),nowMs);
  const parts=await lockCashParts(tx,w,[...byPart.keys()],nowMs);
  guards=[...items,...parts];
 }
 for(const [,lines] of byItem){
  const l=lines[0]!,facts=await openItemFacts(tx,w,l.kind,l.itemId,nowMs);
  if(facts.partyId!==q.partyId||facts.postedMs>nowMs||l.kind!==(q.direction==='RECEIPT'?'AR':'AP'))d2fail(422);
  if(q.kind==='ALLOCATE')within(facts.outstandingCents,lines.map(x=>x.amount));else within(facts.validNetCashAllocationCents,lines.map(x=>x.amount));
 }
 for(const [id,lines] of byPart){const p=await cashPartFacts(tx,w,id,nowMs);
  if(p.corrected||p.partyId!==q.partyId||p.direction!==q.direction||p.postedMs>nowMs)d2fail(422);
  within(q.kind==='ALLOCATE'?p.remainingCents:p.amountCents-p.remainingCents,lines.map(l=>l.amount));
 }
 if(q.kind==='REVERSE')for(const l of q.lines)within(await remainingOriginal(tx,w,q,l),[l.amount]);
 return guards;
}
function normalized(q:Draft){return [q.kind,q.direction,q.partyId,q.proof,q.actualDate,q.reverseOf,q.lines.map(l=>[l.partId,l.kind,l.itemId,l.amount,l.original])];}
async function create(tx:Transaction,s:AuthenticatedSubject,w:Scope,q:Draft,e:Event,idem:string,h:string){
 const id=randomUUID();await tx.execute(sql`INSERT INTO cash_allocation_request(id,org_id,project_id,kind,direction,party_id,proof_reference,actual_date,amount_cents,line_count,reverse_of,maker_id,created_ms) VALUES(${id},${w.orgId},${w.projectId},${q.kind},${q.direction},${q.partyId},${q.proof},${q.actualDate},${q.amount},${q.lines.length},${q.reverseOf},${s.userId},${e.ms})`);
 for(const [i,l] of q.lines.entries())await tx.execute(sql`INSERT INTO cash_allocation_line(id,request_id,position,part_id,item_kind,item_id,amount_cents,original_line_id) VALUES(${l.id},${id},${i+1},${l.partId},${l.kind},${l.itemId},${l.amount},${l.original})`);
 await appendEvent(tx,s,'ALLOCATION',w.projectId,id,e,idem,h);return receipt(id,e,false);
}
async function post(tx:Transaction,s:AuthenticatedSubject,q:Fact,e:Event,idem:string,h:string){
 const postingId=randomUUID(),sourceLineId=randomUUID(),headerId=randomUUID();
 await tx.execute(sql`INSERT INTO cash_allocation_posting(request_id,org_id,project_id,kind,posting_id,source_line_id,actor_id,event_id,amount_cents) VALUES(${q.id},${q.orgId},${q.projectId},${q.kind},${postingId},${sourceLineId},${e.actor},${e.id},${q.amount})`);
 for(const l of q.lines){
  await tx.execute(sql`INSERT INTO cash_allocation_post_line(id,request_id,org_id,project_id,part_id,item_kind,item_id,party_id,amount_cents,original_line_id) VALUES(${l.id},${q.id},${q.orgId},${q.projectId},${l.partId},${l.kind},${l.itemId},${q.partyId},${l.amount},${l.original})`);
  if(q.kind==='REVERSE'){if(!l.original)d2fail(503);await tx.execute(sql`INSERT INTO cash_allocation_reversal(reversal_line_id,original_line_id,amount_cents) VALUES(${l.id},${l.original},${l.amount})`);}
 }
 await appendEvent(tx,s,'ALLOCATION',q.projectId,q.id,e,idem,h);
 await sealCashJournal(tx,{...q,postingId,headerId,sourceLineId,occurrence:q.id,event:e,reviewer:q.events[1]!.actor,cents:q.amount,idem,hash:h});
}
function shape(q:Fact,nowMs:bigint){const e=lastEvent(q.events);if(e.ms>nowMs)d2fail(409);return {...receipt(q.id,e,false),projectId:q.projectId,kind:q.kind,direction:q.direction,partyId:q.partyId,proofReference:q.proof,actualDate:q.actualDate,amountCents:q.amount.toString(),reverseOf:q.reverseOf,makerId:q.maker,reviewerId:q.events[1]?.operation==='APPROVED'?q.events[1].actor:null,lines:q.lines.map(l=>({id:l.id,cashPartId:l.partId,itemKind:l.kind,itemId:l.itemId,amountCents:l.amount.toString(),originalLineId:l.original}))};}
export class CashAllocations{
 constructor(readonly sessions:AuthSessions,readonly clock:()=>number=Date.now){}
 async mutate(a:D2Session,pid:string,op:Mutation,id:string|null,body:unknown,rawKey:unknown,reverseOf:string|null=null){
  d2id(pid);if(id)d2id(id);if(reverseOf)d2id(reverseOf);const idem=key(rawKey);
  const work=(retry?:unknown)=>this.sessions.withWriteSession(a.channel,a.token,a.csrfToken,async(tx,s)=>{
   if(!await hasCashSchema(tx))d2fail(404);const w={orgId:s.orgId,projectId:pid},now=cashTime(this.clock);
   // Scope before resolving the actual item or command identity.
   if(op==='REQUESTED')await requireGrant(tx,s,[pid],action('ALLOCATION',!!reverseOf,'request'));
   const input=op==='REQUESTED'?(reverseOf?await reversedInput(tx,s,w,reverseOf,body):originalInput(body)):null;
   const d=op==='REQUESTED'?null:decision(op,body),q=id?await getFact(tx,w,id,true):null;if(q)await grantAction(tx,s,q,op);
   if(!input&&!q)d2fail(400);const h=digest(w,s.userId,op,id,input?normalized(input):d);
   const [prior]=await allocationQuery(tx,s,pid,op,idem);if(prior){const historic=await getFact(tx,w,d2id(prior.request_id));await grantAction(tx,s,historic,op);if(prior.request_hash!==h)d2fail(409);return receipt(historic.id,parseEvent(prior),true);}
   if(retry!==undefined)d2fail(409);
   if(input){await validate(tx,w,input,now.day,now.ms);return create(tx,s,w,input,makeEvent(s,op,1n,now,null),idem,h);}
   if(!q||!d)d2fail(400);
   const e=nextEvent(s,op,lastEvent(q.events),d,now);let locks:readonly GuardLock[]=[];
   if(op==='APPROVED'||op==='POSTED'){await currentActors(tx,s,[pid],'ALLOCATION',q.kind==='REVERSE',q.maker,op==='POSTED'?q.events[1]?.actor:undefined);locks=await validate(tx,w,q,now.day,now.ms,op==='POSTED');}
   if(op==='POSTED'){await post(tx,s,q,e,idem,h);await advanceOpenItems(tx,w,locks,now.ms);}
   else await appendEvent(tx,s,'ALLOCATION',pid,q.id,e,idem,h);
   return receipt(q.id,e,false);
  });
  try{return await work();}catch(e){if(!isUniqueViolation(e))throw e;return work(e);}
 }
 async read(a:D2Session,pid:string,id?:string,limit=50,after=''){
  d2id(pid);if(id)d2id(id);d2page(limit);if(after)d2id(after);
  return this.sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
   if(!await hasCashSchema(tx))d2fail(404);const w={orgId:s.orgId,projectId:pid};await requireGrant(tx,s,[pid],action('ALLOCATION',false,'read'));
   if(id)return {item:shape(await getFact(tx,w,id),cashTime(this.clock).ms)};
   const rows=await tx.query(sql`SELECT id FROM cash_allocation_request WHERE org_id=${w.orgId} AND project_id=${pid} AND id>${after} ORDER BY id LIMIT ${limit+1}`);
   const items=[];for(const r of rows.slice(0,limit))items.push(shape(await getFact(tx,w,d2id(r.id)),cashTime(this.clock).ms));return {items,nextAfter:rows.length>limit?items.at(-1)?.id??null:null};
  });
 }
}
