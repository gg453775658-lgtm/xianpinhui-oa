import test from 'node:test';
import assert from 'node:assert/strict';
import {Buffer} from 'node:buffer';
import {exampleHeaders,previewExampleImport} from '../../packages/domain/dist/delivery/import-preview/preview.js';
import {readExampleCsv} from '../../packages/domain/dist/delivery/import-preview/csv.js';
const labels=Object.values(exampleHeaders).join(',');
const scope={companyId:'example-company',projectId:'example-project',warehouseId:'example-warehouse',sourceNamespace:'example-sheet'};
const mapping={customer:'C',sku:'S',unit:'箱',customerId:'c-1',skuId:'s-1',unitId:'u-1'};
const ctx={scope,mappings:[mapping],known:[]};
const input=(...rows)=>Buffer.from('\ufeff'+labels+'\r\n'+rows.join('\r\n')+'\r\n');
const a='A,1,C,S,箱,1.125,23.19', b='A,2,C,S,箱,0.250,0.10';
const run=(bytes,config=ctx)=>previewExampleImport(bytes,config);
test('D-B2 [示例] preview only; source cents not a price or posting',()=>{
 const p=run(input(a,b)),[o]=p.orders;
 assert.equal(p.phase,'PREVIEW_ONLY');assert.equal(o.status,'NEW_CANDIDATE');
 assert.equal(o.lines[0].qtyE3,'1125');assert.equal(o.sourceTotalCents,'2329');
 assert.equal(o.lines[0].sourceRow,2);assert.equal('salesOrderId' in o,false);
});
test('row order and numeric spelling do not create a new version, different order/scope is distinct',()=>{
 const [first]=run(input(a,b)).orders;const known=[{identity:first.identity,digest:first.digest}];
 assert.equal(run(input(b.replace('0.250','0.25'),a),{...ctx,known}).orders[0].status,'SEEN_VERSION');
 assert.equal(run(input(a.replace('1.125','1.12'),b),{...ctx,known}).orders[0].status,'CHANGED_SOURCE');
 assert.equal(run(input(a.replace(/^A/,'B')),{...ctx,known}).orders[0].status,'NEW_CANDIDATE');
 assert.equal(run(input(a,b),{...ctx,known,scope:{...scope,projectId:'another'}}).orders[0].status,'NEW_CANDIDATE');
});
test('unknown row ownership, duplicate external rows, conflicting customer/alias and invalid decimals block',()=>{
 for(const rows of [[a,a],[a,b.replace(',C,',',D,')],[a,b.replace(/^A,/,',')],[a.replace(',1.125,',',0,')],[a.replace('23.19','23.199')]]){
   assert.equal(run(input(...rows)).orders[0].status,'BLOCKED');
 }
 assert.equal(run(input(a),{...ctx,mappings:[mapping,{...mapping,skuId:'s-2'}]}).orders[0].lines[0].issues[0],'AMBIGUOUS_MAPPING');
 assert.equal(run(input(a.replace('23.19',''))).orders[0].sourceTotalCents,null);
 assert.equal(run(input(a.replace('23.19','0'))).orders[0].sourceTotalCents,'0');
});
test('physical rows, UTF-8 and CSV boundary errors are explicit',()=>{
 assert.deepEqual(readExampleCsv(Buffer.from('x,y\r\n"a,\r\nb","q""r"\r\n3,4')),[{row:1,cells:['x','y']},{row:2,cells:['a,\nb','q"r']},{row:4,cells:['3','4']}]);
 for(const bad of [Buffer.from([0xff]),Buffer.from('h\n"x'),Buffer.from('h\n"x"y'),Buffer.alloc(256*1024+1)]) assert.throws(()=>readExampleCsv(bad));
 assert.throws(()=>run(Buffer.from('客户编码,客户编码\nx,x')),/AMBIGUOUS_HEADER/);
 assert.throws(()=>run(input(a+',other')),/WRONG_COLUMN_COUNT/);
});
