import {isDeliveryEra} from '../delivery-stack-schema.js';
import {INVOICE_MIGRATION,hasInvoiceSchema} from '../invoice-reconcile/schema.js';
import {creditsForAr} from '../signed-returns/projections.js';
import {cashBalance, type CashDirection} from '@xph/domain';
import {type Transaction} from '../../connection.js';
import {sql} from '../../sql.js';
import {d2fail,d2id,d2n,d2text} from '../compliance-rule.js';
import {boundIds} from '../reservation-ledger.js';
export type Scope={orgId:string;projectId:string};
export type ItemKind='AR'|'AP';
export type ItemRef={kind:ItemKind;id:string};
export type OpenItemFacts=Scope&ItemRef&{partyId:string;originalGrossCents:bigint;netRecognizedGrossCents:bigint;validNetCashAllocationCents:bigint;outstandingCents:bigint;postingId:string;postedMs:bigint};
export const CASH_SCHEMA='20261230002200_core_cash_registration_allocation';
const cashTables="'cash_record_request','cash_record_part','cash_record_event','cash_record_command','cash_record_posting','cash_allocation_request','cash_allocation_line','cash_allocation_event','cash_allocation_command','cash_allocation_posting','cash_allocation_post_line','cash_allocation_reversal','finance_item_guard'";
const schemaCache=new WeakMap<Transaction,boolean>();
export async function hasCashSchema(tx:Transaction){
 const cached=schemaCache.get(tx);if(cached!==undefined)return cached;
 const head="SELECT (SELECT MAX(migration_name) FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL) AS latest, COUNT(*) AS present FROM ";
 const [r]=await tx.query({sqlite:head+"sqlite_master WHERE type='table' AND name IN ("+cashTables+")",postgres:head+"information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' AND table_name IN ("+cashTables+")",values:[]});
 if(!r||typeof r.latest!=='string')d2fail(503);const present=d2n(r,'present');
 if(r.latest<CASH_SCHEMA&&present===0n){schemaCache.set(tx,false);return false;}
 if((r.latest!==CASH_SCHEMA&&r.latest!==INVOICE_MIGRATION&&!isDeliveryEra(r.latest))||(r.latest===INVOICE_MIGRATION||isDeliveryEra(r.latest))&&!await hasInvoiceSchema(tx)||present!==13n)d2fail(503);schemaCache.set(tx,true);return true;
}
function postedMs(raw:unknown){const n=Date.parse(d2text(raw));if(!Number.isSafeInteger(n)||n<0)d2fail(503);return BigInt(n);}
export async function actualOpenItem(tx:Transaction,w:Scope,kind:ItemKind,id:string){
 const [r]=await tx.query(kind==='AR'?sql`SELECT a.id,a.customer_id AS party,a.signature_id AS origin,a.original_gross_cents,p.id AS posting_id,p.posted_at FROM receivable_open_item a JOIN delivery_signature_posting h ON h.request_id=a.signature_id AND h.posting_id=a.posting_id AND h.org_id=a.org_id AND h.project_id=a.project_id JOIN posting_event p ON p.id=a.posting_id AND p.org_id=a.org_id AND p.project_id=a.project_id AND p.event_kind='DELIVERY_SIGNATURE_POSTED' WHERE a.id=${id} AND a.org_id=${w.orgId} AND a.project_id=${w.projectId}`:
 sql`SELECT a.id,a.supplier_id AS party,a.receipt_id AS origin,a.original_gross_cents,p.id AS posting_id,p.posted_at FROM open_item a JOIN goods_receipt g ON g.id=a.receipt_id AND g.payable_id=a.id AND g.posting_id=a.posting_id AND g.org_id=a.org_id AND g.project_id=a.project_id JOIN posting_event p ON p.id=a.posting_id AND p.org_id=a.org_id AND p.project_id=a.project_id WHERE a.id=${id} AND a.org_id=${w.orgId} AND a.project_id=${w.projectId}`);
 if(!r)d2fail(404);
 return {...w,kind,id,partyId:d2id(r.party),originId:d2id(r.origin),originalGrossCents:d2n(r,'original_gross_cents'),postingId:d2id(r.posting_id),postedMs:postedMs(r.posted_at)};
}
/** Sum actual immutable posted facts in bigint, avoiding SQL int64 intermediate overflow. */
export async function netCashAllocated(tx:Transaction,w:Scope,kind:ItemKind,itemId:string,nowMs?:bigint){
 if(!await hasCashSchema(tx))d2fail(503);
 const rows=await tx.query(sql`SELECT l.amount_cents,h.kind,e.posted_at FROM cash_allocation_post_line l JOIN cash_allocation_posting h ON h.request_id=l.request_id AND h.org_id=l.org_id AND h.project_id=l.project_id JOIN posting_event e ON e.id=h.posting_id AND e.org_id=h.org_id AND e.project_id=h.project_id WHERE l.org_id=${w.orgId} AND l.project_id=${w.projectId} AND l.item_kind=${kind} AND l.item_id=${itemId}`);
 let amount=0n;for(const row of rows){const n=d2n(row,'amount_cents');if(nowMs!==undefined&&postedMs(row.posted_at)>nowMs)d2fail(409);if(n<=0n||row.kind!=='ALLOCATE'&&row.kind!=='REVERSE')d2fail(503);amount+=row.kind==='ALLOCATE'?n:-n;}
 if(amount<0n)d2fail(503);return amount;
}
/** Authorized current read page only. Preserve the scalar posting facts and clock/amount checks. */
export async function netCashAllocatedForItems(tx:Transaction,w:Scope,kind:ItemKind,ids:readonly string[],nowMs:bigint):Promise<Map<string,bigint>>{
 if(!ids.length)return new Map();
 if(!await hasCashSchema(tx)||ids.length>200||new Set(ids).size!==ids.length)d2fail(503);
 const sums=new Map<string,bigint>(ids.map(id=>[d2id(id),0n]));
 const rows=await tx.query(boundIds(sql`SELECT l.item_id,l.amount_cents,h.kind,e.posted_at FROM cash_allocation_post_line l
  JOIN cash_allocation_posting h ON h.request_id=l.request_id AND h.org_id=l.org_id AND h.project_id=l.project_id
  JOIN posting_event e ON e.id=h.posting_id AND e.org_id=h.org_id AND e.project_id=h.project_id
  WHERE l.org_id=${w.orgId} AND l.project_id=${w.projectId} AND l.item_kind=${kind} AND l.item_id IN (/*BOUND_IDS*/)`,ids));
 for(const row of rows){
  const id=d2id(row.item_id),prior=sums.get(id),n=d2n(row,'amount_cents');
  if(postedMs(row.posted_at)>nowMs)d2fail(409);
  if(prior===undefined||n<=0n||(row.kind!=='ALLOCATE'&&row.kind!=='REVERSE'))d2fail(503);
  sums.set(id,prior+(row.kind==='ALLOCATE'?n:-n));
 }
 for(const value of sums.values())if(value<0n)d2fail(503);
 return sums;
}
export async function openItemFacts(tx:Transaction,w:Scope,kind:ItemKind,id:string,nowMs?:bigint):Promise<OpenItemFacts>{
 const base=await actualOpenItem(tx,w,kind,id);let adjustments=0n;
 if(nowMs!==undefined&&base.postedMs>nowMs)d2fail(409);
 if(kind==='AR'){
  const c=(await creditsForAr(tx,w.orgId,w.projectId,[id])).get(id);
  if(c){if(nowMs!==undefined&&c.ms>nowMs)d2fail(409);adjustments=c.physical+c.value;}
 }
 const allocated=await netCashAllocated(tx,w,kind,id,nowMs);
 let b;try{b=cashBalance(base.originalGrossCents,adjustments,allocated);}catch{d2fail(503);}
 return {...base,netRecognizedGrossCents:b.netRecognized,validNetCashAllocationCents:allocated,outstandingCents:b.outstanding};
}
export interface CashPart extends Scope {id:string;recordId:string;partyId:string;direction:CashDirection;amountCents:bigint;remainingCents:bigint;postedMs:bigint;corrected:boolean}
export async function cashPartFacts(tx:Transaction,w:Scope,id:string,nowMs?:bigint):Promise<CashPart>{
 const [r]=await tx.query(sql`SELECT p.id,p.request_id,r.party_id,r.direction,p.amount_cents,e.posted_at FROM cash_record_part p JOIN cash_record_request r ON r.id=p.request_id AND r.org_id=p.org_id AND r.kind='REGISTER' JOIN cash_record_posting h ON h.part_id=p.id AND h.org_id=p.org_id AND h.project_id=p.project_id JOIN posting_event e ON e.id=h.posting_id AND e.org_id=h.org_id AND e.project_id=h.project_id WHERE p.id=${id} AND p.org_id=${w.orgId} AND p.project_id=${w.projectId}`);
 if(!r)d2fail(404);
 const rows=await tx.query(sql`SELECT l.amount_cents,h.kind,e.posted_at FROM cash_allocation_post_line l JOIN cash_allocation_posting h ON h.request_id=l.request_id AND h.org_id=l.org_id AND h.project_id=l.project_id JOIN posting_event e ON e.id=h.posting_id WHERE l.org_id=${w.orgId} AND l.project_id=${w.projectId} AND l.part_id=${id}`);let allocated=0n;
 for(const row of rows){const n=d2n(row,'amount_cents');if(nowMs!==undefined&&postedMs(row.posted_at)>nowMs)d2fail(409);if(n<=0n||row.kind!=='ALLOCATE'&&row.kind!=='REVERSE')d2fail(503);allocated+=row.kind==='ALLOCATE'?n:-n;}
 const corrected=(await tx.query(sql`SELECT h.posting_id FROM cash_record_posting h JOIN cash_record_part p ON p.id=h.part_id AND p.request_id=h.request_id JOIN posting_event e ON e.id=h.posting_id WHERE p.corrects_part_id=${id} AND p.org_id=${w.orgId} AND p.project_id=${w.projectId}`)).length>0;
 if(nowMs!==undefined&&postedMs(r.posted_at)>nowMs)d2fail(409);const total=d2n(r,'amount_cents');if(allocated<0n||allocated>total||corrected&&allocated!==0n)d2fail(503);
 const direction=r.direction;if(direction!=='RECEIPT'&&direction!=='PAYMENT')d2fail(503);
 return {...w,id,recordId:d2id(r.request_id),partyId:d2id(r.party_id),direction,amountCents:total,remainingCents:corrected?0n:total-allocated,postedMs:postedMs(r.posted_at),corrected};
}
