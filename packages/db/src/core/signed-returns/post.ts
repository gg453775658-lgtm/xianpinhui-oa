import {randomUUID} from 'node:crypto';
import type {Transaction} from '../../connection.js';
import {sql} from '../../sql.js';
import type {WarehouseScope} from '../reservation-ledger.js';
import {d2fail,d2id,d2n,type Row,type TrustedD2Moment} from '../compliance-rule.js';
import {stamp} from '../reservation-policy.js';
import type {Posted} from '../signature-facts.js';
import type {amount} from './facts.js';
type Plan=ReturnType<typeof amount>;
export async function postSigned(tx:Transaction,w:WarehouseScope,q:Row,o:Posted,reviewer:string,actor:string,trace:string,key:string,hash:string,at:TrustedD2Moment,p:Plan){
 const id=d2id(q.id),posting=randomUUID(),line=randomUUID(),kind=p.kind==='PHYSICAL_RETURN'?'SIGNED_RETURN_POSTED':'SIGNED_VALUE_CORRECTION_POSTED',v=d2n(q,'expected_version')+1n;
 await tx.execute(sql`INSERT INTO doc_header(id,org_id,project_id,doc_type,doc_no,status,version,maker_id,approver_id) VALUES(${id},${w.orgId},${w.projectId},'SIGNED_RETURN',${'SRET-'+id},'APPROVED',1,${d2id(q.maker_id)},${reviewer})`);
 await tx.execute(sql`INSERT INTO doc_line(id,org_id,project_id,header_id,line_no) VALUES(${line},${w.orgId},${w.projectId},${id},1)`);
 await tx.execute(sql`INSERT INTO signed_return_posting(request_id,org_id,project_id,warehouse_id,signature_id,posting_id,source_line_id,actor_id,trace,kind,proof_reference,prior_correction_id,version,qty_e3,gross_cents,net_cents,tax_cents,cost_cents,business_day,occurred_ms) VALUES(${id},${w.orgId},${w.projectId},${w.warehouseId},${o.request.id},${posting},${line},${actor},${trace},${p.kind},${String(q.proof_reference)},${p.priorCorrectionId},${v},${p.qty},${p.gross},${p.net},${p.tax},${p.cost},${at.day},${at.ms})`);
 for(const l of p.lines)await tx.execute(sql`INSERT INTO signed_return_post_line(returned_layer_id,request_id,signature_id,transit_line_id,lot_id,before_qty,qty_e3,after_qty,before_cost,after_cost,cost_cents,bucket) VALUES(${randomUUID()},${id},${o.request.id},${l.id},${l.lotId},${l.beforeQty},${l.qty},${l.afterQty},${l.beforeCost},${l.afterCost},${l.cost},'QUARANTINE')`);
 if(p.gross>0n){if(!o.receivableId)d2fail(503);await tx.execute(sql`INSERT INTO receivable_adjustment(request_id,receivable_id,org_id,project_id,customer_id,credit_cents) VALUES(${id},${o.receivableId},${w.orgId},${w.projectId},${o.request.source.sale.customer},${p.gross})`);}
 for(const [i,l] of p.journal.rows.entries())await tx.execute(sql`INSERT INTO journal_line(id,posting_id,org_id,project_id,line_no,account_code,currency,debit_cents,credit_cents) VALUES(${randomUUID()},${posting},${w.orgId},${w.projectId},${i+1},${l.account},'CNY',${l.debit},${l.credit})`);
 if(p.journal.total>0n)await tx.execute(sql`INSERT INTO journal_event(posting_id,org_id,project_id,line_count,total_cents) VALUES(${posting},${w.orgId},${w.projectId},${p.journal.rows.length},${p.journal.total})`);
 await tx.execute(sql`INSERT INTO idempotency(posting_id,org_id,project_id,actor_id,operation,idem_key,request_hash) VALUES(${posting},${w.orgId},${w.projectId},${actor},${kind},${key},${hash})`);
 await tx.execute(sql`INSERT INTO outbox(posting_id,org_id,project_id,topic) VALUES(${posting},${w.orgId},${w.projectId},'POSTING_RECORDED')`);
 await tx.execute(sql`INSERT INTO posting_event(id,org_id,project_id,source_line_id,event_kind,occurrence,actor_id,business_day,posted_at,request_hash) VALUES(${posting},${w.orgId},${w.projectId},${line},${kind},${id},${actor},${at.day},${stamp(at.ms)},${hash})`);
}
