import {formatInt64} from '@xph/contracts';
import {halfUp} from './goods-receipt-allocation.js';
import {dispatchLayerCost} from './stock-dispatch.js';

const MAX=(1n<<63n)-1n;
export class SignatureAmountError extends Error { constructor(){super('Invalid accepted quantity or amount');} }
const check=(v:bigint)=>{try{formatInt64(v);}catch{throw new SignatureAmountError();}if(v<0n)throw new SignatureAmountError();};
export function signatureSaleAmount(q:bigint,g:bigint,n:bigint,before:bigint,qty:bigint){
 for(const a of [q,g,n,before,qty])check(a);
 if(q===0n||g===0n||n>g||qty===0n||before>q||qty>q-before)throw new SignatureAmountError();
 const after=before+qty,gb=halfUp(g*before,q),ga=halfUp(g*after,q);
 const nb=halfUp(n*gb,g),na=halfUp(n*ga,g),gross=ga-gb,net=na-nb,tax=gross-net;
 for(const a of [gross,net,tax])check(a);
 return {before,after,grossBefore:gb,grossAfter:ga,netBefore:nb,netAfter:na,gross,net,tax};
}
export function signatureTransitAmount(q:bigint,c:bigint,before:bigint,qty:bigint){return dispatchLayerCost(q,c,before,qty);}
export function signatureJournal(g:bigint,n:bigint,t:bigint,c:bigint){
 for(const a of [g,n,t,c])check(a);
 if(n+t!==g||c>MAX-g)throw new SignatureAmountError();
 const rows=([['ACCOUNTS_RECEIVABLE',g,0n],['SALES_REVENUE',0n,n],['SALES_TAX_CLEARING',0n,t],['COST_OF_GOODS_SOLD',c,0n],['INVENTORY_IN_TRANSIT',0n,c]] as const)
  .filter(([,d,k])=>d>0n||k>0n).map(([account,debit,credit],i)=>({position:i+1,account,debit,credit}));
 return {total:g+c,rows};
}
