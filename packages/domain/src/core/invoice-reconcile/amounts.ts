/** Exact paper-invoice arithmetic. All values are non-negative magnitudes;
 * red records and reversals determine sign from their immutable event kind. */
export interface InvoiceAmount {
 readonly grossCents:bigint;
 readonly netCents:bigint;
 readonly taxCents:bigint;
}
export const ZERO_INVOICE_AMOUNT:InvoiceAmount=Object.freeze({grossCents:0n,netCents:0n,taxCents:0n});
const MAX=(1n<<63n)-1n;
export class InvoiceAmountError extends Error {
 constructor(){super('Invoice amount inconsistent or exceeds remaining paper/source amount');}
}
export function invoiceAmount(grossCents:bigint,netCents:bigint,taxCents:bigint,zeroAllowed=false):InvoiceAmount {
 if([grossCents,netCents,taxCents].some(v=>typeof v!=='bigint'||v<0n||v>MAX)||netCents+taxCents!==grossCents||(!zeroAllowed&&grossCents===0n))
  throw new InvoiceAmountError();
 return {grossCents,netCents,taxCents};
}
export function addInvoiceAmount(a:InvoiceAmount,b:InvoiceAmount):InvoiceAmount {
 return invoiceAmount(a.grossCents+b.grossCents,a.netCents+b.netCents,a.taxCents+b.taxCents,true);
}
export function subtractInvoiceAmount(a:InvoiceAmount,b:InvoiceAmount):InvoiceAmount {
 return invoiceAmount(a.grossCents-b.grossCents,a.netCents-b.netCents,a.taxCents-b.taxCents,true);
}
export function sumInvoiceAmount(lines:readonly InvoiceAmount[]):InvoiceAmount {
 return lines.reduce(addInvoiceAmount,ZERO_INVOICE_AMOUNT);
}
/** Both source and invoice line retain their own explicit net and tax budgets.
 * No rate-based guessed split and no cash input: cash and invoice are independent. */
export function matchInvoiceAmount(invoiceRemaining:InvoiceAmount,recognizedRemaining:InvoiceAmount,requested:InvoiceAmount) {
 invoiceAmount(requested.grossCents,requested.netCents,requested.taxCents);
 return {invoiceRemaining:subtractInvoiceAmount(invoiceRemaining,requested),recognizedRemaining:subtractInvoiceAmount(recognizedRemaining,requested)};
}
export function sameInvoiceAmount(a:InvoiceAmount,b:InvoiceAmount) {
 return a.grossCents===b.grossCents&&a.netCents===b.netCents&&a.taxCents===b.taxCents;
}
