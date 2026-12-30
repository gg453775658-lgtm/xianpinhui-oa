import assert from 'node:assert/strict';
import test from 'node:test';
import {planFefoCandidate,FefoCandidateError} from '../../packages/domain/dist/core/fefo-candidate.js';
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const MAX=9223372036854775807n,scope={orgId:uuid(1),projectId:uuid(2),warehouseId:uuid(3),skuId:uuid(4),baseUnitId:uuid(5),baseUnitVersion:1n,projectKind:'BUSINESS'};
const today='2026-12-30';
const layer=(n,extra={})=>({orgId:scope.orgId,projectId:scope.projectId,stockProjectId:scope.projectId,warehouseId:scope.warehouseId,skuId:scope.skuId,baseUnitId:scope.baseUnitId,baseUnitVersion:1n,layerId:uuid(n),lotId:uuid(n+1000),candidateBaseQtyE3:1000n,captureDay:'2026-12-20',expiryExclusive:'2027-01-10',historicalBucket:'QUALIFIED',evaluation:'VERIFIED_ELIGIBLE',evaluatedDay:today,...extra});
const input=(layers,requested=3000n,extra={})=>({scope,trustedDay:today,requestedBaseQtyE3:requested,completeAuthorizedScan:true,layers,...extra});
const reject=(fn,code)=>assert.throws(fn,e=>e instanceof FefoCandidateError&&e.code===code);
test('[示例] pure FEFO expiry then physical arrival and canonical UUID ties, independent of input order',()=>{
  const a=layer(11,{expiryExclusive:'2027-01-01',captureDay:'2026-12-29'}),b=layer(12,{expiryExclusive:'2027-01-01',captureDay:'2026-12-18'}),c=layer(13,{expiryExclusive:'2027-01-01',captureDay:'2026-12-18'}),d=layer(14);
  const layers=Object.freeze([d,c,a,b]),r=planFefoCandidate(input(layers,3500n));
  assert.deepEqual(r.allocations.map(x=>[x.layerId,x.baseQtyE3]),[[b.layerId,1000n],[c.layerId,1000n],[a.layerId,1000n],[d.layerId,500n]]);
  assert.deepEqual(planFefoCandidate(input([b,a,c,d],3500n)),r);
  assert.deepEqual(layers,[d,c,a,b]);assert.equal(r.notReservation,true);assert.equal(r.notDispatch,true);assert.equal(r.notPosted,true);assert.equal(r.notSaleEligibilityDecision,true);
});
test('[示例] historical quarantine/currently unverified, stale evaluation, expired on boundary and absent expiry excluded',()=>{
  const layers=[
    layer(11,{historicalBucket:'QUARANTINE'}),layer(12,{evaluation:'UNVERIFIED'}),layer(13,{evaluation:'NOT_ELIGIBLE'}),
    layer(14,{evaluatedDay:'2026-12-29'}),layer(15,{expiryExclusive:today}),layer(16,{expiryExclusive:'2026-12-29'}),
    layer(17,{expiryExclusive:null}),layer(18,{captureDay:'2026-12-31'}),layer(19,{evaluatedDay:null}),layer(20,{candidateBaseQtyE3:0n}),layer(21,{expiryExclusive:'2026-12-31'})];
  const r=planFefoCandidate(input(layers));assert.deepEqual(r.allocations.map(x=>x.layerId),[uuid(21)]);assert.equal(r.status,'INSUFFICIENT');assert.equal(r.plannedBaseQtyE3,1000n);assert.equal(r.unplannedBaseQtyE3,2000n);
});
test('[示例] incomplete scan or bounded prefix never claims global FEFO or allocates',()=>{
  const r=planFefoCandidate(input([layer(11)],1000n,{completeAuthorizedScan:false}));assert.equal(r.status,'INCOMPLETE');assert.deepEqual(r.allocations,[]);assert.equal(r.unplannedBaseQtyE3,null);
  const capped=planFefoCandidate(input(Array.from({length:201},(_,i)=>layer(i+10000)),1000n));assert.equal(capped.status,'INCOMPLETE');assert.equal(capped.plannedBaseQtyE3,null);
});
test('[示例] strict actual same org/project/warehouse/stock project/SKU/base unit and version; no scope mixing',()=>{
  for(const change of [{orgId:scope.orgId+'\n'},{orgId:uuid(99)},{projectId:uuid(99)},{stockProjectId:uuid(99)},{warehouseId:uuid(99)},{skuId:uuid(99)},{baseUnitId:uuid(99)},{baseUnitVersion:2n}])reject(()=>planFefoCandidate(input([layer(11),layer(12,change)])),'INVALID_SCOPE');
  reject(()=>planFefoCandidate(input([layer(11)],1000n,{scope:{...scope,projectKind:'OVERHEAD'}})),'INVALID_SCOPE');
  const pool=planFefoCandidate(input([layer(11)],1000n,{scope:{...scope,projectKind:'COMMON_POOL'}}));assert.equal(pool.status,'CANDIDATE_ONLY');assert.equal(pool.notSaleEligibilityDecision,true);
});
test('[示例] exact positive signed-int64 requested qty and bounded cumulative allocations, no aggregate overflow',()=>{
  const r=planFefoCandidate(input([layer(11,{candidateBaseQtyE3:MAX-1n}),layer(12,{candidateBaseQtyE3:MAX})],MAX));
  assert.deepEqual(r.allocations.map(x=>x.baseQtyE3),[MAX-1n,1n]);assert.equal(r.plannedBaseQtyE3,MAX);assert.equal(r.unplannedBaseQtyE3,0n);
  for(const value of [0n,-1n,MAX+1n,1000,'1000'])reject(()=>planFefoCandidate(input([layer(11)],value)),'INVALID_QUANTITY');
  for(const value of [-1n,MAX+1n,2.5,1000,'1000'])reject(()=>planFefoCandidate(input([layer(11,{candidateBaseQtyE3:value})])),'INVALID_QUANTITY');
});
test('[示例] duplicate layer and invalid/noncanonical civil dates fail closed; leap day allowed',()=>{
  reject(()=>planFefoCandidate(input([layer(11),layer(11,{candidateBaseQtyE3:2000n})])),'DUPLICATE_LAYER');
  for(const v of ['2027-02-29','2026-13-01','0000-12-01','2027-1-10','2027-04-31','2027-01-00','2027-01-01\n'])reject(()=>planFefoCandidate(input([layer(11,{expiryExclusive:v})])),'INVALID_DATE');
  const r=planFefoCandidate(input([layer(11,{expiryExclusive:'2028-02-29'})]));assert.equal(r.plannedBaseQtyE3,1000n);
  assert.deepEqual(Object.keys(r.allocations[0]).sort(),['layerId','lotId','baseQtyE3','expiryExclusive','captureDay'].sort());
});
