import {createHash,randomUUID} from 'node:crypto';
import type {AuthSessions} from '../../session.js';
import {isUniqueViolation,type Transaction} from '../../connection.js';
import type {AuthenticatedSubject} from '../../authorization.js';
import {sql} from '../../sql.js';
import {d2enum,d2fail,d2id,d2json,d2key,d2moment,d2n,d2page,type D2Session,type Row} from '../compliance-rule.js';
import type {WarehouseScope} from '../reservation-ledger.js';
import {candidates,eligibleAssignees,isAssignedStaff,loadPhysical,sourceKinds} from './facts.js';
import {command,type Operation} from './command.js';
import {gate,getCount,head,scopes} from './reads.js';
const scope=(s:AuthenticatedSubject,p:string,w:string):WarehouseScope=>({orgId:s.orgId,projectId:d2id(p),warehouseId:d2id(w)});
const ack=(id:string,state:string,version:bigint,trace:string,replayed:boolean)=>({id,status:state,version:String(version),auditEventId:trace,replayed,doesNotPost:true});
const done=['CANCELLED','STALE_RECOUNT','RECOUNT_REQUIRED','REVIEWED_MATCH','REVIEWED_VARIANCE'];
export class InventoryCounts{
 constructor(private sessions:AuthSessions,private clock:()=>number=Date.now){}
 scopes(a:D2Session,after='',n=40){return this.sessions.withReadSession(a.channel,a.token,(tx,s)=>scopes(tx,s,after,n));}
 read(a:D2Session,p:string,w:string,id?:string,after='',n=40){return this.sessions.withReadSession(a.channel,a.token,(tx,s)=>getCount(tx,s,scope(s,p,w),id,after,n));}
 choices(a:D2Session,p:string,w:string,kind:string,after='',count=40){
  if(after)d2id(after);const n=d2page(count);return this.sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
   const where=scope(s,p,w);await gate(tx,s,where,'inventory.count.assign');
   if(kind==='ASSIGNEES'){const rows=await eligibleAssignees(tx,where,after,n+1);return {items:rows.slice(0,n).map(r=>({id:d2id(r.id),label:String(r.login)})),next:rows.length>n?String(rows[n-1]!.id):null};}
   const rows=await candidates(tx,where,d2enum(kind,sourceKinds),after,n+1);return {items:rows.slice(0,n),next:rows.length>n?rows[n-1]!.id:null};
  });
 }
 async mutate(a:D2Session,p:string,w:string,op:Operation,id:string|null,raw:unknown,k:unknown,requestId:string){
  const cmd=command(op,raw),key=d2key(k);d2id(requestId);if(id!==null)d2id(id);
  const execute=()=>this.sessions.withWriteSession(a.channel,a.token,a.csrfToken,async(tx,s)=>{
   const where=scope(s,p,w),org=where.orgId,user=s.userId;
   await gate(tx,s,where,op==='CREATE'||op==='CANCEL'?'inventory.count.assign':op==='REVIEW'?'inventory.count.review':'inventory.count.record');
   const c=id!==null?await head(tx,where,id):null;if((op==='CREATE')!==(c===null))d2fail(400);
   if(c&&((op==='PRIMARY'&&user!==c.primary_id)||(op==='SECONDARY'&&user!==c.secondary_id)||(op==='REVIEW'&&(user===c.primary_id||user===c.secondary_id))))d2fail(404);
   const hash=createHash('sha256').update(d2json([where,user,id,cmd])).digest('hex');
   const [old]=await tx.query(sql`SELECT task_id,version,state,request_hash,trace_id FROM inventory_count_event WHERE org_id=${org} AND project_id=${p} AND warehouse_id=${w} AND actor_id=${user} AND idem_key=${key}`);
   if(old){if(old.request_hash!==hash)d2fail(409);return ack(d2id(old.task_id),String(old.state),d2n(old,'version'),d2id(old.trace_id),true);}
   const now=d2moment(this.clock),taskId=id??randomUUID();let status:string,version=1n;
   if(cmd.op==='CREATE'){
    if(!await isAssignedStaff(tx,where,cmd.primary)||!await isAssignedStaff(tx,where,cmd.secondary))d2fail(422);
    await tx.execute(sql`INSERT INTO inventory_count_task(id,org_id,project_id,warehouse_id,title,creator_id,primary_id,secondary_id,snapshot_ms,business_day,line_count) VALUES(${taskId},${org},${p},${w},${cmd.title},${user},${cmd.primary},${cmd.secondary},${now.ms},${now.day},${cmd.refs.length})`);
    for(const r of cmd.refs){
     const f=await loadPhysical(tx,where,r,now);if(f.qty<=0n)d2fail(422);
     const [last]=await tx.query(sql`SELECT l.source_round,e.state FROM inventory_count_task_line l JOIN inventory_count_event e ON e.task_id=l.task_id AND e.version=(SELECT MAX(h.version) FROM inventory_count_event h WHERE h.task_id=l.task_id) WHERE l.org_id=${org} AND l.project_id=${p} AND l.warehouse_id=${w} AND l.source_kind=${f.kind} AND l.source_layer_id=${f.id} ORDER BY l.source_round DESC LIMIT 1`);
     if(last&&!done.includes(String(last.state)))d2fail(409);
     const round=last?d2n(last,'source_round')+1n:1n;
     await tx.execute(sql`INSERT INTO inventory_count_task_line(id,task_id,org_id,project_id,warehouse_id,source_kind,source_layer_id,source_round,original_layer_id,lot_id,sku_id,base_unit_id,base_unit_version,bucket,expected_qty_e3,watermark) VALUES(${randomUUID()},${taskId},${org},${p},${w},${f.kind},${f.id},${round},${f.original},${f.lot},${f.sku},${f.unit},${f.unitVersion},${f.bucket},${f.qty},${f.watermark})`);
    }status='WAIT_PRIMARY';
   }else{
    if(!c||done.includes(String(c.state))||cmd.ver!==d2n(c,'version')||now.ms<d2n(c,'occurred_ms'))d2fail(409);version=cmd.ver+1n;
    const lines=await tx.query(sql`SELECT * FROM inventory_count_task_line WHERE task_id=${taskId} ORDER BY id`);if(BigInt(lines.length)!==d2n(c,'line_count'))d2fail(503);
    if(cmd.op==='PRIMARY'||cmd.op==='SECONDARY'){
     if(c.state!==(cmd.op==='PRIMARY'?'WAIT_PRIMARY':'WAIT_SECONDARY'))d2fail(409);
     if(cmd.day<String(c.business_day)||cmd.day>now.day||cmd.counts.length!==lines.length)d2fail(422);
     const [prior]=await tx.query(sql`SELECT MAX(actual_count_day) AS day FROM inventory_count_observation WHERE task_id=${taskId}`);if(prior?.day&&cmd.day<String(prior.day))d2fail(422);
     for(const [i,l] of lines.entries()){const b=cmd.counts[i];if(!b||b.id!==l.id)d2fail(422);
      await tx.execute(sql`INSERT INTO inventory_count_observation(task_id,line_id,org_id,event_version,stage,actor_id,actual_count_day,observed_qty_e3) VALUES(${taskId},${b.id},${org},${version},${cmd.op},${user},${cmd.day},${b.qty})`);
     }status=cmd.op==='PRIMARY'?'WAIT_SECONDARY':'WAIT_REVIEW';
    }else if(cmd.op==='REVIEW'){
     if(c.state!=='WAIT_REVIEW')d2fail(409);status=await decide(tx,where,taskId,lines,now);
    }else status='CANCELLED';
   }
   await tx.execute(sql`INSERT INTO inventory_count_event(task_id,version,org_id,project_id,warehouse_id,state,actor_id,occurred_ms,business_day,reason_code,idem_key,request_hash,trace_id) VALUES(${taskId},${version},${org},${p},${w},${status},${user},${now.ms},${now.day},${cmd.op==='CREATE'?null:cmd.reason},${key},${hash},${requestId})`);
   return ack(taskId,status,version,requestId,false);
  });
  try{return await execute();}catch(e){if(!isUniqueViolation(e))throw e;
   try{return await execute();}catch(second){if(isUniqueViolation(second))d2fail(409);throw second;}}
 }
}
async function decide(tx:Transaction,w:WarehouseScope,task:string,lines:readonly Row[],now:ReturnType<typeof d2moment>){
 const obs=await tx.query(sql`SELECT line_id,stage,observed_qty_e3 FROM inventory_count_observation WHERE task_id=${task}`),map=new Map(obs.map(o=>[String(o.line_id)+':'+o.stage,d2n(o,'observed_qty_e3')]));
 let drift=false,different=false,variance=false;
 for(const l of lines){
  const f=await loadPhysical(tx,w,{sourceKind:d2enum(l.source_kind,sourceKinds),sourceLayerId:d2id(l.source_layer_id)},now),expected=d2n(l,'expected_qty_e3');
  drift ||= f.watermark!==l.watermark||f.qty!==expected;
  const a=map.get(String(l.id)+':PRIMARY'),b=map.get(String(l.id)+':SECONDARY');if(a===undefined||b===undefined)d2fail(503);
  different ||= a!==b;variance ||= b!==expected;
 }
 return drift?'STALE_RECOUNT':different?'RECOUNT_REQUIRED':variance?'REVIEWED_VARIANCE':'REVIEWED_MATCH';
}
