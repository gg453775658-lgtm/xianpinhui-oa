import type {Transaction} from '../connection.js';
import {sql} from '../sql.js';
import {d2date,d2fail,d2id,d2n,type Row} from './compliance-rule.js';
import {heldLedgers,boundIds,sameTransactionStockBook,type WarehouseScope} from './reservation-ledger.js';
import type {StockBook} from './dispatch-history.js';
import {stamp} from './reservation-policy.js';
import {hasOutcomeSchema} from './outcome-schema.js';
import {loadOutcomeHistory} from './outcome-history.js';
import {SIG_KIND,canonicalPicks,commandHash,proofReference,eventFromRow,acceptedQuantity,validReceiptDate,calcPlan,last,resolutionArg,type SignatureBook,type Sale,type Transit} from './signature-facts.js';
const n=d2n,id=d2id;

export async function signatureHistory(tx:Transaction,w:WarehouseScope,skuIds:readonly string[],verified?:Map<string,StockBook>):Promise<SignatureBook>{
 const keys=[...new Set(skuIds)],book:SignatureBook={sales:new Map(),sources:new Map(),requests:new Map(),postings:new Map(),outcomes:null};if(!keys.length)return book;
 const stocks=verified??await heldLedgers(tx,w,keys);
 try{
  for(const k of keys)sameTransactionStockBook(tx,{...w,skuId:k},stocks.get(k)!);
  const sources=await tx.query(boundIds(sql`SELECT * FROM s19_dispatch_source WHERE org_id=${w.orgId} AND project_id=${w.projectId} AND warehouse_id=${w.warehouseId} AND sku_id IN (/*BOUND_IDS*/) ORDER BY dispatch_id`,keys));
  for(const r of sources){
   const st=stocks.get(id(r.sku_id))!,rid=id(r.reservation_id),did=id(r.dispatch_id),d=st.dispatches.get(did),hold=st.records.get(rid);
   if(!d||!hold||d.reservation!==rid||d.ms!==n(r,'dispatched_ms')||d.qty!==n(r,'dispatched_qty')||d.day!==r.dispatch_day||hold.line!==r.sale_line_id||hold.source.customer!==r.customer_id||hold.source.sale!==r.sale_id||hold.source.approval!==n(r,'sale_approval_version')||hold.source.content!==n(r,'sale_content_version')||hold.source.unit!==r.base_unit_id||hold.source.requester!==r.requester_id||hold.source.policyId!==r.policy_decision_id||hold.source.policyVersion!==n(r,'policy_version')||hold.source.approvedQty!==n(r,'approved_qty'))d2fail(503);
   const fact={id:hold.line,order:hold.source.sale,approval:hold.source.approval,content:hold.source.content,customer:hold.source.customer,sku:hold.source.sku,unit:hold.source.unit,qty:hold.source.approvedQty,gross:n(r,'approved_gross'),net:n(r,'approved_net'),tax:n(r,'approved_tax')};
   if(fact.gross<=0n||fact.net<0n||fact.tax<0n||fact.gross!==fact.net+fact.tax)d2fail(503);
   let sale=book.sales.get(fact.id);
   if(!sale){sale={...fact,signed:0n,grossRecognized:0n,netRecognized:0n,version:0n,lastMs:0n,lastTrace:null};book.sales.set(fact.id,sale);}
   else if(Object.entries(fact).some(([k,v])=>sale![k as keyof Sale]!==v))d2fail(503);
   const min=n(r,'minimum_remaining_days');if(min<0n||min>3660n||book.sources.has(did))d2fail(503);
   const transits=new Map<string,Transit>();for(const m of d.moves){const a=hold.allocations[m.pos-1];if(!a||a.layer_id!==m.layer||a.lot_id!==m.lot||transits.has(m.transit))d2fail(503);
    transits.set(m.transit,{id:m.transit,out:m.id,layer:m.layer,lot:m.lot,position:m.pos,expiry:d2date(a.expiry_exclusive),qty:m.qty,cost:m.cost,signed:0n,signedCost:0n});}
   book.sources.set(did,{id:did,reservation:rid,sale,requester:hold.source.requester,day:d.day,planned:d2date(r.planned_day),ms:d.ms,trace:d.trace,qty:d.qty,minimum:min,version:0n,signed:0n,cost:d.cost,signedCost:0n,grossRecognized:0n,transits});
  }
  const expected=[...stocks.values()].reduce((s,b)=>s+b.dispatches.size,0);if(expected!==book.sources.size)d2fail(503);
  await requests(tx,w,keys,book);await postings(tx,w,keys,book);await guards(tx,w,keys,book);
  if(await hasOutcomeSchema(tx))book.outcomes=await loadOutcomeHistory(tx,w,keys,book);
  return book;
 }catch{d2fail(503);}
}
async function requests(tx:Transaction,w:WarehouseScope,keys:string[],b:SignatureBook){
 const rows=await tx.query(boundIds(sql`SELECT r.*,e.version,e.operation,e.reason,e.actor_id,e.manual_reviewed,e.occurred_ms,e.business_day,e.trace AS event_trace,c.trace AS command_trace,c.actor_id AS command_actor,c.operation AS command_op,c.idem_key,c.request_hash FROM delivery_signature_request r LEFT JOIN delivery_signature_event e ON e.signature_id=r.id LEFT JOIN delivery_signature_command c ON c.signature_id=e.signature_id AND c.version=e.version AND c.org_id=r.org_id AND c.project_id=r.project_id AND c.warehouse_id=r.warehouse_id WHERE r.org_id=${w.orgId} AND r.project_id=${w.projectId} AND r.warehouse_id=${w.warehouseId} AND r.sku_id IN (/*BOUND_IDS*/) ORDER BY r.id,e.version`,keys));
 const lines=await tx.query(boundIds(sql`SELECT l.* FROM delivery_signature_request_line l JOIN delivery_signature_request r ON r.id=l.signature_id WHERE r.org_id=${w.orgId} AND r.project_id=${w.projectId} AND r.warehouse_id=${w.warehouseId} AND r.sku_id IN (/*BOUND_IDS*/) ORDER BY l.signature_id,l.position`,keys));
 const groups=new Map<string,Row[]>();for(const row of lines){const key=id(row.signature_id),group=groups.get(key)??[];group.push(row);groups.set(key,group);}
 for(const row of rows){
  const key=id(row.id),source=b.sources.get(id(row.dispatch_id)),v=eventFromRow({...row,trace:row.event_trace});
  if(!source||source.reservation!==row.reservation_id||source.sale.id!==row.sale_line_id||source.sale.order!==row.sale_id||source.sale.customer!==row.customer_id||source.sale.sku!==row.sku_id||source.sale.unit!==row.base_unit_id||source.sale.content!==n(row,'sale_content_version')||source.sale.approval!==n(row,'sale_approval_version'))d2fail(503);
  let q=b.requests.get(key);
  if(!q){
   const picks=(groups.get(key)??[]).map(l=>{const transitLineId=id(l.transit_line_id),t=source.transits.get(transitLineId),qty=n(l,'qty_e3');if(!t||qty<=0n||qty>t.qty||BigInt(t.position)!==n(l,'position'))d2fail(503);return {transitLineId,qty};});
   if(!picks.length||picks.length>200||picks.length!==Number(n(row,'line_count'))||new Set(picks.map(x=>x.transitLineId)).size!==picks.length||row.proof_kind!=='MANUAL_CUSTOMER_ACK')d2fail(503);
   q={id:key,source,settlement:n(row,'expected_settlement_version'),resolution:row.expected_resolution_version===undefined?0n:n(row,'expected_resolution_version'),actualDate:d2date(row.actual_receipt_date),proof:proofReference(row.proof_reference),maker:id(row.maker_id),created:n(row,'created_ms'),trace:id(row.trace),qty:n(row,'qty_e3'),lineCount:picks.length,picks,events:[]};
   if(q.created<source.ms||v.op!=='REQUESTED'||v.version!==1n||v.actor!==q.maker||v.trace!==q.trace||v.ms!==q.created||(q.settlement<0n||q.resolution<0n)||q.qty!==acceptedQuantity(picks)||q.qty>source.qty)d2fail(503);
   validReceiptDate(source,q.actualDate,v.day,picks);
   if(v.hash!==commandHash(w,v.actor,v.op,source.id,null,{settlement:q.settlement,...resolutionArg(q.resolution),actualDate:q.actualDate,proof:q.proof,picks:canonicalPicks(source,picks)}))d2fail(503);
   b.requests.set(key,q);
  }else{
   const prev=last(q);if(v.version!==prev.version+1n||v.ms<prev.ms||v.version===2n&&(!['APPROVED','REJECTED','CANCELLED'].includes(v.op)||prev.op!=='REQUESTED')||v.version===3n&&(!['VOIDED','POSTED'].includes(v.op)||prev.op!=='APPROVED')||v.version>3n||v.op==='CANCELLED'&&v.actor!==q.maker||v.op!=='CANCELLED'&&v.actor===q.maker||v.op==='POSTED'&&v.actor===prev.actor)d2fail(503);
   if(v.op!=='POSTED'&&v.hash!==commandHash(w,v.actor,v.op,source.id,key,{version:v.version-1n,reason:v.reason,manual:v.op==='APPROVED',settlement:null,recognition:null}))d2fail(503);
  }
  q.events.push(v);
 }
 if([...groups.keys()].some(k=>!b.requests.has(k)))d2fail(503);
}
async function postings(tx:Transaction,w:WarehouseScope,keys:string[],b:SignatureBook){
 const heads=await tx.query(boundIds(sql`SELECT h.*,p.event_kind,p.occurrence,p.source_line_id AS event_line,p.actor_id AS event_actor,p.business_day AS event_day,p.posted_at,p.request_hash AS posting_hash,
 d.doc_type,d.doc_no,d.status AS doc_status,d.maker_id,d.approver_id,l.header_id,j.total_cents,j.line_count,i.idem_key,i.operation AS idem_operation,i.request_hash AS idem_hash,i.actor_id AS idem_actor,o.topic,
 z.id AS ar_id,z.org_id AS ar_org,z.project_id AS ar_project,z.customer_id AS ar_customer,z.posting_id AS ar_posting,z.original_gross_cents AS ar_gross,z.currency,z.direction,z.due_date,z.due_date_state
 FROM delivery_signature_posting h JOIN delivery_signature_request r ON r.id=h.request_id LEFT JOIN posting_event p ON p.id=h.posting_id AND p.org_id=h.org_id AND p.project_id=h.project_id
 LEFT JOIN doc_header d ON d.id=h.request_id AND d.org_id=h.org_id AND d.project_id=h.project_id LEFT JOIN doc_line l ON l.id=h.source_line_id AND l.org_id=h.org_id AND l.project_id=h.project_id
 LEFT JOIN journal_event j ON j.posting_id=h.posting_id AND j.org_id=h.org_id AND j.project_id=h.project_id LEFT JOIN idempotency i ON i.posting_id=h.posting_id AND i.org_id=h.org_id AND i.project_id=h.project_id
 LEFT JOIN outbox o ON o.posting_id=h.posting_id AND o.org_id=h.org_id AND o.project_id=h.project_id LEFT JOIN receivable_open_item z ON z.signature_id=h.request_id
 WHERE r.org_id=${w.orgId} AND r.project_id=${w.projectId} AND r.warehouse_id=${w.warehouseId} AND r.sku_id IN (/*BOUND_IDS*/) ORDER BY h.sale_line_id,h.recognition_version`,keys));
 const rows=await tx.query(boundIds(sql`SELECT q.* FROM delivery_signature_post_line q JOIN delivery_signature_request r ON r.id=q.request_id WHERE r.org_id=${w.orgId} AND r.project_id=${w.projectId} AND r.warehouse_id=${w.warehouseId} AND r.sku_id IN (/*BOUND_IDS*/)`,keys));
 const journals=await tx.query(boundIds(sql`SELECT j.*,h.request_id FROM journal_line j JOIN delivery_signature_posting h ON h.posting_id=j.posting_id JOIN delivery_signature_request r ON r.id=h.request_id WHERE r.org_id=${w.orgId} AND r.project_id=${w.projectId} AND r.warehouse_id=${w.warehouseId} AND r.sku_id IN (/*BOUND_IDS*/) ORDER BY h.request_id,j.line_no`,keys));
 const group=(rs:readonly Row[])=>{const map=new Map<string,Row[]>();for(const r of rs){const k=id(r.request_id),ls=map.get(k)??[];ls.push(r);map.set(k,ls);}return map;};
 const byMove=group(rows),byJournal=group(journals),seenProof=new Set<string>();
 for(const h of heads){
  const q=b.requests.get(id(h.request_id));if(!q)d2fail(503);const source=q.source,s=source.sale,e=last(q),settlement=n(h,'settlement_version'),recognition=n(h,'recognition_version');
  if(e.op!=='POSTED'||h.org_id!==w.orgId||h.project_id!==w.projectId||h.warehouse_id!==w.warehouseId||h.dispatch_id!==source.id||h.sale_line_id!==s.id||h.proof_reference!==q.proof||seenProof.has(source.id+q.proof)||h.actor_id!==e.actor||h.trace!==e.trace||n(h,'occurred_ms')!==e.ms||e.ms<s.lastMs||e.day!==h.business_day||h.request_hash!==e.hash||settlement!==source.version+1n||q.settlement!==source.version||recognition!==s.version+1n||b.postings.has(q.id))d2fail(503);
  seenProof.add(source.id+q.proof);
  if(e.hash!==commandHash(w,e.actor,e.op,source.id,q.id,{version:2n,reason:null,manual:true,settlement:source.version,recognition:s.version,...resolutionArg(q.resolution)}))d2fail(503);
  const plan=calcPlan(source,q.picks),a=plan.sale,pid=id(h.posting_id),lid=id(h.source_line_id);
  const numbers={qty_e3:plan.qty,before_qty:a.before,after_qty:a.after,gross_before:a.grossBefore,gross_after:a.grossAfter,net_before:a.netBefore,net_after:a.netAfter,gross_cents:a.gross,net_cents:a.net,tax_cents:a.tax,cost_cents:plan.cost};
  if(Object.entries(numbers).some(([k,v])=>n(h,k)!==v)||h.event_kind!==SIG_KIND||h.occurrence!==q.id||h.event_line!==lid||h.event_actor!==e.actor||h.event_day!==e.day||h.posted_at!==stamp(e.ms)||h.posting_hash!==e.hash||h.doc_type!=='DELIVERY_SIGNATURE'||h.doc_no!=='SIGN-'+q.id||h.doc_status!=='APPROVED'||h.maker_id!==q.maker||h.approver_id!==q.events[1]!.actor||h.header_id!==q.id||h.idem_key!==e.key||h.idem_operation!==SIG_KIND||h.idem_hash!==e.hash||h.idem_actor!==e.actor||h.topic!=='POSTING_RECORDED')d2fail(503);
  const lines=byMove.get(q.id)??[],jl=byJournal.get(q.id)??[];
  if(lines.length!==plan.lines.length||jl.length!==plan.journal.rows.length||(plan.journal.total===0n&&(h.total_cents!==null||h.line_count!==null||jl.length!==0)))d2fail(503);
  if(plan.journal.total>0n&&(n(h,'total_cents')!==plan.journal.total||n(h,'line_count')!==BigInt(jl.length)))d2fail(503);
  const actualLines=new Map(lines.map(r=>[String(r.transit_line_id),r]));if(actualLines.size!==lines.length)d2fail(503);
  for(const m of plan.lines){const r=actualLines.get(m.transit.id);
   if(!r||r.out_move_id!==m.transit.out||r.lot_id!==m.transit.lot||n(r,'qty_e3')!==m.qty||n(r,'before_qty')!==m.before||n(r,'after_qty')!==m.after||n(r,'before_cost')!==m.beforeCost||n(r,'after_cost')!==m.afterCost||n(r,'cost_cents')!==m.cost)d2fail(503);
  }
  for(const [idx,j] of jl.entries()){const expected=plan.journal.rows[idx]!;
   if(!expected||j.org_id!==w.orgId||j.project_id!==w.projectId||j.currency!=='CNY'||j.account_code!==expected.account||n(j,'line_no')!==BigInt(expected.position)||n(j,'debit_cents')!==expected.debit||n(j,'credit_cents')!==expected.credit)d2fail(503);
  }
  const receivableId=a.gross===0n?null:id(h.ar_id);
  if(a.gross===0n?h.ar_id!==null:h.ar_org!==w.orgId||h.ar_project!==w.projectId||h.ar_customer!==s.customer||h.ar_posting!==pid||n(h,'ar_gross')!==a.gross||h.currency!=='CNY'||h.direction!=='AR'||h.due_date!==null||h.due_date_state!=='UNCONFIRMED')d2fail(503);
  for(const m of plan.lines){m.transit.signed=m.after;m.transit.signedCost=m.afterCost;}
  source.signed+=plan.qty;source.signedCost+=plan.cost;source.grossRecognized+=a.gross;source.version=settlement;
  s.signed=a.after;s.grossRecognized=a.grossAfter;s.netRecognized=a.netAfter;s.version=recognition;s.lastMs=e.ms;s.lastTrace=e.trace;
  b.postings.set(q.id,{request:q,event:e,postingId:pid,lineId:lid,receivableId,settlement,recognition,plan});
 }
 if([...b.requests.values()].some(q=>q.settlement>q.source.version||(last(q).op==='POSTED')!==b.postings.has(q.id)))d2fail(503);
 if([...byMove.keys(),...byJournal.keys()].some(k=>!b.postings.has(k)))d2fail(503);
}
async function guards(tx:Transaction,w:WarehouseScope,keys:string[],b:SignatureBook){
 const rows=await tx.query(boundIds(sql`SELECT DISTINCT g.* FROM signature_guard g JOIN stock_reservation_request r ON r.org_id=g.org_id AND r.project_id=g.project_id AND r.sale_line_id=g.sale_line_id WHERE r.org_id=${w.orgId} AND r.project_id=${w.projectId} AND r.warehouse_id=${w.warehouseId} AND r.sku_id IN (/*BOUND_IDS*/)`,keys));
 const seen=new Set<string>();for(const r of rows){const id0=id(r.sale_line_id),s=b.sales.get(id0);if(!s||seen.has(id0)||s.version!==n(r,'generation')||s.lastMs!==n(r,'last_event_ms')||s.lastTrace!==r.last_trace)d2fail(503);seen.add(id0);}
 if([...b.sales.values()].some(s=>s.version>0n&&!seen.has(s.id)))d2fail(503);
}
