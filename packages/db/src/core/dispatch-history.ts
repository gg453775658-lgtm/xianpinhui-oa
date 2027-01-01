import {isDeliveryEra} from './delivery-stack-schema.js';
import {INVOICE_MIGRATION} from './invoice-reconcile/schema.js';
import {CASH_SCHEMA} from './cash-allocation/balances.js';
import type {Transaction} from '../connection.js';
import {verifiedProof} from './dispatch-proof.js';
import {sql} from '../sql.js';
import {dispatchLayerCost,dispatchPrefix} from '@xph/domain';
import {d2fail,d2id,d2key,d2n} from './compliance-rule.js';
import {boundIds,type WarehouseScope,type VerifiedReservation} from './reservation-ledger.js';
import {hashCommand,stamp} from './reservation-policy.js';
import {SIGNED_RETURN_SCHEMA} from './signed-returns/schema.js';
import {OUTCOME_SCHEMA,hasOutcomeSchema} from './outcome-schema.js';
export const DISPATCH_SCHEMA='20261230001800_core_stock_dispatch_transit',KIND='STOCK_DISPATCH_POSTED';
/** A genuinely older fixture is not a partly restored or forward-unknown fixture. */
export async function hasDispatchSchema(tx:Transaction){
 const tables="'stock_dispatch','stock_out_move','transit_line','stock_dispatch_proof'",views="'s18_quantity_facts','s18_expected_proofs','s18_proof_manifest'";
 const sqlite="SELECT COUNT(*) FROM sqlite_master WHERE (type='table' AND name IN ("+tables+")) OR (type='view' AND name IN ("+views+"))";
 const postgres="SELECT COUNT(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND ((c.relkind='r' AND c.relname IN ("+tables+")) OR (c.relkind='v' AND c.relname IN ("+views+")))";
 const base='SELECT (SELECT MAX(migration_name) FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL) AS latest, (';
 const [row]=await tx.query({sqlite:base+sqlite+') AS present',postgres:base+postgres+') AS present',values:[]});if(!row||typeof row.latest!=='string')d2fail(503);
 const present=d2n(row,'present');if(row.latest<DISPATCH_SCHEMA&&present===0n)return false;if((row.latest!==DISPATCH_SCHEMA&&row.latest!=='20261230001900_core_delivery_signature_receivable'&&row.latest!==OUTCOME_SCHEMA&&row.latest!==SIGNED_RETURN_SCHEMA&&row.latest!==CASH_SCHEMA&&row.latest!==INVOICE_MIGRATION&&!isDeliveryEra(row.latest))||present!==7n)d2fail(503);if((row.latest===OUTCOME_SCHEMA||row.latest===SIGNED_RETURN_SCHEMA||row.latest===CASH_SCHEMA||row.latest===INVOICE_MIGRATION||isDeliveryEra(row.latest))&&!await hasOutcomeSchema(tx))d2fail(503);return true;
}
type Move={id:string;transit:string;pos:number;layer:string;lot:string;qty:bigint;cost:bigint};
export type VerifiedDispatch={id:string;reservation:string;version:bigint;ms:bigint;qty:bigint;cost:bigint;hash:string;key:string;actor:string;trace:string;day:string;moves:Move[]};
export type StockBook={dispatchSchema:boolean;records:Map<string,VerifiedReservation>;layers:Map<string,bigint>;lines:Map<string,bigint>;generation:bigint;lastEventMs:bigint;traces:Map<string,bigint>;out:Map<string,{qty:bigint;cost:bigint;seq:bigint}>;sentLines:Map<string,bigint>;dispatches:Map<string,VerifiedDispatch>};
const n=d2n,id=d2id;
export function dispatchHash(w:WarehouseScope,actor:string,rid:string,version:bigint,qty:bigint,picks:readonly {position:number;layerId:string;lotId:string;qty:bigint}[]){
 return hashCommand([KIND,w.orgId,w.projectId,w.warehouseId,actor,rid,2n,version,qty,picks]);
}
/** Validate the actual source packets before allowing any previously shipped
 * quantity to affect a new reservation. Orders may share physical cost layers. */
export async function addDispatchHistory(tx:Transaction,w:WarehouseScope,keys:string[],books:Map<string,StockBook>){
 const heads=await tx.query(boundIds(sql`SELECT d.*,p.event_kind,p.occurrence,p.source_line_id AS ep_line,p.actor_id AS ep_actor,p.request_hash AS ep_hash,p.posted_at,p.business_day AS ep_day,
 i.actor_id AS cmd_actor,i.operation AS cmd_op,i.request_hash AS cmd_hash,i.idem_key,o.topic,h.doc_no,h.doc_type,h.maker_id,h.approver_id,h.status,l.header_id,j.line_count,j.total_cents,j1.debit_cents,j1.account_code AS debit_account,j2.credit_cents,j2.account_code AS credit_account
 FROM stock_dispatch d LEFT JOIN posting_event p ON p.id=d.posting_id AND p.org_id=d.org_id AND p.project_id=d.project_id
 LEFT JOIN idempotency i ON i.posting_id=p.id AND i.org_id=d.org_id AND i.project_id=d.project_id LEFT JOIN outbox o ON o.posting_id=p.id AND o.org_id=d.org_id AND o.project_id=d.project_id
 LEFT JOIN doc_header h ON h.id=d.id AND h.org_id=d.org_id AND h.project_id=d.project_id LEFT JOIN doc_line l ON l.id=d.source_line_id AND l.org_id=d.org_id AND l.project_id=d.project_id
 LEFT JOIN journal_event j ON j.posting_id=p.id LEFT JOIN journal_line j1 ON j1.posting_id=p.id AND j1.line_no=1 LEFT JOIN journal_line j2 ON j2.posting_id=p.id AND j2.line_no=2
 WHERE d.org_id=${w.orgId} AND d.project_id=${w.projectId} AND d.warehouse_id=${w.warehouseId} AND d.sku_id IN (/*BOUND_IDS*/) ORDER BY d.reservation_id,d.version`,keys));
 if(!heads.length)return;
 const moves=await tx.query(boundIds(sql`SELECT m.*,d.sku_id,t.id AS transit_id,l.qty_e3 AS layer_qty,l.cost_cents AS layer_cost,l.lot_id AS original_lot,i.id AS matched_in,i.cost_cents AS in_cost,i.qty_e3 AS in_qty
 FROM stock_dispatch d JOIN stock_out_move m ON m.dispatch_id=d.id LEFT JOIN transit_line t ON t.move_id=m.id
 LEFT JOIN cost_layer l ON l.id=m.layer_id AND l.org_id=d.org_id AND l.project_id=d.project_id AND l.warehouse_id=d.warehouse_id AND l.sku_id=d.sku_id
 LEFT JOIN stock_move i ON i.id=m.in_move_id AND i.org_id=d.org_id AND i.project_id=d.project_id AND i.layer_id=l.id AND i.posting_id=l.posting_id AND i.direction='IN'
 WHERE d.org_id=${w.orgId} AND d.project_id=${w.projectId} AND d.warehouse_id=${w.warehouseId} AND d.sku_id IN (/*BOUND_IDS*/) ORDER BY m.layer_id,m.layer_seq`,keys));
 const proofs=await tx.query(boundIds(sql`SELECT * FROM s18_proof_manifest WHERE org_id=${w.orgId} AND project_id=${w.projectId} AND warehouse_id=${w.warehouseId} AND sku_id IN (/*BOUND_IDS*/)`,keys));
 const proved=new Set(proofs.map(x=>verifiedProof(x).moveId));
 const groups=new Map<string,Move[]>();
 for(const x of moves){const b=books.get(id(x.sku_id))!,lid=id(x.layer_id),prior=b.out.get(lid)??{qty:0n,cost:0n,seq:0n};
  const qty=n(x,'qty_e3'),seq=n(x,'layer_seq'),c=dispatchLayerCost(n(x,'layer_qty'),n(x,'layer_cost'),prior.qty,qty);
  if(!proved.has(id(x.id))||c.beforeCost!==prior.cost||n(x,'before_qty')!==prior.qty||n(x,'after_qty')!==c.after||n(x,'before_cost')!==c.beforeCost||n(x,'after_cost')!==c.afterCost||n(x,'cost_cents')!==c.cost||seq!==prior.seq+1n||x.lot_id!==x.original_lot||!x.matched_in||n(x,'in_qty')!==n(x,'layer_qty')||n(x,'in_cost')!==n(x,'layer_cost'))d2fail(503);
  b.out.set(lid,{qty:c.after,cost:c.afterCost,seq});const k=id(x.dispatch_id),group=groups.get(k)??[];group.push({id:id(x.id),transit:id(x.transit_id),pos:Number(n(x,'position')),layer:lid,lot:id(x.lot_id),qty,cost:c.cost});groups.set(k,group);
 }
 for(const x of heads){const b=books.get(id(x.sku_id))!,rid=id(x.reservation_id),r=b.records.get(rid),did=id(x.id),v=n(x,'version'),qty=n(x,'qty_e3'),cost=n(x,'cost_cents'),ms=n(x,'occurred_ms'),actor=id(x.actor_id),trace=id(x.trace),h=String(x.request_hash),items=groups.get(did)?.sort((a,b)=>a.pos-b.pos);
  if(!r||!r.confirmed||!items||v!==r.dispatchVersion+1n||qty<=0n||r.dispatched+qty>r.qty||ms<(r.lastDispatchMs??r.confirmedMs!)||ms>=r.expires!||(r.version===3n&&ms>r.ms)||[r.source.requester,r.events[1]!.actor,r.source.maker,r.source.approver].includes(actor)||b.traces.has(trace))d2fail(503);
  if(x.event_kind!==KIND||x.occurrence!==did||x.ep_line!==x.source_line_id||x.ep_actor!==actor||x.ep_hash!==h||x.ep_day!==x.business_day||x.posted_at!==stamp(ms)||x.cmd_op!==KIND||x.cmd_actor!==actor||x.cmd_hash!==h||x.topic!=='POSTING_RECORDED'||x.doc_no!=='DO-'+did||x.doc_type!=='STOCK_DISPATCH'||x.status!=='APPROVED'||x.maker_id!==r.source.requester||x.approver_id!==r.events[1]!.actor||x.header_id!==did)d2fail(503);
  if(cost===0n?(x.line_count!==null||x.debit_account!==null||x.credit_account!==null):n(x,'line_count')!==2n||n(x,'total_cents')!==cost||n(x,'debit_cents')!==cost||n(x,'credit_cents')!==cost||x.debit_account!=='INVENTORY_IN_TRANSIT'||x.credit_account!=='INVENTORY_ASSET')d2fail(503);
  const picks=dispatchPrefix(r.allocations.map(a=>({position:Number(a.position),layerId:id(a.layer_id),lotId:id(a.lot_id),reserved:n(a,'qty_e3'),dispatched:r.sentByPosition.get(Number(a.position))??0n})),qty);
  if(picks.length!==items.length||cost!==items.reduce((z,a)=>z+a.cost,0n)||h!==dispatchHash(w,actor,rid,v-1n,qty,picks))d2fail(503);
  for(const [i,p] of picks.entries()){const a=items[i]!;if(a.pos!==p.position||a.layer!==p.layerId||a.lot!==p.lotId||a.qty!==p.qty)d2fail(503);r.sentByPosition.set(a.pos,(r.sentByPosition.get(a.pos)??0n)+a.qty);}
  b.traces.set(trace,ms);b.generation++;if(ms>b.lastEventMs)b.lastEventMs=ms;r.dispatched+=qty;r.dispatchVersion=v;r.lastDispatchMs=ms;b.sentLines.set(r.line,(b.sentLines.get(r.line)??0n)+qty);b.dispatches.set(did,{id:did,reservation:rid,version:v,ms,qty,cost,hash:h,key:d2key(x.idem_key),actor,trace,day:String(x.business_day),moves:items});
 }
}
