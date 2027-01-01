import assert from 'node:assert/strict';
import {randomBytes,randomUUID as u} from 'node:crypto';
import {AuthSessions,ROLE_CODES,ACTION_CODES,definition,sql,DeliveryOutcomes,DeliveryOutcomeReads,buildEvidenceManifest,restoreEvidenceFixture} from '../../packages/db/dist/index.js';
import {featureFixtureHelpers as H} from './purchase-order-suite.mjs';
import {goodsReceiptFixtureHelpers as D} from './receipt-disposition-suite.mjs';
import {reservationStockFixture as stock} from './reservation-suite.mjs';
import {roles20,outcomeAction} from './reservation-permissions.mjs';
const CONFIRM='ISOLATED_TEST_ONLY',stable=x=>JSON.stringify(x,(_k,v)=>typeof v==='bigint'?v.toString():v);
const books=['stock_dispatch','stock_out_move','transit_line','stock_move','cost_layer','goods_receipt','stock_reservation_guard','stock_reservation_allocation','sales_order','sales_order_event','sales_order_revision','sales_order_revision_line','doc_header','doc_line','posting_event','journal_line','journal_event','open_item','delivery_signature_request','delivery_signature_request_line','delivery_signature_event','delivery_signature_command','delivery_signature_posting','delivery_signature_post_line','receivable_open_item','signature_guard','idempotency','outbox'];
const outcomes=['delivery_refusal_request','delivery_refusal_request_line','delivery_refusal_event','delivery_refusal_command','rejected_return_request','rejected_return_request_line','rejected_return_event','rejected_return_command','rejected_return_posting','rejected_return_post_line','transit_outcome_guard','transit_outcome_order'];
async function snap(db,tables){const out={};for(const t of tables){const q='SELECT * FROM '+t;out[t]=(await db.read({sqlite:q,postgres:q,values:[]})).map(stable).sort();}return out;}
async function finances(db,withReturn=true){
 const [r]=await db.read(sql`SELECT (SELECT COALESCE(SUM(original_gross_cents),0) FROM open_item WHERE direction='AP') AS ap,
 (SELECT COALESCE(SUM(original_gross_cents),0) FROM receivable_open_item) AS ar,
 (SELECT COALESCE(SUM(debit_cents-credit_cents),0) FROM journal_line WHERE account_code='INVENTORY_ASSET') AS asset,
 (SELECT COALESCE(SUM(debit_cents-credit_cents),0) FROM journal_line WHERE account_code='INVENTORY_IN_TRANSIT') AS transit,
 (SELECT COALESCE(SUM(credit_cents-debit_cents),0) FROM journal_line WHERE account_code='SALES_REVENUE') AS revenue,
 (SELECT COALESCE(SUM(debit_cents-credit_cents),0) FROM journal_line WHERE account_code='COST_OF_GOODS_SOLD') AS cogs`);
 const qty=withReturn?(await db.read(sql`SELECT (SELECT COALESCE(SUM(qty_e3),0) FROM stock_move)-(SELECT COALESCE(SUM(qty_e3),0) FROM stock_out_move)+(SELECT COALESCE(SUM(qty_e3),0) FROM rejected_return_post_line) AS warehouse_qty,(SELECT COALESCE(SUM(qty_e3),0) FROM stock_out_move)-(SELECT COALESCE(SUM(qty_e3),0) FROM rejected_return_post_line)-(SELECT COALESCE(SUM(qty_e3),0) FROM delivery_signature_post_line) AS transit_qty`))[0]:(await db.read(sql`SELECT (SELECT COALESCE(SUM(qty_e3),0) FROM stock_move)-(SELECT COALESCE(SUM(qty_e3),0) FROM stock_out_move) AS warehouse_qty,(SELECT COALESCE(SUM(qty_e3),0) FROM stock_out_move)-(SELECT COALESCE(SUM(qty_e3),0) FROM delivery_signature_post_line) AS transit_qty`))[0];
 return Object.fromEntries(Object.entries({...r,...qty}).map(([k,v])=>[k,BigInt(v)]));
}
const f=(ap,ar,asset,transit,revenue,cogs,warehouse_qty,transit_qty)=>({ap:BigInt(ap),ar:BigInt(ar),asset:BigInt(asset),transit:BigInt(transit),revenue:BigInt(revenue),cogs:BigInt(cogs),warehouse_qty:BigInt(warehouse_qty),transit_qty:BigInt(transit_qty)});
export async function outcomeFixture(fixture){
 const {db,evidenceStore:store}=fixture,p=H.plan(),pid=p.project.p1,w=p.warehouse.w1,sku=p.sku.k1,customer=u(),base='/api/v1/core/projects/'+pid,wh=base+'/warehouses/'+w,roles=[...ROLE_CODES,'DUAL','BUYER2','FOREIGN_OWNER','ONLY_PROJECT'],tokens={};
 await H.seed(db,p);await db.transaction(async tx=>{
  await tx.execute(sql`INSERT INTO customer(id,org_id,code,name,status,version) VALUES(${customer},${p.org},'EX_CB1','[示例] C-B1','ACTIVE',1)`);
  await tx.execute(sql`INSERT INTO project_customer(org_id,project_id,customer_id,status,valid_from,valid_until_exclusive,version) VALUES(${p.org},${pid},${customer},'ACTIVE','2000-01-01',NULL,1)`);
  for(const [person,role] of [['DUAL','WAREHOUSE'],['BUYER2','WAREHOUSE'],['BUYER2','SALESPERSON'],['ONLY_PROJECT','SALESPERSON']]){
   const who=p.user[person];await tx.execute(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${p.org},${who},${role})`);await tx.execute(sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${p.org},${who},${role},${pid})`);await tx.execute(sql`INSERT INTO warehouse_member(org_id,user_id,role_code,warehouse_id) VALUES(${p.org},${who},${role},${w})`);}
 });
 await H.credentials(db,p,roles);await H.seedPosting(db,p);const rate=randomBytes(32);let phase=0,seq=0;const clock=()=>Date.now()+phase*360000;
 const svc=AuthSessions.fixture(db,CONFIRM,rate,clock),ep=await H.endpoint(svc,store);await D.login(ep,p,tokens,roles);const C=D.clients(ep,tokens);
 await D.approvePolicy(C,p);
 const m={refs:[(await D.evidence(C,ep,p,'SUPPLIER_BUSINESS_LICENSE')).ref,(await D.evidence(C,ep,p,'MANUFACTURER_SC_LICENSE')).ref],title:await D.upload(C,ep,p)};
 const serial=()=>String(++seq).padStart(6,'0'),proof=()=>('POD-MAN-2027-'+serial()),returnProof=()=>('RTR-MAN-2027-'+serial());
 async function policy(k=sku){const path=base+'/customers/'+customer+'/skus/'+k+'/reservation-policy/requests',r=H.ok(await C.post('OWNER',path,{expectedVersion:'0',state:'ACTIVE',minimumRemainingDays:0,maxHoldMinutes:120,validUntilExclusive:D.day(30),basisReference:'RSV-POL-2027-'+serial()}));H.ok(await C.post('DUAL',path+'/'+r.id+'/approve',{expectedVersion:'0'}));}
 await policy();
 async function sale(q,price='50000',k=sku,unit=p.unit.kg1){
  const path=base+'/sales-orders',r=H.ok(await C.post('SALESPERSON',path,{customerId:customer,basisReference:'SO-MAN-2027-'+serial(),plannedWarehouseId:w,plannedDeliveryDate:D.day(4),lines:[{skuId:k,unitId:unit,expectedUnitVersion:'1',qtyE3:String(q),salesPriceE4:price,taxRateBps:'0'}]}));
  H.ok(await C.post('SALESPERSON',path+'/'+r.id+'/submit',{expectedVersion:'1'}));H.ok(await C.post('OWNER',path+'/'+r.id+'/approve',{expectedVersion:'2'}));return {id:r.id,line:H.ok(await C.get('OWNER',path+'/'+r.id)).lines[0].lineId};
 }
 async function hold(o,q){const path=wh+'/reservations',r=H.ok(await C.post('SALESPERSON',path,{saleId:o.id,saleLineId:o.line,saleApprovalVersion:'3',saleContentVersion:'1',requestedBaseQtyE3:String(q),expectedPolicyVersion:'1'}));H.ok(await C.post('WAREHOUSE',path+'/'+r.id+'/confirm',{expectedVersion:'1'}));return r.id;}
 async function send(r,q){const h=H.ok(await C.get('WAREHOUSE',wh+'/dispatch-sources/'+r)).item;let remaining=BigInt(q),picks=[];
  for(const l of h.allocations){const n=remaining<BigInt(l.heldBaseQtyE3)?remaining:BigInt(l.heldBaseQtyE3);if(n>0n)picks.push({position:l.position,layerId:l.layerId,lotId:l.lotId,baseQtyE3:String(n)});remaining-=n;}
  assert.equal(remaining,0n);return H.ok(await C.post('DUAL',wh+'/reservations/'+r+'/dispatch',{expectedReservationVersion:h.reservationVersion,expectedDispatchVersion:h.dispatchVersion,requestedBaseQtyE3:String(q),pickedAllocations:picks})).dispatchId;
 }
 const src=async d=>H.ok(await C.get('WAREHOUSE',wh+'/signature-sources/'+d)).item;
 const signBody=(s,picks,ref=proof(),resolution=s.resolutionVersion)=>({expectedSettlementVersion:s.dispatchSettlementVersion,...(resolution===undefined?{}:{expectedResolutionVersion:resolution}),actualReceiptDate:s.dispatchBusinessDay,proofKind:'MANUAL_CUSTOMER_ACK',proofReference:ref,acceptedAllocations:picks.map(([a,q])=>({transitLineId:a.transitLineId,acceptedBaseQtyE3:String(q)}))});
 const sign=async(d,b,key=u())=>H.ok(await C.post('WAREHOUSE',wh+'/dispatches/'+d+'/signatures',b,key));
 const approveSign=async q=>H.ok(await C.post('OWNER',wh+'/signatures/'+q.id+'/approve',{expectedVersion:'1',manualProofReviewed:true}));
 const signPostBody=(s)=>({expectedVersion:'2',expectedSettlementVersion:s.dispatchSettlementVersion,expectedSaleRecognitionVersion:s.saleRecognitionVersion,...(s.resolutionVersion===undefined?{}:{expectedResolutionVersion:s.resolutionVersion}),manualProofReviewed:true});
 const signPost=async(q,s,key=u())=>H.ok(await C.post('FINANCE',wh+'/signatures/'+q.id+'/post',signPostBody(s),key));
 const refuseBody=(s,picks,ref=proof())=>({actualRefusalDate:s.dispatchBusinessDay,proofKind:'MANUAL_CUSTOMER_REFUSAL',proofReference:ref,expectedSettlementVersion:s.dispatchSettlementVersion,expectedResolutionVersion:s.resolutionVersion,rejectedAllocations:picks.map(([a,q,reason='QUANTITY_DISAGREEMENT'])=>({transitLineId:a.transitLineId,rejectedBaseQtyE3:String(q),reason}))});
 const refuse=async(d,b,key=u(),role='WAREHOUSE')=>H.ok(await C.post(role,wh+'/dispatches/'+d+'/refusals',b,key));
 const confirm=async(q,key=u(),e=ep)=>H.ok(await C.post('OWNER',wh+'/refusals/'+q.id+'/confirm',{expectedVersion:'1',manualProofReviewed:true},key,'WEB',e));
 const rsource=async q=>H.ok(await C.get('WAREHOUSE',wh+'/rejected-return-sources/'+q.id)).item;
 const returnBody=(s,fr,picks,ref=returnProof())=>({actualReturnDate:fr.actualRefusalDate,returnProofReference:ref,expectedSettlementVersion:s.dispatchSettlementVersion,expectedResolutionVersion:s.resolutionVersion,receivedAllocations:picks.map(([a,q])=>({refusalLineId:a.refusalLineId,lotId:a.lotId,returnedBaseQtyE3:String(q)}))});
 const recordReturn=async(q,b,key=u())=>H.ok(await C.post('WAREHOUSE',wh+'/refusals/'+q.id+'/returns',b,key));
 const approveReturn=async q=>H.ok(await C.post('OWNER',wh+'/rejected-returns/'+q.id+'/approve',{expectedVersion:'1',manualProofReviewed:true}));
 const returnPostBody=s=>({expectedVersion:'2',expectedSettlementVersion:s.dispatchSettlementVersion,expectedResolutionVersion:s.resolutionVersion,manualProofReviewed:true});
 const returnPost=async(q,s,key=u())=>H.ok(await C.post('DUAL',wh+'/rejected-returns/'+q.id+'/post',returnPostBody(s),key));
 async function relogin(){phase++;await D.login(ep,p,tokens,roles);}
 return {fixture,db,store,p,pid,w,sku,customer,base,wh,roles,tokens,rate,clock,svc,ep,C,m,policy,sale,hold,send,src,signBody,sign,approveSign,signPostBody,signPost,refuseBody,refuse,confirm,rsource,returnBody,recordReturn,approveReturn,returnPostBody,returnPost,relogin,proof,returnProof,serial};
}
export async function runRejectedReturns(t,fixture,create){
 const x=await outcomeFixture(fixture),{db,store,p,pid,w,sku,wh,C,ep,svc,tokens,m,src,signBody,sign,approveSign,signPost,refuseBody,refuse,confirm,rsource,returnBody,recordReturn,approveReturn,returnPost,sale,hold,send}=x;
 t.after(async()=>{await ep.app.close();await fixture.close();});
 let dispatch,source,oldResult,oldKey,oldSig,oldSignBody,fr,rr,post,layer,orig,manifest19;
 await t.test('[示例] actual 19 partial, full and zero-cost posted history, exact 20 migration and permissions',async()=>{
  await stock(C,ep,p,m,'CB1-A',10000,10,'20000');await stock(C,ep,p,m,'CB1-B',10000,20,'30000');await stock(C,ep,p,m,'CB1-Q',5000,15,'10000',true);
  dispatch=await send(await hold(await sale(12000),12000),12000);source=await src(dispatch);
  oldSignBody=signBody(source,[[source.allocations[0],10000],[source.allocations[1],1000]]);
  oldSig=await sign(dispatch,oldSignBody);await approveSign(oldSig);oldKey=u();oldResult=await signPost(oldSig,source,oldKey);assert(oldResult.receivableCreated);
  assert.deepEqual(await finances(db,false),f(5500,5500,2900,300,5500,2300,13000,1000));
  // An independent SKU's two genuine dispatches preserve a full and a zero-cost signed fact too.
  await D.approvePolicy(C,p,'0',{},p.sku.k2);await x.policy(p.sku.k2);
  await stock(C,ep,p,m,'CB1-OLD-TINY',2,20,'50000',false,{skuId:p.sku.k2,unitId:p.unit.kg2});
  const h=await hold(await sale(2,'50000',p.sku.k2,p.unit.kg2),2);
  for(const d of [await send(h,1),await send(h,1)]){const s=await src(d),q=await sign(d,signBody(s,[[s.allocations[0],1]]));await approveSign(q);await signPost(q,s);}
  assert((await db.read(sql`SELECT request_id FROM delivery_signature_posting WHERE cost_cents=0`)).length>0);
  orig=await finances(db,false);assert.deepEqual(orig,f(5501,5501,2900,300,5501,2301,13000,1000));
  await H.expect(C.get('WAREHOUSE',wh+'/refusal-sources'),404);manifest19=await buildEvidenceManifest(db,store,CONFIRM);assert.equal(manifest19.schema.length,19);
  const before=await snap(db,books),users=await db.read(sql`SELECT id,auth_version FROM app_user ORDER BY id`),affected=new Set((await db.read(sql`SELECT DISTINCT user_id FROM user_role WHERE role_code IN ('OWNER','FINANCE','WAREHOUSE','SALESPERSON')`)).map(r=>r.user_id)),oldRoles=await db.read(sql`SELECT role_code,permission_code FROM role_permission ORDER BY role_code,permission_code`);
  await fixture.migrate();await H.expect(C.get('OWNER',wh+'/refusal-sources'),401);for(const role of ['ADMIN','PURCHASER'])await H.expect(C.get(role,'/api/v1/auth/mini/me','MINI'),200);
  assert.deepEqual((await db.read(sql`SELECT id,auth_version FROM app_user ORDER BY id`)).map(r=>[r.id,BigInt(r.auth_version)]),users.map(r=>[r.id,BigInt(r.auth_version)+(affected.has(r.id)?1n:0n)]));
  const after=await snap(db,books);after.delivery_signature_request=after.delivery_signature_request.map(v=>{const r=JSON.parse(v);assert.equal(String(r.expected_resolution_version),'0');delete r.expected_resolution_version;return stable(r);}).sort();assert.deepEqual(after,before);
  const all=await db.read(sql`SELECT role_code,permission_code FROM role_permission ORDER BY role_code,permission_code`);assert.deepEqual(all.filter(r=>!outcomeAction(r.permission_code)),oldRoles);
  assert.deepEqual(ACTION_CODES.filter(outcomeAction).sort(),Object.keys(roles20).sort());for(const [a,rs] of Object.entries(roles20)){assert.deepEqual(all.filter(r=>r.permission_code===a).map(r=>r.role_code).sort(),[...rs].sort());assert.deepEqual([...definition(a).roles].sort(),[...rs].sort());}
  await x.relogin();const m20=await buildEvidenceManifest(db,store,CONFIRM);assert.equal(m20.schema.length,20);assert.deepEqual(m20.schema.slice(0,19),manifest19.schema);for(const k of ['objects','bindings','titleProofBindings','dispatchProofBindings'])assert.deepEqual(m20[k],manifest19[k]);assert.match(m20.outcomeWaterpoint,/^[a-f0-9]{64}$/);
  const [count]=await db.read(sql`SELECT (SELECT COUNT(*) FROM transit_outcome_order) AS n,(SELECT COUNT(*) FROM delivery_signature_posting) AS signed,(SELECT COUNT(*) FROM delivery_refusal_request) AS rejected,(SELECT COUNT(*) FROM rejected_return_request) AS returned`);assert.equal(String(count.n),String(count.signed));assert.equal(String(count.rejected),'0');assert.equal(String(count.returned),'0');
  const read=await src(dispatch);assert.equal(read.resolutionVersion,'0');assert.equal(read.outcomeVersion,'1');assert.equal(read.signedBaseQtyE3,'11000');assert.equal(read.unresolvedBaseQtyE3,'1000');assert.deepEqual(await finances(db),orig);
 });
 await t.test('[示例] refusal records and independent confirmation only reduce actual unresolved units; legacy receipt unchanged',async()=>{
  const s=await src(dispatch),b=refuseBody(s,[[s.allocations[1],1000,'PACKAGE_DAMAGE']],oldSignBody.proofReference);
  const prior=await sign(dispatch,signBody(s,[[s.allocations[1],1000]]));await approveSign(prior);
  const path=wh+'/dispatches/'+dispatch+'/refusals';
  for(const role of ['ADMIN','PURCHASER','FINANCE','OWNER','FOREIGN_OWNER'])await H.expect(C.post(role,path,b),404);
  await H.expect(C.get('OWNER',wh.replace(w,p.warehouse.w2)+'/refusal-sources/'+dispatch),404);
  const bad=await C.get('BUYER2',wh+'/refusal-sources');assert.equal(bad.status,200); // warehouse independently scoped role grants the normal read.
  assert.equal(H.ok(await C.get('ONLY_PROJECT',wh+'/refusal-sources')).total,'0');await H.expect(C.get('ONLY_PROJECT',wh+'/refusal-sources/'+dispatch),404);
  await H.expect(C.post('WAREHOUSE',path,{...b,actualRefusalDate:D.day(1)}),422);
  const rejected=await refuse(dispatch,b);H.ok(await C.post('OWNER',wh+'/refusals/'+rejected.id+'/reject',{expectedVersion:'1',reason:'PROOF_NOT_CONFIRMED'}));const cancelled=await refuse(dispatch,b);H.ok(await C.post('WAREHOUSE',wh+'/refusals/'+cancelled.id+'/cancel',{expectedVersion:'1',reason:'OTHER_REVIEW'}));assert.deepEqual(await finances(db),orig);
  const key=u();fr=await refuse(dispatch,b,key);assert.equal(fr.status,'PENDING');const again=await refuse(dispatch,b,key);assert(again.replayed);assert.equal(again.id,fr.id);
  await H.expect(C.post('WAREHOUSE',path,{...b,rejectedAllocations:[{...b.rejectedAllocations[0],reason:'OTHER_REVIEW'}]},key),409);
  assert.deepEqual(await finances(db),orig);assert.equal((await src(dispatch)).unresolvedBaseQtyE3,'1000');
  const wv=H.ok(await C.get('WAREHOUSE',wh+'/refusals/'+fr.id)).item;assert.equal(wv.canConfirm,false);
  assert(H.ok(await C.get('OWNER',wh+'/refusals/'+fr.id)).item.canConfirm);
  await H.expect(C.post('WAREHOUSE',wh+'/refusals/'+fr.id+'/confirm',{expectedVersion:'1',manualProofReviewed:true}),404);
  await confirm(fr);assert.deepEqual(await finances(db),orig);
  const d=await src(dispatch);assert.deepEqual([d.signedBaseQtyE3,d.rejectedBaseQtyE3,d.returnedBaseQtyE3,d.unresolvedBaseQtyE3,d.remainingInTransitBaseQtyE3,d.returnStatus,d.deliveryOutcomeStatus,d.resolutionVersion],['11000','1000','0','0','1000','REJECTED_PENDING_RETURN','FULLY_RESOLVED','1']);
  assert.equal(H.ok(await C.get('FINANCE',wh+'/signatures/'+prior.id+'/financial-preview')).item.status,'STALE_SOURCE');
  await H.expect(C.post('FINANCE',wh+'/signatures/'+prior.id+'/post',x.signPostBody(s)),409);
  await H.expect(C.post('WAREHOUSE',wh+'/dispatches/'+dispatch+'/signatures',{...signBody(d,[[d.allocations[1],1]]),expectedResolutionVersion:'0'}),409);
  H.ok(await C.post('OWNER',wh+'/signatures/'+prior.id+'/void',{expectedVersion:'2',reason:'STALE_SOURCE'}));
  const replay=await signPost(oldSig,source,oldKey);assert(replay.replayed);assert.equal(replay.receivableId,oldResult.receivableId);
  const replayZero=H.ok(await C.post('FINANCE',wh+'/signatures/'+oldSig.id+'/post',{...x.signPostBody(source),expectedResolutionVersion:'0'},oldKey));assert.equal(replayZero.receivableId,oldResult.receivableId);
  const refusal=await rsource(fr);assert.equal(refusal.remainingReturnBaseQtyE3,'1000');assert(!JSON.stringify(refusal).includes('costCents'));
 });
 await t.test('[示例] actual return at original lot, separate reviewer and warehouse posting; typed quarantine asset and original books',async()=>{
  const s=await src(dispatch),rs=await rsource(fr),b=returnBody(s,rs,[[rs.allocations[0],1000]]);
  const path=wh+'/refusals/'+fr.id+'/returns';
  for(const role of ['OWNER','FINANCE','ADMIN','PURCHASER','SALESPERSON'])await H.expect(C.post(role,path,b),404);
  await H.expect(C.post('WAREHOUSE',path,{...b,receivedAllocations:[{...b.receivedAllocations[0],lotId:u()}]}),422);
  await H.expect(C.post('WAREHOUSE',path,{...b,receivedAllocations:[{...b.receivedAllocations[0],returnedBaseQtyE3:'1001'}]}),422);
  const cancelled=await recordReturn(fr,b);H.ok(await C.post('WAREHOUSE',wh+'/rejected-returns/'+cancelled.id+'/cancel',{expectedVersion:'1',reason:'OTHER_REVIEW'}));const denied=await recordReturn(fr,b);H.ok(await C.post('OWNER',wh+'/rejected-returns/'+denied.id+'/reject',{expectedVersion:'1',reason:'PROOF_NOT_CONFIRMED'}));
  rr=await recordReturn(fr,b);assert.equal(rr.status,'PENDING');assert.deepEqual(await finances(db),orig);
  await approveReturn(rr);const q=H.ok(await C.get('DUAL',wh+'/rejected-returns/'+rr.id)).item;assert.equal(q.workflowState,'READY_FOR_WAREHOUSE_POST');assert(q.canPost);assert.deepEqual(await finances(db),orig);
  for(const role of ['OWNER','FINANCE','WAREHOUSE'])await H.expect(C.post(role,wh+'/rejected-returns/'+rr.id+'/post',x.returnPostBody(s)),404);
  const baseline=await snap(db,[...books,...outcomes]);
  for(const point of ['rejected_return_posting','rejected_return_post_line','journal_line','journal_event','rejected_return_event','rejected_return_command','idempotency','outbox','posting_event']){
   const original=db.transaction;let tripped=false;
   try{db.transaction=function(work){return original.call(this,tx=>{const execute=tx.execute;tx.execute=async function(st){const result=await execute.call(this,st);if(!tripped&&st.sqlite.startsWith('INSERT INTO '+point+'(')){tripped=true;throw Error('Simulated fixture interruption');}return result;};return work(tx);});};await H.expect(C.post('DUAL',wh+'/rejected-returns/'+rr.id+'/post',x.returnPostBody(s)),500);assert(tripped,point);}finally{db.transaction=original;}
   assert.deepEqual(await snap(db,[...books,...outcomes]),baseline,point);
  }
  const peer=await H.endpoint(AuthSessions.fixture(fixture.fork(),CONFIRM,x.rate,x.clock),store);
  const key=u();try{
   const responses=await Promise.all([C.post('DUAL',wh+'/rejected-returns/'+rr.id+'/post',x.returnPostBody(s),key,'MINI',ep),C.post('DUAL',wh+'/rejected-returns/'+rr.id+'/post',x.returnPostBody(s),key,'MINI',peer)]);
   assert.deepEqual(responses.map(r=>r.status),[200,200]);assert.deepEqual(responses.map(r=>r.data.replayed).sort(),[false,true]);post=responses[0].data;
   assert.equal(responses[0].data.postingId,responses[1].data.postingId);assert.deepEqual(responses[0].data.returnedLayers,responses[1].data.returnedLayers);
  }finally{await peer.app.close();}
  assert.equal(post.returnedLayers.length,1);layer=post.returnedLayers[0].returnedLayerId;assert.equal((await returnPost(rr,s,key)).postingId,post.postingId);await H.expect(C.post('DUAL',wh+'/rejected-returns/'+rr.id+'/post',{...x.returnPostBody(s),expectedVersion:'1'},key),409);
  assert.deepEqual(await finances(db),f(5501,5501,3200,0,5501,2301,14000,0));
  const d=await src(dispatch);assert.deepEqual([d.signedBaseQtyE3,d.rejectedBaseQtyE3,d.returnedBaseQtyE3,d.remainingInTransitBaseQtyE3,d.returnStatus,d.resolutionVersion,d.outcomeVersion],['11000','1000','1000','0','ALL_REJECTED_RETURNED','2','3']);
  const hist=H.ok(await C.get('OWNER',wh+'/return-quarantine-layers/'+layer)).item;assert.deepEqual([hist.returnedLayerId,hist.lotId,hist.returnedBaseQtyE3,hist.costCents,hist.qualityState,hist.isSellable],[layer,rs.allocations[0].lotId,'1000','300','QUARANTINE_RETURNED_INELIGIBLE',false]);
  assert(!Object.hasOwn(H.ok(await C.get('WAREHOUSE',wh+'/return-quarantine-layers/'+layer)).item,'costCents'));
  await H.expect(C.get('SALESPERSON',wh+'/return-quarantine-layers/'+layer),404);
  const inv=H.ok(await C.get('OWNER',wh+'/inventory-positions/'+sku)).item;
  assert.deepEqual([inv.originalQualifiedBucketOnHandBaseQtyE3,inv.originalQuarantineBucketOnHandBaseQtyE3,inv.returnedQuarantineOnHandBaseQtyE3,inv.onHandBaseQtyE3,inv.onHandCostCents,inv.currentEligibilityEvaluated],['8000','5000','1000','14000','3200',false]);
  const candidates=H.ok(await C.get('WAREHOUSE',wh+'/fefo-candidates/'+sku+'?qtyE3=9000'));assert.equal(candidates.allocatedBaseQtyE3,'8000');assert(!candidates.allocations.some(a=>a.layerId===layer));
  assert.equal((await src(dispatch)).signedBaseQtyE3,'11000');
 });
 await t.test('[示例] same actual source signature/refusal normal race and stale closure; current participant readiness',async()=>{
  const d=await send(await hold(await sale(1000),1000),1000),s=await src(d),a=s.allocations[0],sg=await sign(d,signBody(s,[[a,1000]]));await approveSign(sg);const rf=await refuse(d,refuseBody(s,[[a,1000]]));
  const peer=await H.endpoint(AuthSessions.fixture(fixture.fork(),CONFIRM,x.rate,x.clock),store);
  try{
   const res=await Promise.all([C.post('FINANCE',wh+'/signatures/'+sg.id+'/post',x.signPostBody(s),u(),'MINI',ep),C.post('OWNER',wh+'/refusals/'+rf.id+'/confirm',{expectedVersion:'1',manualProofReviewed:true},u(),'MINI',peer)]);
   assert.deepEqual(res.map(r=>r.status).sort(),[200,409]);const current=await src(d);assert.equal(BigInt(current.signedBaseQtyE3)+BigInt(current.rejectedBaseQtyE3),1000n);
   if(res[0].status===200)H.ok(await C.post('OWNER',wh+'/refusals/'+rf.id+'/reject',{expectedVersion:'1',reason:'STALE_SOURCE'}));
   else H.ok(await C.post('OWNER',wh+'/signatures/'+sg.id+'/void',{expectedVersion:'2',reason:'STALE_SOURCE'}));
  }finally{await peer.app.close();}
  const other=await send(await hold(await sale(1000),1000),1000),s2=await src(other),r=await refuse(other,refuseBody(s2,[[s2.allocations[0],1000]]));await confirm(r);const fs=await rsource(r),req=await recordReturn(r,returnBody(await src(other),fs,[[fs.allocations[0],1000]]));await approveReturn(req);
  await db.transaction(tx=>tx.execute(sql`UPDATE app_user SET enabled=0 WHERE org_id=${p.org} AND id=${p.user.OWNER}`));
  try{const detail=H.ok(await C.get('DUAL',wh+'/rejected-returns/'+req.id)).item;assert.equal(detail.workflowState,'PARTICIPANT_REVIEW_REQUIRED');assert.equal(detail.canPost,false);await H.expect(C.post('DUAL',wh+'/rejected-returns/'+req.id+'/post',x.returnPostBody(await src(other))),422);}
  finally{await db.transaction(tx=>tx.execute(sql`UPDATE app_user SET enabled=1 WHERE org_id=${p.org} AND id=${p.user.OWNER}`));await x.relogin();}
  H.ok(await C.post('OWNER',wh+'/rejected-returns/'+req.id+'/void',{expectedVersion:'2',reason:'OTHER_REVIEW'}));assert.equal((await src(other)).returnedBaseQtyE3,'0');
 });
 await t.test('[示例] exact cost front/back both business orders and fixed zero-cost return',async()=>{
  // Existing real SKU2 has no stock; create only the actual tiny lot needed.
  for(const [idx,returnFirst] of [false,true].entries()){
   await stock(C,ep,p,m,'CB1-TINY-'+idx,2,20,'50000',false,{skuId:p.sku.k2,unitId:p.unit.kg2});
   const d=await send(await hold(await sale(2,'50000',p.sku.k2,p.unit.kg2),2),2);
   async function accept(){const s=await src(d),a=s.allocations[0],q=await sign(d,signBody(s,[[a,1]]));await approveSign(q);await signPost(q,s);}
   async function back(){let s=await src(d);const r=await refuse(d,refuseBody(s,[[s.allocations[0],1]]));await confirm(r);s=await src(d);const fr=await rsource(r),q=await recordReturn(r,returnBody(s,fr,[[fr.allocations[0],1]]));await approveReturn(q);await returnPost(q,s);}
   await (returnFirst?back():accept());await (returnFirst?accept():back());
   const [z]=await db.read(sql`SELECT (SELECT SUM(cost_cents) FROM delivery_signature_posting WHERE dispatch_id=${d}) AS signed,(SELECT SUM(cost_cents) FROM rejected_return_posting WHERE dispatch_id=${d}) AS returned`);assert.equal(BigInt(z.signed),1n);assert.equal(BigInt(z.returned),0n);
   assert.equal((await src(d)).remainingInTransitBaseQtyE3,'0');const [jr]=await db.read(sql`SELECT COUNT(*) AS n FROM journal_event j JOIN rejected_return_posting h ON h.posting_id=j.posting_id WHERE h.dispatch_id=${d}`);assert.equal(String(jr.n),'0');
  }
 });
 await t.test('[示例] multiple independent refusals and partial returns use one original OUT tail, no duplicated cent',async()=>{
  await stock(C,ep,p,m,'CB1-THREE',3,20,'33333',false,{skuId:p.sku.k2,unitId:p.unit.kg2});const d=await send(await hold(await sale(3,'50000',p.sku.k2,p.unit.kg2),3),3);
  let s=await src(d),a=s.allocations[0],sg=await sign(d,signBody(s,[[a,1]]));await approveSign(sg);await signPost(sg,s);
  const amounts=[],confirmed=[];
  const allFields=['dispatchedBaseQtyE3','signedBaseQtyE3','rejectedBaseQtyE3','returnedBaseQtyE3','rejectedPendingReturnBaseQtyE3','unresolvedBaseQtyE3','remainingInTransitBaseQtyE3','deliveryOutcomeStatus','returnStatus'];
  const ownFields=['refusedBaseQtyE3','refusalReturnedBaseQtyE3','remainingReturnBaseQtyE3'];
  async function check(q,global,local){
   for(const view of [await rsource(q),H.ok(await C.get('WAREHOUSE',wh+'/refusals/'+q.id)).item]){
    assert.deepEqual(allFields.map(k=>view[k]),global);assert.deepEqual(allFields.map(k=>view.allocations[0][k]),global);
    assert.deepEqual(ownFields.map(k=>view[k]),local);assert.deepEqual(ownFields.map(k=>view.allocations[0][k]),local);
    assert(!JSON.stringify(view).match(/costCents|grossCents|taxCents/i));
   }
  }
  for(let i=0;i<2;i++){
   s=await src(d);const r=await refuse(d,refuseBody(s,[[a,1]]));await confirm(r);confirmed.push(r);s=await src(d);
   const global=['3','1',String(i+1),String(i),'1',String(1-i),String(2-i),i===0?'PARTIALLY_RESOLVED':'FULLY_RESOLVED',i===0?'REJECTED_PENDING_RETURN':'PARTIALLY_RETURNED'];
   await check(r,global,['1','0','1']);if(i===1)await check(confirmed[0],global,['1','1','0']);
   const fr=await rsource(r),q=await recordReturn(r,returnBody(s,fr,[[fr.allocations[0],1]]));await approveReturn(q);const p=await returnPost(q,s);const [rec]=await db.read(sql`SELECT cost_cents,before_qty,after_qty FROM rejected_return_post_line WHERE request_id=${q.id}`);amounts.push([BigInt(rec.cost_cents),BigInt(rec.before_qty),BigInt(rec.after_qty)]);assert(p.postingId);
  }
  for(const r of confirmed)await check(r,['3','1','2','2','0','0','0','FULLY_RESOLVED','ALL_REJECTED_RETURNED'],['1','1','0']);
  assert.deepEqual(amounts,[[0n,0n,1n],[1n,1n,2n]]);assert.equal((await src(d)).remainingInTransitBaseQtyE3,'0');
 });
 await t.test('[示例] one confirmed refusal receives two physically separate partial returns with independent approvals',async()=>{
  const d=await send(await hold(await sale(3000),3000),3000),s=await src(d),r=await refuse(d,refuseBody(s,[[s.allocations[0],3000,'QUALITY_EXCEPTION']]));await confirm(r);
  let latest=await src(d),f0=await rsource(r),first=await recordReturn(r,returnBody(latest,f0,[[f0.allocations[0],1000]]));await approveReturn(first);await returnPost(first,latest);
  latest=await src(d);const f1=await rsource(r);assert.deepEqual([f1.refusedBaseQtyE3,f1.refusalReturnedBaseQtyE3,f1.remainingReturnBaseQtyE3,latest.rejectedPendingReturnBaseQtyE3,latest.remainingInTransitBaseQtyE3,latest.returnStatus],['3000','1000','2000','2000','2000','PARTIALLY_RETURNED']);
  assert.deepEqual([f1.allocations[0].returnedBaseQtyE3,f1.allocations[0].refusalReturnedBaseQtyE3,f1.allocations[0].remainingReturnBaseQtyE3],['1000','1000','2000']);
  const next=await recordReturn(r,returnBody(latest,f1,[[f1.allocations[0],2000]])),other=await recordReturn(r,returnBody(latest,f1,[[f1.allocations[0],2000]]));await approveReturn(next);await approveReturn(other);
  const peer=await H.endpoint(AuthSessions.fixture(fixture.fork(),CONFIRM,x.rate,x.clock),store);
  try{const candidates=[[next,'DUAL',ep,u()],[other,'BUYER2',peer,u()]],responses=await Promise.all(candidates.map(([q,role,endpoint,key])=>C.post(role,wh+'/rejected-returns/'+q.id+'/post',x.returnPostBody(latest),key,'MINI',endpoint)));
   assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);const win=responses[0].status===200?0:1,lose=1-win,[q,role,endpoint,key]=candidates[win];
   const replay=H.ok(await C.post(role,wh+'/rejected-returns/'+q.id+'/post',x.returnPostBody(latest),key,'MINI',endpoint));assert(replay.replayed);assert.equal(replay.postingId,responses[win].data.postingId);
   H.ok(await C.post('OWNER',wh+'/rejected-returns/'+candidates[lose][0].id+'/void',{expectedVersion:'2',reason:'STALE_SOURCE'}));
  }finally{await peer.app.close();}
  const end=await src(d);assert.deepEqual([end.returnStatus,end.unresolvedBaseQtyE3,end.returnedBaseQtyE3,end.remainingInTransitBaseQtyE3],['ALL_REJECTED_RETURNED','0','3000','0']);
  const [rows]=await db.read(sql`SELECT COUNT(*) AS n,SUM(qty_e3) AS qty,SUM(cost_cents) AS c FROM rejected_return_posting WHERE refusal_id=${r.id}`);assert.equal(String(rows.n),'2');assert.equal(String(rows.qty),'3000');
  const [orig]=await db.read(sql`SELECT cost_cents FROM stock_dispatch WHERE id=${d}`);assert.equal(BigInt(rows.c),BigInt(orig.cost_cents));
 });
 await t.test('[示例] exact offline 20 restore includes true refusal, return, old AR, V4 originals and current inventory',async()=>{
  const manifest=await buildEvidenceManifest(db,store,CONFIRM),balance=await finances(db),before=await snap(db,[...books,...outcomes]);
  assert.equal(manifest.schema.length,20);assert.notEqual(manifest.outcomeWaterpoint,'');const target=await fixture.cloneDatabaseForDispatchRestore(CONFIRM);let other;
  try{await restoreEvidenceFixture(db,store,target.db,target.evidenceStore,manifest,CONFIRM);assert.deepEqual(await snap(target.db,[...books,...outcomes]),before);assert.deepEqual(await finances(target.db),balance);
   for(const a of manifest.objects)assert.deepEqual(await readRaw(target.evidenceStore,a),await readRaw(store,a));
   other=await H.endpoint(AuthSessions.fixture(target.db,CONFIRM,randomBytes(32)),target.evidenceStore);const tk={};await D.login(other,p,tk,['OWNER','WAREHOUSE']);const c=D.clients(other,tk);
   assert.equal(H.ok(await c.get('OWNER',wh+'/return-quarantine-layers/'+layer)).item.costCents,'300');assert.equal(H.ok(await c.get('WAREHOUSE',wh+'/signature-sources/'+dispatch)).item.remainingInTransitBaseQtyE3,'0');assert.equal(H.ok(await c.get('OWNER',wh+'/inventory-positions/'+sku)).item.returnedQuarantineOnHandBaseQtyE3,'4000'); // original golden 1000 plus the separate two-part 3000 return.
   const old=await create({throughDeliverySignature:true});try{await assert.rejects(restoreEvidenceFixture(db,store,old.db,old.evidenceStore,manifest,CONFIRM));}finally{await old.close();}
  }finally{if(other)await other.app.close();await target.close();}
  assert.deepEqual(await finances(db),balance);
 });
 await t.test('[示例] expired real returned goods remain quarantine, future business clock is explicit and no price/AR change',async()=>{
  await stock(C,ep,p,m,'CB1-EXPIRY',1000,8,'20000',false,{skuId:p.sku.k2,unitId:p.unit.kg2});const d=await send(await hold(await sale(1000,'50000',p.sku.k2,p.unit.kg2),1000),1000);const s=await src(d),future=Date.now()+9*86400000;
  const service=new DeliveryOutcomes(svc,store,()=>future),reads=new DeliveryOutcomeReads(svc,()=>future),auth=r=>({channel:'MINI',token:tokens[r+':MINI']});
  const body={...refuseBody(s,[[s.allocations[0],1000,'EXPIRY_EXCEEDED']]),actualRefusalDate:D.day(9)};
  const r=await service.mutate(auth('WAREHOUSE'),pid,w,'REFUSAL','REQUESTED',d,body,u(),u());await service.mutate(auth('OWNER'),pid,w,'REFUSAL','CONFIRMED',r.id,{expectedVersion:'1',manualProofReviewed:true},u(),u());
  await H.expect(C.get('WAREHOUSE',wh+'/refusal-sources/'+d),409);
  const v=(await reads.read(auth('WAREHOUSE'),pid,w,'RETURN_SOURCE',r.id)).item;const before=await finances(db);const back=await service.mutate(auth('WAREHOUSE'),pid,w,'RETURN','REQUESTED',r.id,{...returnBody({...s,resolutionVersion:'1'},v,[[v.allocations[0],1000]]),actualReturnDate:D.day(9)},u(),u());
  await service.mutate(auth('OWNER'),pid,w,'RETURN','APPROVED',back.id,{expectedVersion:'1',manualProofReviewed:true},u(),u());const postingService=new DeliveryOutcomes(svc,store,()=>future+86400000),posted=await postingService.mutate(auth('DUAL'),pid,w,'RETURN','POSTED',back.id,{expectedVersion:'2',expectedSettlementVersion:'0',expectedResolutionVersion:'1',manualProofReviewed:true},u(),u());
  assert.equal(posted.qualityState,'QUARANTINE_RETURNED_INELIGIBLE');assert.equal(posted.isSellable,false);assert.equal(posted.actualReturnDate,D.day(9));assert.equal(posted.businessDay,D.day(10));const after=await finances(db);assert.equal(after.ar,before.ar);assert.equal(after.ap,before.ap);assert.equal(after.cogs,before.cogs);assert.equal(after.revenue,before.revenue);assert.equal(after.asset,before.asset+200n);assert.equal(after.transit,before.transit-200n);
 });
}
async function readRaw(store,a){return store.readVerified(a);}
