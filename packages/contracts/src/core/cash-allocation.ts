/** Real internal paper evidence registration, not a bank or payment API. */
export interface CashRecordInput {direction:'RECEIPT'|'PAYMENT';partyId:string;proofReference:string;actualDate:string;totalCents:string;parts:readonly {projectId:string;amountCents:string}[]}
export interface CashAllocationInput {direction:'RECEIPT'|'PAYMENT';partyId:string;proofReference:string;actualDate:string;lines:readonly {cashPartId:string;itemKind:'AR'|'AP';itemId:string;amountCents:string}[]}
export interface CashReversalInput {proofReference:string;actualDate:string;lines:readonly {originalLineId:string;amountCents:string}[]}
export interface CashHistoryReceipt {id:string;eventId:string;operation:'REQUESTED'|'APPROVED'|'REJECTED'|'CANCELLED'|'VOIDED'|'POSTED';version:string;status:string;businessDay:string;postedAt:string|null;replayed:boolean;bankTransferExecuted:false}
