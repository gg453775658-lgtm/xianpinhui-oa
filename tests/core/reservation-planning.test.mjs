import test from 'node:test';
import assert from 'node:assert/strict';
import {planWholeHold,unreserved} from '../../packages/db/dist/core/reservation-planning.js';
const uid=i=>'00000000-0000-4000-8000-'+String(i).padStart(12,'0');
const scope={orgId:uid(1),projectId:uid(2),warehouseId:uid(3),skuId:uid(4),baseUnitId:uid(5),baseUnitVersion:1n,projectKind:'BUSINESS'};
const day='2028-02-28', now={day,ms:BigInt(Date.parse(day+'T23:59:59.000+08:00'))};
function layer(i,onHand,held,expiryExclusive,qualified=true){return {...scope,stockProjectId:scope.projectId,layerId:uid(i),lotId:uid(i+20),onHand,held,captureDay:'2028-02-24',expiryExclusive,historicalBucket:qualified?'QUALIFIED':'QUARANTINE',evaluation:'VERIFIED_ELIGIBLE',evaluatedDay:day};}
const x={scope,now,terms:{minimumRemainingDays:0,maxHoldMinutes:10080,validUntilExclusive:'2028-03-05'},plannedDeliveryDate:'2028-02-29',requested:12n,approved:15n,heldOnLine:0n,complete:true,layers:[layer(12,10n,0n,'2028-03-12'),layer(11,10n,0n,'2028-03-01'),layer(13,5n,0n,'2028-03-01',false)]};
const err=status=>e=>e.statusCode===status;
test('[示例] complete FEFO and explicit customer terms, clip at Shanghai next day',()=>{const r=planWholeHold(x);assert.deepEqual(r.allocations.map(a=>[a.layerId,a.baseQtyE3]),[[uid(11),10n],[uid(12),2n]]);assert.equal(r.expiresMs,BigInt(Date.parse('2028-02-29T16:00:00Z')));});
test('[示例] declared minimum shelf and claimed same-line quantity both constrain',()=>{assert.throws(()=>planWholeHold({...x,terms:{...x.terms,minimumRemainingDays:2}}),err(422));assert.throws(()=>planWholeHold({...x,heldOnLine:4n}),err(422));assert.throws(()=>planWholeHold({...x,terms:{...x.terms,minimumRemainingDays:undefined}}),err(503));});
test('[示例] expired-but-not-closed quantities still held; do not use isolated C',()=>{const a=x.layers.map(l=>({...l,held:l.layerId===uid(11)?10n:0n}));assert.throws(()=>planWholeHold({...x,layers:a}),err(422));assert.throws(()=>planWholeHold({...x,complete:false}),err(409));assert.throws(()=>planWholeHold({...x,layers:Array(201).fill(a[0])}),err(409));});
test('[示例] conservative dates, on-hand invariants, explicit minute bound',()=>{assert.throws(()=>unreserved(2n,3n),err(503));assert.throws(()=>planWholeHold({...x,scope:{...scope,projectKind:'COMMON_POOL'}}),err(404));assert.throws(()=>planWholeHold({...x,plannedDeliveryDate:'2028-02-27'}),err(422));assert.throws(()=>planWholeHold({...x,terms:{...x.terms,validUntilExclusive:'2028-02-29'}}),err(422));assert.equal(planWholeHold({...x,terms:{...x.terms,maxHoldMinutes:1}}).expiresMs,now.ms+60000n);});

test('[示例] valid pre-2000 history does not block present eligible stock; malformed dates still fail',()=>{
 const old=[{...layer(99,10n,0n,'0099-01-01',false),evaluation:'NOT_ELIGIBLE'},layer(91,5n,0n,'1999-12-31')];
 assert.deepEqual(planWholeHold({...x,layers:[...x.layers,...old]}),planWholeHold(x));
 assert.throws(()=>planWholeHold({...x,layers:[...x.layers,{...old[0],expiryExclusive:'0099-02-31'}]}));
});
