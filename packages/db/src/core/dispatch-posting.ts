import {randomUUID} from 'node:crypto';
import type {Transaction} from '../connection.js';
import {sql} from '../sql.js';
import {type TrustedD2Moment} from './compliance-rule.js';
import {type VerifiedReservation,type WarehouseScope} from './reservation-ledger.js';
import {KIND} from './dispatch-history.js';
import {stamp} from './reservation-policy.js';
import type {DispatchProofRef} from './receipt-disposition.js';

export interface OutLine {
 position:number;layerId:string;lotId:string;qty:bigint;inMoveId:string;sequence:bigint;before:bigint;after:bigint;beforeCost:bigint;afterCost:bigint;cost:bigint;proofs:readonly DispatchProofRef[];
}
export async function postDispatch(tx:Transaction,w:WarehouseScope,r:VerifiedReservation,actor:string,now:TrustedD2Moment,planned:string,key:string,hash:string,trace:string,lines:readonly OutLine[]){
 const id=randomUUID(),line=randomUUID(),posting=randomUUID(),{orgId:o,projectId:p,warehouseId:wh}=w,v=r.dispatchVersion+1n;
 const total=lines.reduce((s,m)=>s+m.cost,0n),qty=lines.reduce((s,m)=>s+m.qty,0n);
 await tx.execute(sql`INSERT INTO doc_header(id,org_id,project_id,doc_type,doc_no,status,version,maker_id,approver_id) VALUES(${id},${o},${p},'STOCK_DISPATCH',${'DO-'+id},'APPROVED',1,${r.source.requester},${r.events[1]!.actor})`);
 await tx.execute(sql`INSERT INTO doc_line(id,org_id,project_id,header_id,line_no) VALUES(${line},${o},${p},${id},1)`);
 await tx.execute(sql`INSERT INTO stock_dispatch(id,org_id,project_id,warehouse_id,reservation_id,sku_id,version,source_line_id,posting_id,actor_id,qty_e3,cost_cents,planned_day,business_day,occurred_ms,trace,request_hash) VALUES(${id},${o},${p},${wh},${r.id},${r.source.sku},${v},${line},${posting},${actor},${qty},${total},${planned},${now.day},${now.ms},${trace},${hash})`);
 for(const m of lines){
  const move=randomUUID(),transit=randomUUID();
  await tx.execute(sql`INSERT INTO stock_out_move(id,dispatch_id,reservation_id,position,layer_id,lot_id,in_move_id,layer_seq,qty_e3,before_qty,after_qty,before_cost,after_cost,cost_cents) VALUES(${move},${id},${r.id},${m.position},${m.layerId},${m.lotId},${m.inMoveId},${m.sequence},${m.qty},${m.before},${m.after},${m.beforeCost},${m.afterCost},${m.cost})`);
  await tx.execute(sql`INSERT INTO transit_line(id,move_id) VALUES(${transit},${move})`);
  for(const ref of m.proofs){const f=ref.attachment;
   await tx.execute(sql`INSERT INTO stock_dispatch_proof(move_id,slot,org_id,project_id,attachment_id,uploader_id,content_hash,byte_length,record_id,evidence_version,revision) VALUES(${move},${ref.slot},${o},${p},${f.id},${f.uploaderId},${f.sha256},${f.byteLength},${ref.recordId},${ref.version},${ref.revision})`);
  }
 }
 if(total>0n){
  for(const [i,account,debit,credit] of [[1,'INVENTORY_IN_TRANSIT',total,0n],[2,'INVENTORY_ASSET',0n,total]] as const)
   await tx.execute(sql`INSERT INTO journal_line(id,posting_id,org_id,project_id,line_no,account_code,currency,debit_cents,credit_cents) VALUES(${randomUUID()},${posting},${o},${p},${i},${account},'CNY',${debit},${credit})`);
  await tx.execute(sql`INSERT INTO journal_event(posting_id,org_id,project_id,line_count,total_cents) VALUES(${posting},${o},${p},2,${total})`);
 }
 await tx.execute(sql`INSERT INTO idempotency(posting_id,org_id,project_id,actor_id,operation,idem_key,request_hash) VALUES(${posting},${o},${p},${actor},${KIND},${key},${hash})`);
 await tx.execute(sql`INSERT INTO outbox(posting_id,org_id,project_id,topic) VALUES(${posting},${o},${p},'POSTING_RECORDED')`);
 await tx.execute(sql`INSERT INTO posting_event(id,org_id,project_id,source_line_id,event_kind,occurrence,actor_id,business_day,posted_at,request_hash) VALUES(${posting},${o},${p},${line},${KIND},${id},${actor},${now.day},${stamp(now.ms)},${hash})`);
 return dispatchReceipt(id,r.id,v,qty,now.ms,false);
}
export function dispatchReceipt(id:string,reservationId:string,v:bigint,qty:bigint,ms:bigint,replayed:boolean){
 return {dispatchId:id,docNo:'DO-'+id,reservationId,dispatchVersion:String(v),dispatchedBaseQtyE3:String(qty),postedAt:stamp(ms),status:'IN_TRANSIT',notSigned:true,notRevenueOrReceivable:true,replayed};
}
