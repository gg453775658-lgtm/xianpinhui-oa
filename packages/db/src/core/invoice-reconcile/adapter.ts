import {openItemFacts,cashPartFacts} from '../cash-allocation/balances.js';
import {lockOpenItems,advanceOpenItems} from '../cash-allocation/guards.js';
import {d2fail} from '../compliance-rule.js';
import {invoiceCorrection} from './correction.js';
import type {InvoiceFinanceSources,ItemLock} from './finance.js';
export const invoiceFinanceSources:InvoiceFinanceSources={
 openItemFacts,cashPartFacts,correction:invoiceCorrection,advanceOpenItems,
 async lockOpenItems(tx,w,refs,now){
  const locks=await lockOpenItems(tx,w,refs,now);return locks.map(l=>{if(l.kind!=='AR'&&l.kind!=='AP')d2fail(503);return {kind:l.kind,id:l.id,generation:l.generation} satisfies ItemLock;});
 }
};
