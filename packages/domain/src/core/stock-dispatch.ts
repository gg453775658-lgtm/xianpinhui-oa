import {formatInt64} from '@xph/contracts';
import {halfUp} from './goods-receipt-allocation.js';

/** No persistence or IO. Both quantities are the ORIGINAL layer total and ALL
 * previously dispatched units, not a per-reservation proration. */
export function dispatchLayerCost(qty:bigint,cents:bigint,dispatched:bigint,take:bigint){
  for(const n of [qty,cents,dispatched,take])formatInt64(n);
  if(qty<=0n||cents<0n||dispatched<0n||take<=0n||take>qty-dispatched)throw new RangeError('Invalid dispatch cost basis');
  const after=dispatched+take,beforeCost=halfUp(cents*dispatched,qty),afterCost=halfUp(cents*after,qty);
  return {before:dispatched,after,beforeCost,afterCost,cost:afterCost-beforeCost};
}
export interface ReservedPick {
  readonly position:number;readonly layerId:string;readonly lotId:string;
  readonly reserved:bigint;readonly dispatched:bigint;
}
export type DispatchPick=Pick<ReservedPick,'position'|'layerId'|'lotId'>&{readonly qty:bigint};
/** Original confirmation order is authoritative. Never skip an unused prefix
 * or reorder by present eligibility. A caller validates every selected lot. */
export function dispatchPrefix(reserved:readonly ReservedPick[],requested:bigint):DispatchPick[]{
  formatInt64(requested);
  if(requested<=0n||!reserved.length||reserved.length>200)throw new RangeError('Invalid dispatch quantity');
  let left=requested;const picks:DispatchPick[]=[],seen=new Set<string>();
  let unfinished=false;
  for(const [index,r] of reserved.entries()){
    formatInt64(r.reserved);formatInt64(r.dispatched);
    if(r.position!==index+1||seen.has(r.layerId)||r.reserved<=0n||r.dispatched<0n||r.dispatched>r.reserved||(unfinished&&r.dispatched>0n))throw new RangeError('Invalid allocation history');
    seen.add(r.layerId);const remaining=r.reserved-r.dispatched;
    if(remaining>0n)unfinished=true;
    const qty=left<remaining?left:remaining;
    if(qty>0n){picks.push({position:r.position,layerId:r.layerId,lotId:r.lotId,qty});left-=qty;}
  }
  if(left!==0n)throw new RangeError('Insufficient reservation');
  return picks;
}
