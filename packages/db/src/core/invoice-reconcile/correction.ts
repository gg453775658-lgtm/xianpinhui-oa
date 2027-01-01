import type {Transaction} from '../../connection.js';
import {sql} from '../../sql.js';
import {d2fail,d2n} from '../compliance-rule.js';
import {sumInvoiceAmount,ZERO_INVOICE_AMOUNT} from '@xph/domain';
import type {Scope,ItemRef} from './finance.js';
import {rowAmount} from './input.js';
/** Use only sealed C2 events. Missing/unknown correction schema is not a zero balance.
 * AP adjustment is deliberately absent in the 021/022 contract: original 014 AP stays immutable. */
export async function invoiceCorrection(tx:Transaction,w:Scope,ref:ItemRef){
 const [installed]=await tx.query(sql`SELECT migration_name FROM _prisma_migrations WHERE migration_name='20261230002100_core_signed_return_and_red_correction' AND finished_at IS NOT NULL AND rolled_back_at IS NULL`);
 if(!installed)d2fail(503);
 if(ref.kind==='AP')return {version:0n,amount:ZERO_INVOICE_AMOUNT};
 const [guard]=await tx.query(sql`SELECT g.generation FROM signed_return_guard g JOIN receivable_open_item a ON a.signature_id=g.signature_id WHERE a.org_id=${w.orgId} AND a.project_id=${w.projectId} AND a.id=${ref.id}`);
 if(!guard)d2fail(503);
 const rows=await tx.query(sql`SELECT h.version,h.gross_cents,h.net_cents,h.tax_cents,x.credit_cents FROM receivable_open_item a JOIN signed_return_posting h ON h.signature_id=a.signature_id AND h.org_id=a.org_id AND h.project_id=a.project_id
 JOIN posting_event e ON e.id=h.posting_id AND e.org_id=h.org_id AND e.project_id=h.project_id AND e.event_kind IN ('SIGNED_RETURN_POSTED','SIGNED_VALUE_CORRECTION_POSTED')
 LEFT JOIN receivable_adjustment x ON x.request_id=h.request_id AND x.receivable_id=a.id AND x.org_id=a.org_id AND x.project_id=a.project_id AND x.customer_id=a.customer_id
 WHERE a.org_id=${w.orgId} AND a.project_id=${w.projectId} AND a.id=${ref.id} ORDER BY h.version`);
 let version=0n;
 for(const r of rows){const v=d2n(r,'version'),gross=d2n(r,'gross_cents');if(v!==++version||gross>0n&&(r.credit_cents===null||d2n(r,'credit_cents')!==gross)||gross===0n&&r.credit_cents!==null)d2fail(503);}
 if(version!==d2n(guard,'generation'))d2fail(503);
 try{return {version,amount:sumInvoiceAmount(rows.map(rowAmount))};}catch{d2fail(503);}
}
