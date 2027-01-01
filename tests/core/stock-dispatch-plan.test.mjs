import test from 'node:test';
import assert from 'node:assert/strict';
import {dispatchLayerCost as cost,dispatchPrefix as prefix} from '../../packages/domain/dist/index.js';
test('S3 exact cumulative allocation includes honest zero-value partial dispatches',()=>{
  assert.deepEqual([0n,1n,2n].map(q=>cost(3n,1n,q,1n).cost),[0n,1n,0n]);
  const m=(1n<<63n)-1n;
  for(const [q,c] of [[m,m],[m,m-1n],[m,m/2n],[4n,1n],[2n,1n],[3n,0n]]){
    const round=x=>(2n*c*x+q)/(2n*q);
    for(const x of [0n,q/2n,q-1n])assert.equal(cost(q,c,x,1n).cost,round(x+1n)-round(x));
    assert.equal(cost(q,c,0n,q).cost,c);
  }
  for(const args of [[3n,1n,3n,1n],[0n,1n,0n,1n],[m+1n,1n,0n,1n]])assert.throws(()=>cost(...args));
});
test('S3 pick order is the remaining prefix of the original confirmation',()=>{
 const a={position:1,layerId:'A',lotId:'LA',reserved:10n,dispatched:4n},b={position:2,layerId:'B',lotId:'LB',reserved:2n,dispatched:0n};
 assert.deepEqual(prefix([a,b],8n).map(x=>[x.layerId,x.qty]),[['A',6n],['B',2n]]);
 assert.throws(()=>prefix([a,b],9n));assert.throws(()=>prefix([a,{...b,dispatched:1n}],1n));
 assert.deepEqual(prefix([{...a,dispatched:10n},b],1n).map(x=>x.position),[2]);
});
