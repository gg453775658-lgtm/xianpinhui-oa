import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planSignedReturn} from '../../../packages/domain/dist/index.js';
const receipt={id:'sample-signed',[Symbol.toStringTag]:'[示例]',qty:3n,gross:5n,net:3n,tax:2n,cost:7n,
 fragments:[{id:'a',lotId:'A',qty:2n,cost:5n},{id:'b',lotId:'B',qty:1n,cost:2n}]};
const used={state:'KNOWN',cash:0n,invoice:0n},history=(pairs=[],financialCorrectionId=null)=>({physical:new Map(pairs),financialCorrectionId});
const physical=(...p)=>({kind:'PHYSICAL_RETURN',picks:p.map(([id,qty])=>({id,lotId:id.toUpperCase(),qty}))});
const correction={kind:'VALUE_CORRECTION'}, run=(r,h=history(),s=receipt,u=used)=>planSignedReturn(s,h,r,u);
test('[示例] physical split of one signed receipt exactly unwinds original gross/net/tax and per-lot costs',()=>{
 const seq=[run(physical(['a',1n])),run(physical(['b',1n]),history([['a',1n]])),run(physical(['a',1n]),history([['a',1n],['b',1n]]))];
 assert.deepEqual(seq.map(r=>[r.gross,r.net,r.tax,r.cost,r.remainingReceivable]),[[2n,1n,1n,3n,3n],[1n,1n,0n,2n,2n],[2n,1n,1n,2n,0n]]);
 for(const r of seq)assert.equal(r.journal.rows.reduce((s,x)=>s+x.debit-x.credit,0n),0n);
});
test('[示例] correction only reverses remaining value; later goods arrive once, at original cost only',()=>{
 const q=run(correction,history([['a',1n]]));
 assert.deepEqual([q.gross,q.net,q.tax,q.cost,q.qty,q.quarantine,q.remainingReceivable],[3n,2n,1n,0n,0n,false,0n]);
 const p=run(physical(['b',1n],['a',1n]),history([['a',1n]],'prior-credit'));
 assert.deepEqual([p.gross,p.net,p.tax,p.cost,p.qty,p.quarantine,p.priorCorrectionId],[0n,0n,0n,4n,2n,true,'prior-credit']);
 assert.throws(()=>run(correction,history([],'already-corrected')),/INVALID_RETURN/);
});
test('[示例] missing clearance/active receipt or invoice is not silently reversed',()=>{
 for(const use of [{state:'UNKNOWN'},{...used,cash:1n},{...used,invoice:1n}])assert.throws(()=>run(correction,history(),receipt,use),/CREDIT_UNAVAILABLE/);
});
test('[示例] original lot mismatches, invalid cumulative quantities, duplicate or oversized selections rejected',()=>{
 for(const v of [physical(['a',1n],['a',1n]),physical(['c',1n]),physical(['a',3n]),{kind:'PHYSICAL_RETURN',picks:[{id:'a',lotId:'B',qty:1n}]}])assert.throws(()=>run(v),/INVALID_RETURN/);
 assert.throws(()=>run(correction,history([['a',3n]])),/INVALID_HISTORY/);
});
test('[示例] zero-valued physical receipt still records quantity without fictitious journal; correction cannot be empty',()=>{
 const z={...receipt,gross:0n,net:0n,tax:0n,cost:0n,fragments:receipt.fragments.map(f=>({...f,cost:0n}))};
 const r=run(physical(['a',1n]),history(),z);
 assert.equal(r.qty,1n);assert.equal(r.quarantine,true);assert.deepEqual(r.journal,{total:0n,rows:[]});
 assert.throws(()=>run(correction,history(),z),/INVALID_RETURN/);
});
test('[示例] integer/golden property checks include int64-sized intermediates, terminal net and tax always exact',()=>{
 const MAX=(1n<<63n)-1n;
 for(const g of [0n,1n,2n,5n,54n,MAX])for(const n of new Set([0n,g/2n,g])){
  const s={id:'sample',qty:7n,gross:g,net:n,tax:g-n,cost:0n,fragments:[{id:'a',lotId:'A',qty:7n,cost:0n}]};let gs=0n,ns=0n,ts=0n;
  for(let b=0n;b<7n;b++){const x=run(physical(['a',1n]),history([['a',b]]),s);assert.ok(x.gross>=0n&&x.net>=0n&&x.tax>=0n);gs+=x.gross;ns+=x.net;ts+=x.tax;}
  assert.deepEqual([gs,ns,ts],[g,n,g-n]);
 }
});
