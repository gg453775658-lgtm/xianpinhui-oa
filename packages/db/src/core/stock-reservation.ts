import {randomUUID} from 'node:crypto';
import {authorize,loadEnabledSubject,projectAuthorizedRecord,type AuthenticatedSubject,type AccessGrant} from '../authorization.js';
import {AuthSessions} from '../session.js';
import {isUniqueViolation,type Transaction} from '../connection.js';
import {sql,type SqlStatement} from '../sql.js';
import {d2date,d2enum,d2fail,d2id,d2int,d2key,d2moment,d2n,d2object,d2page,type D2Session,type TrustedD2Moment,type Row} from './compliance-rule.js';
import type {EvidenceFixtureStore} from './evidence-storage.js';
import {hasHoldSchema,hashCommand,liveShelfPolicies,shelfKey,stamp} from './reservation-policy.js';
import {heldLedger,heldLedgers,boundIds,type VerifiedReservation} from './reservation-ledger.js';
import {inspectStock,stockPlanFingerprint} from './fefo-candidate.js';
import {planWholeHold,unreserved} from './reservation-planning.js';

type W={orgId:string;projectId:string;warehouseId:string};
type Op='REQUESTED'|'CONFIRMED'|'REJECTED'|'CANCELLED'|'RELEASED'|'EXPIRED';
type RequestAction='read'|'request'|'confirm'|'cancel'|'release';
const ACTION={REQUESTED:'request',CONFIRMED:'confirm',REJECTED:'confirm',CANCELLED:'cancel',RELEASED:'release',EXPIRED:'release'} as const;
const STATUS={REQUESTED:'PENDING',CONFIRMED:'HELD',REJECTED:'REJECTED',CANCELLED:'CANCELLED',RELEASED:'RELEASED',EXPIRED:'EXPIRED'} as const;
const reasons=['CUSTOMER_CANCELLED','REPLAN','OTHER_REVIEW','POLICY_REVIEW_REQUIRED','QUALITY_BLOCKED','OUT_OF_STOCK'] as const;
const n=d2n;
async function gate(tx:Transaction,s:AuthenticatedSubject,w:W,action:RequestAction,maker?:string){
 if(!await hasHoldSchema(tx))d2fail(404);
 const g=await authorize(tx,s,{action:`stock.reservation.${action}`,orgId:s.orgId,projectIds:[w.projectId],warehouseIds:[w.warehouseId],...(maker===undefined?{}:{makerId:maker})});if(!g)d2fail(404);
 if(!(await tx.query(sql`SELECT pw.warehouse_id FROM project_warehouse pw JOIN project_profile p ON p.org_id=pw.org_id AND p.project_id=pw.project_id WHERE pw.org_id=${s.orgId} AND pw.project_id=${w.projectId} AND pw.warehouse_id=${w.warehouseId} AND p.kind='BUSINESS'`)).length)d2fail(404);
 if(action==='request'){const sales=await authorize(tx,s,{action:'sales.read',orgId:s.orgId,projectIds:[w.projectId]});if(!sales?.roles.includes('SALESPERSON'))d2fail(404);}
 return g;
}
/** Independent scope-safe frontier: a damaged approval event cannot erase an
 * otherwise identifiable in-warehouse approved line from the selector. Never
 * consult or report any foreign, withdrawn, draft or superseded line. */
export function currentLines(w:W,filter?:Readonly<{skuId:string;throughDay:string}>){const frontier=sql`SELECT l.line_id AS id FROM sales_order s JOIN doc_header h ON h.org_id=s.org_id AND h.project_id=s.project_id AND h.id=s.id AND h.doc_type='SALES_ORDER' AND h.status='APPROVED'
 JOIN sales_order_revision v ON v.org_id=s.org_id AND v.project_id=s.project_id AND v.header_id=s.id AND v.content_version=(SELECT MAX(b.content_version) FROM sales_order_revision b WHERE b.org_id=s.org_id AND b.project_id=s.project_id AND b.header_id=s.id)
 JOIN sales_order_revision_line l ON l.org_id=v.org_id AND l.project_id=v.project_id AND l.header_id=v.header_id AND l.content_version=v.content_version
 WHERE s.org_id=${w.orgId} AND s.project_id=${w.projectId} AND v.warehouse_id=${w.warehouseId}`;
 if(!filter)return frontier;const n=frontier.values.length;
 return {sqlite:frontier.sqlite+' AND l.sku_id=? AND v.planned_delivery_date<=?',postgres:frontier.postgres+' AND l.sku_id=$'+(n+1)+' AND v.planned_delivery_date<=$'+(n+2),values:[...frontier.values,d2id(filter.skuId),d2date(filter.throughDay)]};
}
async function knownCurrentLine(tx:Transaction,w:W,line:string){const x=currentLines(w);return (await tx.query({sqlite:'SELECT id FROM ('+x.sqlite+') a WHERE id=?',postgres:'SELECT id FROM ('+x.postgres+') a WHERE id=$4',values:[...x.values,line]})).length>0;}
export async function sources(tx:Transaction,w:W,ids:readonly string[],now:TrustedD2Moment,single=false){
 if(!ids.length)return [];const rows=await tx.query(boundIds(sql`SELECT h.id AS sale_id,h.maker_id,h.approver_id,h.version AS approval_version,e.operation,e.after_state,e.content_version,e.occurred_ms,e.actor_id,cmd.request_hash,dl.id AS stable_line,dl.line_no AS stable_no,l.line_no AS actual_no,base.id AS actual_base,sk.base_unit_id AS sku_base,sk.base_version AS sku_base_v,bu.numerator AS base_n,bu.denominator AS base_d,bu.effective_from AS base_from,v.warehouse_id,v.customer_id,v.planned_delivery_date,l.line_id,l.sku_id,l.base_unit_id,l.base_unit_version,l.base_qty_e3,l.qty_e3,l.unit_id,l.unit_version,l.numerator,l.denominator,u.numerator AS old_num,u.denominator AS old_denom,u.effective_from AS old_from,l.unit_effective_from,
  wh.status AS w_status,pw.status AS pw_status,wh.valid_from AS w_from,pw.valid_from AS pw_from,wh.valid_until_exclusive AS w_end,pw.valid_until_exclusive AS pw_end,wh.version AS wh_v,pw.version AS pw_v,CASE WHEN EXISTS(SELECT 1 FROM warehouse_master_audit_event wa WHERE wa.org_id=v.org_id AND wa.warehouse_id=v.warehouse_id AND wa.occurred_ms>${now.ms} AND ((wa.project_id IS NULL AND wa.after_version=wh.version) OR (wa.project_id=v.project_id AND wa.after_version=pw.version))) THEN 1 ELSE 0 END AS future_warehouse
 FROM sales_order s JOIN doc_header h ON h.org_id=s.org_id AND h.project_id=s.project_id AND h.id=s.id AND h.doc_type='SALES_ORDER' AND h.status='APPROVED' AND h.maker_id=s.maker_id
 JOIN sales_order_event e ON e.org_id=h.org_id AND e.project_id=h.project_id AND e.header_id=h.id AND e.header_version=h.version
 JOIN sales_order_revision v ON v.org_id=e.org_id AND v.project_id=e.project_id AND v.header_id=e.header_id AND v.content_version=e.content_version
 JOIN sales_order_revision_line l ON l.org_id=v.org_id AND l.project_id=v.project_id AND l.header_id=v.header_id AND l.content_version=v.content_version AND l.customer_id=v.customer_id
 LEFT JOIN doc_line dl ON dl.id=l.line_id AND dl.org_id=l.org_id AND dl.project_id=l.project_id AND dl.header_id=l.header_id
 LEFT JOIN sku sk ON sk.id=l.sku_id AND sk.org_id=l.org_id LEFT JOIN sku_unit base ON base.id=l.base_unit_id AND base.org_id=l.org_id AND base.sku_id=l.sku_id AND base.status='ACTIVE' LEFT JOIN sku_unit_version bu ON bu.org_id=l.org_id AND bu.sku_id=l.sku_id AND bu.unit_id=l.base_unit_id AND bu.version=1
 LEFT JOIN sales_order_command cmd ON cmd.org_id=e.org_id AND cmd.project_id=e.project_id AND cmd.header_id=e.header_id AND cmd.header_version=e.header_version AND cmd.operation=e.operation AND cmd.actor_id=e.actor_id
 LEFT JOIN sku_unit_version u ON u.org_id=l.org_id AND u.sku_id=l.sku_id AND u.unit_id=l.unit_id AND u.version=l.unit_version
 LEFT JOIN project_warehouse pw ON pw.org_id=v.org_id AND pw.project_id=v.project_id AND pw.warehouse_id=v.warehouse_id LEFT JOIN warehouse_profile wh ON wh.org_id=pw.org_id AND wh.warehouse_id=pw.warehouse_id
 WHERE s.org_id=${w.orgId} AND s.project_id=${w.projectId} AND v.warehouse_id=${w.warehouseId} AND l.line_id IN (/*BOUND_IDS*/)`,ids));
 const byId=new Map(rows.map(r=>[String(r.line_id),r]));if(byId.size!==rows.length)d2fail(503);
 const checked=ids.map(line=>{const r=byId.get(line);return {line,r};});
 if(checked.some(x=>!x.r))d2fail(single&&ids.length===1&&!await knownCurrentLine(tx,w,ids[0]!)?404:503);
 const policies=await liveShelfPolicies(tx,w,rows.map(r=>({...w,skuId:d2id(r.sku_id),customerId:d2id(r.customer_id)})),now,true);
 return checked.map(({line,r})=>{if(!r||r.operation!=='APPROVE'||r.after_state!=='APPROVED'||r.stable_line!==line||r.stable_no==null||n(r,'stable_no')!==n(r,'actual_no')||r.sku_base!==r.base_unit_id||r.actual_base!==r.base_unit_id||r.sku_base_v==null||n(r,'sku_base_v')!==1n||r.base_n==null||n(r,'base_n')!==1n||n(r,'base_d')!==1n||r.old_num==null||r.old_denom==null||!r.request_hash||r.approver_id!==r.actor_id||r.maker_id===r.approver_id||r.old_from!==r.unit_effective_from||n(r,'old_num')!==n(r,'numerator')||n(r,'old_denom')!==n(r,'denominator')||n(r,'numerator')*n(r,'qty_e3')!==n(r,'base_qty_e3')*n(r,'denominator')||n(r,'base_unit_version')!==1n)d2fail(503);
 const skuId=d2id(r.sku_id),customerId=d2id(r.customer_id),date=d2date(r.planned_delivery_date),policy=policies.get(shelfKey({skuId,customerId}))!;
 const future=n(r,'future_warehouse')===1n;
 const current=String(r.base_from)<=now.day&&n(r,'occurred_ms')<=now.ms&&date>=now.day&&!future&&policy.current&&date<String(policy.row?.valid_until_exclusive)&&['w','pw'].every(k=>r[k+'_status']==='ACTIVE'&&String(r[k+'_from'])<=now.day&&(r[k+'_end']===null||String(r[k+'_end'])>date));
 return {r,skuId,customerId,date,policy,current};});
}
async function source(tx:Transaction,w:W,line:string,now:TrustedD2Moment){return (await sources(tx,w,[line],now,true))[0]!;}
export async function receipts(tx:Transaction,w:W,ids:readonly string[],single=false){
 if(!ids.length)return [];const rows=await tx.query(boundIds(sql`SELECT r.*,e.version,e.operation,e.reason,e.occurred_ms,h.expires_ms,h.occurred_ms AS confirmed_ms,dh.maker_id,dh.approver_id,sl.base_qty_e3 AS approved_qty,sv.planned_delivery_date FROM stock_reservation_request r
 LEFT JOIN stock_reservation_event e ON e.reservation_id=r.id AND e.version=(SELECT MAX(f.version) FROM stock_reservation_event f WHERE f.reservation_id=r.id)
 LEFT JOIN stock_reservation_event h ON h.reservation_id=r.id AND h.operation='CONFIRMED' LEFT JOIN doc_header dh ON dh.id=r.sale_id AND dh.project_id=r.project_id AND dh.org_id=r.org_id
 LEFT JOIN sales_order_revision sv ON sv.org_id=r.org_id AND sv.project_id=r.project_id AND sv.header_id=r.sale_id AND sv.content_version=r.sale_content_version
 LEFT JOIN sales_order_revision_line sl ON sl.org_id=r.org_id AND sl.project_id=r.project_id AND sl.header_id=r.sale_id AND sl.content_version=r.sale_content_version AND sl.line_id=r.sale_line_id
 WHERE r.org_id=${w.orgId} AND r.project_id=${w.projectId} AND r.warehouse_id=${w.warehouseId} AND r.id IN (/*BOUND_IDS*/)`,ids));const found=new Map(rows.map(r=>[String(r.id),r]));if(found.size!==rows.length)d2fail(503);return ids.map(id=>{const r=found.get(id);if(!r)d2fail(single?404:503);if(r.approved_qty==null||!r.operation||!r.maker_id||!r.approver_id||!Object.hasOwn(STATUS,String(r.operation)))d2fail(503);return r;});
}
async function get(tx:Transaction,w:W,id:string){return (await receipts(tx,w,[id],true))[0]!;}
function canRead(g:AccessGrant,s:AuthenticatedSubject,r:Row){return g.roles.some(x=>x!=='SALESPERSON')||r.requester_id===s.userId;}
// This projection and the independent full-scope journal must identify the
// very same original request and source; verified reference data is not a cache.
export function matchedReceipt(r:Row,v:VerifiedReservation|undefined):VerifiedReservation{
 try{
  if(!v)d2fail(503);const a=v.source;
  if(v.id!==r.id||v.line!==r.sale_line_id||v.qty!==n(r,'requested_qty_e3')
   ||a.sale!==r.sale_id||a.approval!==n(r,'sale_approval_version')||a.content!==n(r,'sale_content_version')
   ||a.customer!==r.customer_id||a.sku!==r.sku_id||a.unit!==r.base_unit_id
   ||a.policyId!==r.policy_decision_id||a.policyVersion!==n(r,'policy_version')
   ||a.requester!==r.requester_id||a.created!==n(r,'created_ms')||a.trace!==r.request_trace
   ||a.maker!==r.maker_id||a.approver!==r.approver_id||a.approvedQty!==n(r,'approved_qty'))d2fail(503);
  if(v.last!==r.operation||v.version!==n(r,'version')||v.ms!==n(r,'occurred_ms')||v.reason!==r.reason
   ||v.expires!==(r.expires_ms==null?null:n(r,'expires_ms'))||v.confirmedMs!==(r.confirmed_ms==null?null:n(r,'confirmed_ms')))d2fail(503);
  return v;
 }catch{d2fail(503);}
}
function normal(op:Op,body:unknown){
 if(op==='REQUESTED'){const r=d2object(body,['saleId','saleApprovalVersion','saleContentVersion','saleLineId','requestedBaseQtyE3','expectedPolicyVersion']);return {saleId:d2id(r.saleId),approval:d2int(r.saleApprovalVersion),content:d2int(r.saleContentVersion),line:d2id(r.saleLineId),qty:d2int(r.requestedBaseQtyE3),policy:d2int(r.expectedPolicyVersion),expected:0n,reason:null};}
 const needs=['REJECTED','CANCELLED','RELEASED'].includes(op),r=d2object(body,needs?['expectedVersion','reason']:['expectedVersion']);return {saleId:null,approval:0n,content:0n,line:null,qty:0n,policy:0n,expected:d2int(r.expectedVersion,false,3n),reason:needs?d2enum(r.reason,op==='CANCELLED'?reasons.slice(0,3):op==='RELEASED'?reasons.slice(0,5):reasons):null};
}
async function append(tx:Transaction,w:W,s:AuthenticatedSubject,id:string,v:bigint,op:Op,reason:string|null,expires:bigint|null,now:TrustedD2Moment,key:string,hash:string,trace:string){
 await tx.execute(sql`INSERT INTO stock_reservation_event(reservation_id,version,actor_id,operation,occurred_ms,expires_ms,reason,trace) VALUES(${id},${v},${s.userId},${op},${now.ms},${expires},${reason},${trace})`);
 await tx.execute(sql`INSERT INTO stock_reservation_command(org_id,project_id,warehouse_id,reservation_id,version,actor_id,operation,idem_key,request_hash,trace) VALUES(${w.orgId},${w.projectId},${w.warehouseId},${id},${v},${s.userId},${op},${key},${hash},${trace})`);
 return {id,version:String(v),status:STATUS[op],operation:op,expiresAt:stamp(expires),replayed:false};
}
async function authenticateCommand(tx:Transaction,s:AuthenticatedSubject,w:W,id:string|undefined,op:Op,key:string,hash:string){
 const read=await gate(tx,s,w,'read'),r=id?await get(tx,w,id):null;if(r&&!canRead(read,s,r))d2fail(404);
 await gate(tx,s,w,ACTION[op],r?d2id(r.requester_id):undefined);
 if((op==='CONFIRMED'||op==='REJECTED')&&r&&(r.maker_id===s.userId||r.approver_id===s.userId))d2fail(404);
 const prior=(await tx.query(sql`SELECT c.request_hash,c.reservation_id,c.version,c.actor_id,c.idem_key,e.expires_ms,e.operation,c.trace AS cmd_trace,e.trace FROM stock_reservation_command c LEFT JOIN stock_reservation_event e ON e.reservation_id=c.reservation_id AND e.version=c.version AND e.actor_id=c.actor_id AND e.operation=c.operation WHERE c.org_id=${w.orgId} AND c.project_id=${w.projectId} AND c.warehouse_id=${w.warehouseId} AND c.actor_id=${s.userId} AND c.operation=${op} AND c.idem_key=${key}`))[0];
 if(prior){
  let previousId:string,version:bigint,expiry:bigint|null;
  try{previousId=d2id(prior.reservation_id);version=n(prior,'version');expiry=prior.expires_ms===null?null:n(prior,'expires_ms');}catch{d2fail(503);}
  // A stored command names an existing in-scope receipt; missing internal data is not a caller's 404.
  const historical=r?.id===previousId?r:(await receipts(tx,w,[previousId]))[0];if(!historical)d2fail(503);
  if(!canRead(read,s,historical))d2fail(404);
  const ledger=await heldLedger(tx,{...w,skuId:d2id(historical.sku_id)}),entry=matchedReceipt(historical,ledger.records.get(previousId));
  const event=entry.events.find(e=>e.version===version);
  if(!event||event.op!==op||prior.operation!==op||event.actor!==s.userId||prior.actor_id!==event.actor||event.key!==key||prior.idem_key!==key
   ||event.trace!==prior.trace||event.trace!==prior.cmd_trace||event.hash!==prior.request_hash||event.expiry!==expiry)d2fail(503);
  if(event.hash!==hash)d2fail(409);if(id&&previousId!==id)d2fail(503);
  return {r,replay:{id:previousId,version:String(event.version),status:STATUS[op],operation:op,expiresAt:stamp(event.expiry),replayed:true}};
 }
 return {r,replay:null};
}
async function checkConfirm(tx:Transaction,w:W,r:Row,now:TrustedD2Moment){
 const requester=await loadEnabledSubject(tx,w.orgId,d2id(r.requester_id));if(!requester)d2fail(422);await gate(tx,requester,w,'request');
 const src=await source(tx,w,d2id(r.sale_line_id),now),p=src.policy.row;if(!src.current||!p||p.decision_id!==r.policy_decision_id||src.policy.version!==n(r,'policy_version')||n(r,'created_ms')>now.ms)d2fail(422);
 const qty=n(r,'requested_qty_e3'),stock=await inspectStock(tx,w,{kind:'FEFO',id:src.skuId,requested:qty},now);if(stock.ledgerGeneration===null||stock.ledgerTime>now.ms||!stock.scope.active)d2fail(409);
 const plan=planWholeHold({scope:stock.scope,now,plannedDeliveryDate:src.date,terms:{minimumRemainingDays:Number(p.minimum_remaining_days),maxHoldMinutes:Number(p.max_hold_minutes),validUntilExclusive:String(p.valid_until_exclusive)},requested:qty,approved:n(src.r,'base_qty_e3'),heldOnLine:new Map(stock.heldOnLines).get(d2id(r.sale_line_id))??0n,complete:stock.complete,layers:stock.layers.map(c=>({...stock.scope,layerId:c.layer.id,lotId:c.layer.lotId,stockProjectId:w.projectId,onHand:c.onHand,held:c.reserved,historicalBucket:c.layer.bucket,captureDay:c.layer.captureDay,expiryExclusive:c.layer.expiryExclusive,evaluation:c.eligible?'VERIFIED_ELIGIBLE':'NOT_ELIGIBLE',evaluatedDay:now.day}))});
 return {plan,now,files:stock.files,fingerprint:hashCommand([r,src,stockPlanFingerprint(stock),plan.allocations])};
}
/** Total is counted after authorization and scope selection, before cursor;
 * the caller cannot inject identifiers or choose the relation. */
export async function page(tx:Transaction,allowed:SqlStatement,after:string,limit:number){
 const count=(await tx.query({sqlite:'SELECT COUNT(*) AS n FROM ('+allowed.sqlite+') a',postgres:'SELECT COUNT(*) AS n FROM ('+allowed.postgres+') a',values:allowed.values}))[0];
 const length=allowed.values.length,rows=await tx.query({sqlite:'SELECT id FROM ('+allowed.sqlite+') a WHERE id>? ORDER BY id LIMIT ?',postgres:'SELECT id FROM ('+allowed.postgres+') a WHERE id>$'+(length+1)+' ORDER BY id LIMIT $'+(length+2),values:[...allowed.values,after,limit]});
 if(!count)d2fail(503);return {total:n(count,'n').toString(),rows};
}
export class StockReservations{
 constructor(readonly sessions:AuthSessions,readonly store:EvidenceFixtureStore,readonly clock:()=>number=Date.now){if(!sessions.matchesEvidenceFixture(store))throw Error('Stock reservation requires bound evidence');}
 async mutate(a:D2Session,pid:string,wid:string,op:Op,id:string|undefined,body:unknown,rawKey:unknown,trace:string){
  d2id(pid);d2id(wid);if(op!=='REQUESTED')d2id(id);d2id(trace);const c=normal(op,body),key=d2key(rawKey);
  const fingerprint=(s:AuthenticatedSubject)=>hashCommand([s.orgId,pid,wid,s.userId,op,id??null,c]);
  let first:Awaited<ReturnType<typeof checkConfirm>>|null=null;
  if(op==='CONFIRMED'){const result=await this.sessions.withWriteSession(a.channel,a.token,a.csrfToken,async(tx,s)=>{const w={orgId:s.orgId,projectId:pid,warehouseId:wid},v=await authenticateCommand(tx,s,w,id,op,key,fingerprint(s));if(v.replay)return {replay:v.replay,plan:null};if(!v.r||n(v.r,'version')!==c.expected||v.r.operation!=='REQUESTED')d2fail(409);return {replay:null,plan:await checkConfirm(tx,w,v.r,d2moment(this.clock))};});
   // The fully authorized historical receipt was already proved and committed.
   if(result.replay)return result.replay;first=result.plan;if(!first)d2fail(503);
   for(const f of first.files)await this.store.readVerified(f);
  }
  const write=(priorError?:unknown)=>this.sessions.withWriteSession(a.channel,a.token,a.csrfToken,async(tx,s)=>{
   const w={orgId:s.orgId,projectId:pid,warehouseId:wid},hash=fingerprint(s),{r,replay}=await authenticateCommand(tx,s,w,id,op,key,hash);if(replay)return replay;if(priorError)throw priorError;const now=d2moment(this.clock);
   if(op==='REQUESTED'){const src=await source(tx,w,c.line!,now),p=src.policy.row;
    if(src.r.sale_id!==c.saleId||n(src.r,'approval_version')!==c.approval||n(src.r,'content_version')!==c.content)d2fail(409);
    if(!p||!src.current||c.policy!==src.policy.version||c.qty>n(src.r,'base_qty_e3'))d2fail(422);
    const rid=randomUUID();await tx.execute(sql`INSERT INTO stock_reservation_request(id,org_id,project_id,warehouse_id,customer_id,sku_id,sale_id,sale_approval_version,sale_content_version,sale_line_id,source_operation,base_unit_id,requested_qty_e3,policy_decision_id,policy_version,requester_id,created_ms,request_trace) VALUES(${rid},${w.orgId},${pid},${wid},${src.customerId},${src.skuId},${c.saleId},${c.approval},${c.content},${c.line},'APPROVE',${d2id(src.r.base_unit_id)},${c.qty},${d2id(p.decision_id)},${src.policy.version},${s.userId},${now.ms},${trace})`);
    return append(tx,w,s,rid,1n,op,null,null,now,key,hash,trace);
   }
   if(!r||!id||n(r,'version')!==c.expected||n(r,'occurred_ms')>now.ms)d2fail(409);
   if(op==='CONFIRMED'){if(r.operation!=='REQUESTED'||!first||now.ms<first.now.ms||now.day!==first.now.day)d2fail(409);
    const final=await checkConfirm(tx,w,r,now);if(first.fingerprint!==final.fingerprint)d2fail(409);let pos=0;
    for(const layer of final.plan.allocations)await tx.execute(sql`INSERT INTO stock_reservation_allocation(reservation_id,position,layer_id,lot_id,qty_e3,event_version,event_operation) VALUES(${id},${++pos},${layer.layerId},${layer.lotId},${layer.baseQtyE3},2,'CONFIRMED')`);
    return append(tx,w,s,id,2n,op,null,final.plan.expiresMs,now,key,hash,trace);
   }
   const final=op==='EXPIRED'||op==='RELEASED';if(r.operation!==(final?'CONFIRMED':'REQUESTED')||op==='EXPIRED'&&n(r,'expires_ms')>now.ms)d2fail(409);
   if(final){const ledger=await heldLedger(tx,{...w,skuId:d2id(r.sku_id)});if(ledger.lastEventMs>now.ms||ledger.records.get(id)?.dispatched===n(r,'requested_qty_e3'))d2fail(409);}
   return append(tx,w,s,id,final?3n:2n,op,c.reason,null,now,key,hash,trace);
  });
  try{return await write();}catch(e){if(!isUniqueViolation(e))throw e;return write(e);}
 }
 async read(a:D2Session,pid:string,wid:string,mode:'SOURCES'|'SOURCE'|'RESERVATIONS'|'RESERVATION',id?:string,limit=50,after=''){
  d2id(pid);d2id(wid);if(id)d2id(id);if(after)d2id(after);d2page(limit);return this.sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
   const w={orgId:s.orgId,projectId:pid,warehouseId:wid},g=await gate(tx,s,w,'read'),now=d2moment(this.clock),mine=g.roles.every(x=>x==='SALESPERSON')?s.userId:null;
   const shape=(v:Readonly<Record<string,unknown>>)=>projectAuthorizedRecord(tx,g,{profile:'RESERVATION',...w,...v});
   if(mode==='SOURCES'||mode==='SOURCE'){const list=id?{rows:[{id}],total:'1'}:await page(tx,currentLines(w),after,limit),rows=list.rows;
    const lines=await sources(tx,w,rows.map(x=>d2id(x.id)),now,!!id),ledgers=await heldLedgers(tx,w,lines.map(z=>z.skuId)),items=[];
    for(const z of lines){const r=z.r,line=d2id(r.line_id),ledger=ledgers.get(z.skuId)!;if(ledger.lastEventMs>now.ms)d2fail(409);const held=ledger.lines.get(line)??0n,sent=ledger.sentLines.get(line)??0n,approved=n(r,'base_qty_e3'),pol=z.policy;
     items.push(shape({saleId:r.sale_id,saleLineId:line,saleApprovalVersion:n(r,'approval_version'),saleContentVersion:n(r,'content_version'),skuId:z.skuId,baseUnitId:r.base_unit_id,baseUnitVersion:1n,plannedDeliveryDate:z.date,approvedBaseQtyE3:approved,heldBaseQtyE3:held,dispatchedBaseQtyE3:sent,remainingBaseQtyE3:unreserved(approved,held+sent),policyState:pol.row?(z.current?'VALID':'REVIEW_REQUIRED'):'UNCONFIGURED',policyVersion:pol.version,minimumRemainingDays:z.current?Number(pol.row?.minimum_remaining_days):null,maxHoldMinutes:z.current?Number(pol.row?.max_hold_minutes):null}));}
    return mode==='SOURCE'?{item:items[0]}:{items,total:list.total};
   }
   const list=id?{rows:[{id}],total:'1'}:await page(tx,mine?sql`SELECT id FROM stock_reservation_request WHERE org_id=${w.orgId} AND project_id=${pid} AND warehouse_id=${wid} AND requester_id=${mine}`:sql`SELECT id FROM stock_reservation_request WHERE org_id=${w.orgId} AND project_id=${pid} AND warehouse_id=${wid}`,after,limit),rows=list.rows;
   const docs=await receipts(tx,w,rows.map(x=>d2id(x.id)),!!id);if(docs.some(r=>!canRead(g,s,r)))d2fail(404);
   const ledgers=await heldLedgers(tx,w,docs.map(r=>d2id(r.sku_id))),items=[];
   for(const r of docs){const rid=d2id(r.id),book=ledgers.get(d2id(r.sku_id));if(!book)d2fail(503);if(book.dispatchSchema&&book.lastEventMs>now.ms)d2fail(409);const v=matchedReceipt(r,book.records.get(rid));
    const open=v.last==='CONFIRMED',status=open&&v.dispatched>0n?(v.dispatched===v.sum?'FULLY_DISPATCHED':'PARTIALLY_DISPATCHED'):STATUS[String(r.operation) as Op],expired=open&&v.sum>v.dispatched&&now.ms>=n(r,'expires_ms'),allocs=v.allocations;
    items.push({...shape({id:rid,status,dispatchVersion:v.dispatchVersion,confirmedBaseQtyE3:v.sum,dispatchedBaseQtyE3:v.dispatched,heldBaseQtyE3:open?v.sum-v.dispatched:0n,releasedBaseQtyE3:v.version===3n?v.sum-v.dispatched:0n,expiredPendingRelease:expired,version:n(r,'version'),reason:r.reason,saleId:r.sale_id,saleLineId:r.sale_line_id,skuId:r.sku_id,baseUnitId:r.base_unit_id,baseUnitVersion:1n,approvedBaseQtyE3:n(r,'approved_qty'),requestedBaseQtyE3:n(r,'requested_qty_e3'),policyVersion:n(r,'policy_version'),requestedAt:stamp(r.created_ms),confirmedAt:stamp(r.confirmed_ms),expiresAt:stamp(r.expires_ms),terminalAt:!open&&status!=='PENDING'?stamp(r.occurred_ms):null}),allocations:allocs.map(a=>shape({layerId:a.layer_id,lotId:a.lot_id,baseQtyE3:n(a,'qty_e3'),position:Number(a.position)}))});}
   return mode==='RESERVATION'?{item:items[0]}:{items,total:list.total};
  });
 }
}
