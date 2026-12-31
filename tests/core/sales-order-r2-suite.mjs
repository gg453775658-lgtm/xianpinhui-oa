import assert from 'node:assert/strict';
import {randomUUID as u} from 'node:crypto';
import {sql} from '../../packages/db/dist/index.js';
import {featureFixtureHelpers as H} from './purchase-order-suite.mjs';
import {goodsReceiptFixtureHelpers as D} from './receipt-disposition-suite.mjs';

async function table(db,id){return db.read(sql`SELECT header_version,content_version,operation,request_id FROM sales_order_event WHERE header_id=${id} ORDER BY header_version`);}
async function directDecision(db,p,id,version,operation,ms){
 const submit=operation==='SUBMIT',before=submit?'DRAFT':'SUBMITTED',after=submit?'SUBMITTED':'APPROVED',actor=submit?p.user.SALESPERSON:p.user.OWNER;
 return db.transaction(async tx=>{
  await tx.execute(sql`INSERT INTO sales_order_event(org_id,project_id,header_id,header_version,content_version,actor_id,operation,before_state,after_state,reason,request_id,occurred_ms) VALUES(${p.org},${p.project.p1},${id},${version},1,${actor},${operation},${before},${after},NULL,${u()},${BigInt(ms)})`);
  await tx.execute(sql`INSERT INTO sales_order_command(org_id,project_id,header_id,header_version,actor_id,operation,idem_key,request_hash) VALUES(${p.org},${p.project.p1},${id},${version},${actor},${operation},${u()},${'3'.repeat(64)})`);
 });
}
async function observedList(db,work,fault){
 const original=db.transaction,queries=[];let hit=false;
 try{
  db.transaction=function(fn){return original.call(this,tx=>{const q=tx.query;tx.query=async st=>{
   queries.push(st.sqlite);const v=await q.call(tx,st);
   if(st.sqlite.startsWith('SELECT r.*,h.*,p.source,p.channel')){hit=true;if(fault&&v.length){return v.map((row,i)=>i?row:fault==='missing'?{...row,content_version:null}:fault==='private'?{...row,basis_reference:'13900000000'}:{...row,last_content_version:BigInt(row.content_version)+1n});}}
   return v;
  };return fn(tx);});};
  const response=await work();assert(hit,'actual list fetch observed');return {response,queries};
 }finally{db.transaction=original;}
}
export async function runS1GuardSuite(t,{db,p,C,c,base,original,ci,value,rows,tables,priorMoney}){
 const who='SALESPERSON',order=(body=original)=>C.post(who,base,body).then(H.ok),s1=['sales_order','sales_order_event','sales_order_command','sales_order_revision','sales_order_revision_line'];
 await t.test('[示例] R2 internal basis only: both channels accept opaque sequence and refuse mixed PII without echo or persistence',async()=>{
  // Deliberately invalid synthetic strings, not records from real people.
  const bad=['13900000000','example@example.invalid','110000200001010000','SO-MAN-2026-13900000000','SO-MAN-2026-000000','SO-MAN-2026-１２３４５６','SO-MAN-2026-123456'+String.fromCharCode(0),'SO-MAN-2026-123456\n','SO-MAN-2026-123456;notes','SO-MAN-2026-000001/','EX-ALICE-001'];
  for(const ch of ['WEB','MINI']){const accepted=H.ok(await C.post(who,base,{...original,basisReference:'SO-MAN-2026-999999'},u(),ch));assert.equal(H.ok(await C.get('FINANCE',base+'/'+accepted.id,ch)).basisReference,'SO-MAN-2026-999999');
   const before=await rows(db,s1);
   for(const text of bad){const r=await C.post(who,base,{...original,basisReference:text},u(),ch);assert.equal(r.status,400);assert.deepEqual(Object.keys(r.data).sort(),['code','message','requestId']);assert(!JSON.stringify(r.data).includes(text));}
   assert.deepEqual(await rows(db,s1),before);
  }
  // Check the final persisted SQL independently of validation: substitute only the
  // basis column in an otherwise real isolated HTTP write, including sealed lines.
  const before=await rows(db,s1),orig=db.transaction;let hit=false;
  try{db.transaction=function(fn){return orig.call(this,tx=>{const exec=tx.execute;tx.execute=function(st){
   if(st.sqlite.startsWith('INSERT INTO sales_order_revision(')){const vals=st.values.slice(),i=vals.indexOf(original.basisReference);assert(i>=0);vals[i]=bad[0];hit=true;return exec.call(tx,{...st,values:vals});}return exec.call(tx,st);};return fn(tx);});};
   const r=await C.post(who,base,original);assert.equal(r.status,500);assert(!JSON.stringify(r.data).includes(bad[0]));assert(hit);
  }finally{db.transaction=orig;}assert.deepEqual(await rows(db,s1),before);
 });
 await t.test('[示例] R2 same DRAFT removed line cannot revive itself; no revision, event, command or technical anchor change',async()=>{
  const first=await order(value(p,c,[ci(p),ci(p,{qtyE3:'1250'})])),route=base+'/'+first.id,d=H.ok(await C.get(who,route)),keep={...ci(p),lineId:d.lines[0].lineId},gone={...ci(p,{qtyE3:'1250'}),lineId:d.lines[1].lineId};
  H.ok(await C.post(who,route+'/revisions',{...original,lines:[keep],expectedVersion:'1'}));const before=await rows(db,[...s1,'doc_header','doc_line']);
  for(const ch of ['WEB','MINI'])await H.expect(C.post(who,route+'/revisions',{...original,lines:[keep,gone],expectedVersion:'2'},u(),ch),404);
  const after=H.ok(await C.get(who,route));assert.equal(after.headerVersion,'2');assert.equal(after.contentVersion,'2');assert.deepEqual(after.lines.map(x=>x.lineId),[keep.lineId]);assert.deepEqual(await rows(db,[...s1,'doc_header','doc_line']),before);
 });
 await t.test('[示例] R2 actual isolated 32+ row list uses fixed query count, no gaps, corrupt/missing newest revision yields 503',async()=>{
  for(let n=0;n<32;n++)await order();
  const one=await observedList(db,()=>C.get('FINANCE',base+'?limit=1')),large=await observedList(db,()=>C.get('FINANCE',base+'?limit=32'));
  assert.equal(H.ok(one.response).items.length,1);const d=H.ok(large.response);assert.equal(d.items.length,32);assert.equal(large.queries.length,one.queries.length);
  assert.equal(large.queries.filter(q=>q.includes('FROM sales_order WHERE')||q.includes('FROM sales_order p LEFT JOIN doc_header')).length,2);
  assert.equal(large.queries.filter(q=>q.startsWith('SELECT * FROM sales_order_revision')).length,0);
  const ids=d.items.map(x=>x.id);assert.deepEqual(ids,[...ids].sort());const next=H.ok(await C.get('FINANCE',base+'?limit=200&after='+ids.at(-1)));assert.equal(next.total,d.total);assert.equal(new Set(ids.concat(next.items.map(x=>x.id))).size,Number(d.total));
  for(const fault of ['missing','inconsistent','private']){const {response}=await observedList(db,()=>C.get('FINANCE',base),fault);assert.equal(response.status,503);assert(!JSON.stringify(response.data).includes('13900000000'));}
 });
 await t.test('[示例] R2 real SQL SUBMIT and APPROVE at Shanghai midnight: project, customer link, warehouse links, project SKU, delivery day, latest conversion',async()=>{
  const edge=D.day(1),at=Date.parse(edge+'T00:00:00+08:00');
  async function check(tag,body=original){const one=await order(body),two=await order(body);const b=await table(db,one.id);
   await assert.rejects(directDecision(db,p,one.id,2,'SUBMIT',at),/Invalid sales plan invariant/);assert.deepEqual(await table(db,one.id),b);
   await directDecision(db,p,two.id,2,'SUBMIT',at-1);const b2=await table(db,two.id);
   await assert.rejects(directDecision(db,p,two.id,3,'APPROVE',at),/Invalid sales plan invariant/);assert.deepEqual(await table(db,two.id),b2);
   assert.equal(H.ok(await C.get(who,base+'/'+two.id)).headerVersion,'2');await directDecision(db,p,two.id,3,'APPROVE',at-1);assert.equal(H.ok(await C.get(who,base+'/'+two.id)).status,'APPROVED',tag);
  }
  const changes=[
   d=>sql`UPDATE project_profile SET valid_until_exclusive=${d},version=version+1 WHERE org_id=${p.org} AND project_id=${p.project.p1}`,
   d=>sql`UPDATE project_customer SET valid_until_exclusive=${d},version=version+1 WHERE org_id=${p.org} AND project_id=${p.project.p1} AND customer_id=${c}`,
   d=>sql`UPDATE project_warehouse SET valid_until_exclusive=${d},version=version+1 WHERE org_id=${p.org} AND project_id=${p.project.p1} AND warehouse_id=${p.warehouse.w1}`,
   d=>sql`UPDATE warehouse_profile SET valid_until_exclusive=${d},version=version+1 WHERE org_id=${p.org} AND warehouse_id=${p.warehouse.w1}`,
   d=>sql`UPDATE project_sku SET valid_until_exclusive=${d},version=version+1 WHERE org_id=${p.org} AND project_id=${p.project.p1} AND sku_id=${p.sku.k1}`
  ];
  for(const [i,change] of changes.entries()){await db.transaction(tx=>tx.execute(change(edge)));try{await check('effective scope '+i);}finally{await db.transaction(tx=>tx.execute(change(null)));}}
  await check('delivery date',{...original,plannedDeliveryDate:D.day()});
  await db.transaction(tx=>tx.execute(sql`INSERT INTO sku_unit_version(org_id,sku_id,unit_id,version,effective_from,numerator,denominator) VALUES(${p.org},${p.sku.k1},${p.unit.case1},2,${edge},13,1)`));
  await check('future immutable unit became current');assert.deepEqual(await rows(db,tables),priorMoney);
 });
}
