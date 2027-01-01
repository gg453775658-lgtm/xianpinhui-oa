import assert from 'node:assert/strict';
import {randomBytes,randomUUID as u} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {AuthSessions,ROLE_CODES,ACTION_CODES,definition,sql,DeliverySignatures,SignatureReads,buildEvidenceManifest,restoreEvidenceFixture} from '../../packages/db/dist/index.js';
import {featureFixtureHelpers as H} from './purchase-order-suite.mjs';
import {goodsReceiptFixtureHelpers as D} from './receipt-disposition-suite.mjs';
import {reservationStockFixture as stock} from './reservation-suite.mjs';
import {roles19,signatureAction} from './reservation-permissions.mjs';
const CONFIRM='ISOLATED_TEST_ONLY';
const stable=x=>JSON.stringify(x,(_k,v)=>typeof v==='bigint'?v.toString():v);
const names=['stock_dispatch','stock_out_move','transit_line','stock_move','cost_layer','goods_receipt','stock_reservation_guard','stock_reservation_allocation','sales_order','sales_order_event','sales_order_revision','sales_order_revision_line','doc_header','doc_line','posting_event','journal_line','journal_event','open_item','delivery_signature_request','delivery_signature_request_line','delivery_signature_event','delivery_signature_command','delivery_signature_posting','delivery_signature_post_line','receivable_open_item','signature_guard','idempotency','outbox'];
async function snap(db,ts=names){const out={};for(const t of ts){const q='SELECT * FROM '+t;out[t]=(await db.read({sqlite:q,postgres:q,values:[]})).map(stable).sort();}return out;}
async function financial(db){
 const [r]=await db.read(sql`SELECT (SELECT COALESCE(SUM(qty_e3),0) FROM stock_move)-(SELECT COALESCE(SUM(qty_e3),0) FROM stock_out_move) AS warehouse_qty,
 (SELECT COALESCE(SUM(qty_e3),0) FROM stock_out_move)-(SELECT COALESCE(SUM(qty_e3),0) FROM delivery_signature_post_line) AS transit_qty,
 (SELECT COALESCE(SUM(debit_cents-credit_cents),0) FROM journal_line WHERE account_code='INVENTORY_ASSET') AS asset,
 (SELECT COALESCE(SUM(debit_cents-credit_cents),0) FROM journal_line WHERE account_code='INVENTORY_IN_TRANSIT') AS transit_cost,
 (SELECT COALESCE(SUM(original_gross_cents),0) FROM open_item WHERE direction='AP') AS ap,
 (SELECT COALESCE(SUM(original_gross_cents),0) FROM receivable_open_item) AS ar,
 (SELECT COALESCE(SUM(credit_cents-debit_cents),0) FROM journal_line WHERE account_code='SALES_REVENUE') AS revenue,
 (SELECT COALESCE(SUM(credit_cents-debit_cents),0) FROM journal_line WHERE account_code='SALES_TAX_CLEARING') AS tax,
 (SELECT COALESCE(SUM(debit_cents-credit_cents),0) FROM journal_line WHERE account_code='COST_OF_GOODS_SOLD') AS cogs`);
 return Object.fromEntries(Object.entries(r).map(([k,v])=>[k,BigInt(v)]));
}
const figures=(warehouse_qty,transit_qty,asset,transit_cost,ap,ar,revenue,tax,cogs)=>({warehouse_qty:BigInt(warehouse_qty),transit_qty:BigInt(transit_qty),asset:BigInt(asset),transit_cost:BigInt(transit_cost),ap:BigInt(ap),ar:BigInt(ar),revenue:BigInt(revenue),tax:BigInt(tax),cogs:BigInt(cogs)});
export async function runSignatures(t,fixture,create){
 const {db,evidenceStore:store}=fixture,p=H.plan(),pid=p.project.p1,w=p.warehouse.w1,sku=p.sku.k1,customer=u(),base='/api/v1/core/projects/'+pid,wh=base+'/warehouses/'+w,signs=wh+'/signatures',sources=wh+'/signature-sources',sales=base+'/sales-orders',res=wh+'/reservations',ars=base+'/receivables';
 const roles=[...ROLE_CODES,'DUAL','FOREIGN_OWNER','BUYER2','ONLY_PROJECT'],tokens={},rate=randomBytes(32),policy=base+'/customers/'+customer+'/skus/'+sku+'/reservation-policy/requests';
 let phase=0,svc,ep,C,m,A,B,Q,so,d1,d2,oldManifest,oldBooks,golden,originalPostKey,originalPostReq,originalAR,secondWarehouseDispatch,secondWarehousePosted,seq=0;const clk=()=>Date.now()+phase*360000;
 const prefix=(no)=>String(no).padStart(6,'0'),proof=()=>('POD-MAN-2026-'+prefix(++seq));
 const pick=(a,q)=>({transitLineId:a.transitLineId,acceptedBaseQtyE3:String(q)});
 const receive=(dispatchId,settlement,picks,ref=proof(),date=D.day(0))=>({expectedSettlementVersion:String(settlement),actualReceiptDate:date,proofKind:'MANUAL_CUSTOMER_ACK',proofReference:ref,acceptedAllocations:picks});
 const record=(d,body,role='WAREHOUSE',key=u(),ch='MINI')=>C.post(role,wh+'/dispatches/'+d+'/signatures',body,key,ch);
 const make=async(d,body,role='WAREHOUSE',key=u(),ch='MINI')=>H.ok(await record(d,body,role,key,ch));
 const decide=(r,op,role,body,key=u(),endpoint=ep,ch='WEB')=>C.post(role,signs+'/'+r.id+'/'+op,body,key,ch,endpoint);
 const approve=async r=>H.ok(await decide(r,'approve','OWNER',{expectedVersion:'1',manualProofReviewed:true}));
 const postBody=(settlement,recognition)=>({expectedVersion:'2',manualProofReviewed:true,expectedSettlementVersion:String(settlement),expectedSaleRecognitionVersion:String(recognition)});
 const post=async(r,s,v,key=u())=>H.ok(await decide(r,'post','FINANCE',postBody(s,v),key));
 const src=async d=>H.ok(await C.get('WAREHOUSE',sources+'/'+d)).item;
 t.after(async()=>{if(ep)await ep.app.close();await fixture.close();});
 async function sale(no,qty,price='50000',taxRate='0',warehouse=w){
  const o=H.ok(await C.post('SALESPERSON',sales,{customerId:customer,basisReference:'SO-MAN-2026-'+prefix(no),plannedWarehouseId:warehouse,plannedDeliveryDate:D.day(5),lines:[{skuId:sku,unitId:p.unit.kg1,expectedUnitVersion:'1',qtyE3:String(qty),salesPriceE4:price,taxRateBps:taxRate}]}));
  H.ok(await C.post('SALESPERSON',sales+'/'+o.id+'/submit',{expectedVersion:'1'}));H.ok(await C.post('OWNER',sales+'/'+o.id+'/approve',{expectedVersion:'2'}));
  const line=H.ok(await C.get('OWNER',sales+'/'+o.id)).lines[0];return {id:o.id,line:line.lineId,qty,price,taxRate,gross:line.grossCents,net:line.netCents,tax:line.taxCents};
 }
 async function hold(o,qty,policyVersion='1'){
  const h=H.ok(await C.post('SALESPERSON',res,{saleId:o.id,saleLineId:o.line,saleApprovalVersion:'3',saleContentVersion:'1',requestedBaseQtyE3:String(qty),expectedPolicyVersion:policyVersion}));H.ok(await C.post('WAREHOUSE',res+'/'+h.id+'/confirm',{expectedVersion:'1'}));return h.id;
 }
 async function send(h,qty){
  const v=H.ok(await C.get('WAREHOUSE',wh+'/dispatch-sources/'+h)).item;let left=BigInt(qty);const picks=[];
  for(const a of v.allocations){const q=left<BigInt(a.heldBaseQtyE3)?left:BigInt(a.heldBaseQtyE3);if(q>0n)picks.push({position:a.position,layerId:a.layerId,lotId:a.lotId,baseQtyE3:String(q)});left-=q;}
  assert.equal(left,0n);return H.ok(await C.post('DUAL',res+'/'+h+'/dispatch',{expectedReservationVersion:v.reservationVersion,expectedDispatchVersion:v.dispatchVersion,requestedBaseQtyE3:String(qty),pickedAllocations:picks})).dispatchId;
 }
 await t.test('[示例] actual 18 source: independent approved sale, A/B/C stock, two persisted dispatches, 18 signature routes closed',async()=>{
  await H.seed(db,p);await db.transaction(async tx=>{
   await tx.execute(sql`INSERT INTO customer(id,org_id,code,name,status,version) VALUES(${customer},${p.org},'EX_S19','[示例] 客户','ACTIVE',1)`);
   await tx.execute(sql`INSERT INTO project_customer(org_id,project_id,customer_id,status,valid_from,valid_until_exclusive,version) VALUES(${p.org},${pid},${customer},'ACTIVE','2000-01-01',NULL,1)`);
   await tx.execute(sql`INSERT INTO warehouse_member(org_id,user_id,role_code,warehouse_id) VALUES(${p.org},${p.user.DUAL},'PURCHASER',${p.warehouse.w2})`);
   for(const [person,role] of [['DUAL','WAREHOUSE'],['BUYER2','SALESPERSON'],['BUYER2','FINANCE'],['BUYER2','WAREHOUSE'],['ONLY_PROJECT','SALESPERSON']]){
    const who=p.user[person];await tx.execute(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${p.org},${who},${role})`);await tx.execute(sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${p.org},${who},${role},${pid})`);await tx.execute(sql`INSERT INTO warehouse_member(org_id,user_id,role_code,warehouse_id) VALUES(${p.org},${who},${role},${w})`);}
   await tx.execute(sql`INSERT INTO warehouse_member(org_id,user_id,role_code,warehouse_id) VALUES(${p.org},${p.user.DUAL},'WAREHOUSE',${p.warehouse.w2})`);
  });
  await H.credentials(db,p,roles);await H.seedPosting(db,p);svc=AuthSessions.fixture(db,CONFIRM,rate,clk);ep=await H.endpoint(svc,store);await D.login(ep,p,tokens,roles);C=D.clients(ep,tokens);await D.approvePolicy(C,p);
  m={refs:[(await D.evidence(C,ep,p,'SUPPLIER_BUSINESS_LICENSE')).ref,(await D.evidence(C,ep,p,'MANUFACTURER_SC_LICENSE')).ref],title:await D.upload(C,ep,p)};
  A=await stock(C,ep,p,m,'签A',10000,10,'20000');B=await stock(C,ep,p,m,'签B',10000,20,'30000');Q=await stock(C,ep,p,m,'签C',5000,15,'10000',true);assert.equal(Q.bucket,'QUARANTINE');
  const rule=H.ok(await C.post('OWNER',policy,{expectedVersion:'0',state:'ACTIVE',minimumRemainingDays:0,maxHoldMinutes:120,validUntilExclusive:D.day(30),basisReference:'RSV-POL-2026-000019'}));H.ok(await C.post('DUAL',policy+'/'+rule.id+'/approve',{expectedVersion:'0'}));
  so=await sale(1,12000);const h=await hold(so,12000);d1=await send(h,4000);d2=await send(h,8000);
  const s=H.ok(await C.get('WAREHOUSE',wh+'/dispatches/'+d1)).item;assert.equal(s.allocations[0].layerId,A.layerId);assert.deepEqual(H.ok(await C.get('WAREHOUSE',wh+'/dispatches/'+d2)).item.allocations.map(x=>x.layerId),[A.layerId,B.layerId]);assert.equal(s.status,'IN_TRANSIT');await H.expect(C.get('OWNER',sources),404);await H.expect(C.get('FINANCE',ars),404);await H.expect(record(d1,receive(d1,0,[pick(s.allocations[0],1000)])),404);
  oldManifest=await buildEvidenceManifest(db,store,CONFIRM);assert.equal(oldManifest.schema.length,18);assert.equal(oldManifest.format,'XPH_EVIDENCE_V4');oldBooks=await snap(db,names.filter(k=>!k.startsWith('delivery_signature_')&&!['receivable_open_item','signature_guard'].includes(k)));
 });
 await t.test('[示例] actual nonempty 18→19: immutable prior ledger/raw evidence and exact role migration, canonical V4',async()=>{
  const users=await db.read(sql`SELECT id,auth_version FROM app_user ORDER BY id`),affected=new Set((await db.read(sql`SELECT DISTINCT user_id FROM user_role WHERE role_code IN ('OWNER','FINANCE','WAREHOUSE','SALESPERSON')`)).map(x=>x.user_id));
  const permissions=await db.read(sql`SELECT role_code,permission_code FROM role_permission ORDER BY role_code,permission_code`);
  await fixture.migrate();await H.expect(C.get('OWNER',sources),401);
  for(const r of ['ADMIN','PURCHASER'])assert.equal((await C.get(r,'/api/v1/auth/mini/me','MINI')).status,200);
  assert.deepEqual((await db.read(sql`SELECT id,auth_version FROM app_user ORDER BY id`)).map(x=>[x.id,BigInt(x.auth_version)]),users.map(x=>[x.id,BigInt(x.auth_version)+(affected.has(x.id)?1n:0n)]));
  assert.deepEqual(await snap(db,Object.keys(oldBooks)),oldBooks);
  const all=await db.read(sql`SELECT role_code,permission_code FROM role_permission ORDER BY role_code,permission_code`);assert.deepEqual(all.filter(x=>!signatureAction(x.permission_code)),permissions);
  assert.deepEqual(ACTION_CODES.filter(signatureAction).sort(),Object.keys(roles19).sort());
  for(const [code,roles0] of Object.entries(roles19)){assert.deepEqual(all.filter(r=>r.permission_code===code).map(r=>r.role_code).sort(),[...roles0].sort());assert.deepEqual([...definition(code).roles].sort(),[...roles0].sort());assert.equal(definition(code).scope,'PROJECT_WAREHOUSE');}
  phase++;await D.login(ep,p,tokens,roles);const m19=await buildEvidenceManifest(db,store,CONFIRM);assert.equal(m19.schema.length,19);assert.equal(m19.format,'XPH_EVIDENCE_V4');assert.deepEqual(m19.schema.slice(0,18),oldManifest.schema);for(const k of ['objects','bindings','titleProofBindings','dispatchProofBindings'])assert.deepEqual(m19[k],oldManifest[k]);
  const older=await create({throughStockDispatch:true});try{await assert.rejects(restoreEvidenceFixture(db,store,older.db,older.evidenceStore,m19,CONFIRM));}finally{await older.close();}
  golden=figures(13000,12000,2900,2600,5500,0,0,0,0);assert.deepEqual(await financial(db),golden);
 });
 await t.test('[示例] actual six-role Web/Mini scope, proof and date checks; approval is NOT recognition, no financial data to warehouse',async()=>{
  const d=await src(d1),a=d.allocations[0],b=receive(d1,0,[pick(a,3000)]);assert.equal(d.remainingInTransitBaseQtyE3,'4000');
  for(const role of ['ADMIN','PURCHASER','FOREIGN_OWNER']){await H.expect(C.get(role,sources),404);await H.expect(record(d1,b,role),404);}for(const role of ['OWNER','FINANCE'])await H.expect(record(d1,b,role),404);
  await H.expect(C.get('OWNER',sources.replace(w,p.warehouse.w2)+'/'+d1),404);await H.expect(C.get('OWNER',sources.replace(pid,p.project.p2)+'/'+d1),404);await H.expect(C.get('ONLY_PROJECT',sources+'/'+d1),404);assert.equal(H.ok(await C.get('ONLY_PROJECT',sources)).total,'0');await H.expect(record(d1,b,'ONLY_PROJECT'),404);await H.expect(record(d1,{...b,actualReceiptDate:D.day(1)}),422);const previousDay=new Date(Date.parse(d.dispatchBusinessDay+'T00:00:00Z')-86400000).toISOString().slice(0,10);await H.expect(record(d1,{...b,actualReceiptDate:previousDay}),422);
  await H.expect(record(d1,{...b,proofReference:'POD-MAN-2026-000000'}),400);await H.expect(record(d1,{...b,acceptedAllocations:[pick(a,5000)]}),422);
  const key=u(),q=await make(d1,b,'WAREHOUSE',key);assert.equal(q.status,'PENDING');const repeat=await make(d1,b,'WAREHOUSE',key);assert.equal(repeat.id,q.id);assert(repeat.replayed);
  await H.expect(record(d1,{...b,acceptedAllocations:[pick(a,2000)]},'WAREHOUSE',key),409);
  await H.expect(decide(q,'post','FINANCE',postBody(0,0)),409);await H.expect(decide(q,'approve','WAREHOUSE',{expectedVersion:'1',manualProofReviewed:true}),404);
  const rejectedBody={...b,proofReference:proof()},reject=await make(d1,rejectedBody);assert.equal(H.ok(await decide(reject,'reject','OWNER',{expectedVersion:'1',reason:'PROOF_NOT_CONFIRMED'})).status,'REJECTED');const again=await make(d1,rejectedBody);assert.notEqual(again.id,reject.id);H.ok(await decide(again,'cancel','WAREHOUSE',{expectedVersion:'1',reason:'OTHER_REVIEW'}));
  const ownerMix=await make(d1,{...b,proofReference:proof()},'DUAL');await H.expect(decide(ownerMix,'approve','DUAL',{expectedVersion:'1',manualProofReviewed:true}),404);H.ok(await decide(ownerMix,'cancel','DUAL',{expectedVersion:'1',reason:'OTHER_REVIEW'}));
  const approval=await approve(q);assert.equal(approval.status,'APPROVED');assert.deepEqual(await financial(db),golden);
  for(const role of ['WAREHOUSE','SALESPERSON','PURCHASER'])await H.expect(C.get(role,signs+'/'+q.id+'/financial-preview'),404);
  assert.equal(H.ok(await C.get('OWNER',signs+'/'+q.id+'/financial-preview')).item.canPost,false);const finance=H.ok(await C.get('FINANCE',signs+'/'+q.id+'/financial-preview')).item;assert.deepEqual([finance.grossCents,finance.netCents,finance.taxCents,finance.costCents],['1500','1500','0','600']);assert(finance.canPost);
  assert(!JSON.stringify(H.ok(await C.get('WAREHOUSE',signs+'/'+q.id))).match(/grossCents|netCents|costCents|taxCents/i));await H.expect(C.get('WAREHOUSE',ars),404);
  const postKey=u(),r=await post(q,0,0,postKey);originalPostKey=postKey;originalPostReq=q;originalAR=r.receivableId;assert.equal(r.status,'POSTED');assert(r.receivableCreated);assert.equal((await post(q,0,0,postKey)).receivableId,r.receivableId);await H.expect(decide(q,'void','OWNER',{expectedVersion:'2',reason:'OTHER_REVIEW'}),409);
  const ar=H.ok(await C.get('SALESPERSON',ars+'/'+r.receivableId)).item;assert.equal(ar.originalGrossCents,'1500');assert.equal(ar.outstandingCents,'1500');assert.equal(ar.settlementCapability,false);assert.equal(ar.dueDate,null);assert.equal(ar.dueDateState,'UNCONFIRMED');
  assert.equal((await src(d1)).signedBaseQtyE3,'3000');assert.deepEqual(await financial(db),figures(13000,9000,2900,2000,5500,1500,1500,0,600));
  const legacy=H.ok(await C.get('WAREHOUSE',wh+'/dispatches/'+d1)).item;assert.equal(legacy.status,'PARTIALLY_SIGNED');assert.equal(legacy.notSigned,false);
  await H.expect(record(d1,receive(d1,1,[pick(a,1000)],b.proofReference)),409);
 });
 await t.test('[示例] multi-layer partial acceptance and cross-dispatch sale version, original inventory/AP unchanged',async()=>{
  const s=await src(d2);assert.equal(s.saleRecognitionVersion,'1');const a=s.allocations[0],b=s.allocations[1];
  const q=await make(d2,receive(d2,0,[pick(b,1000),pick(a,4000)]));await approve(q);await H.expect(decide(q,'post','FINANCE',postBody(0,0)),409);await post(q,0,1);
  assert.deepEqual(await financial(db),figures(13000,4000,2900,900,5500,4000,4000,0,1700));
  const s1=await src(d1),r=await make(d1,receive(d1,1,[pick(s1.allocations[0],1000)]));await approve(r);await post(r,1,2);
  const last=await make(d2,receive(d2,1,[pick(a,2000),pick(b,1000)]));await approve(last);await post(last,1,3);
  assert.deepEqual(await financial(db),figures(13000,0,2900,0,5500,6000,6000,0,2600));
  for(const id of [d1,d2]){const v=H.ok(await C.get('OWNER',wh+'/dispatches/'+id)).item;assert.equal(v.status,'FULLY_SIGNED');assert.equal(v.remainingInTransitBaseQtyE3,'0');assert.equal(v.notSigned,false);}
  assert.equal((await src(d2)).saleRecognitionVersion,'4');assert.equal((await C.get('FINANCE',ars)).data.total,'4');
 });
 await t.test('[示例] exact 5/3/2 cents and 1-cent transit fractions; zero-price/zero-cost actual signed events',async()=>{
  async function tiny(tag,price,tax,cost,expected){
   const lay=await stock(C,ep,p,m,tag,3000,7,String(cost)); // exact purchase price E4, not a fabricated posting
   const o=await sale(10+seq,3000,String(price),String(tax)),h=await hold(o,3000),dispatch=await send(h,3000),d=await src(dispatch),pick0=d.allocations[0];
   assert.equal(pick0.lotId,(await db.read(sql`SELECT lot_id FROM cost_layer WHERE id=${lay.layerId}`))[0].lot_id);
   const results=[];for(let i=0;i<3;i++){const q=await make(dispatch,receive(dispatch,i,[pick(pick0,1000)]));await approve(q);const posted=await post(q,i,i),finance=H.ok(await C.get('FINANCE',signs+'/'+q.id+'/financial-preview')).item;results.push([finance.grossCents,finance.netCents,finance.taxCents,finance.costCents,posted.receivableCreated]);}
   assert.deepEqual(results,expected);const v=H.ok(await C.get('WAREHOUSE',wh+'/dispatches/'+dispatch)).item;assert.equal(v.status,'FULLY_SIGNED');assert.equal(v.notSigned,false);
  }
  await tiny('尾差价税',167,6667,33,[['2','1','1','0',true],['1','1','0','1',true],['2','1','1','0',true]]);
  await tiny('尾差同零',33,0,33,[['0','0','0','0',false],['1','1','0','1',true],['0','0','0','0',false]]);
  await tiny('价格零成本正',33,0,100,[['0','0','0','1',false],['1','1','0','1',true],['0','0','0','1',false]]);
 });
 await t.test('[示例] simultaneous independently approved requests, actual same source CAS, release stale only as VOID',async()=>{
  const o=await sale(50,3000),h=await hold(o,3000),d=await send(h,3000),s=await src(d),a=s.allocations[0];
  const q1=await make(d,receive(d,0,[pick(a,1000)])),q2=await make(d,receive(d,0,[pick(a,1000)]));await approve(q1);await approve(q2);
  const peer=await H.endpoint(AuthSessions.fixture(fixture.fork(),CONFIRM,rate,clk),store);
  try{const key1=u(),key2=u(),r=await Promise.all([decide(q1,'post','FINANCE',postBody(0,0),key1,ep,'MINI'),decide(q2,'post','FINANCE',postBody(0,0),key2,peer,'MINI')]);assert.deepEqual(r.map(x=>x.status).sort(),[200,409]);
   const winner=r[0].status===200?q1:q2,loser=winner===q1?q2:q1;assert.equal((await src(d)).signedBaseQtyE3,'1000');await H.expect(decide(loser,'post','FINANCE',postBody(1,1)),409);H.ok(await decide(loser,'void','OWNER',{expectedVersion:'2',reason:'STALE_SOURCE'}));
   const before=await snap(db);const repeat=await decide(winner,'post','FINANCE',postBody(0,0),winner===q1?key1:key2);assert(H.ok(repeat).replayed);assert.deepEqual(await snap(db),before);
   const other=await make(d,receive(d,1,[pick(a,1000)]),'BUYER2');await approve(other);await H.expect(decide(other,'post','BUYER2',postBody(1,1)),404);await post(other,1,1);
   const final=await make(d,receive(d,2,[pick(a,1000)]));await approve(final);const sameKey=u(),cmd=postBody(2,2),money=await financial(db),value=H.ok(await C.get('FINANCE',signs+'/'+final.id+'/financial-preview')).item;
   const concurrent=await Promise.all([decide(final,'post','FINANCE',cmd,sameKey,ep,'MINI'),decide(final,'post','FINANCE',cmd,sameKey,peer,'MINI')]);
   assert.deepEqual(concurrent.map(x=>x.status),[200,200]);assert.deepEqual(concurrent.map(x=>x.data.replayed).sort(),[false,true]);
   const stableReceipt=r=>Object.fromEntries(Object.entries(r).filter(([k])=>k!=='requestId'&&k!=='replayed'));
   const original=stableReceipt(concurrent.find(x=>!x.data.replayed).data);assert.deepEqual(stableReceipt(concurrent.find(x=>x.data.replayed).data),original);
   // Deliberately discard the successful client responses. A subsequent real
   // request retrieves the same durable receipt after the original commit.
   concurrent.length=0;
   const exact=H.ok(await decide(final,'post','FINANCE',cmd,sameKey,peer,'MINI'));assert(exact.replayed);assert.deepEqual(stableReceipt(exact),original);
   const [counts]=await db.read(sql`SELECT (SELECT COUNT(*) FROM delivery_signature_posting WHERE request_id=${final.id}) AS postings,(SELECT COUNT(*) FROM receivable_open_item WHERE signature_id=${final.id}) AS items`);assert.equal(BigInt(counts.postings),1n);assert.equal(BigInt(counts.items),1n);
   const end=await financial(db);assert.equal(end.ar-money.ar,BigInt(value.grossCents));assert.equal(end.cogs-money.cogs,BigInt(value.costCents));assert.equal(money.transit_qty-end.transit_qty,1000n);assert.equal(end.asset,money.asset);assert.equal(end.ap,money.ap);
   await H.expect(decide(final,'post','FINANCE',postBody(2,3),sameKey),409);assert.deepEqual(await financial(db),end);
  }finally{await peer.app.close();}
 });
 await t.test('[示例] independent dispatches of one approved sale contend across real links; stale sale version refreshes without a second owner approval',async()=>{
  const o=await sale(55,2000),r1=await hold(o,1000),d=await send(r1,1000),r2=await hold(o,1000),other=await send(r2,1000);
  const a=await make(d,receive(d,0,[pick((await src(d)).allocations[0],1000)])),b=await make(other,receive(other,0,[pick((await src(other)).allocations[0],1000)]));await approve(a);await approve(b);
  const key1=u(),key2=u(),peer=await H.endpoint(AuthSessions.fixture(fixture.fork(),CONFIRM,rate,clk),store);
  try{const responses=await Promise.all([decide(a,'post','FINANCE',postBody(0,0),key1,ep,'MINI'),decide(b,'post','FINANCE',postBody(0,0),key2,peer,'MINI')]);assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);
   const losing=responses[0].status===409?a:b,originalKey=losing===a?key1:key2;assert.equal(H.ok(await C.get('OWNER',signs+'/'+losing.id)).item.status,'APPROVED');
   const preview=H.ok(await C.get('FINANCE',signs+'/'+losing.id+'/financial-preview')).item;assert.equal(preview.expectedSettlementVersion,'0');assert.equal(preview.expectedSaleRecognitionVersion,'1');
   H.ok(await decide(losing,'post','FINANCE',postBody(0,1),originalKey));assert.equal((await src(d)).saleRecognitionVersion,'2');assert.equal((await src(other)).remainingInTransitBaseQtyE3,'0');
  }finally{await peer.app.close();}
 });
 await t.test('[示例] actual persisted signature transaction fails at any recorded step, no partial AR/stock/GL; read-only preview and pages',async()=>{
  const o=await sale(60,1000),h=await hold(o,1000),d=await send(h,1000),a=(await src(d)).allocations[0],q=await make(d,receive(d,0,[pick(a,1000)]));await approve(q);const before=await snap(db);
  for(const point of ['doc_header','doc_line','delivery_signature_posting','delivery_signature_post_line','receivable_open_item','journal_line','journal_event','delivery_signature_event','delivery_signature_command','idempotency','outbox','posting_event']){
   const original=db.transaction;let tripped=false;
   try{db.transaction=function(work){return original.call(this,tx=>{const ex=tx.execute;tx.execute=async function(st){const ret=await ex.call(this,st);if(!tripped&&st.sqlite.startsWith('INSERT INTO '+point+'(')){tripped=true;throw Error('Simulated fixture interruption');}return ret;};return work(tx);});};await H.expect(decide(q,'post','FINANCE',postBody(0,0)),500);assert(tripped,point);}finally{db.transaction=original;}
   assert.deepEqual(await snap(db),before,point);
  }
  await post(q,0,0);const unchanged=await snap(db);
  for(const path of [sources,signs,ars])for(const limit of [1,50,200]){const x=H.ok(await C.get('OWNER',path+'?limit='+limit));assert(x.items.length<=limit);assert.equal(new Set(x.items.map(y=>y.id)).size,x.items.length);}
  assert.deepEqual(await snap(db),unchanged);
 });
 await t.test('[示例] same authorized Finance in two actual warehouses: shared project posting key conflict without foreign receipt disclosure, distinct keys complete',async()=>{
  const warehouse=p.warehouse.w2,root=base+'/warehouses/'+warehouse,res2=root+'/reservations',sign2=root+'/signatures';
  await stock(C,ep,p,m,'第二仓独立实物',3000,20,'30000',false,{warehouseId:warehouse});
  const o=await sale(80,2000,'50000','0',warehouse),h=H.ok(await C.post('SALESPERSON',res2,{saleId:o.id,saleLineId:o.line,saleApprovalVersion:'3',saleContentVersion:'1',requestedBaseQtyE3:'2000',expectedPolicyVersion:'1'}));H.ok(await C.post('WAREHOUSE',res2+'/'+h.id+'/confirm',{expectedVersion:'1'}));
  const a=H.ok(await C.get('WAREHOUSE',root+'/dispatch-sources/'+h.id)).item.allocations[0],sent=H.ok(await C.post('DUAL',res2+'/'+h.id+'/dispatch',{expectedReservationVersion:'2',expectedDispatchVersion:'0',requestedBaseQtyE3:'2000',pickedAllocations:[{position:a.position,layerId:a.layerId,lotId:a.lotId,baseQtyE3:'2000'}]}));secondWarehouseDispatch=sent.dispatchId;
  const s=H.ok(await C.get('WAREHOUSE',root+'/signature-sources/'+sent.dispatchId)).item,q=H.ok(await C.post('WAREHOUSE',root+'/dispatches/'+sent.dispatchId+'/signatures',receive(sent.dispatchId,0,[pick(s.allocations[0],1000)])));
  H.ok(await C.post('OWNER',sign2+'/'+q.id+'/approve',{expectedVersion:'1',manualProofReviewed:true}));
  const before=await snap(db),balances=await financial(db),path=sign2+'/'+q.id+'/post';
  const conflict=await H.expect(C.post('FINANCE',path,postBody(0,0),originalPostKey),409);assert(!JSON.stringify(conflict.data).includes(originalAR));assert.deepEqual(await snap(db),before);assert.deepEqual(await financial(db),balances);
  const complete=H.ok(await C.post('FINANCE',path,postBody(0,0)));assert(complete.receivableCreated);secondWarehousePosted=q.id;assert.equal((await post(originalPostReq,0,0,originalPostKey)).receivableId,originalAR);
 });
 await t.test('[示例] current participant status controls preview and actual posting; historical sealed receipt unchanged',async()=>{
  const warehouse=p.warehouse.w2,root=base+'/warehouses/'+warehouse,sign2=root+'/signatures',d=secondWarehouseDispatch;
  const source=H.ok(await C.get('WAREHOUSE',root+'/signature-sources/'+d)).item,pick0=source.allocations[0];
  const q=H.ok(await C.post('WAREHOUSE',root+'/dispatches/'+d+'/signatures',receive(d,1,[pick(pick0,500)])));
  const url=sign2+'/'+q.id;H.ok(await C.post('OWNER',url+'/approve',{expectedVersion:'1',manualProofReviewed:true}));
  const before=await snap(db),oldPreview=H.ok(await C.get('FINANCE',sign2+'/'+secondWarehousePosted+'/financial-preview')).item,pv=H.ok(await C.get('FINANCE',url+'/financial-preview')).item;assert.equal(pv.status,'READY_FOR_FINANCE');assert(pv.canPost);
  async function reviewRequired(){
   const result=H.ok(await C.get('FINANCE',url+'/financial-preview')).item;assert.equal(result.status,'PARTICIPANT_REVIEW_REQUIRED');assert.equal(result.canPost,false);assert.equal(result.notPostingPermission,true);assert.equal(result.grossCents,pv.grossCents);
   await H.expect(C.post('FINANCE',url+'/post',postBody(1,1)),422);
   assert.deepEqual(H.ok(await C.get('FINANCE',sign2+'/'+secondWarehousePosted+'/financial-preview')).item,oldPreview);assert.deepEqual(await snap(db),before);
  }
  await db.transaction(tx=>tx.execute(sql`UPDATE app_user SET enabled=0 WHERE org_id=${p.org} AND id=${p.user.WAREHOUSE}`));await reviewRequired();
  await db.transaction(tx=>tx.execute(sql`UPDATE app_user SET enabled=1 WHERE org_id=${p.org} AND id=${p.user.WAREHOUSE}`));
  await db.transaction(tx=>tx.execute(sql`DELETE FROM warehouse_member WHERE org_id=${p.org} AND warehouse_id=${warehouse} AND user_id=${p.user.WAREHOUSE} AND role_code='WAREHOUSE'`));await reviewRequired();
  await db.transaction(tx=>tx.execute(sql`INSERT INTO warehouse_member(org_id,warehouse_id,user_id,role_code) VALUES(${p.org},${warehouse},${p.user.WAREHOUSE},'WAREHOUSE')`));
  await db.transaction(tx=>tx.execute(sql`UPDATE app_user SET enabled=0 WHERE org_id=${p.org} AND id=${p.user.OWNER}`));await reviewRequired();
  await db.transaction(tx=>tx.execute(sql`UPDATE app_user SET enabled=1 WHERE org_id=${p.org} AND id=${p.user.OWNER}`));phase++;await D.login(ep,p,tokens,['WAREHOUSE','OWNER']);
  assert.equal(H.ok(await C.get('FINANCE',url+'/financial-preview')).item.status,'READY_FOR_FINANCE');H.ok(await C.post('OWNER',url+'/void',{expectedVersion:'2',reason:'OTHER_REVIEW'}));
 });
 await t.test('[示例] source page and detail reject future real request, approval, cancellation and final VOID until trusted clock catches up',async()=>{
  const warehouse=p.warehouse.w2,root=base+'/warehouses/'+warehouse,d=secondWarehouseDispatch,source=H.ok(await C.get('WAREHOUSE',root+'/signature-sources/'+d)).item,a=source.allocations[0];
  const future=Date.now()+60000,auth=r=>({channel:'MINI',token:tokens[r+':MINI']}),maker=auth('WAREHOUSE'),owner=auth('OWNER');
  const work=at=>new DeliverySignatures(svc,store,()=>at),reads=at=>new SignatureReads(svc,()=>at),body=()=>receive(d,1,[pick(a,500)],proof(),source.dispatchBusinessDay);
  const q=await work(future).mutate(maker,pid,warehouse,'REQUESTED',d,body(),u(),u());
  async function check(at,request,pendingCount,expectedStatus){
   for(const call of [()=>reads(at-1).read(maker,pid,warehouse,'SOURCE',d),()=>reads(at-1).read(maker,pid,warehouse,'SOURCE'),()=>reads(at-1).read(maker,pid,warehouse,'SIGNATURE',request.id)])await assert.rejects(call(),e=>e.statusCode===409);
   const exact=await reads(at).read(maker,pid,warehouse,'SOURCE',d),page=await reads(at).read(maker,pid,warehouse,'SOURCE'),detail=await reads(at).read(maker,pid,warehouse,'SIGNATURE',request.id);
   assert.equal(exact.item.pendingRequests,pendingCount);assert.equal(page.items.find(x=>x.id===d).pendingRequests,pendingCount);assert.equal(detail.item.status,expectedStatus);
  }
  await check(future,q,1,'PENDING');
  await work(future+1000).mutate(owner,pid,warehouse,'APPROVED',q.id,{expectedVersion:'1',manualProofReviewed:true},u(),u());await check(future+1000,q,1,'APPROVED');
  const q2=await work(future+2000).mutate(maker,pid,warehouse,'REQUESTED',d,body(),u(),u());await check(future+2000,q2,2,'PENDING');
  await work(future+3000).mutate(maker,pid,warehouse,'CANCELLED',q2.id,{expectedVersion:'1',reason:'OTHER_REVIEW'},u(),u());await check(future+3000,q2,1,'CANCELLED');
  await work(future+4000).mutate(owner,pid,warehouse,'VOIDED',q.id,{expectedVersion:'2',reason:'OTHER_REVIEW'},u(),u());await check(future+4000,q,0,'VOIDED');
 });
 await t.test('[示例] true 19→19 isolated restore verifies actual AR, frozen sources, all journal rows, original bytes, fresh login; wrong versions refused',async()=>{
  await ep.app.close();ep=null;const manifest=await buildEvidenceManifest(db,store,CONFIRM),balance=await financial(db),source=await snap(db),target=await fixture.cloneDatabaseForDispatchRestore(CONFIRM);
  let peer;
  try{assert.equal(manifest.schema.length,19);assert.equal(manifest.format,'XPH_EVIDENCE_V4');assert.deepEqual(await snap(target.db),source);assert.deepEqual(await financial(target.db),balance);
   const r=await restoreEvidenceFixture(db,store,target.db,target.evidenceStore,manifest,CONFIRM);assert.deepEqual(r,{missingIds:[],corruptIds:[],orphanKeys:[]});assert.deepEqual(await buildEvidenceManifest(target.db,target.evidenceStore,CONFIRM),manifest);
   for(const f of manifest.objects)assert.deepEqual(await readFile(join(target.evidenceStore.fixtureRootForTests(),f.objectKey)),await readFile(join(store.fixtureRootForTests(),f.objectKey)));
   const old=await create({throughStockDispatch:true});try{const m18=await buildEvidenceManifest(old.db,old.evidenceStore,CONFIRM);await assert.rejects(restoreEvidenceFixture(old.db,old.evidenceStore,target.db,target.evidenceStore,m18,CONFIRM));await assert.rejects(restoreEvidenceFixture(db,store,old.db,old.evidenceStore,manifest,CONFIRM));}finally{await old.close();}
   phase++;peer=await H.endpoint(AuthSessions.fixture(target.db,CONFIRM,randomBytes(32),clk),target.evidenceStore);const fresh={};await D.login(peer,p,fresh,['FINANCE']);const T=D.clients(peer,fresh);assert.equal(H.ok(await T.get('FINANCE',wh+'/dispatches/'+d1)).item.status,'FULLY_SIGNED');assert(H.ok(await T.get('FINANCE',ars)).items.length>0);
  }finally{if(peer)await peer.app.close();await target.close();}
 });
 await t.test('[示例] actual date is separate from trusted later accounting day; old paper dates permitted and backwards clocks do not present the future',async()=>{
  phase++;svc=AuthSessions.fixture(db,CONFIRM,rate,clk);ep=await H.endpoint(svc,store);await D.login(ep,p,tokens,roles);C=D.clients(ep,tokens);
  const term=H.ok(await C.post('OWNER',policy,{expectedVersion:'1',state:'ACTIVE',minimumRemainingDays:3,maxHoldMinutes:120,validUntilExclusive:D.day(30),basisReference:'RSV-POL-2026-000020'}));H.ok(await C.post('DUAL',policy+'/'+term.id+'/approve',{expectedVersion:'1'}));
  const o=await sale(90,1000),h=await hold(o,1000,'2'),d=await send(h,1000),source=await src(d),a=source.allocations[0],actual=source.dispatchBusinessDay;
  const disabled=H.ok(await C.post('OWNER',policy,{expectedVersion:'2',state:'DISABLED',minimumRemainingDays:null,maxHoldMinutes:null,validUntilExclusive:null,basisReference:null}));H.ok(await C.post('DUAL',policy+'/'+disabled.id+'/approve',{expectedVersion:'2'}));
  const next=Date.parse(actual+'T00:00:00+08:00')+25*3600000;
  // The original salesperson may leave; that cannot erase approved historical
  // dispatch and price facts, or authorize that user to act after departure.
  await db.transaction(tx=>tx.execute(sql`UPDATE app_user SET enabled=0 WHERE org_id=${p.org} AND id=${p.user.SALESPERSON}`));
  await H.expect(C.get('SALESPERSON',sources+'/'+d),401);
  const late=new DeliverySignatures(svc,store,()=>next),auth=role=>({channel:'MINI',token:tokens[role+':MINI']});
  const [lot]=await db.read(sql`SELECT expiry_exclusive FROM production_lot WHERE id=${a.lotId}`),tooLate=new Date(Date.parse(lot.expiry_exclusive+'T00:00:00Z')-2*86400000).toISOString().slice(0,10);
  const lateClock=Date.parse(lot.expiry_exclusive+'T01:00:00+08:00'),atBoundary=new DeliverySignatures(svc,store,()=>lateClock),unchanged=await snap(db);
  await assert.rejects(atBoundary.mutate(auth('WAREHOUSE'),pid,w,'REQUESTED',d,receive(d,0,[pick(a,1000)],proof(),tooLate),u(),u()),e=>e.statusCode===422);assert.deepEqual(await snap(db),unchanged);
  const q=await late.mutate(auth('WAREHOUSE'),pid,w,'REQUESTED',d,receive(d,0,[pick(a,1000)],proof(),actual),u(),u());
  await late.mutate(auth('OWNER'),pid,w,'APPROVED',q.id,{expectedVersion:'1',manualProofReviewed:true},u(),u());
  const posted=await late.mutate(auth('FINANCE'),pid,w,'POSTED',q.id,postBody(0,0),u(),u());
  assert.equal(posted.actualReceiptDate,actual);assert.notEqual(posted.businessDay,actual);
  const reads=new SignatureReads(svc,()=>next);const financialPreview=(await reads.read(auth('FINANCE'),pid,w,'PREVIEW',q.id)).item;assert.equal(financialPreview.status,'POSTED');
  await assert.rejects(new SignatureReads(svc,()=>next-1).read(auth('FINANCE'),pid,w,'SIGNATURE',q.id),e=>e.statusCode===409);
 });
}
