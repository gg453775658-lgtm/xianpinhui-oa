/** Exact cumulative allocation of one immutable approved PO line. No prices,
 * tax rates, weights or posting permissions are inferred here. */
const MAX=9223372036854775807n;
export type GoodsCostBasis='GROSS_CENTS'|'NET_CENTS';
export class GoodsAllocationError extends Error {
  constructor(readonly code:'INVALID_ALLOCATION'|'ZERO_VALUE'){super('Goods allocation rejected');}
}
function valid(n:bigint,positive=false){if(typeof n!=='bigint'||n<0n||n>MAX||positive&&n===0n)throw new GoodsAllocationError('INVALID_ALLOCATION');}
export interface GoodsAllocationInput{readonly approvedQty:bigint;readonly gross:bigint;readonly net:bigint;readonly tax:bigint;readonly previousQty:bigint;readonly qty:bigint;readonly basis:GoodsCostBasis;}
/** Round nonnegative exact numerator/denominator to nearest cent, ties up.
 * BigInt intermediates deliberately exceed int64 but never persist. */
export function halfUp(a:bigint,b:bigint){const q=a/b,r=a%b;return q+(r>=b/2n+b%2n?1n:0n);}
export function allocateGoodsReceipt(x:GoodsAllocationInput){
  valid(x.approvedQty,true);valid(x.gross,true);valid(x.net,true);valid(x.tax);valid(x.previousQty);valid(x.qty,true);
  if(x.net>x.gross||x.tax!==x.gross-x.net||x.previousQty>x.approvedQty||x.qty>x.approvedQty-x.previousQty||x.basis!=='GROSS_CENTS'&&x.basis!=='NET_CENTS')throw new GoodsAllocationError('INVALID_ALLOCATION');
  const before=x.previousQty,after=before+x.qty;
  const grossBefore=halfUp(x.gross*before,x.approvedQty),grossAfter=halfUp(x.gross*after,x.approvedQty);
  const netBefore=halfUp(x.net*grossBefore,x.gross),netAfter=halfUp(x.net*grossAfter,x.gross);
  const gross=grossAfter-grossBefore,net=netAfter-netBefore,tax=gross-net,cost=x.basis==='GROSS_CENTS'?gross:net;
  for(const n of [before,after,grossBefore,grossAfter,netBefore,netAfter,gross,net,tax,cost])valid(n);
  if(gross===0n||cost===0n)throw new GoodsAllocationError('ZERO_VALUE');
  return Object.freeze({before,after,grossBefore,grossAfter,netBefore,netAfter,gross,net,tax,cost});
}
