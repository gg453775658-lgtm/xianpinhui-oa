import test from 'node:test';
import assert from 'node:assert/strict';
import {signatureSaleAmount as sale,signatureJournal as journal,signatureTransitAmount as layer} from '../../packages/domain/dist/index.js';
test('exact frozen sales and tax cumulative differences, true zero and int64 bounds',()=>{
 const values=(q,g,n)=>[0n,1n,2n].map(i=>{const x=sale(q,g,n,i,1n);return [x.gross,x.net,x.tax];});
 assert.deepEqual(values(3n,5n,3n),[[2n,1n,1n],[1n,1n,0n],[2n,1n,1n]]);
 assert.deepEqual(values(3n,1n,1n),[[0n,0n,0n],[1n,1n,0n],[0n,0n,0n]]);
 assert.deepEqual([0n,1n,2n].map(i=>layer(3n,1n,i,1n).cost),[0n,1n,0n]);
 const m=(1n<<63n)-1n,a=sale(m,m,m-1n,m-1n,1n);assert.equal(a.grossAfter,m);assert.equal(a.netAfter,m-1n);
 assert.throws(()=>journal(m,m,0n,1n));assert.throws(()=>sale(3n,5n,3n,3n,1n));assert.deepEqual(journal(0n,0n,0n,0n).rows,[]);
 assert.deepEqual(journal(0n,0n,0n,1n).rows.map(x=>x.account),['COST_OF_GOODS_SOLD','INVENTORY_IN_TRANSIT']);
 assert.deepEqual(journal(1n,1n,0n,0n).rows.map(x=>x.account),['ACCOUNTS_RECEIVABLE','SALES_REVENUE']);
});
