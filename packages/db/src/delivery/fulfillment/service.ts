import {randomUUID} from 'node:crypto';
import type {AuthSessions} from '../../session.js';
import {isUniqueViolation,type Transaction} from '../../connection.js';
import {sql} from '../../sql.js';
import {d2fail,d2id,d2date,d2n,d2int,d2enum,d2moment,d2object,d2key,d2page,type D2Session,type Row} from '../../core/compliance-rule.js';
import type {WarehouseScope} from '../../core/reservation-ledger.js';
import {gate,scopeList,staff,held,dispatched,who,digest,receipt,assertVersion} from './common.js';
const closed=['DISPATCH_LINKED','CANCELLED','REVIEW_REQUIRED'];
const reasons=['ROUTINE','QUANTITY_DIFFERS','SOURCE_CHANGED','ENTRY_WITHDRAWN','OTHER_REVIEW','INTERNAL_FOLLOWUP_HANDOVER','ORDER_ADJUSTMENT'] as const;
async function pickHead(tx:Transaction,w:WarehouseScope,id:string){const [r]=await tx.query(sql`SELECT t.*,e.version,e.state,e.occurred_ms FROM delivery_pick_task t JOIN delivery_pick_event e ON e.task_id=t.id AND e.version=(SELECT MAX(x.version) FROM delivery_pick_event x WHERE x.task_id=t.id) WHERE t.org_id=${w.orgId} AND t.project_id=${w.projectId} AND t.warehouse_id=${w.warehouseId} AND t.id=${id}`);if(!r)d2fail(404);return r;}
async function tripHead(tx:Transaction,w:WarehouseScope,id:string){const [r]=await tx.query(sql`SELECT t.*,e.version,e.state,e.assignee_id,e.ordered_dispatch_ids,e.occurred_ms FROM delivery_trip t JOIN delivery_trip_event e ON e.trip_id=t.id AND e.version=(SELECT MAX(x.version) FROM delivery_trip_event x WHERE x.trip_id=t.id) WHERE t.org_id=${w.orgId} AND t.project_id=${w.projectId} AND t.warehouse_id=${w.warehouseId} AND t.id=${id}`);if(!r)d2fail(404);return r;}
async function pickLines(tx:Transaction,id:string){return tx.query(sql`SELECT l.*,b.batch_no,o.observed_qty_e3 FROM delivery_pick_task_line l JOIN production_lot b ON b.id=l.lot_id LEFT JOIN delivery_pick_observation o ON o.task_id=l.task_id AND o.position=l.position WHERE l.task_id=${id} ORDER BY l.position`);}
const pickView=(r:Row)=>({id:d2id(r.id),reservationId:d2id(r.reservation_id),assigneeId:d2id(r.assignee_id),plannedDay:String(r.planned_day),version:String(d2n(r,'version')),state:String(r.state),doesNotDispatch:true});
const tripView=(r:Row)=>({id:d2id(r.id),internalAssigneeId:d2id(r.assignee_id),plannedDay:String(r.planned_day),status:String(r.state),version:String(d2n(r,'version')),doesNotDispatch:true,doesNotSign:true});
function pickAligned(r:Row,ls:readonly Row[],q:Awaited<ReturnType<typeof held>>){return q.usable&&q.record.version===d2n(r,'reservation_version')&&q.record.dispatchVersion===d2n(r,'dispatch_version')&&q.lines.length===ls.length&&ls.every((l,i)=>{const a=q.lines[i];return a?.position===Number(d2n(l,'position'))&&a.layerId===l.layer_id&&a.lotId===l.lot_id&&a.qty===d2n(l,'held_qty_e3');});}
function ids(v:unknown){if(!Array.isArray(v)||!v.length||v.length>200)d2fail(400);const a=v.map(d2id);if(new Set(a).size!==a.length)d2fail(422);return a;}
function setOf(a:string[]){return [...a].sort().join(',');}
async function stops(tx:Transaction,r:Row){const l=await tx.query(sql`SELECT dispatch_id FROM delivery_trip_stop WHERE trip_id=${d2id(r.id)}`);let a:string[];try{a=ids(JSON.parse(String(r.ordered_dispatch_ids)));}catch{d2fail(503);}if(setOf(a)!==setOf(l.map(x=>d2id(x.dispatch_id)))||BigInt(a.length)!==d2n(r,'stop_count'))d2fail(503);return a;}
const decodeRows=(raw:unknown)=>{if(!Array.isArray(raw)||raw.length<1||raw.length>200)d2fail(400);const a=raw.map(x=>{const r=d2object(x,['position','layerId','lotId','observedQtyE3']);if(typeof r.position!=='number'||!Number.isInteger(r.position)||r.position<1||r.position>200)d2fail(400);return {pos:r.position,layer:d2id(r.layerId),lot:d2id(r.lotId),qty:d2int(r.observedQtyE3,true)};}).sort((a,b)=>a.pos-b.pos);if(new Set(a.map(r=>r.pos)).size!==a.length)d2fail(422);return a;};
type PickOp='CREATE'|'RECORD'|'REVIEW'|'LINK'|'CANCEL';
type TripOp='CREATE'|'REPLAN'|'CANCEL';
const replay=(r:Row|undefined,hash:string,idKey:string)=>{if(!r)return null;if(r.request_hash!==hash)d2fail(409);return receipt(d2id(r[idKey]),String(r.state),d2n(r,'version'),d2id(r.trace_id),true);};
async function retry<T>(run:()=>Promise<T>){try{return await run();}catch(e){if(!isUniqueViolation(e))throw e;try{return await run();}catch(e2){if(isUniqueViolation(e2))d2fail(409);throw e2;}}}
export class PickingTasks{
 constructor(private sessions:AuthSessions,private clock:()=>number=Date.now){}
 scopes(a:D2Session,after='',n=40){return this.sessions.withReadSession(a.channel,a.token,(tx,s)=>scopeList(tx,s,'delivery.pick',after,n));}
 choices(a:D2Session,p:string,h:string,k:'people'|'reservations',after='',n=40){if(after)d2id(after);d2page(n);return this.sessions.withReadSession(a.channel,a.token,async(tx,s)=>{const w=who(s,p,h),now=d2moment(this.clock);await gate(tx,s,w,'delivery.pick','delivery.pick.assign',now);if(k==='people'){const rows=await staff(tx,w,'delivery.pick',after,n+1);return {items:rows.slice(0,n),next:rows.length>n?rows[n-1]!.id:null};}
  const rows=await tx.query(sql`SELECT r.id FROM stock_reservation_request r JOIN stock_reservation_event e ON e.reservation_id=r.id AND e.version=(SELECT MAX(z.version) FROM stock_reservation_event z WHERE z.reservation_id=r.id) WHERE r.org_id=${w.orgId} AND r.project_id=${p} AND r.warehouse_id=${h} AND r.id>${after} AND e.operation='CONFIRMED' AND e.expires_ms>${now.ms} AND r.requested_qty_e3>COALESCE((SELECT SUM(d.qty_e3) FROM stock_dispatch d WHERE d.reservation_id=r.id),0) ORDER BY r.id LIMIT ${n+1}`);
  const items=[];for(const r of rows.slice(0,n)){const id=d2id(r.id),q=await held(tx,w,id,now);if(q.usable){const [sk]=await tx.query(sql`SELECT name FROM sku WHERE org_id=${w.orgId} AND id=${q.record.source.sku}`);items.push({id,reservationVersion:String(q.record.version),skuName:String(sk?.name??q.record.source.sku),heldQtyE3:String(q.lines.reduce((v,l)=>v+l.qty,0n))});}}return {items,next:rows.length>n?d2id(rows[n-1]!.id):null};
 });}
 read(a:D2Session,p:string,h:string,id?:string,after='',n=40){if(id)d2id(id);if(after)d2id(after);d2page(n);return this.sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
  const w=who(s,p,h),now=d2moment(this.clock),roles=await gate(tx,s,w,'delivery.pick','delivery.pick.read',now),owner=roles.includes('OWNER');
  if(!id){const rows=await tx.query(sql`SELECT t.*,e.version,e.state FROM delivery_pick_task t JOIN delivery_pick_event e ON e.task_id=t.id AND e.version=(SELECT MAX(v.version) FROM delivery_pick_event v WHERE v.task_id=t.id) WHERE t.org_id=${w.orgId} AND t.project_id=${p} AND t.warehouse_id=${h} AND t.id>${after} AND (${owner?1:0}=1 OR t.assignee_id=${s.userId} OR e.state='PICK_RECORDED' OR EXISTS(SELECT 1 FROM delivery_pick_event mine WHERE mine.task_id=t.id AND mine.actor_id=${s.userId} AND mine.version>1)) ORDER BY t.id LIMIT ${n+1}`);return {items:rows.slice(0,n).map(pickView),next:rows.length>n?d2id(rows[n-1]!.id):null};}
  const r=await pickHead(tx,w,id),events=await tx.query(sql`SELECT version,state,actor_id,occurred_ms,reason_code FROM delivery_pick_event WHERE task_id=${id} ORDER BY version`);if(!owner&&r.assignee_id!==s.userId&&r.state!=='PICK_RECORDED'&&!events.some(e=>e.actor_id===s.userId&&d2n(e,'version')>1n))d2fail(404);
  const q=await held(tx,w,d2id(r.reservation_id),now),ls=await pickLines(tx,id),linked=await tx.query(sql`SELECT dispatch_id FROM delivery_pick_dispatch_link WHERE task_id=${id} ORDER BY version`),mayLink=owner&&['REVIEWED','PARTIALLY_DISPATCHED'].includes(String(r.state));
  const [label]=await tx.query(sql`SELECT sk.name AS sku_name,u.name AS unit_name FROM sku sk JOIN sku_unit u ON u.org_id=sk.org_id AND u.sku_id=sk.id WHERE sk.org_id=${w.orgId} AND sk.id=${d2id(r.sku_id)} AND u.id=${d2id(r.unit_id)}`);
  return {item:{...pickView(r),skuName:String(label?.sku_name??r.sku_id),unitName:String(label?.unit_name??r.unit_id),currentSourceAligned:pickAligned(r,ls,q),lines:ls.map(l=>({position:Number(d2n(l,'position')),layerId:d2id(l.layer_id),lotId:d2id(l.lot_id),batchNo:String(l.batch_no),expectedQtyE3:String(d2n(l,'held_qty_e3')),observedQtyE3:l.observed_qty_e3===null?null:String(d2n(l,'observed_qty_e3'))})),linkedDispatchIds:linked.map(x=>d2id(x.dispatch_id)),nextDispatchId:mayLink?q.dispatches.find(d=>d.version===d2n(r,'dispatch_version')+BigInt(linked.length)+1n)?.id??null:null,mayRecord:roles.includes('WAREHOUSE')&&r.assignee_id===s.userId&&r.state==='ASSIGNED',mayReview:roles.includes('WAREHOUSE')&&r.assignee_id!==s.userId&&r.state==='PICK_RECORDED',mayLink,mayCancel:owner&&!closed.includes(String(r.state)),history:events.map(e=>({version:String(d2n(e,'version')),state:e.state,actorId:d2id(e.actor_id),occurredAt:new Date(Number(d2n(e,'occurred_ms'))).toISOString(),reasonCode:e.reason_code}))}};
 });}
 mutate(a:D2Session,p:string,h:string,op:PickOp,id:string|null,b:unknown,k:unknown,trace:string){
  const key=d2key(k);d2id(trace);if(id)d2id(id);
  return retry(()=>this.sessions.withWriteSession(a.channel,a.token,a.csrfToken,async(tx,s)=>{
   const w=who(s,p,h),now=d2moment(this.clock),org=w.orgId,user=s.userId;await gate(tx,s,w,'delivery.pick',op==='RECORD'?'delivery.pick.record':op==='REVIEW'?'delivery.pick.review':'delivery.pick.assign',now);
   const r=id?await pickHead(tx,w,id):null;if((op==='CREATE')!==(r===null))d2fail(400);
   if(r&&((op==='RECORD'&&r.assignee_id!==user)||(op==='REVIEW'&&r.assignee_id===user)))d2fail(404);
   const raw=d2object(b,op==='CREATE'?['reservationId','expectedReservationVersion','assigneeId','plannedDay']:['expectedVersion',...(op==='RECORD'?['observedAllocations']:op==='LINK'?['dispatchId']:[])],op==='CREATE'?[]:['reasonCode']);
   const reason=raw.reasonCode===undefined?null:d2enum(raw.reasonCode,reasons),hash=digest([w,user,id,op,raw]),[old]=await tx.query(sql`SELECT task_id,state,version,request_hash,trace_id FROM delivery_pick_event WHERE org_id=${org} AND project_id=${p} AND warehouse_id=${h} AND actor_id=${user} AND idem_key=${key}`);const re=replay(old,hash,'task_id');if(re)return re;
   const task=id??randomUUID();let ver=1n,state:string;
   if(op==='CREATE'){
    const rid=d2id(raw.reservationId),expected=d2int(raw.expectedReservationVersion),assignee=d2id(raw.assigneeId),day=d2date(raw.plannedDay),q=await held(tx,w,rid,now);
    if(!q.usable||q.record.version!==expected||q.lines.length>200)d2fail(409);if(day<now.day||!(await staff(tx,w,'delivery.pick','',1,assignee)).length)d2fail(422);
    const [last]=await tx.query(sql`SELECT t.claim_round,e.state FROM delivery_pick_task t JOIN delivery_pick_event e ON e.task_id=t.id AND e.version=(SELECT MAX(z.version) FROM delivery_pick_event z WHERE z.task_id=t.id) WHERE t.reservation_id=${rid} ORDER BY t.claim_round DESC LIMIT 1`);
    if(last&&!closed.includes(String(last.state)))d2fail(409);
    await tx.execute(sql`INSERT INTO delivery_pick_task(id,org_id,project_id,warehouse_id,reservation_id,reservation_version,dispatch_version,claim_round,sku_id,unit_id,planned_day,assignee_id,maker_id,line_count,snapshot_ms) VALUES(${task},${org},${p},${h},${rid},${expected},${q.record.dispatchVersion},${last?d2n(last,'claim_round')+1n:1n},${q.record.source.sku},${q.record.source.unit},${day},${assignee},${user},${q.lines.length},${now.ms})`);
    for(const l of q.lines)await tx.execute(sql`INSERT INTO delivery_pick_task_line(task_id,position,layer_id,lot_id,held_qty_e3) VALUES(${task},${l.position},${l.layerId},${l.lotId},${l.qty})`);state='ASSIGNED';
   }else{
    if(!r||closed.includes(String(r.state)))d2fail(409);const expected=d2int(raw.expectedVersion);assertVersion(r,expected,now);ver=expected+1n;const ls=await pickLines(tx,task);
    if(op==='RECORD'){
     if(r.state!=='ASSIGNED')d2fail(409);const rows=decodeRows(raw.observedAllocations);if(ls.length!==rows.length)d2fail(422);
     for(const [i,l] of ls.entries()){const x=rows[i]!;if(x.pos!==Number(d2n(l,'position'))||x.layer!==l.layer_id||x.lot!==l.lot_id)d2fail(422);await tx.execute(sql`INSERT INTO delivery_pick_observation(task_id,position,version,observed_qty_e3) VALUES(${task},${x.pos},${ver},${x.qty})`);}state='PICK_RECORDED';
    }else if(op==='REVIEW'){
     if(r.state!=='PICK_RECORDED')d2fail(409);
     const q=await held(tx,w,d2id(r.reservation_id),now),participant=(await staff(tx,w,'delivery.pick','',1,d2id(r.assignee_id))).length===1;
     state=participant&&pickAligned(r,ls,q)&&ls.every(l=>l.observed_qty_e3!==null&&d2n(l,'observed_qty_e3')===d2n(l,'held_qty_e3'))?'REVIEWED':'REVIEW_REQUIRED';
    }else if(op==='LINK'){
     if(r.state!=='REVIEWED'&&r.state!=='PARTIALLY_DISPATCHED')d2fail(409);const did=d2id(raw.dispatchId),q=await held(tx,w,d2id(r.reservation_id),now),prev=await tx.query(sql`SELECT dispatch_id FROM delivery_pick_dispatch_link WHERE task_id=${task} ORDER BY version`),chain=q.dispatches.filter(x=>x.version>d2n(r,'dispatch_version')),d=chain[prev.length];
     const [review]=await tx.query(sql`SELECT occurred_ms FROM delivery_pick_event WHERE task_id=${task} AND version=3 AND state='REVIEWED'`);
     if(!review||!d||d.id!==did||d.ms<d2n(review,'occurred_ms')||prev.some((l,i)=>l.dispatch_id!==chain[i]?.id))d2fail(409);
     const remaining=new Map(ls.map(l=>[Number(d2n(l,'position')),{layer:l.layer_id,lot:l.lot_id,qty:d2n(l,'held_qty_e3')}]));
     for(const x of chain.slice(0,prev.length+1))for(const m of x.moves){const l=remaining.get(m.pos);if(!l||l.layer!==m.layer||l.lot!==m.lot||l.qty<m.qty)d2fail(409);l.qty-=m.qty;}
     await tx.execute(sql`INSERT INTO delivery_pick_dispatch_link(task_id,version,dispatch_id) VALUES(${task},${ver},${did})`);state=[...remaining.values()].every(l=>l.qty===0n)?'DISPATCH_LINKED':'PARTIALLY_DISPATCHED';
    }else state='CANCELLED';
   }
   await tx.execute(sql`INSERT INTO delivery_pick_event(task_id,version,org_id,project_id,warehouse_id,state,actor_id,occurred_ms,reason_code,idem_key,request_hash,trace_id) VALUES(${task},${ver},${org},${p},${h},${state},${user},${now.ms},${reason},${key},${hash},${trace})`);return receipt(task,state,ver,trace,false);
  }));
 }
}
export class InternalTrips{
 constructor(private sessions:AuthSessions,private clock:()=>number=Date.now){}
 scopes(a:D2Session,after='',n=40){return this.sessions.withReadSession(a.channel,a.token,(tx,s)=>scopeList(tx,s,'delivery.dispatch',after,n));}
 choices(a:D2Session,p:string,h:string,k:'people'|'dispatches',after='',n=40){if(after)d2id(after);d2page(n);return this.sessions.withReadSession(a.channel,a.token,async(tx,s)=>{const w=who(s,p,h),now=d2moment(this.clock);await gate(tx,s,w,'delivery.dispatch','delivery.trip.assign',now);
  if(k==='people'){const r=await staff(tx,w,'delivery.dispatch',after,n+1);return {items:r.slice(0,n),next:r.length>n?r[n-1]!.id:null};}
  const rows=await tx.query(sql`SELECT d.id FROM stock_dispatch d WHERE d.org_id=${w.orgId} AND d.project_id=${p} AND d.warehouse_id=${h} AND d.id>${after} AND NOT EXISTS(SELECT 1 FROM delivery_trip_stop s WHERE s.dispatch_id=d.id AND NOT EXISTS(SELECT 1 FROM delivery_trip_event e WHERE e.trip_id=s.trip_id AND e.state='CANCELLED')) ORDER BY d.id LIMIT ${n+1}`);
  const items=[];for(const r of rows.slice(0,n)){const x=await dispatched(tx,w,d2id(r.id),now);if(!x.stopsResolved)items.push(x);}return {items,next:rows.length>n?d2id(rows[n-1]!.id):null};
 });}
 read(a:D2Session,p:string,h:string,id?:string,after='',n=40){if(id)d2id(id);if(after)d2id(after);d2page(n);return this.sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
  const w=who(s,p,h),now=d2moment(this.clock),roles=await gate(tx,s,w,'delivery.dispatch','delivery.trip.read',now),owner=roles.includes('OWNER');
  if(!id){const rows=await tx.query(sql`SELECT t.*,e.version,e.state,e.assignee_id FROM delivery_trip t JOIN delivery_trip_event e ON e.trip_id=t.id AND e.version=(SELECT MAX(z.version) FROM delivery_trip_event z WHERE z.trip_id=t.id) WHERE t.org_id=${w.orgId} AND t.project_id=${p} AND t.warehouse_id=${h} AND t.id>${after} AND (${owner?1:0}=1 OR (e.assignee_id=${s.userId} AND e.state='ASSIGNED')) ORDER BY t.id LIMIT ${n+1}`);return {items:rows.slice(0,n).map(tripView),next:rows.length>n?d2id(rows[n-1]!.id):null};}
  const r=await tripHead(tx,w,id);if(!owner&&(r.assignee_id!==s.userId||r.state!=='ASSIGNED'))d2fail(404);const ls=[];for(const [i,k] of (await stops(tx,r)).entries())ls.push({...await dispatched(tx,w,k,now),position:i+1});
  const resolved=ls.every(x=>x.stopsResolved),hs=owner?await tx.query(sql`SELECT version,state,actor_id,assignee_id,occurred_ms,handover_reason FROM delivery_trip_event WHERE trip_id=${id} ORDER BY version`):[];
  return {item:{...tripView(r),stops:ls,coreOutcome:resolved?'ALL_CORE_RESOLVED':'FOLLOWUP_REQUIRED',mayReplan:owner&&!resolved&&r.state==='ASSIGNED',mayCancel:owner&&r.state==='ASSIGNED',history:hs.map(e=>({version:String(d2n(e,'version')),state:e.state,actorId:d2id(e.actor_id),assigneeId:d2id(e.assignee_id),occurredAt:new Date(Number(d2n(e,'occurred_ms'))).toISOString(),reasonCode:e.handover_reason}))}};
 });}
 mutate(a:D2Session,p:string,h:string,op:TripOp,id:string|null,b:unknown,k:unknown,trace:string){
  const key=d2key(k);d2id(trace);if(id)d2id(id);
  return retry(()=>this.sessions.withWriteSession(a.channel,a.token,a.csrfToken,async(tx,s)=>{
   const w=who(s,p,h),now=d2moment(this.clock),org=w.orgId,user=s.userId;await gate(tx,s,w,'delivery.dispatch','delivery.trip.assign',now);const r=id?await tripHead(tx,w,id):null;if((op==='CREATE')!==(r===null))d2fail(400);
   const raw=d2object(b,op==='CREATE'?['internalAssigneeId','plannedDay','orderedDispatchIds']:op==='REPLAN'?['expectedVersion','internalAssigneeId','orderedDispatchIds','reasonCode']:['expectedVersion','reasonCode']);
   const reason=raw.reasonCode===undefined?null:d2enum(raw.reasonCode,op==='REPLAN'?['ORDER_ADJUSTMENT','INTERNAL_FOLLOWUP_HANDOVER'] as const:['ENTRY_WITHDRAWN'] as const),hash=digest([w,user,id,op,raw]),[old]=await tx.query(sql`SELECT trip_id,state,version,request_hash,trace_id FROM delivery_trip_event WHERE org_id=${org} AND project_id=${p} AND warehouse_id=${h} AND actor_id=${user} AND idem_key=${key}`);const re=replay(old,hash,'trip_id');if(re)return re;
   const task=id??randomUUID();let ver=1n,state='ASSIGNED',assignee:string,order:string[];
   if(op==='CREATE'){
    order=ids(raw.orderedDispatchIds);assignee=d2id(raw.internalAssigneeId);const day=d2date(raw.plannedDay);
    if(day<now.day||!(await staff(tx,w,'delivery.dispatch','',1,assignee)).length)d2fail(422);
    await tx.execute(sql`INSERT INTO delivery_trip(id,org_id,project_id,warehouse_id,planned_day,maker_id,stop_count,created_ms) VALUES(${task},${org},${p},${h},${day},${user},${order.length},${now.ms})`);
    for(const did of order){
     const d=await dispatched(tx,w,did,now);if(d.stopsResolved||day<d.dispatchDay)d2fail(422);
     const [last]=await tx.query(sql`SELECT s.claim_round,e.state FROM delivery_trip_stop s JOIN delivery_trip_event e ON e.trip_id=s.trip_id AND e.version=(SELECT MAX(z.version) FROM delivery_trip_event z WHERE z.trip_id=s.trip_id) WHERE s.dispatch_id=${did} ORDER BY s.claim_round DESC LIMIT 1`);
     if(last&&last.state!=='CANCELLED')d2fail(409);await tx.execute(sql`INSERT INTO delivery_trip_stop(trip_id,dispatch_id,claim_round) VALUES(${task},${did},${last?d2n(last,'claim_round')+1n:1n})`);
    }
   }else{
    if(!r||r.state!=='ASSIGNED')d2fail(409);const expected=d2int(raw.expectedVersion);assertVersion(r,expected,now);ver=expected+1n;order=await stops(tx,r);assignee=d2id(r.assignee_id);
    if(op==='REPLAN'){
     const next=ids(raw.orderedDispatchIds),ix=d2id(raw.internalAssigneeId);if(setOf(next)!==setOf(order)||!(await staff(tx,w,'delivery.dispatch','',1,ix)).length||ix!==assignee&&reason!=='INTERNAL_FOLLOWUP_HANDOVER')d2fail(422);
     let pending=false;for(const d of next)if(!(await dispatched(tx,w,d,now)).stopsResolved)pending=true;if(!pending)d2fail(409);order=next;assignee=ix;
    }else state='CANCELLED';
   }
   await tx.execute(sql`INSERT INTO delivery_trip_event(trip_id,version,org_id,project_id,warehouse_id,state,actor_id,assignee_id,ordered_dispatch_ids,occurred_ms,handover_reason,idem_key,request_hash,trace_id) VALUES(${task},${ver},${org},${p},${h},${state},${user},${assignee},${JSON.stringify(order)},${now.ms},${reason},${key},${hash},${trace})`);return receipt(task,state,ver,trace,false);
  }));
 }
}
