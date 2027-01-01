import type {Transaction} from '../../connection.js';
import {sql} from '../../sql.js';
import {d2fail,d2id,d2n} from '../compliance-rule.js';
import {invoiceAmount,subtractInvoiceAmount,type InvoiceAmount} from '@xph/domain';
import {rowAmount,type ItemKind} from './input.js';
export interface Scope{readonly orgId:string;readonly projectId:string}
export interface ItemRef{readonly kind:ItemKind;readonly id:string}
export interface ItemLock extends ItemRef{readonly generation:bigint}
export interface CashItemFacts extends ItemRef,Scope{
 readonly partyId:string;readonly originalGrossCents:bigint;readonly netRecognizedGrossCents:bigint;
 readonly validNetCashAllocationCents:bigint;readonly outstandingCents:bigint;readonly postingId:string;readonly postedMs:bigint;
}
/** The final 023 stack must use the actual 021/022 implementations. This
 * interface is not exposed to any client; unavailable dependencies do not
 * synthesize cash or credit balances. */
export interface InvoiceFinanceSources{
 openItemFacts(tx:Transaction,scope:Scope,kind:ItemKind,id:string):Promise<CashItemFacts|null>;
 cashPartFacts(tx:Transaction,scope:Scope,id:string):Promise<{readonly direction:'RECEIPT'|'PAYMENT';readonly remainingCents:bigint;readonly corrected:boolean}>;
 correction(tx:Transaction,scope:Scope,ref:ItemRef):Promise<{readonly version:bigint;readonly amount:InvoiceAmount}>;
 lockOpenItems(tx:Transaction,scope:Scope,refs:readonly ItemRef[],nowMs:bigint):Promise<readonly ItemLock[]>;
 advanceOpenItems(tx:Transaction,scope:Scope,locks:readonly ItemLock[],nowMs:bigint):Promise<void>;
}
export async function baseInvoiceItem(tx:Transaction,scope:Scope,ref:ItemRef){
 const {orgId,projectId}=scope,{id,kind}=ref;
 const rows=kind==='AR'?await tx.query(sql`SELECT p.gross_cents,p.net_cents,p.tax_cents,l.tax_rate_bps,a.customer_id AS party_id,p.occurred_ms AS posted_ms,a.posting_id
 FROM receivable_open_item a JOIN delivery_signature_posting p ON p.request_id=a.signature_id AND p.org_id=a.org_id AND p.project_id=a.project_id
 JOIN delivery_signature_request q ON q.id=p.request_id
 JOIN sales_order_revision_line l ON l.org_id=q.org_id AND l.project_id=q.project_id AND l.header_id=q.sale_id AND l.content_version=q.sale_content_version AND l.line_id=q.sale_line_id
 JOIN posting_event e ON e.id=a.posting_id AND e.id=p.posting_id AND e.org_id=a.org_id AND e.project_id=a.project_id AND e.event_kind='DELIVERY_SIGNATURE_POSTED'
 WHERE a.org_id=${orgId} AND a.project_id=${projectId} AND a.id=${id} AND a.original_gross_cents=p.gross_cents`):
 await tx.query(sql`SELECT g.gross_cents,g.net_cents,g.tax_cents,l.tax_rate_bps,a.supplier_id AS party_id,g.posted_ms,a.posting_id
 FROM open_item a JOIN goods_receipt g ON g.id=a.receipt_id AND g.org_id=a.org_id AND g.project_id=a.project_id
 JOIN purchase_order_revision_line l ON l.org_id=g.org_id AND l.project_id=g.project_id AND l.header_id=g.po_id AND l.content_version=g.po_content_version AND l.line_id=g.po_line_id
 JOIN posting_event e ON e.id=a.posting_id AND e.id=g.posting_id AND e.org_id=a.org_id AND e.project_id=a.project_id AND e.event_kind='GOODS_RECEIPT_POSTED'
 WHERE a.org_id=${orgId} AND a.project_id=${projectId} AND a.id=${id} AND a.original_gross_cents=g.gross_cents`);
 if(!rows.length)return null;if(rows.length!==1)d2fail(503);const r=rows[0]!;
 return {...scope,...ref,partyId:d2id(r.party_id),postingId:d2id(r.posting_id),postedMs:d2n(r,'posted_ms'),taxRateBps:d2n(r,'tax_rate_bps'),original:rowAmount(r)};
}
export async function invoiceItem(tx:Transaction,scope:Scope,ref:ItemRef,finance:InvoiceFinanceSources){
 const base=await baseInvoiceItem(tx,scope,ref);if(!base)d2fail(404);
 const actual=await finance.openItemFacts(tx,scope,ref.kind,ref.id);if(!actual)d2fail(503);
 const correction=await finance.correction(tx,scope,ref);
 if(actual.id!==base.id||actual.kind!==base.kind||actual.partyId!==base.partyId||actual.postingId!==base.postingId||
    actual.orgId!==scope.orgId||actual.projectId!==scope.projectId||actual.originalGrossCents!==base.original.grossCents||
    actual.postedMs!==base.postedMs||correction.version<0n)d2fail(503);
 let effective:InvoiceAmount;try{effective=subtractInvoiceAmount(base.original,correction.amount);}catch{d2fail(503);}
 if(effective.grossCents!==actual.netRecognizedGrossCents)d2fail(503);
 // A cash allocation affects outstanding, not the paper-invoice allowance.
 return {...base,sourceVersion:correction.version,effective,cashAllocated:actual.validNetCashAllocationCents,outstanding:actual.outstandingCents};
}
export function ledgerAmount(gross:bigint,net:bigint,tax:bigint){try{return invoiceAmount(gross,net,tax,true);}catch{d2fail(503);}}
