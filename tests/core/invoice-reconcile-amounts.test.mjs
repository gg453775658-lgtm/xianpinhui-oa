import test from 'node:test';
import assert from 'node:assert/strict';
import {invoiceAmount,addInvoiceAmount,subtractInvoiceAmount,matchInvoiceAmount,InvoiceAmountError} from '../../packages/domain/dist/core/invoice-reconcile/index.js';
const a=(g,n,t)=>invoiceAmount(BigInt(g),BigInt(n),BigInt(t),true);
test('6000 recognized invoice budget split into two 3000 papers, separate from cash',()=>{
 const recognized=a(6000,5400,600),half=a(3000,2700,300);
 const first=matchInvoiceAmount(half,recognized,half);
 assert.deepEqual(first.invoiceRemaining,a(0,0,0));
 const final=matchInvoiceAmount(half,first.recognizedRemaining,half);
 assert.deepEqual(final.recognizedRemaining,a(0,0,0));
});
test('explicit paper net/tax component balances and exact reversal',()=>{
 const total=a(100,89,11),used=a(49,44,5);
 const residue=subtractInvoiceAmount(total,used);
 assert.deepEqual(residue,a(51,45,6));
 assert.deepEqual(addInvoiceAmount(residue,used),total);
 assert.throws(()=>matchInvoiceAmount(residue,total,a(51,44,7)),InvoiceAmountError);
});
test('integer-only bounds; gross equality not enough for a match',()=>{
 assert.throws(()=>invoiceAmount(10n,3n,6n),InvoiceAmountError);
 assert.throws(()=>invoiceAmount(0n,0n,0n),InvoiceAmountError);
 assert.throws(()=>invoiceAmount(1n<<63n,1n<<63n,0n),InvoiceAmountError);
 assert.throws(()=>matchInvoiceAmount(a(100,90,10),a(100,89,11),a(100,89,11)),InvoiceAmountError);
 assert.throws(()=>subtractInvoiceAmount(a(20,18,2),a(21,19,2)),InvoiceAmountError);
 assert.throws(()=>addInvoiceAmount(a(9223372036854775807n,9223372036854775807n,0),a(1,1,0)),InvoiceAmountError);
});
