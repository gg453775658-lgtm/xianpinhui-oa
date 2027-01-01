import test from 'node:test';
import assert from 'node:assert/strict';
import {rejectedReturnCost,signatureTransitAmount,transitQuantities,outcomeStatus} from '../../packages/domain/dist/index.js';

test('[示例] original OUT front and back cumulative costs conserve across all legal partitions',()=>{
 for(let q=1n;q<=18n;q++)for(let c=0n;c<=17n;c++)for(let signed=0n;signed<=q;signed++){
  const returned=q-signed;let front=0n,back=0n;
  for(let i=0n;i<signed;i++)front+=signatureTransitAmount(q,c,i,1n).cost;
  for(let i=0n;i<returned;i++)back+=rejectedReturnCost(q,c,i,1n).cost;
  assert.equal(front+back,c);
 }
 const q=(1n<<63n)-1n,c=q,mid=q/2n;
 const a=rejectedReturnCost(q,c,0n,mid),b=rejectedReturnCost(q,c,mid,q-mid);
 assert.equal(a.cost+b.cost,c);assert.equal(b.afterCost,c);assert.equal(b.after,q);
 assert.throws(()=>rejectedReturnCost(q,c,q,1n));
});
test('[示例] refusal pending physical return and posted quarantined return are distinct quantities',()=>{
 assert.deepEqual(transitQuantities(12n,11n,1n,0n),{signedBaseQtyE3:11n,rejectedBaseQtyE3:1n,returnedBaseQtyE3:0n,rejectedPendingReturnBaseQtyE3:1n,unresolvedBaseQtyE3:0n,remainingInTransitBaseQtyE3:1n});
 assert.deepEqual(outcomeStatus(12n,11n,1n,1n),{deliveryOutcomeStatus:'FULLY_RESOLVED',returnStatus:'ALL_REJECTED_RETURNED'});
 assert.throws(()=>transitQuantities(12n,12n,1n,0n));assert.throws(()=>transitQuantities(12n,11n,0n,1n));
});
