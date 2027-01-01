import {dispatchLayerCost} from './stock-dispatch.js';
import {formatInt64} from '@xph/contracts';

/** Signed slices use the original front prefix; rejected returns use the
 * original OUT's tail. Both reference the same immutable Q/C. */
export function rejectedReturnCost(q:bigint,c:bigint,before:bigint,take:bigint){
 for(const x of [q,c,before,take])formatInt64(x);
 if(before<0n||take<=0n||take>q-before)throw new RangeError('Invalid returned quantity');
 const after=before+take,prefix=dispatchLayerCost(q,c,q-after,take);
 return {before,after,beforeCost:c-prefix.afterCost,afterCost:c-prefix.beforeCost,cost:prefix.cost};
}
export function transitQuantities(q:bigint,s:bigint,j:bigint,r:bigint){
 if(q<=0n||s<0n||j<0n||r<0n||r>j||s>q-j)throw new RangeError('Invalid transit outcome');
 return {signedBaseQtyE3:s,rejectedBaseQtyE3:j,returnedBaseQtyE3:r,
  rejectedPendingReturnBaseQtyE3:j-r,unresolvedBaseQtyE3:q-s-j,remainingInTransitBaseQtyE3:q-s-r};
}
export function outcomeStatus(q:bigint,s:bigint,j:bigint,r:bigint){
 transitQuantities(q,s,j,r);
 return {deliveryOutcomeStatus:s+j===0n?'UNRESOLVED':s+j===q?'FULLY_RESOLVED':'PARTIALLY_RESOLVED',
  returnStatus:j===0n?'NONE':r===0n?'REJECTED_PENDING_RETURN':r===j?'ALL_REJECTED_RETURNED':'PARTIALLY_RETURNED'};
}
