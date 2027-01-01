import assert from 'node:assert/strict';
import {Buffer} from 'node:buffer';
import {randomUUID as u} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {GoodsReceiptPosting,sql} from '../../packages/db/dist/index.js';
import {featureFixtureHelpers as H} from './purchase-order-suite.mjs';
import {goodsReceiptFixtureHelpers as D} from './receipt-disposition-suite.mjs';
import {reservationStockFixture as stock} from './reservation-suite.mjs';
import {preparedFefoReceipt} from './fefo-suite.mjs';
import {outcomeFixture} from './rejected-return-suite.mjs';
import {measure} from './reservation-probes.mjs';
export async function runReturnPressure(t,fixture){
 const fixtureStarted=performance.now();
 const x=await outcomeFixture(fixture),{db,store,p,pid,w,sku,C,ep,m,wh,svc,tokens,src,sale,hold,send,refuseBody,refuse,confirm,rsource,returnBody,recordReturn,approveReturn,returnPost}=x;
 t.after(async()=>{await ep.app.close();await fixture.close();});
 // Use the real login route before a long-running happy-path credential can expire.
 // The first login may occur anywhere during fixture setup: its earliest possible
 // issuance time is our monotonic start. Never advance the fixture/business clock.
 const loggedAt=new Map();
 async function keepLogin(role,channel='WEB'){
  const key=role+':'+channel,started=performance.now();
  if(started-(loggedAt.get(key)??fixtureStarted)<(channel==='MINI'?10*60_000:7*60*60_000))return;
  tokens[key]=await H.login(ep,p,role,channel);
  loggedAt.set(key,started);
 }
 async function keepSetupLogins(){
  for(const r of ['PURCHASER','OWNER','WAREHOUSE','ADMIN','FINANCE','DUAL','SALESPERSON'])await keepLogin(r);
  for(const r of ['PURCHASER','OWNER','ADMIN','DUAL'])await keepLogin(r,'MINI');
 }
 let wide,pressure;
 await t.test('[示例] 200 actual independently posted source layers, 200 valid refusal and return allocations in single requests',async()=>{
  await keepSetupLogins();
  const cap=await preparedFefoReceipt(C,ep,p,m,{tag:'CB1-wide',qty:200000n,days:15}),posting=new GoodsReceiptPosting(svc,store);
  for(let i=0;i<200;i++){
   await keepLogin('DUAL','MINI');
   const mini={channel:'MINI',token:tokens['DUAL:MINI'],csrfToken:undefined};
   await posting.post(mini,pid,w,{dispositionId:cap.d.id,expectedApprovalVersion:'4',qtyE3:'1000',expectedPostedQtyE3:String(BigInt(i)*1000n)},u(),u());
  }
  const [n]=await db.read(sql`SELECT COUNT(*) AS n FROM cost_layer WHERE sku_id=${sku}`);assert.equal(String(n.n),'200');
  for(const r of ['SALESPERSON','OWNER','WAREHOUSE','DUAL'])await keepLogin(r);
  wide=await send(await hold(await sale(200000),200000),200000);const d=await src(wide);assert.equal(d.allocations.length,200);
  const b=refuseBody(d,d.allocations.map(a=>[a,a.dispatchedBaseQtyE3,'QUALITY_EXCEPTION']).reverse());
  assert(Buffer.byteLength(JSON.stringify(b))>16*1024&&Buffer.byteLength(JSON.stringify(b))<64*1024);
  const r=await refuse(wide,b);await confirm(r);assert.equal((await src(wide)).unresolvedBaseQtyE3,'0');
  const f=await rsource(r),now=await src(wide),body=returnBody(now,f,f.allocations.map(a=>[a,a.refusedBaseQtyE3]).reverse());
  assert.equal(f.allocations.length,200);assert(Buffer.byteLength(JSON.stringify(body))>16*1024&&Buffer.byteLength(JSON.stringify(body))<64*1024);
  const q=await recordReturn(r,body),a=await approveReturn(q),res=await returnPost(a,now);assert.equal(res.returnedLayers.length,200);assert.equal(new Set(res.returnedLayers.map(l=>l.returnedLayerId)).size,200);assert.equal((await src(wide)).returnedBaseQtyE3,'200000');
  const v=H.ok(await C.get('OWNER',wh+'/inventory-positions/'+sku)).item;assert.deepEqual([v.originalQualifiedBucketOnHandBaseQtyE3,v.returnedQuarantineOnHandBaseQtyE3,v.onHandBaseQtyE3,v.onHandCostCents],['0','200000','200000','40000']);
 });
 await t.test('[示例] over 200 actual confirmed refused sources and actual received requests, immutable page and quantity totals',async()=>{
  await keepSetupLogins();
  await D.approvePolicy(C,p,'0',{},p.sku.k2);await x.policy(p.sku.k2);
  await keepSetupLogins();
  await stock(C,ep,p,m,'CB1-page',201000,20,'20000',false,{skuId:p.sku.k2,unitId:p.unit.kg2});
  pressure=await send(await hold(await sale(201000,'50000',p.sku.k2,p.unit.kg2),201000),201000);
  const facts=[];let s=await src(pressure);
  for(let i=0;i<201;i++){
   await keepLogin('WAREHOUSE');await keepLogin('OWNER');
   const r=await refuse(pressure,refuseBody(s,[[s.allocations[0],1000,'CUSTOMER_REFUSES']]));await confirm(r);
   // Only the actual committed source version advances. Avoid unrelated
   // reads but use the actual confirmation receipt and real later source.
   facts.push(r);s={...s,resolutionVersion:String(i+1)};
  }
  s=await src(pressure);assert.equal(s.resolutionVersion,'201');assert.equal(s.rejectedBaseQtyE3,'201000');assert.equal(s.remainingInTransitBaseQtyE3,'201000');
  const requests=[];
  for(const r of facts){await keepLogin('WAREHOUSE');const f=await rsource(r);requests.push(await recordReturn(r,returnBody(s,f,[[f.allocations[0],1000]])));}
  const before=await src(pressure);assert.equal(before.pendingReturns,201);assert.equal(before.returnedBaseQtyE3,'0');assert.equal(before.rejectedPendingReturnBaseQtyE3,'201000');
  await keepLogin('OWNER');await keepLogin('DUAL');
  const first=requests[0];await approveReturn(first);await returnPost(first,s);
  assert.equal((await src(pressure)).returnedBaseQtyE3,'1000');assert.equal((await src(pressure)).rejectedPendingReturnBaseQtyE3,'200000');
  for(const [path,total] of [['/refusals',202],['/rejected-return-sources',202],['/rejected-returns',202],['/return-quarantine-layers',201]]){
   const metrics={};for(const limit of [1,50,200]){
    await keepLogin('WAREHOUSE');
    const result=await measure(db,()=>C.get('WAREHOUSE',wh+path+'?limit='+limit));const page=H.ok(result.response);assert.equal(page.total,String(total));assert.equal(page.items.length,limit);assert.equal(result.metrics.writes,0);metrics[limit]=result.metrics;
    if(limit===200){await keepLogin('WAREHOUSE');const tail=H.ok(await C.get('WAREHOUSE',wh+path+'?limit=200&after='+page.items.at(-1).id));assert.equal(tail.items.length,total-200);assert.equal(new Set([...page.items,...tail.items].map(x=>x.id)).size,total);}
   }
   assert(metrics[200].queries<=metrics[1].queries+8);t.diagnostic('[示例] '+db.dialect+' actual '+path+' pages 1/50/200 '+JSON.stringify(metrics));
  }
  const d=await src(pressure);assert.deepEqual([d.rejectedBaseQtyE3,d.returnedBaseQtyE3,d.unresolvedBaseQtyE3,d.pendingReturns],['201000','1000','0',200]);
 });
}
export async function runReturnExtremes(t,fixture){
 const x=await outcomeFixture(fixture),{db,p,pid,w,sku,C,ep,m,wh,src,sale,hold,send,refuseBody,refuse,confirm,rsource,returnBody,recordReturn,approveReturn,returnPost}=x;
 t.after(async()=>{await ep.app.close();await fixture.close();});
 const max=(1n<<63n)-1n;
 await stock(C,ep,p,m,'CB1-MAX',max,20,'100000');
 const d=await send(await hold(await sale(max,'100000'),max),max);const start=await src(d),r=await refuse(d,refuseBody(start,[[start.allocations[0],max]]));await confirm(r);
 const latest=await src(d),f=await rsource(r),q=await recordReturn(r,returnBody(latest,f,[[f.allocations[0],max]]));await approveReturn(q);await returnPost(q,latest);
 const end=await src(d);assert.deepEqual([end.signedBaseQtyE3,end.rejectedBaseQtyE3,end.returnedBaseQtyE3,end.remainingInTransitBaseQtyE3],['0',String(max),String(max),'0']);
 const [v]=await db.read(sql`SELECT (SELECT cost_cents FROM stock_dispatch WHERE id=${d}) AS out_cost,(SELECT cost_cents FROM rejected_return_posting WHERE dispatch_id=${d}) AS back_cost,(SELECT SUM(original_gross_cents) FROM open_item) AS ap,(SELECT COUNT(*) FROM receivable_open_item) AS ar`);
 assert.deepEqual([BigInt(v.out_cost),BigInt(v.back_cost),BigInt(v.ap),BigInt(v.ar)],[max,max,max,0n]);
 const actual=H.ok(await C.get('OWNER',wh+'/inventory-positions/'+sku)).item;assert.equal(actual.onHandBaseQtyE3,String(max));assert.equal(actual.onHandCostCents,String(max));
 const [journal]=await db.read(sql`SELECT SUM(debit_cents-credit_cents) AS n FROM journal_line WHERE account_code='INVENTORY_IN_TRANSIT'`);assert.equal(BigInt(journal.n),0n);assert(pid&&w&&p.org);
}
