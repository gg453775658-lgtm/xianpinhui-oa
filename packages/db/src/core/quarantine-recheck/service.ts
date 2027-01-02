import {createHash,randomUUID} from 'node:crypto';
import {isUniqueViolation,type Transaction} from '../../connection.js';
import {authorize,type AuthenticatedSubject} from '../../authorization.js';
import type {AuthSessions} from '../../session.js';
import {sql} from '../../sql.js';
import {d2date,d2enum,d2fail,d2id,d2int,d2json,d2key,d2moment,d2n,d2object,d2page,POLICY_SLOTS,type D2Session,type Row} from '../compliance-rule.js';
import {QUARANTINE_RECHECK_SCHEMA,requireDeliveryEra} from '../delivery-stack-schema.js';
import {EvidenceError,type EvidenceFixtureStore} from '../evidence-storage.js';
import type {WarehouseScope} from '../reservation-ledger.js';
import {assess,physicalLayer,kinds,physicalResults,reasons,type Kind,type Ref} from './facts.js';

const fixed={qualityState:'QUARANTINE',isSellable:false,doesNotPost:true} as const;
type Scope=WarehouseScope;
type Gate='quarantine.recheck.read'|'quarantine.recheck.record'|'quarantine.recheck.review';
async function scopeGate(tx:Transaction,s:AuthenticatedSubject,w:Scope,action:Gate,makerId?:string){
 const [head]=await tx.query(sql`SELECT MAX(migration_name) AS latest FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`);
 if(head?.latest!==QUARANTINE_RECHECK_SCHEMA)d2fail(404);await requireDeliveryEra(tx,QUARANTINE_RECHECK_SCHEMA);
 if(!await authorize(tx,s,{action,orgId:w.orgId,projectIds:[w.projectId],warehouseIds:[w.warehouseId],...(makerId?{makerId}:{})})||
  !(await tx.query(sql`SELECT project_id FROM project_warehouse WHERE org_id=${w.orgId} AND project_id=${w.projectId} AND warehouse_id=${w.warehouseId}`)).length)d2fail(404);
}
type Op='SUBMIT'|'REVIEW'|'CANCEL';
function input(op:Op,body:unknown){
 if(op==='SUBMIT'){const b=d2object(body,['sourceKind','sourceLayerId','observedQtyE3','actualInspectionDate','physicalResult','reasonCode']);
  return {op,kind:d2enum(b.sourceKind,kinds),layer:d2id(b.sourceLayerId),qty:d2int(b.observedQtyE3,true),day:d2date(b.actualInspectionDate),physical:d2enum(b.physicalResult,physicalResults),reason:d2enum(b.reasonCode,reasons)} as const;}
 if(op==='CANCEL'){const b=d2object(body,['expectedVersion','reasonCode']);return {op,expected:d2int(b.expectedVersion),reason:d2enum(b.reasonCode,['ENTRY_WITHDRAWN'] as const)} as const;}
 const b=d2object(body,['expectedVersion','decision','evidenceRefs','reasonCode']),decision=d2enum(b.decision,['RELEASE_PENDING','CONTINUE_QUARANTINE'] as const),reason=d2enum(b.reasonCode,reasons);
 if(decision==='RELEASE_PENDING'&&reason!=='CHECKS_CONFIRMED'||decision==='CONTINUE_QUARANTINE'&&reason==='CHECKS_CONFIRMED')d2fail(422);
 if(!Array.isArray(b.evidenceRefs)||b.evidenceRefs.length>5)d2fail(400);
 const refs=b.evidenceRefs.map(v=>{const p=d2object(v,['slot','recordId','version']);return {slot:d2enum(p.slot,POLICY_SLOTS),recordId:d2id(p.recordId),version:String(d2int(p.version))};}).sort((a,b)=>a.slot.localeCompare(b.slot));
 if(new Set(refs.map(x=>x.slot)).size!==refs.length)d2fail(400);
 return {op,expected:d2int(b.expectedVersion),decision,reason,refs} as const;
}
const scope=(s:AuthenticatedSubject,pid:string,wid:string)=>({orgId:s.orgId,projectId:d2id(pid),warehouseId:d2id(wid)});
async function findCase(tx:Transaction,w:Scope,id:string){
 const [c]=await tx.query(sql`SELECT * FROM quarantine_recheck_case WHERE org_id=${w.orgId} AND project_id=${w.projectId} AND warehouse_id=${w.warehouseId} AND id=${id}`);if(!c)d2fail(404);return c;
}
const receipt=(id:string,state:string,v:bigint,trace:string,replayed:boolean)=>({id,status:state,version:String(v),auditEventId:trace,replayed,...fixed});
function projectCase(c:Row){return {id:d2id(c.id),projectId:d2id(c.project_id),warehouseId:d2id(c.warehouse_id),sourceKind:d2enum(c.source_kind,kinds),sourceLayerId:d2id(c.source_layer_id),originalLayerId:d2id(c.original_layer_id),lotId:d2id(c.lot_id),skuId:d2id(c.sku_id),baseUnitId:d2id(c.base_unit_id),baseUnitVersion:String(d2n(c,'base_unit_version')),roundNo:String(d2n(c,'round_no')),expectedQtyE3:String(d2n(c,'expected_qty_e3')),observedQtyE3:String(d2n(c,'observed_qty_e3')),actualInspectionDate:d2date(c.inspection_day),physicalResult:d2enum(c.physical_result,physicalResults),makerId:d2id(c.maker_id),...fixed};}
async function eventRows(tx:Transaction,id:string){return tx.query(sql`SELECT * FROM quarantine_recheck_event WHERE case_id=${id} ORDER BY version`);}
function viewEvent(e:Row){return {version:String(d2n(e,'version')),state:String(e.state),actorId:d2id(e.actor_id),businessDay:d2date(e.day),occurredAt:new Date(Number(d2n(e,'occurred_ms'))).toISOString(),reasonCode:String(e.reason_code),ruleVersion:e.rule_version===null?null:String(d2n(e,'rule_version')),traceId:d2id(e.trace_id)};}
export class QuarantineRechecks{
 constructor(private sessions:AuthSessions,private store:EvidenceFixtureStore,private clock:()=>number=Date.now){if(!sessions.matchesEvidenceFixture(store))throw Error('Bound evidence fixture required');}
 async mutate(a:D2Session,pid:string,wid:string,op:Op,id:string|null,body:unknown,keyValue:unknown,rid:string){
  if(id!==null)d2id(id);d2id(rid);const cmd=input(op,body),key=d2key(keyValue);
  const evaluate=async(tx:Transaction,s:AuthenticatedSubject)=>{
   const w=scope(s,pid,wid);await scopeGate(tx,s,w,'quarantine.recheck.read');
   const c=id?await findCase(tx,w,id):null,maker=c?d2id(c.maker_id):s.userId;
   await scopeGate(tx,s,w,op==='REVIEW'?'quarantine.recheck.review':'quarantine.recheck.record',op==='REVIEW'?maker:undefined);
   if(op==='CANCEL'&&maker!==s.userId)d2fail(404);
   const hash=createHash('sha256').update(d2json([w,s.userId,id,cmd])).digest('hex');
   const [old]=await tx.query(sql`SELECT case_id,version,state,request_hash,trace_id FROM quarantine_recheck_event WHERE org_id=${w.orgId} AND project_id=${pid} AND warehouse_id=${wid} AND actor_id=${s.userId} AND idem_key=${key}`);
   if(old){if(old.request_hash!==hash)d2fail(409);return {tag:'REPLAY' as const,value:receipt(d2id(old.case_id),String(old.state),d2n(old,'version'),d2id(old.trace_id),true)};}
   const now=d2moment(this.clock),kind=cmd.op==='SUBMIT'?cmd.kind:d2enum(c!.source_kind,kinds),layerId=cmd.op==='SUBMIT'?cmd.layer:d2id(c!.source_layer_id);
   const last=await tx.query(sql`SELECT c.id,c.round_no,(SELECT MAX(e.version) FROM quarantine_recheck_event e WHERE e.case_id=c.id) AS event_version,(SELECT MAX(e.occurred_ms) FROM quarantine_recheck_event e WHERE e.case_id=c.id) AS last_ms FROM quarantine_recheck_case c WHERE c.org_id=${w.orgId} AND c.project_id=${pid} AND c.warehouse_id=${wid} AND c.source_kind=${kind} AND c.source_layer_id=${layerId} ORDER BY c.round_no DESC LIMIT 1`);
   if(last[0]&&d2n(last[0],'last_ms')>now.ms)d2fail(409);
   if(cmd.op==='SUBMIT'?(last[0]&&d2n(last[0],'event_version')!==2n):(!c||last[0]?.id!==id||cmd.expected!==1n||d2n(last[0],'event_version')!==cmd.expected))d2fail(409);
   const quantity=cmd.op==='SUBMIT'?cmd.qty:d2n(c!,'observed_qty_e3'),physical=cmd.op==='SUBMIT'?cmd.physical:d2enum(c!.physical_result,physicalResults),day=cmd.op==='SUBMIT'?cmd.day:d2date(c!.inspection_day);
   // Withdrawal only closes the maker's pending round. It must not depend on
   // the availability of a subsequently retired source registration or file.
   const live=op==='CANCEL'?null:await physicalLayer(tx,w,kind,layerId,now);
   const p=live??{id:layerId,kind,original:d2id(c!.original_layer_id),quantity:d2n(c!,'expected_qty_e3'),received:day,
    l:{lotId:d2id(c!.lot_id),skuId:d2id(c!.sku_id),baseUnitId:d2id(c!.base_unit_id),baseUnitVersion:d2n(c!,'base_unit_version')}};
   if(day>now.day||day<p.received)d2fail(422);
   if(c&&(p.original!==c.original_layer_id||p.l.lotId!==c.lot_id||p.l.skuId!==c.sku_id||p.l.baseUnitId!==c.base_unit_id||p.l.baseUnitVersion!==d2n(c,'base_unit_version')||p.quantity!==d2n(c,'expected_qty_e3')))d2fail(409);
   const selected:readonly Ref[]|null=cmd.op==='REVIEW'?cmd.refs:null;
   const facts=live?await assess(tx,w,live,now,selected):null;
   if(cmd.op==='REVIEW'&&cmd.decision==='RELEASE_PENDING'&&(quantity!==p.quantity||physical!=='CHECKED_NO_VISIBLE_ABNORMALITY'||!facts?.qualified))d2fail(422);
   const round=cmd.op==='SUBMIT'?(last[0]?d2n(last[0],'round_no'):0n)+1n:d2n(c!,'round_no');
   const version=cmd.op==='SUBMIT'?1n:2n,state=cmd.op==='SUBMIT'?'SUBMITTED':cmd.op==='CANCEL'?'CANCELLED':'REVIEWED_'+cmd.decision;
   const print=d2json([w,s.userId,round,state,version,now.day,p.original,p.quantity,p.l.lotId,p.l.skuId,p.l.baseUnitId,p.l.baseUnitVersion,facts]);
   return {tag:'PLAN' as const,print,now,p,quantity,day,physical,round,state,version,facts,w,hash};
  };
  const phase=(tx:Transaction,s:AuthenticatedSubject)=>evaluate(tx,s);
  const pre=await this.sessions.withWriteSession(a.channel,a.token,a.csrfToken,phase);if(pre.tag==='REPLAY')return pre.value;
  const unverified=new Set<string>();
  for(const c of pre.facts?.checks??[])if(c.attachment){
   try{await this.store.readVerified(c.attachment);}
   catch(e){if(!(e instanceof EvidenceError)||e.statusCode!==503)throw e;
    if(cmd.op==='REVIEW'&&cmd.decision==='RELEASE_PENDING')d2fail(503);unverified.add(c.slot);}
  }
  const work=()=>this.sessions.withWriteSession(a.channel,a.token,a.csrfToken,async(tx,s)=>{
   const v=await evaluate(tx,s);if(v.tag==='REPLAY')return v.value;
   if(v.print!==pre.print||v.now.ms<pre.now.ms)d2fail(409);const caseId=id??randomUUID(),{p,w}=v;
   if(cmd.op==='SUBMIT')await tx.execute(sql`INSERT INTO quarantine_recheck_case(id,org_id,project_id,warehouse_id,source_kind,source_layer_id,original_layer_id,lot_id,sku_id,base_unit_id,base_unit_version,round_no,expected_qty_e3,observed_qty_e3,inspection_day,physical_result,maker_id) VALUES(${caseId},${w.orgId},${pid},${wid},${p.kind},${p.id},${p.original},${p.l.lotId},${p.l.skuId},${p.l.baseUnitId},${p.l.baseUnitVersion},${v.round},${p.quantity},${v.quantity},${v.day},${v.physical},${s.userId})`);
   for(const candidate of v.facts?.checks??[]){const c=unverified.has(candidate.slot)?{slot:candidate.slot,recordId:null,version:null,revision:null,attachment:null}:candidate;await tx.execute(sql`INSERT INTO quarantine_recheck_evidence(org_id,project_id,warehouse_id,case_id,event_version,slot,check_state,record_id,record_version,review_revision) VALUES(${w.orgId},${pid},${wid},${caseId},${v.version},${c.slot},${c.attachment?'CURRENT_APPROVED':'NOT_CONFIRMED'},${c.recordId},${c.version===null?null:BigInt(c.version)},${c.revision===null?null:BigInt(c.revision)})`);}
   await tx.execute(sql`INSERT INTO quarantine_recheck_event(case_id,version,org_id,project_id,warehouse_id,state,actor_id,day,occurred_ms,reason_code,rule_version,evidence_count,idem_key,request_hash,trace_id) VALUES(${caseId},${v.version},${w.orgId},${pid},${wid},${v.state},${s.userId},${v.now.day},${v.now.ms},${cmd.reason},${v.facts?.ruleVersion?BigInt(v.facts.ruleVersion):null},${v.facts?.checks.length??0},${key},${v.hash},${rid})`);
   return receipt(caseId,v.state,v.version,rid,false);
  });
  try{return await work();}catch(e){if(!isUniqueViolation(e))throw e;const again=await this.sessions.withWriteSession(a.channel,a.token,a.csrfToken,phase);if(again.tag==='REPLAY')return again.value;d2fail(409);}
 }
 async read(a:D2Session,pid:string,wid:string,id?:string,after='',count=40){
  if(id)d2id(id);if(after)d2id(after);const limit=d2page(count);
  return this.sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
   const w=scope(s,pid,wid);await scopeGate(tx,s,w,'quarantine.recheck.read');
   if(!id){const rows=await tx.query(sql`SELECT c.*,e.state,e.version FROM quarantine_recheck_case c JOIN quarantine_recheck_event e ON e.case_id=c.id AND e.version=(SELECT MAX(v.version) FROM quarantine_recheck_event v WHERE v.case_id=c.id) WHERE c.org_id=${w.orgId} AND c.project_id=${pid} AND c.warehouse_id=${wid} AND c.id>${after} ORDER BY c.id LIMIT ${limit+1}`);const items=rows.slice(0,limit).map(c=>({...projectCase(c),status:String(c.state),version:String(d2n(c,'version'))}));return {items,next:rows.length>limit?items.at(-1)!.id:null};}
   const c=await findCase(tx,w,id),events=await eventRows(tx,id),evidence=await tx.query(sql`SELECT * FROM quarantine_recheck_evidence WHERE case_id=${id} ORDER BY event_version,slot`),head=events.at(-1);if(!head)d2fail(503);
   const history=events.map(e=>({...viewEvent(e),evidence:evidence.filter(x=>d2n(x,'event_version')===d2n(e,'version')).map(x=>({slot:String(x.slot),checkState:String(x.check_state),recordId:x.record_id,version:x.record_version===null?null:String(d2n(x,'record_version')),reviewRevision:x.review_revision===null?null:String(d2n(x,'review_revision'))}))}));
   const now=d2moment(this.clock),p=await physicalLayer(tx,w,d2enum(c.source_kind,kinds),d2id(c.source_layer_id),now),facts=await assess(tx,w,p,now,null);
   return {item:{...projectCase(c),status:String(head.state),version:String(d2n(head,'version')),history,current:{businessDay:now.day,ruleVersion:facts.ruleVersion,expiryExclusive:facts.expiryExclusive,evidenceRefs:facts.checks.filter(x=>x.recordId!==null).map(({slot,recordId,version})=>({slot,recordId,version})),missingSlots:facts.checks.filter(x=>!x.recordId).map(x=>x.slot),currentChecksComplete:facts.qualified,physicalIntegrityRecheckedAtDecisionOnly:true}}};
  });
 }
 async scopes(a:D2Session,after='',count=40){
  const limit=d2page(count);let pid='',wid='';if(after){const pair=after.split(':');if(pair.length!==2)d2fail(400);pid=d2id(pair[0]);wid=d2id(pair[1]);}
  return this.sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
   const [head]=await tx.query(sql`SELECT MAX(migration_name) AS latest FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`);if(head?.latest!==QUARANTINE_RECHECK_SCHEMA)d2fail(404);
   const rows=await tx.query(sql`SELECT w.project_id,w.warehouse_id,p.name AS project_name,h.name AS warehouse_name
    FROM project_warehouse w JOIN project_profile p ON p.org_id=w.org_id AND p.project_id=w.project_id JOIN warehouse_profile h ON h.org_id=w.org_id AND h.warehouse_id=w.warehouse_id
    WHERE w.org_id=${s.orgId} AND p.kind IN ('BUSINESS','COMMON_POOL') AND (w.project_id>${pid} OR (w.project_id=${pid} AND w.warehouse_id>${wid}))
    AND EXISTS(SELECT 1 FROM user_role u JOIN role_permission rp ON rp.role_code=u.role_code AND rp.permission_code='quarantine.recheck.read'
      WHERE u.org_id=w.org_id AND u.user_id=${s.userId} AND (u.role_code='OWNER' OR (u.role_code IN ('ADMIN','WAREHOUSE')
      AND EXISTS(SELECT 1 FROM project_member pm WHERE pm.org_id=u.org_id AND pm.user_id=u.user_id AND pm.role_code=u.role_code AND pm.project_id=w.project_id)
      AND EXISTS(SELECT 1 FROM warehouse_member wm WHERE wm.org_id=u.org_id AND wm.user_id=u.user_id AND wm.role_code=u.role_code AND wm.warehouse_id=w.warehouse_id))))
    ORDER BY w.project_id,w.warehouse_id LIMIT ${limit+1}`);
   const items=[];for(const r of rows.slice(0,limit)){const w=scope(s,d2id(r.project_id),d2id(r.warehouse_id));await scopeGate(tx,s,w,'quarantine.recheck.read');items.push({projectId:w.projectId,warehouseId:w.warehouseId,projectName:String(r.project_name),warehouseName:String(r.warehouse_name),key:w.projectId+':'+w.warehouseId});}
   return {items,next:rows.length>limit?items.at(-1)!.key:null};
  });
 }
 async sources(a:D2Session,pid:string,wid:string,kind:Kind,after='',count=40){
  if(after)d2id(after);const limit=d2page(count);return this.sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
   const w=scope(s,pid,wid);await scopeGate(tx,s,w,'quarantine.recheck.read');
   const list=kind==='PROCUREMENT'?sql`SELECT c.id AS id,c.lot_id,c.sku_id,c.qty_e3 FROM cost_layer c WHERE c.org_id=${w.orgId} AND c.project_id=${pid} AND c.warehouse_id=${wid} AND c.bucket='QUARANTINE' AND c.id>${after} ORDER BY c.id LIMIT ${limit+1}`:kind==='REFUSED_RETURN'?sql`SELECT l.returned_layer_id AS id,l.lot_id,r.sku_id,l.qty_e3 FROM rejected_return_post_line l JOIN rejected_return_request r ON r.id=l.request_id WHERE r.org_id=${w.orgId} AND r.project_id=${pid} AND r.warehouse_id=${wid} AND l.returned_layer_id>${after} ORDER BY l.returned_layer_id LIMIT ${limit+1}`:sql`SELECT l.returned_layer_id AS id,l.lot_id,r.sku_id,l.qty_e3 FROM signed_return_post_line l JOIN signed_return_request r ON r.id=l.request_id WHERE r.org_id=${w.orgId} AND r.project_id=${pid} AND r.warehouse_id=${wid} AND l.returned_layer_id>${after} ORDER BY l.returned_layer_id LIMIT ${limit+1}`;
   const rows=await tx.query(list),items=rows.slice(0,limit).map(r=>({sourceKind:kind,sourceLayerId:d2id(r.id),lotId:d2id(r.lot_id),skuId:d2id(r.sku_id),recordedQtyE3:String(d2n(r,'qty_e3')),...fixed}));return {items,next:rows.length>limit?items.at(-1)!.sourceLayerId:null};
  });
 }
}
