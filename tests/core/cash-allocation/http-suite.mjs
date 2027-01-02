import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {outcomeFixture} from '../rejected-return-suite.mjs';
import {reservationStockFixture as stock} from '../reservation-suite.mjs';
import {featureFixtureHelpers as H} from '../purchase-order-suite.mjs';
import {roles22} from '../reservation-permissions.mjs';
import {netCashAllocated,netCashAllocatedForItems} from '../../../packages/db/dist/core/cash-allocation/balances.js';
import {AuthSessions,ACTION_CODES,definition,sql,buildEvidenceManifest,restoreEvidenceFixture} from '../../../packages/db/dist/index.js';
const confirm='ISOLATED_TEST_ONLY',records='/api/v1/core/cash-records';
export async function cashHttp(t,fixture){
 const x=await outcomeFixture(fixture),{C,p,m,pid,customer,db,ep,wh,base}=x,alloc=base+'/cash-allocations',partPath=base+'/cash-parts';t.after(async()=>{await ep.app.close();await fixture.close();});
 const rolePairs=await db.read(sql`SELECT permission_code,role_code FROM role_permission WHERE permission_code LIKE 'cash.%'`);
 assert.deepEqual(ACTION_CODES.filter(a=>Object.hasOwn(roles22,a)).sort(),Object.keys(roles22).sort());
 for(const [action,roles] of Object.entries(roles22)){assert.deepEqual([...definition(action).roles].sort(),[...roles].sort());assert.deepEqual(rolePairs.filter(r=>r.permission_code===action).map(r=>r.role_code).sort(),[...roles].sort());}
 await db.transaction(async tx=>{
  await tx.execute(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${p.org},${p.user.BUYER2},'FINANCE')`);
  for(const project of [p.project.p1,p.project.p2]) await tx.execute(sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${p.org},${p.user.BUYER2},'FINANCE',${project})`);
  await tx.execute(sql`INSERT INTO warehouse_member(org_id,user_id,role_code,warehouse_id) VALUES(${p.org},${p.user.BUYER2},'FINANCE',${x.w})`);
  await tx.execute(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${p.org},${p.user.ONLY_PROJECT},'FINANCE')`);
  await tx.execute(sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${p.org},${p.user.ONLY_PROJECT},'FINANCE',${p.project.p1})`);
  await tx.execute(sql`INSERT INTO project_customer(org_id,project_id,customer_id,status,valid_from,valid_until_exclusive,version) VALUES(${p.org},${p.project.p2},${customer},'ACTIVE','2000-01-01',NULL,1)`);
 });
 await x.relogin();
 let seq=0;const proof=()=>('CASH-MAN-2027-'+String(++seq).padStart(6,'0'));
 const approval={expectedVersion:'1',manualReviewed:true},postBody={expectedVersion:'2',manualReviewed:true};
 async function approve(path,r){H.ok(await C.post('OWNER',path+'/'+r.id+'/approve',approval));}
 async function post(path,r,k=randomUUID()){return H.ok(await C.post('FINANCE',path+'/'+r.id+'/post',postBody,k));}
 async function createRecord(direction,party,parts,day){const body={direction,partyId:party,proofReference:proof(),actualDate:day,totalCents:String(parts.reduce((n,p)=>n+BigInt(p.amountCents),0n)),parts},key=randomUUID(),q=H.ok(await C.post('BUYER2',records,body,key));assert.equal(H.ok(await C.post('BUYER2',records,body,key)).id,q.id);const changed={...body,totalCents:String(BigInt(body.totalCents)+1n),parts:body.parts.map((x,i)=>i?x:{...x,amountCents:String(BigInt(x.amountCents)+1n)})};assert.equal((await C.post('BUYER2',records,changed,key)).status,409);await approve(records,q);await post(records,q);return H.ok(await C.get('FINANCE',records+'/'+q.id)).item;}
 async function createAllocation(direction,party,lines,day){const body={direction,partyId:party,proofReference:proof(),actualDate:day,lines},key=randomUUID(),q=H.ok(await C.post('BUYER2',alloc,body,key));await approve(alloc,q);const k=randomUUID(),a=await post(alloc,q,k);assert.equal((await post(alloc,q,k)).eventId,a.eventId);return H.ok(await C.get('FINANCE',alloc+'/'+q.id)).item;}
 const arRead=id=>C.get('FINANCE',base+'/receivables/'+id).then(H.ok).then(x=>x.item);
 const apRead=id=>C.get('FINANCE',base+'/payables/'+id).then(H.ok).then(x=>x.item??x);
 const partRead=id=>C.get('FINANCE',partPath+'/'+id).then(H.ok).then(x=>x.item);
 let ar,ap,day,first,second,firstAllocation,pay,payAllocation;
 await t.test('[示例] actual finance registration counterparties available before AR/AP, ordinary purpose and project scope',async()=>{
  const before=await db.read(sql`SELECT (SELECT COUNT(*) FROM receivable_open_item) AS ar,(SELECT COUNT(*) FROM open_item WHERE direction='AP') AS ap`);
  assert.deepEqual([String(before[0].ar),String(before[0].ap)],['0','0']);
  for(const purpose of ['CASH_REGISTRATION','INVOICE_REGISTRATION']){
   const path=base+'/finance-counterparties?purpose='+purpose;
   const customers=H.ok(await C.get('BUYER2',path+'&partyKind=CUSTOMER','MINI'));
   assert.equal(customers.nextAfter,null);assert.deepEqual(customers.items.map(r=>r.id),[customer]);
   const suppliers=H.ok(await C.get('FINANCE',path+'&partyKind=SUPPLIER&limit=1'));
   assert.equal(suppliers.items.length,1);assert.equal(suppliers.nextAfter,suppliers.items[0].id);
   const rest=H.ok(await C.get('FINANCE',path+'&partyKind=SUPPLIER&limit=25&after='+suppliers.nextAfter));
   assert.equal(rest.nextAfter,null);
   const actual=[...suppliers.items,...rest.items];assert.deepEqual(actual.map(r=>r.id).sort(),[p.supplier.s1,p.supplier.s2].sort());
   for(const r of [...customers.items,...actual]){assert.deepEqual(Object.keys(r).sort(),['code','id','name','status']);assert.equal(r.status,'ACTIVE');}
   await H.expect(C.get('OWNER',path+'&partyKind=CUSTOMER'),404);
   await H.expect(C.get('ONLY_PROJECT','/api/v1/core/projects/'+p.project.p2+'/finance-counterparties?purpose='+purpose+'&partyKind=SUPPLIER'),404);
  }
  assert.deepEqual(await db.read(sql`SELECT (SELECT COUNT(*) FROM receivable_open_item) AS ar,(SELECT COUNT(*) FROM open_item WHERE direction='AP') AS ap`),before);
 });
 await t.test('[示例] genuine signed AR6000 and actual GR AP5500 from existing business service',async()=>{
  await stock(C,ep,p,m,'CB3-AP',11000,10,'50000');await stock(C,ep,p,m,'CB3-TAIL',1000,20,'20000');
  const d=await x.send(await x.hold(await x.sale(12000),12000),12000),s=await x.src(d),q=await x.sign(d,x.signBody(s,s.allocations.map(a=>[a,a.dispatchedBaseQtyE3])));await x.approveSign(q);ar=(await x.signPost(q,s)).receivableId;day=s.dispatchBusinessDay;
  assert.equal((await arRead(ar)).outstandingCents,'6000');
  const found=await db.read(sql`SELECT id FROM open_item WHERE org_id=${p.org} AND project_id=${pid} AND original_gross_cents=5500`);assert.equal(found.length,1);ap=found[0].id;assert.equal((await apRead(ap)).outstandingCents,'5500');
 });
 await t.test('[示例] project parts and prepayment registration are not AR or income',async()=>{
  const [before]=await db.read(sql`SELECT SUM(credit_cents-debit_cents) AS n FROM journal_line WHERE account_code='SALES_REVENUE' AND project_id=${pid}`);
  first=await createRecord('RECEIPT',customer,[{projectId:pid,amountCents:'2000'},{projectId:p.project.p2,amountCents:'1000'}],day);
  second=await createRecord('RECEIPT',customer,[{projectId:pid,amountCents:'4000'}],day);
  first={...first.parts.find(q=>q.projectId===pid),recordId:first.id};second={...second.parts[0],recordId:second.id};assert.equal((await partRead(first.id)).remainingCents,'2000');assert.equal((await arRead(ar)).outstandingCents,'6000');
  const [after]=await db.read(sql`SELECT SUM(credit_cents-debit_cents) AS n FROM journal_line WHERE account_code='SALES_REVENUE' AND project_id=${pid}`);assert.equal(BigInt(before.n),BigInt(after.n));
  assert.equal((await C.get('ONLY_PROJECT',records+'/'+first.recordId)).status,404);assert.ok(!H.ok(await C.get('ONLY_PROJECT',records)).items.some(r=>r.id===first.recordId));const local=H.ok(await C.get('ONLY_PROJECT',partPath+'/'+first.id)).item;assert.equal(local.amountCents,'2000');assert.equal(local.totalCents,undefined);
  assert.equal((await C.get('FOREIGN_OWNER',partPath+'/'+first.id)).status,404);assert.equal((await C.get('WAREHOUSE',partPath+'/'+first.id)).status,404);
 });
 await t.test('[示例] true partial then full AR allocation, same receipt immutable and no extra cash',async()=>{
  firstAllocation=await createAllocation('RECEIPT',customer,[{cashPartId:first.id,itemKind:'AR',itemId:ar,amountCents:'2000'}],day);
  assert.equal((await arRead(ar)).outstandingCents,'4000');assert.equal((await partRead(first.id)).remainingCents,'0');
  await createAllocation('RECEIPT',customer,[{cashPartId:second.id,itemKind:'AR',itemId:ar,amountCents:'4000'}],day);
  const a=await arRead(ar);assert.deepEqual([a.originalGrossCents,a.recognizedNetCents,a.cashAllocatedCents,a.outstandingCents,a.status],['6000','6000','6000','0','CLOSED']);
 });
 await t.test('[示例] actual AP register, partial settlement and inverse original line',async()=>{
  pay=(await createRecord('PAYMENT',p.supplier.s1,[{projectId:pid,amountCents:'5500'}],day)).parts[0];
  payAllocation=await createAllocation('PAYMENT',p.supplier.s1,[{cashPartId:pay.id,itemKind:'AP',itemId:ap,amountCents:'3500'}],day);
  assert.deepEqual([(await apRead(ap)).outstandingCents,(await partRead(pay.id)).remainingCents],['2000','2000']);
  const q=H.ok(await C.post('BUYER2',alloc+'/'+payAllocation.id+'/reversals',{proofReference:proof(),actualDate:day,lines:[{originalLineId:payAllocation.lines[0].id,amountCents:'1000'}]}));
  await approve(alloc,q);await post(alloc,q);
  assert.deepEqual([(await apRead(ap)).outstandingCents,(await partRead(pay.id)).remainingCents],['3000','3000']);
  // Both current list projections reconcile to the existing scalar read on actual sealed receipts.
  for(const [kind,path,field] of [['AR','receivables','cashAllocatedCents'],['AP','payables','paidCents']]){
   const page=H.ok(await C.get('FINANCE',base+'/'+path+'?limit=200')),rows=page.items,ids=rows.map(r=>r.id),scope={orgId:p.org,projectId:pid},now=BigInt(Date.now());
   assert.ok(ids.length>0);
   const empty=H.ok(await C.get('FINANCE',base+'/'+path+'?limit=200&after='+ids.at(-1)));
   assert.deepEqual(empty.items,[]);assert.equal(empty.total,page.total);
   const detail=H.ok(await C.get('FINANCE',base+'/'+path+'/'+ids[0]));
   assert.equal(typeof detail.requestId,'string');
   if(kind==='AR')assert.deepEqual(detail.item,rows[0]);
   else{const business={...detail};delete business.requestId;assert.deepEqual(business,rows[0]);}
   await db.transaction(async tx=>{
    const batch=await netCashAllocatedForItems(tx,scope,kind,ids,now);
    for(const r of rows){const exact=await netCashAllocated(tx,scope,kind,r.id,now);assert.equal(batch.get(r.id),exact);assert.equal(r[field],exact.toString());}
    if(kind==='AP'){assert.ok(ids.length>=2);assert.ok([...batch.values()].some(v=>v===0n));assert.equal(batch.get(ap),2500n);}
   });
  }
  assert.deepEqual(H.ok(await C.get('BUYER2','/api/v1/core/projects/'+p.project.p2+'/receivables')).items,[]);
  assert.deepEqual(H.ok(await C.get('BUYER2','/api/v1/core/projects/'+p.project.p2+'/payables')).items,[]);
 });
 await t.test('[示例] normal registration correction only after its allocations are reversed',async()=>{
  const no=await C.post('BUYER2',records+'/'+first.recordId+'/corrections',{proofReference:proof(),actualDate:day});assert.equal(no.status,409);
  const reverse=H.ok(await C.post('BUYER2',alloc+'/'+firstAllocation.id+'/reversals',{proofReference:proof(),actualDate:day,lines:[{originalLineId:firstAllocation.lines[0].id,amountCents:'2000'}]}));await approve(alloc,reverse);await post(alloc,reverse);
  assert.equal((await arRead(ar)).outstandingCents,'2000');
  const correction=H.ok(await C.post('BUYER2',records+'/'+first.recordId+'/corrections',{proofReference:proof(),actualDate:day}));await approve(records,correction);await post(records,correction);
  const original=await partRead(first.id);assert.equal(original.corrected,true);assert.equal(original.amountCents,'2000');assert.equal(original.remainingCents,'0');
  assert.equal((await arRead(ar)).outstandingCents,'2000');
 });
 await t.test('[示例] current signed adjustment checks actual active cash and accounting equality',async()=>{
  const [source]=await db.read(sql`SELECT signature_id FROM receivable_open_item WHERE id=${ar}`);
  const before=await arRead(ar),[prior]=await db.read(sql`SELECT COUNT(*) AS n FROM signed_return_request WHERE signature_id=${source.signature_id}`);assert.deepEqual([before.originalGrossCents,before.cashAllocatedCents,before.outstandingCents],['6000','4000','2000']);
  const response=await C.post('BUYER2',wh+'/signatures/'+source.signature_id+'/signed-returns',{kind:'VALUE_CORRECTION',expectedCorrectionVersion:'0',actualDate:day,proofReference:'COR-MAN-2027-000099'});
  // The existing 021 CREDIT_UNAVAILABLE is an actual source conflict (409),
  // not a quantity error (422). Verify the attempted correction made no fact.
  assert.equal(response.status,409);const after=await arRead(ar),[unchanged]=await db.read(sql`SELECT COUNT(*) AS n FROM signed_return_request WHERE signature_id=${source.signature_id}`);assert.deepEqual(after,before);assert.equal(BigInt(unchanged.n),BigInt(prior.n));
  const rows=await db.read(sql`SELECT posting_id,SUM(debit_cents-credit_cents) AS balance FROM journal_line WHERE account_code IN ('CASH_REGISTERED_ASSET','CUSTOMER_ADVANCE','SUPPLIER_PREPAYMENT','ACCOUNTS_RECEIVABLE','ACCOUNTS_PAYABLE') AND posting_id IN (SELECT id FROM posting_event WHERE event_kind IN ('CASH_REGISTERED','CASH_REGISTRATION_CORRECTED','CASH_ALLOCATED','CASH_ALLOCATION_REVERSED')) GROUP BY posting_id`);
  assert.ok(rows.length>0);assert.ok(rows.every(r=>BigInt(r.balance)===0n));
 });
 await t.test('[示例] two independent genuine requests compete for last AR and cash balance',async()=>{
  const entry=(await createRecord('RECEIPT',customer,[{projectId:pid,amountCents:'2000'}],day)).parts[0];
  const make=async()=>{const r=H.ok(await C.post('BUYER2',alloc,{direction:'RECEIPT',partyId:customer,proofReference:proof(),actualDate:day,lines:[{cashPartId:entry.id,itemKind:'AR',itemId:ar,amountCents:'2000'}]}));await approve(alloc,r);return r;};
  const a=await make(),b=await make(),peer=await H.endpoint(AuthSessions.fixture(fixture.fork(),confirm,x.rate,x.clock),fixture.evidenceStore);
  try{
   const keys=[randomUUID(),randomUUID()],res=await Promise.all([C.post('FINANCE',alloc+'/'+a.id+'/post',postBody,keys[0],'MINI',ep),C.post('FINANCE',alloc+'/'+b.id+'/post',postBody,keys[1],'MINI',peer)]);
   assert.equal(res.filter(r=>r.status===200).length,1);assert.equal(res.filter(r=>r.status===422||r.status===409).length,1);
   const win=res[0].status===200?a:b,k=res[0].status===200?keys[0]:keys[1];const retry=H.ok(await C.post('FINANCE',alloc+'/'+win.id+'/post',postBody,k,'MINI',peer));assert.equal(retry.replayed,true);
   assert.equal((await arRead(ar)).outstandingCents,'0');assert.equal((await partRead(entry.id)).remainingCents,'0');
  }finally{await peer.app.close();}
 });
 await t.test('[示例] offline true cloned target with actual cash, allocation and recovery waterpoint',async()=>{
  const manifest=await buildEvidenceManifest(db,fixture.evidenceStore,confirm);assert.equal(manifest.schema.length,29);assert.equal(manifest.schema[28].name,'20261230002900_delivery_picking_internal_trips');assert.equal(manifest.schema[27].name,'20261230002800_intake_source_and_confirmed_drafts');assert.equal(manifest.schema[26].name,'20261230002700_core_inventory_count');assert.equal(manifest.schema[25].name,'20261230002600_core_quarantine_recheck');assert.equal(manifest.schema[24].name,'20261230002500_smart_text_intake');assert.equal(manifest.schema[23].name,'20261230002400_delivery_price_and_order_draft');assert.equal(manifest.schema[22].name,'20261230002300_core_invoice_matching_project_ledger');assert.match(manifest.cashWaterpoint,/^[0-9a-f]{64}$/);assert.match(manifest.invoiceWaterpoint,/^[0-9a-f]{64}$/);
  const target=await fixture.cloneDatabaseForDispatchRestore(confirm);try{
   await restoreEvidenceFixture(db,fixture.evidenceStore,target.db,target.evidenceStore,manifest,confirm);
   const stable=rows=>JSON.stringify(rows,(_k,v)=>typeof v==='bigint'?v.toString():v);
   const q=sql`SELECT l.account_code,SUM(l.debit_cents-l.credit_cents) AS balance FROM journal_line l JOIN posting_event p ON p.id=l.posting_id WHERE p.project_id=${pid} GROUP BY l.account_code ORDER BY l.account_code`;
   assert.equal(stable(await target.db.read(q)),stable(await db.read(q)));
  }finally{await target.close();}
 });
}
