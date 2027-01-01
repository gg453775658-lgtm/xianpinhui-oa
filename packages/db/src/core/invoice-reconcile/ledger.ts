import type {AuthSessions} from '../../session.js';
import {sql} from '../../sql.js';
import {authorize} from '../../authorization.js';
import {d2date,d2fail,d2id,d2n,type D2Session} from '../compliance-rule.js';
import {requireInvoiceSchema,matchedForItem,ticket} from './facts.js';
import {invoiceItem,type InvoiceFinanceSources,type ItemRef} from './finance.js';
type Measure={debit:bigint;credit:bigint};
export class ProjectInvoiceLedger {
 constructor(readonly sessions:AuthSessions,readonly finance:InvoiceFinanceSources){}
 /** Period activity is a journal observation, current item balances are
  * explicitly NOT an as-of historical balance or statutory accounting report. */
 async summary(session:D2Session,pid:string,fromRaw:string,toRaw:string){
  d2id(pid);const from=d2date(fromRaw),toExclusive=d2date(toRaw);if(from>=toExclusive)d2fail(422);
  return this.sessions.withReadSession(session.channel,session.token,async(tx,s)=>{
   await requireInvoiceSchema(tx);const w={orgId:s.orgId,projectId:pid};
   if(!await authorize(tx,s,{action:'project.ledger.read',orgId:s.orgId,projectIds:[pid]}))d2fail(404);
   const rows=await tx.query(sql`SELECT j.account_code,j.debit_cents,j.credit_cents,e.event_kind
    FROM journal_line j JOIN journal_event v ON v.posting_id=j.posting_id AND v.org_id=j.org_id AND v.project_id=j.project_id
    JOIN posting_event e ON e.id=j.posting_id AND e.org_id=j.org_id AND e.project_id=j.project_id
    WHERE j.org_id=${s.orgId} AND j.project_id=${pid} AND e.business_day>=${from} AND e.business_day<${toExclusive}`);
   const accounts=new Map<string,Measure>();let originalRevenue=0n;
   for(const r of rows){
    if(typeof r.account_code!=='string')d2fail(503);const debit=d2n(r,'debit_cents'),credit=d2n(r,'credit_cents');
    const a=accounts.get(r.account_code)??{debit:0n,credit:0n};accounts.set(r.account_code,{debit:a.debit+debit,credit:a.credit+credit});
    if(r.account_code==='SALES_REVENUE'&&r.event_kind==='DELIVERY_SIGNATURE_POSTED')originalRevenue+=credit-debit;
   }
   const at=(code:string)=>accounts.get(code)??{debit:0n,credit:0n};
   const revenue=at('SALES_REVENUE').credit-at('SALES_REVENUE').debit,cogs=at('COST_OF_GOODS_SOLD').debit-at('COST_OF_GOODS_SOLD').credit;
   const ar=await tx.query(sql`SELECT id FROM receivable_open_item WHERE org_id=${s.orgId} AND project_id=${pid}`),
    ap=await tx.query(sql`SELECT id FROM open_item WHERE org_id=${s.orgId} AND project_id=${pid}`);
   const refs:ItemRef[]=[...ar.map(r=>({kind:'AR' as const,id:d2id(r.id)})),...ap.map(r=>({kind:'AP' as const,id:d2id(r.id)}))];
   const totals={AR:{recognized:0n,cash:0n,outstanding:0n,matched:0n},AP:{recognized:0n,cash:0n,outstanding:0n,matched:0n}};
   for(const ref of refs){const f=await invoiceItem(tx,w,ref,this.finance),m=await matchedForItem(tx,w,ref),a=totals[ref.kind];
    a.recognized+=f.effective.grossCents;a.cash+=f.cashAllocated;a.outstanding+=f.outstanding;a.matched+=m.grossCents;
    if(m.grossCents>f.effective.grossCents)d2fail(503);
   }
   const invoices={SALES:{recorded:0n,red:0n,matched:0n,unmatched:0n},PURCHASE:{recorded:0n,red:0n,matched:0n,unmatched:0n}};
   const tickets=await tx.query(sql`SELECT l.id FROM invoice_record_line l JOIN invoice_record p ON p.request_id=l.request_id JOIN invoice_record_request r ON r.id=l.request_id WHERE l.org_id=${s.orgId} AND l.project_id=${pid} AND r.paper_kind='BLUE'`);
   for(const r of tickets){const t=await ticket(tx,w,d2id(r.id)),a=invoices[t.direction];a.recorded+=t.original.grossCents;a.red+=t.credited.grossCents;a.matched+=t.matched.grossCents;a.unmatched+=t.remaining.grossCents;}
   const cashRows=await tx.query(sql`SELECT r.kind,r.direction,h.amount_cents FROM cash_record_posting h JOIN cash_record_request r ON r.id=h.request_id AND r.org_id=h.org_id JOIN posting_event e ON e.id=h.posting_id AND e.org_id=h.org_id AND e.project_id=h.project_id WHERE h.org_id=${s.orgId} AND h.project_id=${pid} AND e.business_day>=${from} AND e.business_day<${toExclusive}`);
   const cash={RECEIPT:{original:0n,corrected:0n,unallocated:0n},PAYMENT:{original:0n,corrected:0n,unallocated:0n}};
   for(const row of cashRows){if(row.direction!=='RECEIPT'&&row.direction!=='PAYMENT'||row.kind!=='REGISTER'&&row.kind!=='CORRECT')d2fail(503);const v=cash[row.direction],amount=d2n(row,'amount_cents');if(row.kind==='REGISTER')v.original+=amount;else v.corrected+=amount;}
   const parts=await tx.query(sql`SELECT h.part_id FROM cash_record_posting h JOIN cash_record_request r ON r.id=h.request_id AND r.org_id=h.org_id JOIN posting_event e ON e.id=h.posting_id AND e.org_id=h.org_id AND e.project_id=h.project_id WHERE h.org_id=${s.orgId} AND h.project_id=${pid} AND r.kind='REGISTER'`);
   for(const row of parts){const part=await this.finance.cashPartFacts(tx,w,d2id(row.part_id));if(!part.corrected)cash[part.direction].unallocated+=part.remainingCents;}
   const stringify=(x:Record<string,bigint>)=>Object.fromEntries(Object.entries(x).map(([k,v])=>[k,String(v)]));
   // Actual cash activity comes from posted management journal facts, not bank balances.
   return {projectId:pid,period:{from,toExclusive,originalRevenueCents:String(originalRevenue),netRevenueCents:String(revenue),costCents:String(cogs),grossProfitCents:String(revenue-cogs),registeredReceiptsCents:String(cash.RECEIPT.original),registeredPaymentsCents:String(cash.PAYMENT.original),receiptCorrectionsCents:String(cash.RECEIPT.corrected),paymentCorrectionsCents:String(cash.PAYMENT.corrected),netRegisteredReceiptsCents:String(cash.RECEIPT.original-cash.RECEIPT.corrected),netRegisteredPaymentsCents:String(cash.PAYMENT.original-cash.PAYMENT.corrected),accounts:[...accounts.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([accountCode,v])=>({accountCode,debitCents:String(v.debit),creditCents:String(v.credit)}))},
    current:{unallocatedReceiptsCents:String(cash.RECEIPT.unallocated),unallocatedPaymentsCents:String(cash.PAYMENT.unallocated),receivables:stringify(totals.AR),payables:stringify(totals.AP),salesInvoices:stringify(invoices.SALES),purchaseInvoices:stringify(invoices.PURCHASE)},currentBalancesNotHistoricalAsOf:true,registeredCashNotBankBalance:true,notActualTaxControl:true};
  });
 }
}
