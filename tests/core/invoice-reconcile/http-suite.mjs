import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sql,ACTION_CODES,definition,AuthSessions,buildEvidenceManifest,restoreEvidenceFixture} from '../../../packages/db/dist/index.js';
import {outcomeFixture} from '../rejected-return-suite.mjs';
import {reservationStockFixture as stock} from '../reservation-suite.mjs';
import {featureFixtureHelpers as H} from '../purchase-order-suite.mjs';
import {matchedForItem,matchedForItems} from '../../../packages/db/dist/core/invoice-reconcile/facts.js';
export async function runInvoiceReconciliation(t,fixture){
 const x=await outcomeFixture(fixture),{db,p,C,ep,pid,customer,base,wh,m}=x;
 t.after(async()=>{await ep.app.close();await fixture.close();});
 await db.transaction(async tx=>{
  await tx.execute(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${p.org},${p.user.BUYER2},'FINANCE')`);
  await tx.execute(sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${p.org},${p.user.BUYER2},'FINANCE',${pid})`);
  await tx.execute(sql`INSERT INTO warehouse_member(org_id,user_id,role_code,warehouse_id) VALUES(${p.org},${p.user.BUYER2},'FINANCE',${x.w})`);
 });
 await x.relogin();
 const paper='/api/v1/core/invoice-records',matches=base+'/invoice-matches',cash='/api/v1/core/cash-records',allocations=base+'/cash-allocations';
 const approval={expectedVersion:'1',manualReviewed:true},post={expectedVersion:'2',manualReviewed:true};
 const done=async(path,input,role='BUYER2')=>{
  const key=randomUUID(),req=H.ok(await C.post(role,path,input,key));
  assert.equal(H.ok(await C.post(role,path,input,key)).id,req.id);
  if(path===paper){
   const row=H.ok(await C.get('OWNER',paper+'?status=REQUESTED')).items.find(r=>r.id===req.id);assert.ok(row);assert.equal(row.reviewCandidate,true);assert.equal(row.postCandidate,false);
  }
  if(path===matches){
   const candidate=H.ok(await C.get('OWNER',matches+'?limit=200')).items.find(r=>r.id===req.id);
   assert.ok(candidate);assert.equal(candidate.reviewCandidate,true);assert.equal(candidate.postCandidate,false);
   const same=H.ok(await C.get(role,matches+'/'+req.id));assert.equal(same.reviewCandidate,false);assert.equal(same.postCandidate,false);
  }
  H.ok(await C.post('OWNER',path+'/'+req.id+'/approve',approval));
  if(path===paper){
   const row=H.ok(await C.get('FINANCE',paper+'?status=APPROVED')).items.find(r=>r.id===req.id);assert.ok(row);assert.equal(row.postCandidate,true);
   assert.equal(H.ok(await C.get(role,paper+'?status=APPROVED')).items.find(r=>r.id===req.id).postCandidate,false);
  }
  if(path===matches){
   const candidate=H.ok(await C.get('FINANCE',matches+'/'+req.id));assert.equal(candidate.postCandidate,true);assert.equal(candidate.reviewCandidate,false);
   assert.equal(H.ok(await C.get(role,matches+'/'+req.id)).postCandidate,false);
  }
  await H.expect(C.post(role,path+'/'+req.id+'/post',post),404);
  const k=randomUUID(),posted=H.ok(await C.post('FINANCE',path+'/'+req.id+'/post',post,k));
  assert.equal(H.ok(await C.post('FINANCE',path+'/'+req.id+'/post',post,k)).id,posted.id);
  return req.id;
 };
 const val=(n)=>({grossCents:String(n),netCents:String(n),taxCents:'0'});
 const inv=(number,date,n,direction='SALES',party=customer)=>({direction,paperKind:'BLUE',invoiceType:'PAPER_ORDINARY',invoiceNumber:number,invoiceCode:null,issueDate:date,partyId:party,...val(n),lines:[{projectId:pid,taxRateBps:'0',...val(n)}]});
 let ar,date,signatureId,first,second,firstMatch,secondMatch,source,partId,allocationId,winner;
 await t.test('[示例] actual 014 purchase and 019 delivery 6000 AR; real 023 role declarations',async()=>{
  const matched=ACTION_CODES.filter(k=>k.startsWith('invoice.register.')||k.startsWith('invoice.match.'));
  assert.equal(matched.length,12);
  const rows=await db.read(sql`SELECT role_code,permission_code FROM role_permission WHERE permission_code LIKE 'invoice.register.%' OR permission_code LIKE 'invoice.match.%'`);
  for(const k of matched)assert.deepEqual(rows.filter(r=>r.permission_code===k).map(r=>r.role_code).sort(),[...definition(k).roles].sort());
  await stock(C,ep,p,m,'CB4-EXAMPLE',12000,10,'20000');
  const dispatch=await x.send(await x.hold(await x.sale(12000),12000),12000),src=await x.src(dispatch);
  const sig=await x.sign(dispatch,x.signBody(src,[[src.allocations[0],12000]]));await x.approveSign(sig);signatureId=sig.id;
  const result=await x.signPost(sig,src);ar=result.receivableId;assert.ok(ar);date=src.dispatchBusinessDay;
  source=H.ok(await C.get('FINANCE',base+'/invoice-sources/AR/'+ar));
  assert.equal(source.recognized.grossCents,'6000');assert.equal(source.available.grossCents,'6000');assert.equal(source.sourceVersion,'0');
 });
 await t.test('[示例] real 022 receipt and full cash allocation: invoice available unchanged',async()=>{
  const receipt=await done(cash,{direction:'RECEIPT',partyId:customer,proofReference:'CASH-MAN-2027-000701',actualDate:date,totalCents:'6000',parts:[{projectId:pid,amountCents:'6000'}]});
  const cashDetail=H.ok(await C.get('FINANCE',cash+'/'+receipt));partId=(cashDetail.item??cashDetail).parts[0].id;
  allocationId=await done(allocations,{direction:'RECEIPT',partyId:customer,proofReference:'CASH-MAN-2027-000702',actualDate:date,lines:[{cashPartId:partId,itemKind:'AR',itemId:ar,amountCents:'6000'}]});
  const s=H.ok(await C.get('FINANCE',base+'/invoice-sources/AR/'+ar));
  assert.equal(s.outstandingCents,'0');assert.equal(s.cashAllocatedCents,'6000');assert.equal(s.available.grossCents,'6000');
 });
 await t.test('[示例] two actual paper records, two matching events and no extra journals',async()=>{
  const [before]=await db.read(sql`SELECT COUNT(*) AS n FROM posting_event WHERE org_id=${p.org} AND project_id=${pid}`);
  await H.expect(C.post('BUYER2',paper,{...inv('230000001',date,3000),taxCents:'1'}),422);
  const id1=await done(paper,inv('230000001',date,3000)),id2=await done(paper,inv('230000002',date,3000));
  first=H.ok(await C.get('FINANCE',paper+'/'+id1)).lines[0].id;
  second=H.ok(await C.get('FINANCE',paper+'/'+id2)).lines[0].id;
  const input=id=>({kind:'MATCH',lines:[{invoiceLineId:id,itemKind:'AR',itemId:ar,expectedSourceVersion:'0',...val(3000)}]});
  firstMatch=await done(matches,input(first));secondMatch=await done(matches,input(second));
  const after=H.ok(await C.get('FINANCE',base+'/invoice-sources/AR/'+ar));assert.equal(after.available.grossCents,'0');assert.equal(after.outstandingCents,'0');
  await H.expect(C.post('BUYER2',paper,inv('230000001',date,3000)),409);
  await H.expect(C.post('BUYER2',matches,input(first)),422);
  await H.expect(C.get('FOREIGN_OWNER',paper+'/'+id1),404);
  await H.expect(C.get('SALESPERSON',base+'/invoice-sources/AR/'+ar),404);
  const [end]=await db.read(sql`SELECT COUNT(*) AS n FROM posting_event WHERE org_id=${p.org} AND project_id=${pid}`);assert.equal(BigInt(before.n),BigInt(end.n));
  const ledger=H.ok(await C.get('FINANCE',base+'/ledger-summary?from=2000-01-01&toExclusive=2099-01-01'));
  assert.equal(ledger.current.receivables.recognized,'6000');assert.equal(ledger.current.receivables.outstanding,'0');assert.equal(ledger.current.salesInvoices.matched,'6000');
  assert.equal(ledger.period.netRevenueCents,'6000');assert.equal(ledger.period.costCents,'2400');
 });
 await t.test('[示例] original match precisely reversed before real red-paper register',async()=>{
  const q=H.ok(await C.get('FINANCE',matches+'/'+firstMatch)),paperRow=H.ok(await C.get('FINANCE',base+'/invoices')).items.find(l=>l.id===first);
  const originalId=paperRow.recordId,red={...inv('230000003',date,3000),paperKind:'RED',redInvoiceRef:originalId,lines:[{projectId:pid,taxRateBps:'0',redOfLineId:first,...val(3000)}]};
  await H.expect(C.post('BUYER2',paper,red),422);
  const b={kind:'REVERSE',lines:[{invoiceLineId:first,itemKind:'AR',itemId:ar,expectedSourceVersion:'0',reversalOfLineId:q.lines[0].id,...val(3000)}]};
  // Reverse request path's subsequent commands use the collection, not its parent subpath.
  const req=H.ok(await C.post('BUYER2',matches+'/'+firstMatch+'/reversals',b));
  assert.equal(H.ok(await C.get('OWNER',matches+'/'+req.id)).reviewCandidate,true);
  assert.equal(H.ok(await C.get('BUYER2',matches+'/'+req.id)).reviewCandidate,false);
  H.ok(await C.post('OWNER',matches+'/'+req.id+'/approve',approval));
  assert.equal(H.ok(await C.get('FINANCE',matches+'?limit=200')).items.find(r=>r.id===req.id).postCandidate,true);
  assert.equal(H.ok(await C.get('BUYER2',matches+'/'+req.id)).postCandidate,false);
  H.ok(await C.post('FINANCE',matches+'/'+req.id+'/post',post));
  await done(paper,red);
  const s=H.ok(await C.get('FINANCE',base+'/invoice-sources/AR/'+ar));
  assert.equal(s.available.grossCents,'3000');assert.equal(s.cashAllocatedCents,'6000');assert.equal(s.outstandingCents,'0');
  const ledger=H.ok(await C.get('FINANCE',base+'/ledger-summary?from=2000-01-01&toExclusive=2099-01-01'));
  assert.equal(ledger.current.salesInvoices.red,'3000');assert.equal(ledger.current.salesInvoices.matched,'3000');assert.equal(ledger.current.salesInvoices.unmatched,'0');
  await H.expect(C.post('BUYER2',matches+'/'+firstMatch+'/reversals',b),422);
  assert.equal(H.ok(await C.get('FINANCE',matches+'/'+secondMatch)).status,'POSTED');
  assert.ok(allocationId);
  await assert.rejects(db.transaction(tx=>tx.execute(sql`UPDATE invoice_record_line SET net_cents=0 WHERE id=${first}`)));
 });
 await t.test('[示例] actual AP source uses supplier and separate purchase direction',async()=>{
  const [ap]=await db.read(sql`SELECT id,supplier_id,original_gross_cents FROM open_item WHERE org_id=${p.org} AND project_id=${pid}`);
  assert.ok(ap);const s=H.ok(await C.get('FINANCE',base+'/invoice-sources/AP/'+ap.id));
  assert.equal(s.partyId,ap.supplier_id);const amount=Number(s.available.grossCents);assert.equal(amount,2400);
  const invoice=await done(paper,inv('230000004',date,amount,'PURCHASE',s.partyId)),line=H.ok(await C.get('FINANCE',paper+'/'+invoice)).lines[0].id;
  await done(matches,{kind:'MATCH',lines:[{invoiceLineId:line,itemKind:'AP',itemId:ap.id,expectedSourceVersion:'0',...val(amount)}]});
  const q=H.ok(await C.get('FINANCE',base+'/invoice-sources/AP/'+ap.id));assert.equal(q.available.grossCents,'0');assert.equal(q.outstandingCents,'2400');
 });
 await t.test('[示例] multi-project paper, full-project command gate and project-only projection',async()=>{
  await db.transaction(async tx=>{
   await tx.execute(sql`INSERT INTO project_customer(org_id,project_id,customer_id,status,valid_from,valid_until_exclusive,version) VALUES(${p.org},${p.project.p2},${customer},'ACTIVE','2000-01-01',NULL,1)`);
   await tx.execute(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${p.org},${p.user.ONLY_PROJECT},'FINANCE')`);
   await tx.execute(sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${p.org},${p.user.ONLY_PROJECT},'FINANCE',${pid})`);
  });
  await x.relogin();
  const multi={...inv('230000005',date,300),lines:[{projectId:pid,taxRateBps:'0',...val(100)},{projectId:p.project.p2,taxRateBps:'0',...val(200)}]};
  await H.expect(C.post('BUYER2',paper,multi),404);
  await db.transaction(tx=>tx.execute(sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${p.org},${p.user.BUYER2},'FINANCE',${p.project.p2})`));
  await x.relogin();
  const id=await done(paper,multi);
  await H.expect(C.get('ONLY_PROJECT',paper+'/'+id),404);
  const list=H.ok(await C.get('ONLY_PROJECT',paper+'?status=POSTED'));assert.ok(!list.items.some(r=>r.id===id));
  const whole=H.ok(await C.get('FINANCE',paper+'?status=POSTED')).items.find(r=>r.id===id);assert.equal(whole.grossCents,'300');assert.equal(whole.projectCount,2);
  const page=H.ok(await C.get('ONLY_PROJECT',base+'/invoices')),line=page.items.find(l=>l.recordId===id);
  assert.equal(line.grossCents,'100');assert.equal(line.projectId,pid);assert.equal(line.totalGrossCents,undefined);
  await H.expect(C.get('ONLY_PROJECT','/api/v1/core/projects/'+p.project.p2+'/invoices'),404);
 });
 await t.test('[示例] independent actual two-connection matching competition and single winner',async()=>{
  const ticket=async(number)=>{const id=await done(paper,inv(number,date,3000));return H.ok(await C.get('FINANCE',paper+'/'+id)).lines[0].id;};
  const pending=async(line)=>{const req=H.ok(await C.post('BUYER2',matches,{kind:'MATCH',lines:[{invoiceLineId:line,itemKind:'AR',itemId:ar,expectedSourceVersion:'0',...val(3000)}]}));H.ok(await C.post('OWNER',matches+'/'+req.id+'/approve',approval));return req.id;};
  const a=await pending(await ticket('230000006')),b=await pending(await ticket('230000007')),peer=await H.endpoint(AuthSessions.fixture(fixture.fork(),'ISOLATED_TEST_ONLY',x.rate,x.clock),fixture.evidenceStore);
  try{
   const keys=[randomUUID(),randomUUID()],ids=[a,b],responses=await Promise.all(ids.map((id,i)=>C.post('FINANCE',matches+'/'+id+'/post',post,keys[i],'MINI',i===0?ep:peer)));
   assert.equal(responses.filter(r=>r.status===200).length,1);assert.equal(responses.filter(r=>r.status===409||r.status===422).length,1);
   const i=responses.findIndex(r=>r.status===200);winner=ids[i];assert.equal(H.ok(await C.post('FINANCE',matches+'/'+winner+'/post',post,keys[i],'MINI',peer)).replayed,true);
   assert.equal(H.ok(await C.get('FINANCE',base+'/invoice-sources/AR/'+ar)).available.grossCents,'0');
  }finally{await peer.app.close();}
 });
 await t.test('[示例] C2 actual correction blocked on remaining invoice after full cash reversal; legal release then real correction',async()=>{
  const cashLine=H.ok(await C.get('FINANCE',allocations+'/'+allocationId)).item.lines[0];
  const originalHistory=async()=>Promise.all([
   db.read(sql`SELECT * FROM cash_record_part WHERE id=${partId}`),
   db.read(sql`SELECT * FROM cash_record_posting WHERE part_id=${partId}`),
   db.read(sql`SELECT * FROM cash_allocation_posting WHERE request_id=${allocationId}`),
   db.read(sql`SELECT * FROM cash_allocation_post_line WHERE id=${cashLine.id}`),
   db.read(sql`SELECT * FROM invoice_record_line WHERE id=${second}`),
   db.read(sql`SELECT r.* FROM invoice_record r JOIN invoice_record_line l ON l.request_id=r.request_id WHERE l.id=${second}`),
   db.read(sql`SELECT * FROM delivery_signature_posting WHERE request_id=${signatureId}`),
   db.read(sql`SELECT * FROM receivable_open_item WHERE id=${ar}`)
  ]);
  const original=await originalHistory();assert.ok(original.every(rows=>rows.length===1));
  const cashReverse=H.ok(await C.post('BUYER2',allocations+'/'+allocationId+'/reversals',{proofReference:'CASH-MAN-2027-000703',actualDate:date,lines:[{originalLineId:cashLine.id,amountCents:'6000'}]}));
  H.ok(await C.post('OWNER',allocations+'/'+cashReverse.id+'/approve',approval));H.ok(await C.post('FINANCE',allocations+'/'+cashReverse.id+'/post',post));
  let s=H.ok(await C.get('FINANCE',base+'/invoice-sources/AR/'+ar));assert.equal(s.cashAllocatedCents,'0');assert.equal(s.outstandingCents,'6000');assert.equal(s.matched.grossCents,'6000');
  const correction={kind:'VALUE_CORRECTION',expectedCorrectionVersion:'0',actualDate:date,proofReference:'COR-MAN-2027-000704'};
  const factsBefore=await db.read(sql`SELECT (SELECT COUNT(*) FROM signed_return_request WHERE signature_id=${signatureId}) AS requests,(SELECT COUNT(*) FROM signed_return_posting WHERE signature_id=${signatureId}) AS posted,(SELECT COUNT(*) FROM posting_event WHERE org_id=${p.org} AND project_id=${pid}) AS journal_events`);
  await H.expect(C.post('BUYER2',wh+'/signatures/'+signatureId+'/signed-returns',correction),409);
  const unchanged=H.ok(await C.get('FINANCE',base+'/invoice-sources/AR/'+ar));
  assert.deepEqual([unchanged.sourceVersion,unchanged.recognized.grossCents,unchanged.matched.grossCents,unchanged.outstandingCents,unchanged.cashAllocatedCents],['0','6000','6000','6000','0']);
  assert.deepEqual(await db.read(sql`SELECT (SELECT COUNT(*) FROM signed_return_request WHERE signature_id=${signatureId}) AS requests,(SELECT COUNT(*) FROM signed_return_posting WHERE signature_id=${signatureId}) AS posted,(SELECT COUNT(*) FROM posting_event WHERE org_id=${p.org} AND project_id=${pid}) AS journal_events`),factsBefore);
  for(const id of [secondMatch,winner]){
   const l=H.ok(await C.get('FINANCE',matches+'/'+id)).lines[0];
   const req=H.ok(await C.post('BUYER2',matches+'/'+id+'/reversals',{kind:'REVERSE',lines:[{invoiceLineId:l.invoiceLineId,itemKind:'AR',itemId:ar,expectedSourceVersion:'0',reversalOfLineId:l.id,...val(3000)}]}));
   H.ok(await C.post('OWNER',matches+'/'+req.id+'/approve',approval));H.ok(await C.post('FINANCE',matches+'/'+req.id+'/post',post));
  }
  const req=H.ok(await C.post('BUYER2',wh+'/signatures/'+signatureId+'/signed-returns',correction));
  const path=wh+'/signed-returns/'+req.id;
  H.ok(await C.post('OWNER',path+'/approve',{expectedVersion:'1',manualProofReviewed:true}));
  H.ok(await C.post('FINANCE',path+'/post',{expectedVersion:'2',expectedCorrectionVersion:'0',manualProofReviewed:true}));
  s=H.ok(await C.get('FINANCE',base+'/invoice-sources/AR/'+ar));assert.equal(s.sourceVersion,'1');assert.equal(s.recognized.grossCents,'0');assert.equal(s.outstandingCents,'0');assert.equal(s.available.grossCents,'0');
  await H.expect(C.post('BUYER2',matches,{kind:'MATCH',lines:[{invoiceLineId:second,itemKind:'AR',itemId:ar,expectedSourceVersion:'0',...val(1)}]}),409);
  assert.deepEqual(await originalHistory(),original,'cash/paper/positive AR and signature facts remain unchanged through reversal and legal correction');
 });
 await t.test('[示例] real nonzero-tax sales source, explicit paper components, reject wrong rate and wrong cent split',async()=>{
  // The rate belongs to a synthetic approved sale, not any actual tax policy.
  await stock(C,ep,p,m,'CB4-TAX-EXAMPLE',10000,10,'20000');
  const salePath=base+'/sales-orders';
  const sale=H.ok(await C.post('SALESPERSON',salePath,{customerId:customer,basisReference:'SO-MAN-2027-000901',plannedWarehouseId:x.w,plannedDeliveryDate:date,
   lines:[{skuId:x.sku,unitId:p.unit.kg1,expectedUnitVersion:'1',qtyE3:'10000',salesPriceE4:'50000',taxRateBps:'1300'}]}));
  H.ok(await C.post('SALESPERSON',salePath+'/'+sale.id+'/submit',{expectedVersion:'1'}));H.ok(await C.post('OWNER',salePath+'/'+sale.id+'/approve',{expectedVersion:'2'}));
  const lineId=H.ok(await C.get('OWNER',salePath+'/'+sale.id)).lines[0].lineId;
  const dispatch=await x.send(await x.hold({id:sale.id,line:lineId},10000),10000),src=await x.src(dispatch);
  const sig=await x.sign(dispatch,x.signBody(src,[[src.allocations[0],10000]]));await x.approveSign(sig);
  const taxable=await x.signPost(sig,src),item=taxable.receivableId;assert.ok(item);
  const original=H.ok(await C.get('FINANCE',base+'/invoice-sources/AR/'+item)),a=original.recognized;
  assert.deepEqual(a,{grossCents:'5000',netCents:'4425',taxCents:'575'});assert.equal(original.taxRateBps,'1300');
  const pInput=(number,rate,amount)=>({...inv(number,src.dispatchBusinessDay,5000),...amount,lines:[{projectId:pid,taxRateBps:rate,...amount}]});
  // This separate sample paper has its own declared rate and internally matching
  // explicit amounts. It cannot be used against the actual 1300-bps source.
  const wrong={grossCents:'5000',netCents:'4464',taxCents:'536'};
  const wrongId=await done(paper,pInput('230000008','1200',wrong));
  const wrongLine=H.ok(await C.get('FINANCE',paper+'/'+wrongId)).lines[0].id;
  const make=(line,amount)=>({kind:'MATCH',lines:[{invoiceLineId:line,itemKind:'AR',itemId:item,expectedSourceVersion:original.sourceVersion,...amount}]});
  await H.expect(C.post('BUYER2',matches,make(wrongLine,wrong)),422);
  const goodId=await done(paper,pInput('230000009','1300',a));
  const goodLine=H.ok(await C.get('FINANCE',paper+'/'+goodId)).lines[0].id;
  const badSplit={grossCents:'5000',netCents:'4424',taxCents:'576'};
  await H.expect(C.post('BUYER2',matches,make(goodLine,badSplit)),422);
  const unchanged=H.ok(await C.get('FINANCE',base+'/invoice-sources/AR/'+item));assert.deepEqual(unchanged.available,a);
  const [before]=await db.read(sql`SELECT COUNT(*) AS n FROM posting_event WHERE org_id=${p.org} AND project_id=${pid}`);
  await done(matches,make(goodLine,a));
  const after=H.ok(await C.get('FINANCE',base+'/invoice-sources/AR/'+item));
  assert.deepEqual(after.matched,a);assert.deepEqual(after.available,val(0));assert.equal(after.outstandingCents,'5000');assert.equal(after.cashAllocatedCents,'0');
  const oldView=H.ok(await C.get('FINANCE',base+'/receivables/'+item)).item;
  assert.equal(oldView.invoicedCents,'5000');assert.equal(oldView.uninvoicedCents,'0');assert.equal(oldView.outstandingCents,'5000');
  for(const [kind,path] of [['AR','receivables'],['AP','payables']]){
   const rows=H.ok(await C.get('FINANCE',base+'/'+path+'?limit=200')).items,ids=rows.map(r=>r.id),scope={orgId:p.org,projectId:pid};
   assert.ok(ids.length>=2);
   await db.transaction(async tx=>{
    const batch=await matchedForItems(tx,scope,kind,ids);
    for(const r of rows){const exact=await matchedForItem(tx,scope,{kind,id:r.id});assert.deepEqual(batch.get(r.id),exact);assert.equal(r.invoicedCents,exact.grossCents.toString());}
    assert.ok([...batch.values()].some(v=>v.grossCents===0n));assert.ok([...batch.values()].some(v=>v.grossCents>0n));
   });
  }
  const [end]=await db.read(sql`SELECT COUNT(*) AS n FROM posting_event WHERE org_id=${p.org} AND project_id=${pid}`);assert.equal(String(before.n),String(end.n));
 });
 await t.test('[示例] actual 023 clone and evidence restoration includes typed invoice waterpoint',async()=>{
  const confirm='ISOLATED_TEST_ONLY',manifest=await buildEvidenceManifest(db,fixture.evidenceStore,confirm);
  assert.equal(manifest.schema.length,29);assert.equal(manifest.schema[28].name,'20261230002900_delivery_picking_internal_trips');assert.equal(manifest.schema[27].name,'20261230002800_intake_source_and_confirmed_drafts');assert.equal(manifest.schema[26].name,'20261230002700_core_inventory_count');assert.equal(manifest.schema[25].name,'20261230002600_core_quarantine_recheck');assert.equal(manifest.schema[24].name,'20261230002500_smart_text_intake');assert.equal(manifest.schema[23].name,'20261230002400_delivery_price_and_order_draft');assert.equal(manifest.schema[22].name,'20261230002300_core_invoice_matching_project_ledger');assert.match(manifest.invoiceWaterpoint,/^[0-9a-f]{64}$/);assert.match(manifest.draftWaterpoint,/^[0-9a-f]{64}$/);
  const target=await fixture.cloneDatabaseForDispatchRestore(confirm);
  try{
   await restoreEvidenceFixture(db,fixture.evidenceStore,target.db,target.evidenceStore,manifest,confirm);
   const after=await buildEvidenceManifest(target.db,target.evidenceStore,confirm);assert.equal(after.invoiceWaterpoint,manifest.invoiceWaterpoint);assert.equal(after.cashWaterpoint,manifest.cashWaterpoint);assert.equal(after.draftWaterpoint,manifest.draftWaterpoint);
   const q=sql`SELECT COUNT(*) AS n FROM invoice_match_posting WHERE org_id=${p.org} AND project_id=${pid}`;
   assert.equal(String((await target.db.read(q))[0].n),String((await db.read(q))[0].n));
  }finally{await target.close();}
 });
}
