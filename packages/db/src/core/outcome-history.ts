import type {Transaction} from '../connection.js';
import {sql,type SqlStatement} from '../sql.js';
import {d2date,d2enum,d2fail,d2id,d2n,type Row} from './compliance-rule.js';
import {boundIds,type WarehouseScope} from './reservation-ledger.js';
import {stamp} from './reservation-policy.js';
import {rejectedReturnCost} from '@xph/domain';
import type {SignatureBook,SignatureSource} from './signature-facts.js';
import {RETURN_KIND,emptyOutcomes,refusalReasons,manualProof,canonicalReturn,canonicalRefusal,requestArgs,eventRow,lastOutcome,outcomeHash,qtyTotal,checkActualDate,type Kind,type Returned,type RefusalLine,type ReturnLine,type OutcomeBook,type OutcomeRequest,type OutcomeEvent,type ReturnPosting,type OutcomeState} from './outcome-facts.js';

const n=d2n,id=d2id;
function group(rows:readonly Row[],key:string){
 const m=new Map<string,Row[]>();for(const r of rows){const x=id(r[key]),v=m.get(x)??[];v.push(r);m.set(x,v);}return m;
}
function scopedQuery(query:SqlStatement,kind:Kind){
 // Both identifiers are compile-time, fixed internal table families.
 const prefix=kind==='REFUSAL'?'delivery_refusal':'rejected_return';
 return {...query,sqlite:query.sqlite.replaceAll('/*FAMILY*/',prefix),postgres:query.postgres.replaceAll('/*FAMILY*/',prefix)};
}
function validSource(r:Row,d:SignatureSource|undefined,w:WarehouseScope):d is SignatureSource{
 return !!d&&r.org_id===w.orgId&&r.project_id===w.projectId&&r.warehouse_id===w.warehouseId&&r.reservation_id===d.reservation&&r.sale_id===d.sale.order&&r.sale_line_id===d.sale.id&&r.customer_id===d.sale.customer&&r.sku_id===d.sale.sku&&r.base_unit_id===d.sale.unit;
}
function initialRequest(r:Row,d:SignatureSource,e:OutcomeEvent){
 const o={id:id(r.id),source:d,settlement:n(r,'expected_settlement_version'),resolution:n(r,'expected_resolution_version'),date:d2date(r.actual_date),proof:manualProof(r.proof_reference,r.proof_kind==='MANUAL_CUSTOMER_REFUSAL'?'REFUSAL':'RETURN'),maker:id(r.maker_id),created:n(r,'created_ms'),trace:id(r.trace),qty:n(r,'qty_e3'),events:[] as OutcomeEvent[]};
 if(o.settlement<0n||o.resolution<0n||o.created<d.ms||o.maker!==e.actor||o.created!==e.ms||o.trace!==e.trace||e.op!=='REQUESTED'||e.version!==1n)d2fail(503);
 return o;
}
function eventHistory(w:WarehouseScope,q:OutcomeRequest,e:OutcomeEvent){
 const target=q.kind==='REFUSAL'?q.source.id:q.parent.id;
 if(!q.events.length){
  if(e.hash!==outcomeHash(w,e.actor,q.kind,e.op,target,null,requestArgs(q)))d2fail(503);
 }else{
  const prev=lastOutcome(q),v=e.version;
  const legal=q.kind==='REFUSAL'?(v===2n&&prev.op==='REQUESTED'&&['CONFIRMED','CANCELLED','REJECTED'].includes(e.op)):
   (v===2n&&prev.op==='REQUESTED'&&['APPROVED','CANCELLED','REJECTED'].includes(e.op)||v===3n&&prev.op==='APPROVED'&&['VOIDED','POSTED'].includes(e.op));
  if(!legal||v!==prev.version+1n||e.ms<prev.ms||e.op==='CANCELLED'&&e.actor!==q.maker||e.op!=='CANCELLED'&&e.actor===q.maker||e.op==='POSTED'&&prev.actor===e.actor)d2fail(503);
  const post=e.op==='POSTED';
  if(e.hash!==outcomeHash(w,e.actor,q.kind,e.op,target,q.id,{version:prev.version,reason:e.reason,manual:['CONFIRMED','APPROVED','POSTED'].includes(e.op),settlement:post?q.settlement:null,resolution:post?q.resolution:null}))d2fail(503);
 }
 q.events.push(e);
}
async function requests(tx:Transaction,w:WarehouseScope,keys:string[],b:SignatureBook,out:OutcomeBook,kind:Kind){
 const rows=await tx.query(boundIds(scopedQuery(sql`SELECT r.*,e.version,e.operation,e.reason,e.actor_id,e.manual_reviewed,e.occurred_ms,e.business_day,e.trace AS event_trace,c.trace AS command_trace,c.actor_id AS command_actor,c.operation AS command_op,c.idem_key,c.request_hash FROM /*FAMILY*/_request r LEFT JOIN /*FAMILY*/_event e ON e.request_id=r.id LEFT JOIN /*FAMILY*/_command c ON c.request_id=e.request_id AND c.version=e.version AND c.org_id=r.org_id AND c.project_id=r.project_id AND c.warehouse_id=r.warehouse_id WHERE r.org_id=${w.orgId} AND r.project_id=${w.projectId} AND r.warehouse_id=${w.warehouseId} AND r.sku_id IN (/*BOUND_IDS*/) ORDER BY r.id,e.version`,kind),keys));
 const lines=await tx.query(boundIds(scopedQuery(sql`SELECT l.* FROM /*FAMILY*/_request_line l JOIN /*FAMILY*/_request r ON r.id=l.request_id WHERE r.org_id=${w.orgId} AND r.project_id=${w.projectId} AND r.warehouse_id=${w.warehouseId} AND r.sku_id IN (/*BOUND_IDS*/) ORDER BY l.request_id,l.position`,kind),keys)),byRequest=group(lines,'request_id');
 const map=kind==='REFUSAL'?out.refusals:out.returns;
 for(const r of rows){
  const k=id(r.id),d=b.sources.get(id(r.dispatch_id));if(!validSource(r,d,w))d2fail(503);
  const e=eventRow(r);let q:OutcomeRequest|undefined=map.get(k);
  if(!q){
   const original=initialRequest(r,d,e),raw=byRequest.get(k)??[];
   if(raw.length<1||raw.length>200||raw.length!==Number(n(r,'line_count')))d2fail(503);
   if(kind==='REFUSAL'){
    if(r.proof_kind!=='MANUAL_CUSTOMER_REFUSAL')d2fail(503);
    const picks:RefusalLine[]=raw.map(x=>{
     const transitLineId=id(x.transit_line_id),tr=d.transits.get(transitLineId),qty=n(x,'qty_e3');if(!tr||qty<1n||qty>tr.qty||n(x,'position')!==BigInt(tr.position))d2fail(503);
     return {id:id(x.id),transitLineId,qty,reason:d2enum(x.reason,refusalReasons),returned:0n};
    });
    q={...original,kind:'REFUSAL',lines:picks};canonicalRefusal(d,picks);out.refusals.set(k,q);
   }else{
    const parent=out.refusals.get(id(r.refusal_id));
    if(!parent||parent.source!==d||lastOutcome(parent).op!=='CONFIRMED'||r.proof_kind!=='MANUAL_WAREHOUSE_RETURN'||original.created<lastOutcome(parent).ms)d2fail(503);
    const fp=new Map(parent.lines.map(x=>[x.id,x]));
    const picks:ReturnLine[]=raw.map(x=>{
     const f=fp.get(id(x.refusal_line_id)),tr=d.transits.get(id(x.transit_line_id)),qty=n(x,'qty_e3');
     if(!f||!tr||tr.id!==f.transitLineId||qty<1n||qty>f.qty||x.lot_id!==tr.lot||n(x,'position')!==BigInt(tr.position))d2fail(503);
     return {id:id(x.id),refusalLineId:f.id,lotId:tr.lot,transitLineId:tr.id,qty};
    });
    q={...original,kind:'RETURN',parent,lines:picks};canonicalReturn(parent,picks);out.returns.set(k,q);
   }
   if(q.qty!==qtyTotal(q.lines)||new Set(q.lines.map(x=>x.transitLineId)).size!==q.lines.length||q.qty>d.qty)d2fail(503);
   checkActualDate(q,e.day);
  }
  eventHistory(w,q,e);
 }
 if([...byRequest.keys()].some(k=>!map.has(k)))d2fail(503);
}

type PostedPacket={head:Row;lines:Row[];journals:Row[]};
async function returnPackets(tx:Transaction,w:WarehouseScope,keys:string[],out:OutcomeBook){
 if(!out.returns.size)return new Map<string,PostedPacket>();
 const heads=await tx.query(boundIds(sql`SELECT h.*,p.event_kind,p.occurrence,p.source_line_id AS event_line,p.actor_id AS event_actor,p.business_day AS event_day,p.posted_at,p.request_hash AS posting_hash,
 d.doc_type,d.doc_no,d.status AS doc_status,d.maker_id,d.approver_id,l.header_id,j.total_cents,j.line_count,i.idem_key,i.operation AS idem_operation,i.request_hash AS idem_hash,i.actor_id AS idem_actor,o.topic
 FROM rejected_return_posting h JOIN rejected_return_request r ON r.id=h.request_id LEFT JOIN posting_event p ON p.id=h.posting_id AND p.org_id=h.org_id AND p.project_id=h.project_id
 LEFT JOIN doc_header d ON d.id=h.request_id AND d.org_id=h.org_id AND d.project_id=h.project_id LEFT JOIN doc_line l ON l.id=h.source_line_id AND l.org_id=h.org_id AND l.project_id=h.project_id
 LEFT JOIN journal_event j ON j.posting_id=h.posting_id AND j.org_id=h.org_id AND j.project_id=h.project_id LEFT JOIN idempotency i ON i.posting_id=h.posting_id AND i.org_id=h.org_id AND i.project_id=h.project_id LEFT JOIN outbox o ON o.posting_id=h.posting_id AND o.org_id=h.org_id AND o.project_id=h.project_id
 WHERE r.org_id=${w.orgId} AND r.project_id=${w.projectId} AND r.warehouse_id=${w.warehouseId} AND r.sku_id IN (/*BOUND_IDS*/)`,keys));
 const lines=group(await tx.query(boundIds(sql`SELECT m.*,c.receipt_id AS matched_receipt,c.id AS matched_layer,i.id AS matched_in,g.id AS matched_gr FROM rejected_return_post_line m JOIN rejected_return_request r ON r.id=m.request_id
 LEFT JOIN stock_out_move so ON so.id=m.out_move_id AND so.layer_id=m.original_layer_id LEFT JOIN cost_layer c ON c.id=so.layer_id AND c.org_id=r.org_id AND c.project_id=r.project_id AND c.warehouse_id=r.warehouse_id AND c.sku_id=r.sku_id
 LEFT JOIN stock_move i ON i.id=so.in_move_id AND i.org_id=r.org_id AND i.project_id=r.project_id AND i.layer_id=c.id AND i.direction='IN' LEFT JOIN goods_receipt g ON g.id=c.receipt_id AND g.org_id=r.org_id AND g.project_id=r.project_id AND g.layer_id=c.id AND g.move_id=i.id
 WHERE r.org_id=${w.orgId} AND r.project_id=${w.projectId} AND r.warehouse_id=${w.warehouseId} AND r.sku_id IN (/*BOUND_IDS*/)`,keys)),'request_id');
 const journals=group(await tx.query(boundIds(sql`SELECT j.*,h.request_id FROM journal_line j JOIN rejected_return_posting h ON h.posting_id=j.posting_id JOIN rejected_return_request r ON r.id=h.request_id WHERE r.org_id=${w.orgId} AND r.project_id=${w.projectId} AND r.warehouse_id=${w.warehouseId} AND r.sku_id IN (/*BOUND_IDS*/) ORDER BY h.request_id,j.line_no`,keys)),'request_id');
 const packets=new Map<string,PostedPacket>();
 for(const h of heads){
  const k=id(h.request_id),q=out.returns.get(k);if(!q||packets.has(k))d2fail(503);
  const e=lastOutcome(q),cost=n(h,'cost_cents'),lid=id(h.source_line_id),m=lines.get(k)??[],jl=journals.get(k)??[];
  if(e.op!=='POSTED'||h.org_id!==w.orgId||h.project_id!==w.projectId||h.warehouse_id!==w.warehouseId||h.dispatch_id!==q.source.id||h.refusal_id!==q.parent.id||h.proof_reference!==q.proof||n(h,'qty_e3')!==q.qty||cost<0n||h.actor_id!==e.actor||h.trace!==e.trace||n(h,'occurred_ms')!==e.ms||h.business_day!==e.day||h.request_hash!==e.hash||h.event_kind!==RETURN_KIND||h.occurrence!==k||h.event_line!==lid||h.event_actor!==e.actor||h.event_day!==e.day||h.posted_at!==stamp(e.ms)||h.posting_hash!==e.hash||h.doc_type!=='REJECTED_RETURN'||h.doc_no!=='RTR-'+k||h.doc_status!=='APPROVED'||h.maker_id!==q.maker||h.approver_id!==q.events[1]?.actor||h.header_id!==k||h.idem_key!==e.key||h.idem_operation!==RETURN_KIND||h.idem_hash!==e.hash||h.idem_actor!==e.actor||h.topic!=='POSTING_RECORDED'||m.length!==q.lines.length)d2fail(503);
  if(cost===0n?(h.total_cents!==null||h.line_count!==null||jl.length!==0):n(h,'total_cents')!==cost||n(h,'line_count')!==2n||jl.length!==2)d2fail(503);
  for(const [i,j] of jl.entries())if(j.org_id!==w.orgId||j.project_id!==w.projectId||j.currency!=='CNY'||n(j,'line_no')!==BigInt(i+1)||j.account_code!==(i===0?'INVENTORY_ASSET':'INVENTORY_IN_TRANSIT')||n(j,'debit_cents')!==(i===0?cost:0n)||n(j,'credit_cents')!==(i===1?cost:0n))d2fail(503);
  packets.set(k,{head:h,lines:m,journals:jl});
 }
 if([...lines.keys(),...journals.keys()].some(k=>!packets.has(k))||[...out.returns.values()].some(q=>(lastOutcome(q).op==='POSTED')!==packets.has(q.id)))d2fail(503);
 return packets;
}
type Water={signed:bigint,rejected:bigint,returned:bigint,returnedCost:bigint};
type Sequence={state:OutcomeState,settlement:bigint,transits:Map<string,Water>,proofs:Set<string>};
function initialSequence(d:SignatureSource):Sequence{
 return {state:{version:0n,resolution:0n,lastMs:d.ms,lastTrace:d.trace,lastRequestMs:0n,rejected:0n,returned:0n,pendingRefusals:0,pendingReturns:0,approvedReturns:0,pendingSignatureRequests:0,approvedSignatureRequests:0},settlement:0n,transits:new Map([...d.transits.keys()].map(k=>[k,{signed:0n,rejected:0n,returned:0n,returnedCost:0n}])),proofs:new Set()};
}
function exactReturn(q:Returned,p:PostedPacket,s:Sequence,out:OutcomeBook):ReturnPosting{
 const e=lastOutcome(q),h=p.head,cost=n(h,'cost_cents'),postingId=id(h.posting_id),sourceLineId=id(h.source_line_id),byLine=new Map(p.lines.map(r=>[id(r.refusal_line_id),r])),f=new Map(q.parent.lines.map(x=>[x.id,x]));
 if(byLine.size!==p.lines.length)d2fail(503);
 const layers=q.lines.map(l=>{
  const m=byLine.get(l.refusalLineId),x=f.get(l.refusalLineId),t=q.source.transits.get(l.transitLineId)!,v=s.transits.get(l.transitLineId)!;
  if(!m||!x||l.qty>x.qty-x.returned||l.qty>v.rejected-v.returned||l.qty>t.qty-v.signed-v.returned)d2fail(503);
  const c=rejectedReturnCost(t.qty,t.cost,v.returned,l.qty),k=id(m.returned_layer_id),gr=id(m.goods_receipt_id);
  if(out.layers.has(k)||m.transit_line_id!==t.id||m.out_move_id!==t.out||m.lot_id!==t.lot||m.original_layer_id!==t.layer||m.matched_layer!==t.layer||m.matched_receipt!==gr||m.matched_gr!==gr||m.matched_in===null||m.bucket!=='QUARANTINE'||m.movement_kind!=='IN_RETURN_QUARANTINE'||n(m,'qty_e3')!==l.qty||n(m,'before_qty')!==c.before||n(m,'after_qty')!==c.after||n(m,'before_cost')!==c.beforeCost||n(m,'after_cost')!==c.afterCost||n(m,'cost_cents')!==c.cost||c.beforeCost!==v.returnedCost)d2fail(503);
  v.returned=c.after;v.returnedCost=c.afterCost;x.returned+=l.qty;s.state.returned+=l.qty;
  const layer={id:k,request:q,line:l,transit:t,goodsReceiptId:gr,event:e,postingId,...c};out.layers.set(k,layer);return layer;
 });
 if(layers.reduce((a,b)=>a+b.cost,0n)!==cost)d2fail(503);
 return {request:q,event:e,postingId,sourceLineId,cost,layers};
}
export async function loadOutcomeHistory(tx:Transaction,w:WarehouseScope,keys:string[],b:SignatureBook):Promise<OutcomeBook>{
 const out=emptyOutcomes();await requests(tx,w,keys,b,out,'REFUSAL');await requests(tx,w,keys,b,out,'RETURN');
 const packets=await returnPackets(tx,w,keys,out);
 const orders=await tx.query(boundIds(sql`SELECT g.*,o.seq,o.event_type,o.signature_id,o.refusal_id,o.return_id,o.occurred_ms,o.trace FROM transit_outcome_guard g
 JOIN stock_dispatch d ON d.id=g.dispatch_id LEFT JOIN transit_outcome_order o ON o.dispatch_id=g.dispatch_id WHERE g.org_id=${w.orgId} AND g.project_id=${w.projectId} AND g.warehouse_id=${w.warehouseId} AND d.sku_id IN (/*BOUND_IDS*/) ORDER BY g.dispatch_id,o.seq`,keys));
 const sequences=new Map<string,Sequence>(),seenSign=new Set<string>(),seenRef=new Set<string>(),seenReturn=new Set<string>();
 for(const row of orders){
  const k=id(row.dispatch_id),d=b.sources.get(k);if(!d||row.org_id!==w.orgId||row.project_id!==w.projectId||row.warehouse_id!==w.warehouseId)d2fail(503);
  const s=sequences.get(k)??initialSequence(d);sequences.set(k,s);
  if(row.seq===null){if(s.state.version!==0n||n(row,'generation')!==0n)d2fail(503);continue;}
  const seq=n(row,'seq'),ms=n(row,'occurred_ms'),trace=id(row.trace),op=d2enum(row.event_type,['SIGN','REFUSAL','RETURN'] as const);
  if(seq!==s.state.version+1n||ms<s.state.lastMs)d2fail(503);
  if(op==='SIGN'){
   const p=b.postings.get(id(row.signature_id));if(!p||p.request.source!==d||row.refusal_id!==null||row.return_id!==null||seenSign.has(p.request.id)||p.request.settlement!==s.settlement||p.request.resolution!==s.state.resolution||p.event.ms!==ms||p.event.trace!==trace)d2fail(503);
   for(const l of p.plan.lines){const v=s.transits.get(l.transit.id)!;if(v.signed!==l.before||l.qty>l.transit.qty-v.signed-v.rejected)d2fail(503);v.signed=l.after;}
   seenSign.add(p.request.id);s.settlement++;
  }else if(op==='REFUSAL'){
   const q=out.refusals.get(id(row.refusal_id));if(!q||q.source!==d||row.signature_id!==null||row.return_id!==null||seenRef.has(q.id))d2fail(503);
   const e=lastOutcome(q);if(e.op!=='CONFIRMED'||e.ms!==ms||e.trace!==trace||q.settlement!==s.settlement||q.resolution!==s.state.resolution||s.proofs.has('F'+q.proof))d2fail(503);
   for(const l of q.lines){const t=d.transits.get(l.transitLineId)!,v=s.transits.get(l.transitLineId)!;if(l.qty>t.qty-v.signed-v.rejected)d2fail(503);v.rejected+=l.qty;s.state.rejected+=l.qty;}
   s.proofs.add('F'+q.proof);seenRef.add(q.id);s.state.resolution++;
  }else{
   const q=out.returns.get(id(row.return_id));if(!q||q.source!==d||row.signature_id!==null||row.refusal_id!==null||seenReturn.has(q.id)||!seenRef.has(q.parent.id)||q.settlement!==s.settlement||q.resolution!==s.state.resolution||s.proofs.has('R'+q.proof))d2fail(503);
   const e=lastOutcome(q),packet=packets.get(q.id);if(e.op!=='POSTED'||e.ms!==ms||e.trace!==trace||!packet)d2fail(503);
   out.postings.set(q.id,exactReturn(q,packet,s,out));s.proofs.add('R'+q.proof);seenReturn.add(q.id);s.state.resolution++;
  }
  s.state.version=seq;s.state.lastMs=ms;s.state.lastTrace=trace;
 }
 // Guard identity and every actual fact are checked before current quantities
 // affect another operation. No historical signed plan sees later refusals.
 const guards=new Map(orders.map(x=>[id(x.dispatch_id),x]));
 if(sequences.size!==b.sources.size||seenSign.size!==b.postings.size||seenReturn.size!==packets.size||[...out.refusals.values()].some(x=>(lastOutcome(x).op==='CONFIRMED')!==seenRef.has(x.id)))d2fail(503);
 for(const [k,d] of b.sources){
  const s=sequences.get(k),g=guards.get(k);if(!s||!g||s.settlement!==d.version||s.state.version!==n(g,'generation')||s.state.lastMs!==n(g,'last_event_ms')||s.state.lastTrace!==g.last_trace)d2fail(503);
  for(const [tid,t] of d.transits){const v=s.transits.get(tid)!;if(v.signed!==t.signed||v.returned>v.rejected||v.rejected>t.qty-v.signed||v.returnedCost>t.cost-t.signedCost)d2fail(503);
   t.rejected=v.rejected;t.returned=v.returned;t.returnedCost=v.returnedCost;}
  d.outcome=s.state;
 }
 for(const q of [...out.refusals.values(),...out.returns.values()]){
  const s=q.source.outcome!,e=lastOutcome(q);
  if(q.settlement>q.source.version||q.resolution>s.resolution)d2fail(503);
  if(e.ms>s.lastRequestMs)s.lastRequestMs=e.ms;
  if(q.kind==='REFUSAL'&&e.op==='REQUESTED')s.pendingRefusals++;
  if(q.kind==='RETURN'&&e.op==='REQUESTED')s.pendingReturns++;
  if(q.kind==='RETURN'&&e.op==='APPROVED')s.approvedReturns++;
 }
 for(const q of b.requests.values()){
  const st=q.source.outcome!;if(q.resolution>st.resolution)d2fail(503);
  const e=q.events.at(-1)!;if(e.ms>st.lastRequestMs)st.lastRequestMs=e.ms;
  if(e.op==='REQUESTED'||e.op==='APPROVED')st.pendingSignatureRequests++;if(e.op==='APPROVED')st.approvedSignatureRequests++;
 }
 return out;
}
