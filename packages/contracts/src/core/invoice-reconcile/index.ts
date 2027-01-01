/** Paper record and matching DTOs use canonical integer decimal strings.
 * Input commands are validated by the actual API, not blindly cast to these types. */
export type InvoiceDirection='PURCHASE'|'SALES';
export type InvoicePaperKind='BLUE'|'RED';
export type InvoiceMatchKind='MATCH'|'REVERSE';
export type InvoiceItemKind='AR'|'AP';
export type InvoiceAction='REQUESTED'|'APPROVED'|'REJECTED'|'CANCELLED'|'VOIDED'|'POSTED';
export interface InvoiceAmountDto {readonly grossCents:string;readonly netCents:string;readonly taxCents:string}
export interface InvoicePaperLineInput extends InvoiceAmountDto {
 readonly projectId:string;readonly taxRateBps:string;readonly redOfLineId?:string;
}
export interface PaperInvoiceInput extends InvoiceAmountDto {
 readonly direction:InvoiceDirection;readonly paperKind:InvoicePaperKind;readonly partyId:string;
 readonly invoiceType:'PAPER_ORDINARY'|'PAPER_SPECIAL'|'ELECTRONIC_ORDINARY'|'ELECTRONIC_SPECIAL';
 readonly invoiceNumber:string;readonly invoiceCode:string|null;readonly issueDate:string;
 readonly redInvoiceRef?:string;readonly lines:readonly InvoicePaperLineInput[];
}
export interface InvoiceMatchLineInput extends InvoiceAmountDto {
 readonly invoiceLineId:string;readonly itemKind:InvoiceItemKind;readonly itemId:string;
 readonly expectedSourceVersion:string;readonly reversalOfLineId?:string;
}
export interface InvoiceMatchInput {readonly kind:InvoiceMatchKind;readonly lines:readonly InvoiceMatchLineInput[]}
