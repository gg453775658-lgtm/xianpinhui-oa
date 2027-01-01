/** Internal accounting only. No payment, bank, tax or external integration. */
export type CashDirection='RECEIPT'|'PAYMENT';
export type CashOperation='REGISTER'|'CORRECT'|'ALLOCATE'|'REVERSE';
export const CASH_MAX=9223372036854775807n;
export class CashAmountError extends Error {constructor(){super('Cash amount not within actual source balance');}}
export function checkedCashSum(values:readonly bigint[]):bigint{
 let sum=0n;
 if(!values.length)throw new CashAmountError();
 for(const value of values){if(typeof value!=='bigint'||value<=0n||value>CASH_MAX-sum)throw new CashAmountError();sum+=value;}
 return sum;
}
export function cashBalance(original:bigint,adjustments:bigint,netAllocated:bigint){
 if([original,adjustments,netAllocated].some(x=>typeof x!=='bigint'||x<0n||x>CASH_MAX)||adjustments>original||netAllocated>original-adjustments)throw new CashAmountError();
 return {netRecognized:original-adjustments,outstanding:original-adjustments-netAllocated};
}
export function checkCashAllocation(remaining:bigint,amounts:readonly bigint[]){
 const amount=checkedCashSum(amounts);if(remaining<0n||remaining>CASH_MAX||amount>remaining)throw new CashAmountError();return amount;
}
export function cashJournal(direction:CashDirection,operation:CashOperation,cents:bigint){
 checkedCashSum([cents]);
 const pair=direction==='RECEIPT'?(operation==='REGISTER'||operation==='CORRECT'?['CASH_REGISTERED_ASSET','CUSTOMER_ADVANCE']:['CUSTOMER_ADVANCE','ACCOUNTS_RECEIVABLE']):(operation==='REGISTER'||operation==='CORRECT'?['SUPPLIER_PREPAYMENT','CASH_REGISTERED_ASSET']:['ACCOUNTS_PAYABLE','SUPPLIER_PREPAYMENT']);
 const [debit,credit]=operation==='CORRECT'||operation==='REVERSE'?[pair[1]!,pair[0]!]:[pair[0]!,pair[1]!];
 return [{accountCode:debit,debitCents:cents,creditCents:0n},{accountCode:credit,debitCents:0n,creditCents:cents}] as const;
}
