import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {URLSearchParams} from 'node:url';
import {buildApp} from '../../apps/api/dist/app.js';
import {AuthSessions,ReceiptArrivals,ACTION_CODES,ROLE_CODES,definition,sql,fieldBigInt,recordFoundationPosting,buildEvidenceManifest,restoreEvidenceFixture} from '../../packages/db/dist/index.js';
import {featureFixtureHelpers as H} from './purchase-order-suite.mjs';
const CONFIRM='ISOLATED_TEST_ONLY',u=()=>randomUUID();
const root=(p,w)=>'/api/v1/core/projects/'+p+'/warehouses/'+w;
const dates=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'});
function day(offset=0){return new Date(new Date(dates.format(new Date())+'T00:00:00Z').getTime()+offset*86400000).toISOString().slice(0,10);}
const staticSql=q=>({sqlite:q,postgres:q,values:[]});
const tables=['receipt_arrival','receipt_arrival_revision','receipt_arrival_revision_line','receipt_arrival_event','receipt_arrival_command','receipt_arrival_report_ref','receipt_arrival_fact','receipt_source_guard','production_lot'];
const counts=async db=>Promise.all(tables.map(async name=>fieldBigInt((await db.read(staticSql('SELECT COUNT(*) AS n FROM '+name)))[0].n)));
function narrow(r){
  const walk=o=>{if(o&&typeof o==='object')for(const [k,v] of Object.entries(o)){
    assert(!/(price|cents|amount|cost|tax|profit|documentNo|issuer|attachment|sha256|objectKey|password|token)/i.test(k),'private/price field '+k);
    walk(v);
  }};walk(r);return r;
}
function httpClients(ep,tokens){
  const headers=(r,ch='WEB',write=false,target=ep)=>H.auth(tokens[r+':'+ch],ch,target,write);
  return {get:(r,path,ch='WEB',target=ep)=>H.http(target,'GET',path,headers(r,ch,false,target)),
    post:(r,path,body,key=u(),ch='WEB',target=ep,extra={})=>H.http(target,'POST',path,{...headers(r,ch,true,target),'idempotency-key':key,...extra},body),headers};
}
async function loginRoles(ep,p,tokens,roles){for(const r of roles)for(const ch of ['WEB','MINI'])tokens[r+':'+ch]=await H.login(ep,p,r,ch);}
function poBody(p,opts={}){
  const {skuId=p.sku.k1,unitId=p.unit.kg1,qtyE3='10000',expectedManufacturerId=p.manufacturer.m1,...h}=opts;
  return H.po(p,{...h,lines:[{skuId,unitId,qtyE3,expectedUnitVersion:'1',purchasePriceE4:'22500',taxRateBps:'1300',expectedManufacturerId}]});
}
async function approvePo(C,p,project=p.project.p1,options={},revise=false){
  const path=H.base(project),b=poBody(p,options);
  const draft=H.receive(await C.post('PURCHASER',path,b),1,1,'CREATED','DRAFT');
  let v=1,cv=1;
  if(revise){
    const old=H.ok(await C.get('PURCHASER',path+'/'+draft.id));
    H.receive(await C.post('PURCHASER',path+'/'+draft.id+'/revisions',{...b,expectedVersion:'1',lines:[{...b.lines[0],lineId:old.lines[0].lineId}]}),2,2,'REVISED','DRAFT');
    v=2;cv=2;
  }
  H.receive(await C.post('PURCHASER',path+'/'+draft.id+'/submit',{expectedVersion:String(v)}),v+1,cv,'SUBMIT','SUBMITTED');
  H.receive(await C.post('OWNER',path+'/'+draft.id+'/approve',{expectedVersion:String(v+1)},u(),'MINI'),v+2,cv,'APPROVE','APPROVED');
  const src=H.ok(await C.get('WAREHOUSE',root(project,b.warehouseId)+'/receipt-sources/'+draft.id));
  assert.equal(src.approvedContentVersion,String(cv));assert.equal(src.lines.length,1);
  return {id:draft.id,cv:String(cv),line:src.lines[0],supplierId:b.supplierId,project,warehouse:b.warehouseId};
}
function obs(p,po,opt={}){
  return {sourceLineId:po.line.sourceLineId,observedSkuId:po.line.skuId,baseUnitId:po.line.baseUnitId,baseUnitVersion:po.line.baseUnitVersion,
    arrivedBaseQtyE3:'8000',temporaryCustodyBaseQtyE3:'6000',immediateRejectedBaseQtyE3:'2000',rejectionReason:'DAMAGED_PACKAGING',
    actualManufacturerId:p.manufacturer.m1,batchNo:'[示例]批次-Café',productionDate:day(-7),endDate:day(7),endBoundary:'INCLUSIVE_DATE',...opt};
}
function payload(p,po,opts={},rootOptions={}){
  return {poId:po.id,expectedApprovedContentVersion:po.cv,observedSupplierId:po.supplierId,splits:[obs(p,po,opts)],...rootOptions};
}
const fullTemp=(qty,other={})=>({arrivedBaseQtyE3:String(qty),temporaryCustodyBaseQtyE3:String(qty),immediateRejectedBaseQtyE3:'0',rejectionReason:null,...other});
function rc(po){const r=root(po.project,po.warehouse);return {base:r+'/receipts',src:r+'/receipt-sources/'+po.id};}
async function create(C,p,po,options={},ch='WEB',body=null,key=u()){
  return H.receive(await C.post('WAREHOUSE',rc(po).base,body??payload(p,po,options),key,ch),1,1,'CREATED','DRAFT');
}
async function submit(C,po,a,v=1,ch='MINI',cv=1){return H.receive(await C.post('WAREHOUSE',rc(po).base+'/'+a.id+'/submit',{expectedVersion:String(v)},u(),ch),v+1,cv,'SUBMIT','SUBMITTED');}
async function approve(C,po,a,v=2,cv=1,extra={},key=u(),ch='WEB'){return H.receive(await C.post('OWNER',rc(po).base+'/'+a.id+'/approve',{expectedVersion:String(v),...extra},key,ch),v+1,cv,'APPROVE','APPROVED');}
async function actualReport(C,ep,p,project,batch,type='INSPECTION_REPORT',opts={}){
  const rawRoot='/api/v1/core/projects/'+project+'/evidence-attachments',records='/api/v1/core/projects/'+project+'/evidence-records';
  const pdf=H.examplePdf();
  const raw=H.ok(await H.http(ep,'POST',rawRoot,{...C.headers('PURCHASER','MINI',true),'idempotency-key':u(),'content-type':'application/pdf'},pdf));
  const doc=H.ok(await C.post('PURCHASER',records,{scopeKind:'PRODUCTION_BATCH',type,supplierId:p.supplier.s1,
    manufacturerId:p.manufacturer.m1,skuId:p.sku.k1,batchNo:batch,productionDate:day(-7),attachmentId:raw.id,documentNo:'[示例] 隔离报告',issuer:'[示例]签发主体',
    issuedOn:day(-5),validFrom:day(-5),endDate:day(5),endBoundary:'INCLUSIVE_DATE',applicableScope:'[示例]范围',...opts}));
  const path=records+'/'+doc.recordId+'/versions/1';return {doc,path,pdf,raw,ref:{type,recordId:doc.recordId,version:'1'}};
}
async function reviewReport(C,x){assert.equal(H.ok(await C.post('PURCHASER',x.path+'/submit',{expectedRevision:'1'})).revision,'2');
  assert.equal(H.ok(await C.post('ADMIN',x.path+'/approve',{expectedRevision:'2'},u(),'MINI')).revision,'3');}
export async function runArrivalSuite(t,fixture){
  const {db,evidenceStore}=fixture,p=H.plan(),tokens={},rate=randomBytes(32),clock=Date.now();let one,two,C,po,first,second,firstLot,proof,otherProof,quotaLoser;
  const svc=AuthSessions.fixture(db,CONFIRM,rate,()=>clock);
  t.after(async()=>{try{if(one)await one.app.close();if(two)await two.app.close();}finally{await fixture.close();}});
  await t.test('[示例] exact fresh 12 migration, no seed/permissions change, six authentic roles in both channels, default health-only',async()=>{
    const h=await db.read(sql`SELECT migration_name FROM _prisma_migrations ORDER BY migration_name`);
    assert.equal(h.length,29);assert.equal(h[28].migration_name,'20261230002900_delivery_picking_internal_trips');assert.equal(h[27].migration_name,'20261230002800_intake_source_and_confirmed_drafts');assert.equal(h[26].migration_name,'20261230002700_core_inventory_count');assert.equal(h[25].migration_name,'20261230002600_core_quarantine_recheck');assert.equal(h[24].migration_name,'20261230002500_smart_text_intake');assert.equal(h[23].migration_name,'20261230002400_delivery_price_and_order_draft');assert.equal(h[22].migration_name,'20261230002300_core_invoice_matching_project_ledger');assert.equal(h[21].migration_name,'20261230002200_core_cash_registration_allocation');assert.equal(h[20].migration_name,'20261230002100_core_signed_return_and_red_correction');assert.equal(h[19].migration_name,'20261230002000_core_delivery_reject_return_quarantine');assert.equal(h[18].migration_name,'20261230001900_core_delivery_signature_receivable');assert.equal(h[16].migration_name,'20261230001700_core_stock_reservation');assert.equal(h[17].migration_name,'20261230001800_core_stock_dispatch_transit');assert.equal(h[15].migration_name,'20261230001600_core_manual_sales_order');assert.equal(h[14].migration_name,'20261230001500_core_customer_grade');assert.equal(h[13].migration_name,'20261230001400_core_goods_receipt_posting');assert.equal(h[12].migration_name,'20261230001300_core_receipt_disposition');assert.equal(h[10].migration_name,'20261230001100_core_feature_configuration');assert.equal(h[11].migration_name,'20261230001200_core_receipt_arrival');
    assert.deepEqual(await counts(db),Array(9).fill(0n));
    assert.deepEqual((await db.read(sql`SELECT code FROM permission ORDER BY code`)).map(r=>r.code),[...ACTION_CODES].sort());
    assert.deepEqual((await db.read(sql`SELECT role_code,permission_code FROM role_permission ORDER BY role_code,permission_code`)).map(x=>x.role_code+':'+x.permission_code),ACTION_CODES.flatMap(a=>definition(a).roles.map(r=>r+':'+a)).sort());
    const base=buildApp();try{assert.equal((await base.inject({method:'GET',url:root(p.project.p1,p.warehouse.w1)+'/receipts'})).statusCode,404);}finally{await base.close();}
    await H.seed(db,p);
    // Real dual-role reviewer/warehouse maker, to prove same-person no self-approval.
    await db.transaction(async tx=>{
      await tx.execute(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${p.org},${p.user.DUAL},'WAREHOUSE')`);
      await tx.execute(sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${p.org},${p.user.DUAL},'WAREHOUSE',${p.project.p1})`);
      await tx.execute(sql`INSERT INTO warehouse_member(org_id,user_id,role_code,warehouse_id) VALUES(${p.org},${p.user.DUAL},'WAREHOUSE',${p.warehouse.w1})`);
    });
    await H.credentials(db,p);await H.seedPosting(db,p);
    one=await H.endpoint(svc,evidenceStore);two=await H.endpoint(AuthSessions.fixture(fixture.fork(),CONFIRM,rate,()=>clock));
    await loginRoles(one,p,tokens,[...ROLE_CODES,'MIXED','ONLY_PROJECT','FOREIGN_OWNER','BUYER2','DUAL']);C=httpClients(one,tokens);
    for(const role of ROLE_CODES)for(const ch of ['WEB','MINI'])assert.equal(H.ok(await C.get(role,'/api/v1/auth/'+ch.toLowerCase()+'/me',ch)).userId,p.user[role]);
  });
  await t.test('[示例] actual approved source revision only, two-channel same-role project+warehouse scope, count and all four roles without prices',async()=>{
    po=await approvePo(C,p,p.project.p1,{},true);
    const base=root(po.project,po.warehouse)+'/receipt-sources';
    for(const role of ['OWNER','FINANCE','PURCHASER','WAREHOUSE'])for(const ch of ['WEB','MINI']){
      const summary=narrow(H.ok(await C.get(role,base,ch)));assert.equal(summary.total,'1');assert.equal(summary.items[0].id,po.id);
      const d=narrow(H.ok(await C.get(role,rc(po).src,ch)));assert.equal(d.lines[0].allowedBaseQtyE3,'10000');assert.equal(d.lines[0].remainingBaseQtyE3,'10000');assert.equal(d.lines[0].baseUnitId,p.unit.kg1);assert.equal(d.approvedContentVersion,'2');
    }
    for(const role of ['ADMIN','SALESPERSON','MIXED','ONLY_PROJECT','FOREIGN_OWNER'])for(const ch of ['WEB','MINI'])await H.expect(C.get(role,rc(po).src,ch),404);
    await H.expect(C.get('OWNER',root(po.project,p.warehouse.w2)+'/receipt-sources/'+po.id),404);
    await H.expect(C.get('OWNER',root(p.project.p2,po.warehouse)+'/receipt-sources/'+po.id),404);
    await H.expect(C.get('OWNER',base+'/'+p.legacy),404);
    assert.equal(H.ok(await C.get('OWNER',base+'?limit=1&after='+po.id)).items.length,0);
    assert.equal(H.ok(await C.get('OWNER',base+'?limit=1&after='+po.id)).total,'1');
    await H.expect(C.get('OWNER',rc(po).src+'?bogus=true'),400);
  });
  await t.test('[示例] true explicit source identity and qty boundaries; Web CSRF, mixed Mini, only warehouse can record',async()=>{
    const b=payload(p,po);
    for(const r of ['OWNER','FINANCE','ADMIN','PURCHASER','SALESPERSON','FOREIGN_OWNER','MIXED'])await H.expect(C.post(r,rc(po).base,b),404);
    for(const wrong of [
      {...b,observedSupplierId:null},{...b,observedSupplierId:p.supplier.s2},
      {...b,splits:[obs(p,po,{observedSkuId:p.sku.k2})]},
      {...b,splits:[obs(p,po,{baseUnitId:p.unit.kg2})]},
      {...b,splits:[obs(p,po,{baseUnitVersion:'2'})]},
    ]){
      const rejected=await H.expect(C.post('WAREHOUSE',rc(po).base,wrong),422);
      assert.equal(rejected.data.code,'SOURCE_MISMATCH');assert.equal(rejected.data.message,'来源与已批准计划不符，请先隔离待核；本次未登记');assert.deepEqual(Object.keys(rejected.data).sort(),['code','message','requestId']);
    }
    const absent=await H.expect(C.post('WAREHOUSE',rc(po).base,{...b,splits:[obs(p,po,{sourceLineId:u()})]}),404);assert.notEqual(absent.data.code,'SOURCE_MISMATCH');
    await H.expect(C.post('WAREHOUSE',rc(po).base,{...b,observedSupplierId:null,splits:[obs(p,po,{sourceLineId:u()})]}),404);
    const otherScope=await H.expect(C.post('WAREHOUSE',root(po.project,p.warehouse.w2)+'/receipts',{...b,observedSupplierId:null}),404);assert.notEqual(otherScope.data.code,'SOURCE_MISMATCH');
    const wrongRole=await H.expect(C.post('PURCHASER',rc(po).base,{...b,observedSupplierId:null}),404);assert.notEqual(wrongRole.data.code,'SOURCE_MISMATCH');
    await H.expect(C.post('WAREHOUSE',rc(po).base,{...b,splits:[obs(p,po,{temporaryCustodyBaseQtyE3:'6001'})]}),422);
    const extra=await H.expect(C.post('WAREHOUSE',rc(po).base,{...b,splits:[obs(p,po,fullTemp('10001'))]}),422);
    assert.equal(extra.data.code,'ALLOWANCE_EXCEEDED');assert.equal(extra.data.message,'超出批准剩余到货额度，请隔离超量待核；本次未登记');assert.deepEqual(Object.keys(extra.data).sort(),['code','message','requestId']);
    await H.expect(C.post('WAREHOUSE',rc(po).base,{...b,expectedApprovedContentVersion:'1'}),409);
    await H.expect(C.post('WAREHOUSE',rc(po).base,{...b,splits:[{...b.splits[0],purchasePriceE4:'123'}]}),400);
    await H.expect(C.post('WAREHOUSE',rc(po).base,b,u(),'WEB',one,{'x-csrf-token':'invalid'}),403);
    await H.expect(C.post('WAREHOUSE',rc(po).base,b,u(),'MINI',one,{'x-csrf-token':'bad'}),403);
    assert.deepEqual(await counts(db),Array(9).fill(0n));
  });
  await t.test('[示例] real two report types exact non-draft refs; hidden draft, wrong batch/date/type and other project denied, no raw escalation',async()=>{
    const b=obs(p,po);proof=await actualReport(C,one,p,po.project,b.batchNo);otherProof=await actualReport(C,one,p,po.project,b.batchNo,'CONFORMITY_CERTIFICATE');
    const refList=[proof.ref,otherProof.ref];
    const section=rc(po).src+'/lines/'+po.line.sourceLineId,manufacturer=section+'/manufacturer-options?approvedContentVersion='+po.cv;
    const q=(batchNo=b.batchNo,actualManufacturerId=b.actualManufacturerId)=>section+'/report-options?'+new URLSearchParams({approvedContentVersion:po.cv,actualManufacturerId,batchNo,productionDate:b.productionDate});
    const makerList=H.ok(await C.get('WAREHOUSE',manufacturer+'&limit=1'));
    assert.equal(makerList.items.length,1);
    const next=H.ok(await C.get('WAREHOUSE',manufacturer+'&limit=200&after='+makerList.items[0].manufacturerId));
    const allMakers=[...makerList.items,...next.items];assert.equal(String(allMakers.length),makerList.total);
    assert.ok(allMakers.some(x=>x.manufacturerId===p.manufacturer.m1&&x.matchesExpectedManufacturer===true&&x.requiresVariationReview===false));
    assert.deepEqual(H.ok(await C.get('WAREHOUSE',q())).items,[]);
    await H.expect(C.post('WAREHOUSE',rc(po).base,payload(p,po,{reports:refList})),404);
    await reviewReport(C,proof);await reviewReport(C,otherProof);
    const discoveryBefore=await counts(db),opts=H.ok(await C.get('WAREHOUSE',q(),'MINI')).items;
    assert.deepEqual(opts.map(x=>x.recordId).sort(),refList.map(x=>x.recordId).sort());
    for(const x of opts){assert.deepEqual(Object.keys(x).sort(),['recordId','version','type','documentNo','reviewState','dateState','notFoodSafetyApproval','physicalIntegrityNotRechecked'].sort());assert.equal(x.version,'1');assert.equal(x.reviewState,'APPROVED');assert.equal(x.dateState,'CURRENT_PERIOD');assert.equal(x.notFoodSafetyApproval,true);assert.equal(x.physicalIntegrityNotRechecked,true);}
    assert.deepEqual(H.ok(await C.get('WAREHOUSE',q('[示例]尚无符合报告的批次'))).items,[]);
    await H.expect(C.get('FINANCE',q()),404);await H.expect(C.get('OWNER',manufacturer),404);
    assert.deepEqual(await counts(db),discoveryBefore);
    for(const bad of [
      {batchNo:'[示例]错误批次',reports:[proof.ref]},
      {productionDate:day(-8),reports:[proof.ref]},
      {actualManufacturerId:p.manufacturer.m2,reports:[proof.ref]},
      {reports:[{...proof.ref,type:'CONFORMITY_CERTIFICATE'}]},
      {reports:[{...proof.ref,version:'9'}]},
      {reports:[{...proof.ref,recordId:u()}]},
    ])await H.expect(C.post('WAREHOUSE',rc(po).base,payload(p,po,bad)),404);
    await H.expect(C.get('WAREHOUSE',proof.path+'/download','MINI'),404);
    const k=u(),body=payload(p,po,{reports:refList});
    first=await create(C,p,po,{},'WEB',body,k);
    assert.equal(H.receive(await C.post('WAREHOUSE',rc(po).base,body,k,'MINI'),1,1,'CREATED','DRAFT').replayed,true);
    await H.expect(C.post('WAREHOUSE',rc(po).base,payload(p,po,{...fullTemp(1000),reports:refList}),k),409);
    const d=narrow(H.ok(await C.get('WAREHOUSE',rc(po).base+'/'+first.id)));
    assert.equal(d.splits[0].reports.length,2);for(const ref of d.splits[0].reports){assert.deepEqual(Object.keys(ref).sort(),['recordId','version','type','recordedReviewState','physicalIntegrityNotRechecked','notFoodSafetyApproval'].sort());assert.equal(ref.version,'1');assert.equal(ref.recordedReviewState,'APPROVED');assert.equal(ref.physicalIntegrityNotRechecked,true);assert.equal(ref.notFoodSafetyApproval,true);}
    assert.equal(d.splits[0].lotId,null);
  });
  await t.test('[示例] returned review is not physical rejection; real draft revision, submit and independent approval, revoked report not proof of food safety',async()=>{
    const path=rc(po).base+'/'+first.id;
    await submit(C,po,first);
    const returned=H.receive(await C.post('OWNER',path+'/review-return',{expectedVersion:'2',reason:'SOURCE_OR_QUANTITY'}),3,1,'REVIEW_RETURN','DRAFT');
    assert.equal(returned.id,first.id);assert.equal(H.ok(await C.get('OWNER',path)).lastReviewReturnReason,'SOURCE_OR_QUANTITY');
    const d=H.ok(await C.get('WAREHOUSE',path)),oldSplit=d.splits[0].splitId;
    const revision={expectedVersion:'3',observedSupplierId:po.supplierId,splits:[obs(p,po,{splitId:oldSplit,reports:[proof.ref,otherProof.ref]})]};
    H.receive(await C.post('WAREHOUSE',path+'/revisions',revision),4,2,'REVISED','DRAFT');
    await submit(C,po,first,4,'MINI',2);
    // Later report revocation must not delete the physical observation nor rewrite its recorded state.
    H.ok(await C.post('ADMIN',proof.path+'/revoke',{expectedRevision:'3',reason:'INTEGRITY_CONCERN'}));
    const before=narrow(H.ok(await C.get('OWNER',rc(po).src)));assert.equal(before.lines[0].remainingBaseQtyE3,'10000');
    const key=u();await approve(C,po,first,5,2,{},key);
    assert.equal(H.receive(await C.post('OWNER',path+'/approve',{expectedVersion:'5'},key,'MINI'),6,2,'APPROVE','APPROVED').replayed,true);
    const approved=narrow(H.ok(await C.get('FINANCE',path,'MINI'))),line=approved.splits[0];firstLot=line.lotId;
    assert.equal(line.lotIdentityState,'IDENTIFIED');assert.match(firstLot,/^[0-9a-f-]{36}$/);assert.equal(line.expiryAtArrival,'CURRENT_AT_ARRIVAL');
    assert.equal(line.temporaryCustodyBaseQtyE3,'6000');assert.equal(line.immediateRejectedBaseQtyE3,'2000');assert.equal(approved.notOwnershipConfirmation,true);assert.equal(approved.notInventoryPosting,true);
    const historic=H.ok(await C.get('OWNER',path+'/revisions/1'));assert.equal(historic.currentStatus,'APPROVED');assert.equal(historic.splits[0].lotId,null);assert.equal(historic.splits[0].reports[0].recordedReviewState,'APPROVED');
    const rem=H.ok(await C.get('WAREHOUSE',rc(po).src)).lines[0];assert.equal(rem.confirmedArrivalBaseQtyE3,'8000');assert.equal(rem.confirmedCustodyBaseQtyE3,'6000');assert.equal(rem.confirmedRejectedBaseQtyE3,'2000');assert.equal(rem.remainingBaseQtyE3,'2000');
    await H.expect(C.post('OWNER',path+'/approve',{expectedVersion:'5'}),409);
    await H.expect(C.post('WAREHOUSE',path+'/revisions',revision),409);
  });
  await t.test('[示例] two separate actual submitted receipts contend across handles; one 2kg success, other 422; rejection consumes original cap',async()=>{
    const x=await create(C,p,po,fullTemp(2000,{batchNo:'[示例]批次-Cafe\u0301'}),'MINI');
    const y=await create(C,p,po,fullTemp(2000,{batchNo:'[示例]批次-Café'}),'WEB');
    await submit(C,po,x);await submit(C,po,y);
    const path=rc(po).base;
    const r=await Promise.all([C.post('OWNER',path+'/'+x.id+'/approve',{expectedVersion:'2'},u(),'WEB',one),C.post('DUAL',path+'/'+y.id+'/approve',{expectedVersion:'2'},u(),'MINI',two)]);
    assert.deepEqual(r.map(x=>x.status).sort(),[200,422]);assert.equal(r.find(x=>x.status===422).data.code,'ALLOWANCE_EXCEEDED');second=r[0].status===200?x:y;quotaLoser=r[0].status===200?y:x;
    const d=H.ok(await C.get('OWNER',path+'/'+second.id));assert.equal(d.splits[0].lotId,firstLot);
    const rem=H.ok(await C.get('WAREHOUSE',rc(po).src)).lines[0];assert.equal(rem.remainingBaseQtyE3,'0');assert.equal(rem.confirmedArrivalBaseQtyE3,'10000');
    await H.expect(C.post('WAREHOUSE',path,payload(p,po,fullTemp(1))),422);
    const q=await db.read(sql`SELECT COUNT(*) AS n FROM production_lot WHERE org_id=${p.org} AND batch_no=${obs(p,po).batchNo}`);assert.equal(fieldBigInt(q[0].n),1n);
  });
  await t.test('[示例] same physical company lot across project is exact, differing date/expiry only generic current conflict; wrong-report project denied',async()=>{
    const alt=await approvePo(C,p,p.project.p2,{qtyE3:'50000'});
    await H.expect(C.post('WAREHOUSE',rc(alt).base,payload(p,alt,fullTemp(1,{reports:[proof.ref]}))),404);
    for(const [changes,status,lot] of [
      [{},'IDENTIFIED',firstLot],
      [{productionDate:day(-8)},'LOT_CONFLICT',null],
      [{endDate:day(8)},'LOT_CONFLICT',null],
      [{actualManufacturerId:null},'MANUFACTURER_UNKNOWN',null],
      [{actualManufacturerId:p.manufacturer.m2},'VARIATION_REQUIRED',null],
      [{batchNo:null},'BATCH_UNKNOWN',null],
      [{productionDate:null},'DATE_UNKNOWN',null],
      [{productionDate:day(1)},'DATE_INCONSISTENT',null],
    ]){
      const a=await create(C,p,alt,fullTemp(1,changes));await submit(C,alt,a);await approve(C,alt,a);
      const d=narrow(H.ok(await C.get('OWNER',rc(alt).base+'/'+a.id))),l=d.splits[0];assert.equal(l.lotIdentityState,status);assert.equal(l.lotId,lot);
      if(status==='LOT_CONFLICT')assert.equal(l.productionDate,changes.productionDate??day(-7));
    }
    const expired=await create(C,p,alt,fullTemp(1,{batchNo:'[示例]过期批',productionDate:day(-10),endDate:day(-1)}));
    await submit(C,alt,expired);await approve(C,alt,expired);
    const e=H.ok(await C.get('OWNER',rc(alt).base+'/'+expired.id)).splits[0];assert.equal(e.expiryAtArrival,'EXPIRED_AT_ARRIVAL');assert.equal(e.lotIdentityState,'IDENTIFIED');assert(e.lotId);assert.equal(e.notFoodSafetyApproval,true);
  });
  await t.test('[示例] actual independent same-owner/warehouse role self-review denied, multisplit source allowance and immutable anchor removal',async()=>{
    const q=await approvePo(C,p,p.project.p1,{qtyE3:'10'}),path=rc(q).base;
    const splitA=obs(p,q,fullTemp(6,{batchNo:'[示例]拆分A'})),splitB=obs(p,q,fullTemp(5,{batchNo:'[示例]拆分B'}));
    const b=payload(p,q,{}, {splits:[splitA,splitB]});
    await H.expect(C.post('DUAL',path,b),422);
    const draft=H.receive(await C.post('DUAL',path,{...b,splits:[splitA,{...splitB,...fullTemp(4)}]}),1,1,'CREATED','DRAFT');
    const detail=H.ok(await C.get('DUAL',path+'/'+draft.id)),old=detail.splits[0].splitId,retired=detail.splits[1].splitId;
    H.receive(await C.post('DUAL',path+'/'+draft.id+'/revisions',{expectedVersion:'1',observedSupplierId:q.supplierId,splits:[{...splitA,splitId:old}]}),2,2,'REVISED','DRAFT');
    await H.expect(C.post('DUAL',path+'/'+draft.id+'/revisions',{expectedVersion:'2',observedSupplierId:q.supplierId,splits:[{...splitB,splitId:retired}]}),422);
    H.receive(await C.post('DUAL',path+'/'+draft.id+'/submit',{expectedVersion:'2'}),3,2,'SUBMIT','SUBMITTED');
    await H.expect(C.post('DUAL',path+'/'+draft.id+'/approve',{expectedVersion:'3'}),404);
    await H.expect(C.post('DUAL',path+'/'+draft.id+'/review-return',{expectedVersion:'3',reason:'OTHER_REVIEW'}),404);
    await approve(C,q,draft,3,2);
    assert.equal(H.ok(await C.get('OWNER',path+'/'+draft.id+'/revisions/1')).splits.length,2);
    assert.equal(H.ok(await C.get('OWNER',rc(q).src)).lines[0].remainingBaseQtyE3,'4');
  });
  await t.test('[示例] company lot concurrency across two distinct real project/source guards, NFC reuse and genuine differing date conflict',async()=>{
    const pa=await approvePo(C,p,p.project.p1,{qtyE3:'100'}),pb=await approvePo(C,p,p.project.p2,{qtyE3:'100'});
    for(const conflicting of [false,true]){
      const batch='[示例]并发批-'+(conflicting?'差异':'一致')+'-Café';
      const aa=await create(C,p,pa,fullTemp(1,{batchNo:batch})),bb=await create(C,p,pb,fullTemp(1,{batchNo:batch.replace('é','e\u0301'),productionDate:day(conflicting?-8:-7)}));
      await submit(C,pa,aa);await submit(C,pb,bb);
      const result=await Promise.all([C.post('OWNER',rc(pa).base+'/'+aa.id+'/approve',{expectedVersion:'2'},u(),'WEB',one),C.post('DUAL',rc(pb).base+'/'+bb.id+'/approve',{expectedVersion:'2'},u(),'MINI',two)]);
      assert.deepEqual(result.map(x=>x.status),[200,200]);
      const a=H.ok(await C.get('OWNER',rc(pa).base+'/'+aa.id)).splits[0],b=H.ok(await C.get('OWNER',rc(pb).base+'/'+bb.id)).splits[0];
      if(conflicting){assert.deepEqual([a.lotIdentityState,b.lotIdentityState].sort(),['IDENTIFIED','LOT_CONFLICT']);assert.equal((a.lotId===null?1:0)+(b.lotId===null?1:0),1);}
      else {assert.equal(a.lotIdentityState,'IDENTIFIED');assert.equal(b.lotIdentityState,'IDENTIFIED');assert.equal(a.lotId,b.lotId);}
      assert.equal(fieldBigInt((await db.read(sql`SELECT COUNT(*) AS n FROM production_lot WHERE org_id=${p.org} AND batch_no=${batch}`))[0].n),1n);
    }
    const caseA=await create(C,p,pa,fullTemp(1,{batchNo:'[示例]Case-01'})),caseB=await create(C,p,pb,fullTemp(1,{batchNo:'[示例]case-01'}));
    await submit(C,pa,caseA);await approve(C,pa,caseA);await submit(C,pb,caseB);await approve(C,pb,caseB);
    assert.notEqual(H.ok(await C.get('OWNER',rc(pa).base+'/'+caseA.id)).splits[0].lotId,H.ok(await C.get('OWNER',rc(pb).base+'/'+caseB.id)).splits[0].lotId);
  });
  await t.test('[示例] channel becomes inactive after approved plan, safe physical custody remains but no canonical; unplanned genuine manufacturer distinct identity',async()=>{
    const q=await approvePo(C,p,p.project.p1,{qtyE3:'100',expectedManufacturerId:null});
    const a=await create(C,p,q,fullTemp(1,{batchNo:'[示例]不确定厂家计划'}));
    await submit(C,q,a);
    await db.transaction(tx=>tx.execute(sql`UPDATE supplier_manufacturer SET status='INACTIVE',version=version+1 WHERE org_id=${p.org} AND supplier_id=${p.supplier.s1} AND manufacturer_id=${p.manufacturer.m1}`));
    await approve(C,q,a);
    const d=H.ok(await C.get('OWNER',rc(q).base+'/'+a.id)).splits[0];assert.equal(d.lotIdentityState,'CHANNEL_UNVERIFIED');assert.equal(d.lotId,null);assert.equal(d.temporaryCustodyBaseQtyE3,'1');
    await db.transaction(tx=>tx.execute(sql`UPDATE supplier_manufacturer SET status='ACTIVE',version=version+1 WHERE org_id=${p.org} AND supplier_id=${p.supplier.s1} AND manufacturer_id=${p.manufacturer.m1}`));
    const b=await create(C,p,q,fullTemp(1,{batchNo:'[示例]不确定厂家计划'}));await submit(C,q,b);await approve(C,q,b);
    assert.equal(H.ok(await C.get('OWNER',rc(q).base+'/'+b.id)).splits[0].lotIdentityState,'IDENTIFIED');
    const other=await approvePo(C,p,p.project.p1,{supplierId:p.supplier.s2,expectedManufacturerId:p.manufacturer.m2,qtyE3:'100'});
    const c=await create(C,p,other,fullTemp(1,{actualManufacturerId:p.manufacturer.m2,batchNo:'[示例]不确定厂家计划'}));await submit(C,other,c);await approve(C,other,c);
    const next=H.ok(await C.get('OWNER',rc(other).base+'/'+c.id)).splits[0];assert.equal(next.lotIdentityState,'IDENTIFIED');
    assert.notEqual(next.lotId,H.ok(await C.get('OWNER',rc(q).base+'/'+b.id)).splits[0].lotId);
  });
  await t.test('[示例] real captured trusted midnight across same actual session service, correction preserves occurrence while new split/date/source refused',async()=>{
    const q=await approvePo(C,p,p.project.p1,{qtyE3:'1000'});
    let time=Date.parse(day()+'T15:59:59.999Z');
    const service=new ReceiptArrivals(svc,()=>time),auth={channel:'MINI',token:tokens['WAREHOUSE:MINI'],csrfToken:undefined};
    const a=await service.mutate(auth,'CREATE',q.project,q.warehouse,null,payload(p,q,fullTemp(10,{batchNo:'[示例]跨天'})),u(),u());
    const path=rc(q).base+'/'+a.id,old=H.ok(await C.get('WAREHOUSE',path));assert.equal(old.captureDay,day());
    time+=1;
    const body={expectedVersion:'1',observedSupplierId:q.supplierId,splits:[obs(p,q,fullTemp(11,{splitId:old.splits[0].splitId,batchNo:'[示例]跨天更正'}))]};
    await assert.rejects(service.mutate(auth,'REVISE',q.project,q.warehouse,a.id,body,u(),u()),e=>e.statusCode===422);
    await assert.rejects(service.mutate(auth,'REVISE',q.project,q.warehouse,a.id,{...body,correctionReason:'OBSERVATION_CORRECTION',splits:[...body.splits,obs(p,q,fullTemp(1))]},u(),u()),e=>e.statusCode===422);
    await assert.rejects(service.mutate(auth,'REVISE',q.project,q.warehouse,a.id,{...body,correctionReason:'OBSERVATION_CORRECTION',splits:[{...body.splits[0],baseUnitId:p.unit.kg2}]},u(),u()),e=>e.statusCode===422);
    assert.equal((await service.mutate(auth,'REVISE',q.project,q.warehouse,a.id,{...body,correctionReason:'OBSERVATION_CORRECTION'},u(),u())).contentVersion,'2');
    const d=H.ok(await C.get('WAREHOUSE',path));assert.equal(d.captureDay,old.captureDay);assert.equal(d.capturedAt,old.capturedAt);assert.equal(d.splits[0].splitId,old.splits[0].splitId);assert.equal(d.splits[0].arrivedBaseQtyE3,'11');
    assert.equal(H.ok(await C.get('OWNER',path+'/revisions/1')).splits[0].arrivedBaseQtyE3,'10');
    const newArrival=await service.mutate(auth,'CREATE',q.project,q.warehouse,null,payload(p,q,fullTemp(1)),u(),u());
    assert.equal(H.ok(await C.get('OWNER',rc(q).base+'/'+newArrival.id)).captureDay,day(1));
  });
  await t.test('[示例] independently confirm submitted immutable observations after real recorder disabled only with explicit ack; another owner cannot submit draft',async()=>{
    const q=await approvePo(C,p,p.project.p1,{qtyE3:'1000'});
    const a=await create(C,p,q,fullTemp(1,{batchNo:'[示例]旧经办'})),draft=await create(C,p,q,fullTemp(1));await submit(C,q,a);
    const path=rc(q).base+'/'+a.id;
    await db.transaction(tx=>tx.execute(sql`UPDATE app_user SET enabled=0 WHERE org_id=${p.org} AND id=${p.user.WAREHOUSE}`));
    await H.expect(C.post('WAREHOUSE',rc(q).base+'/'+draft.id+'/submit',{expectedVersion:'1'},u(),'MINI'),401);
    await H.expect(C.post('OWNER',rc(q).base+'/'+draft.id+'/submit',{expectedVersion:'1'}),404);
    await H.expect(C.post('OWNER',path+'/approve',{expectedVersion:'2'}),422);
    await approve(C,q,a,2,1,{acknowledgeRecorderEligibilityChanged:true});
    const d=H.ok(await C.get('OWNER',path));assert.equal(d.recorderEligibilityChanged,true);assert.equal(d.makerId,p.user.WAREHOUSE);assert.equal(d.splits[0].temporaryCustodyBaseQtyE3,'1');
    await db.transaction(tx=>tx.execute(sql`UPDATE app_user SET enabled=1 WHERE org_id=${p.org} AND id=${p.user.WAREHOUSE}`));await loginRoles(one,p,tokens,['WAREHOUSE']);
  });
  await t.test('[示例] actual audit insert failure rolls back new lot, facts, command, quota and header; exact retry succeeds',async()=>{
    const q=await approvePo(C,p,p.project.p1,{qtyE3:'10'}),a=await create(C,p,q,fullTemp(2,{batchNo:'[示例]审计回滚'}));await submit(C,q,a);
    const before=await counts(db),header=H.ok(await C.get('OWNER',rc(q).base+'/'+a.id)),key=u();
    if(db.dialect==='postgres'){
      await db.transaction(async tx=>{
        await tx.execute(staticSql("CREATE FUNCTION rda_test_event_fault() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'isolated synthetic event fault'; END; $$"));
        await tx.execute(staticSql("CREATE TRIGGER rda_test_event_fault BEFORE INSERT ON receipt_arrival_event FOR EACH ROW WHEN (NEW.operation='APPROVE') EXECUTE FUNCTION rda_test_event_fault()"));
      });
    }else await db.transaction(tx=>tx.execute(staticSql("CREATE TRIGGER rda_test_event_fault BEFORE INSERT ON receipt_arrival_event WHEN NEW.operation='APPROVE' BEGIN SELECT RAISE(ABORT,'isolated synthetic event fault'); END")));
    try{
      await H.expect(C.post('OWNER',rc(q).base+'/'+a.id+'/approve',{expectedVersion:'2'},key),500);
      assert.deepEqual(await counts(db),before);
      assert.equal(H.ok(await C.get('OWNER',rc(q).base+'/'+a.id)).headerVersion,header.headerVersion);
      assert.equal(H.ok(await C.get('OWNER',rc(q).src)).lines[0].remainingBaseQtyE3,'10');
    }finally{
      await db.transaction(async tx=>{
        await tx.execute(staticSql(db.dialect==='postgres'?'DROP TRIGGER rda_test_event_fault ON receipt_arrival_event':'DROP TRIGGER rda_test_event_fault'));
        if(db.dialect==='postgres')await tx.execute(staticSql('DROP FUNCTION rda_test_event_fault()'));
      });
    }
    await approve(C,q,a,2,1,{},key);
    assert.equal(H.ok(await C.get('OWNER',rc(q).src)).lines[0].remainingBaseQtyE3,'8');
  });
  await t.test('[示例] immutable facts/lot/guard and old technical posting boundaries, no money or stock writes',async()=>{
    const before=await counts(db),balance=await H.counts(db,H.balanceQueries);
    for(const q of [
      sql`UPDATE receipt_arrival_revision_line SET arrived_base_qty_e3=1 WHERE header_id=${first.id}`,
      sql`DELETE FROM receipt_arrival_fact WHERE header_id=${first.id}`,
      sql`UPDATE production_lot SET production_date='2001-01-01' WHERE id=${firstLot}`,
      sql`DELETE FROM receipt_source_guard WHERE po_id=${po.id}`,
      sql`UPDATE receipt_source_guard SET generation=generation+2 WHERE po_id=${po.id}`,
      sql`UPDATE doc_header SET version=version+1 WHERE id=${first.id}`,
      sql`DELETE FROM receipt_arrival_report_ref WHERE header_id=${first.id}`,
    ])await assert.rejects(db.transaction(tx=>tx.execute(q)));
    const loser=H.ok(await C.get('OWNER',rc(po).base+'/'+quotaLoser.id)),pending=loser.splits[0];
    await assert.rejects(db.transaction(tx=>tx.execute(sql`INSERT INTO receipt_arrival_fact(org_id,project_id,header_id,content_version,line_id,approval_header_version,approval_operation,lot_id,lot_identity_state,expiry_at_arrival) VALUES(${p.org},${po.project},${quotaLoser.id},1,${pending.splitId},3,'APPROVE',NULL,'MANUFACTURER_UNKNOWN','UNKNOWN')`)));
    await assert.rejects(db.transaction(tx=>tx.execute(sql`INSERT INTO receipt_arrival_event(org_id,project_id,header_id,header_version,content_version,actor_id,operation,before_state,after_state,reason,recorder_eligibility_changed,request_id,occurred_ms) VALUES(${p.org},${po.project},${quotaLoser.id},3,1,${p.user.OWNER},'APPROVE','SUBMITTED','APPROVED',NULL,0,${u()},${BigInt(Date.now())})`)));
    if(db.dialect==='sqlite'){
      // Even on a raw fixture connection with recursive triggers turned off, explicit duplicate INSERT guard must reject REPLACE.
      await assert.rejects(db.transaction(async tx=>{
        await tx.execute(staticSql('PRAGMA recursive_triggers=OFF'));
        await tx.execute(sql`INSERT OR REPLACE INTO receipt_source_guard SELECT * FROM receipt_source_guard WHERE po_id=${po.id}`);
      }));
      await assert.rejects(db.transaction(async tx=>{
        await tx.execute(staticSql('PRAGMA recursive_triggers=OFF'));
        await tx.execute(sql`INSERT OR REPLACE INTO production_lot SELECT * FROM production_lot WHERE id=${firstLot}`);
      }));
    }
    const line=H.ok(await C.get('OWNER',rc(po).base+'/'+first.id)).splits[0];
    await assert.rejects(recordFoundationPosting(db,{orgId:p.org,projectId:po.project,sourceLineId:line.splitId,expectedVersion:6,actorId:p.user.FINANCE,eventKind:'FOUNDATION_TEST',occurrence:u(),idempotencyKey:u(),businessDay:day(),lines:[
      {accountCode:'EX_DEBIT',debitCents:'1',creditCents:'0'},{accountCode:'EX_CREDIT',debitCents:'0',creditCents:'1'}]}));
    assert.deepEqual(await counts(db),before);assert.deepEqual(await H.counts(db,H.balanceQueries),balance);assert.deepEqual(balance,[1n,1n,2n,1n,1n]);
    const m=await buildEvidenceManifest(db,evidenceStore,CONFIRM);assert.equal(m.schema.length,29);assert.equal(m.schema[28].name,'20261230002900_delivery_picking_internal_trips');assert.equal(m.schema[27].name,'20261230002800_intake_source_and_confirmed_drafts');assert.equal(m.schema[26].name,'20261230002700_core_inventory_count');assert.equal(m.schema[25].name,'20261230002600_core_quarantine_recheck');assert.equal(m.schema[24].name,'20261230002500_smart_text_intake');assert.equal(m.schema[23].name,'20261230002400_delivery_price_and_order_draft');assert.equal(m.schema[22].name,'20261230002300_core_invoice_matching_project_ledger');assert.equal(m.schema[21].name,'20261230002200_core_cash_registration_allocation');assert.equal(m.schema[20].name,'20261230002100_core_signed_return_and_red_correction');assert.equal(m.schema[19].name,'20261230002000_core_delivery_reject_return_quarantine');assert.equal(m.schema[18].name,'20261230001900_core_delivery_signature_receivable');assert.equal(m.schema[16].name,'20261230001700_core_stock_reservation');assert.equal(m.schema[17].name,'20261230001800_core_stock_dispatch_transit');assert.equal(m.schema[15].name,'20261230001600_core_manual_sales_order');assert.equal(m.format,'XPH_EVIDENCE_V4');assert.deepEqual(m.titleProofBindings,[]);assert(m.bindings.some(x=>x.recordId===proof.doc.recordId));
    assert.deepEqual(await readFile(join(evidenceStore.fixtureRootForTests(),m.objects.find(x=>x.id===proof.raw.id).objectKey)),proof.pdf);
  });
  await t.test('[示例] R2 nonempty nine tables reject batch maintenance clearing and preserve exact original history, report, lot, quota and ledger',async()=>{
    // Only this independently generated isolated database; table identifiers are a fixed local test array.
    const retained=[...tables,'doc_header','doc_line','purchase_order','purchase_order_revision','purchase_order_revision_line','purchase_order_event','posting_event','journal_event','journal_line','idempotency','outbox'];
    const snapshot=async()=>Promise.all(retained.map(async name=>(await db.read(staticSql('SELECT * FROM '+name)))
      .map(r=>JSON.stringify(r,(_k,v)=>typeof v==='bigint'?v.toString():v)).sort()));
    const before=await snapshot();assert(before.slice(0,tables.length).every(rows=>rows.length>0));
    if(db.dialect==='postgres'){
      const triggers=await db.read(sql`SELECT c.relname,pg_get_triggerdef(t.oid) AS definition FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid WHERE t.tgname LIKE 'rda_%_no_truncate' AND NOT t.tgisinternal ORDER BY c.relname`);
      assert.deepEqual(triggers.map(r=>r.relname),[...tables].sort());
      for(const row of triggers){assert.match(row.definition,/BEFORE TRUNCATE/);assert.match(row.definition,/FOR EACH STATEMENT EXECUTE FUNCTION rda_no_truncate_fn\(\)/);}
      for(const name of tables){
        await assert.rejects(db.transaction(tx=>tx.execute(staticSql('TRUNCATE '+name+' CASCADE'))),e=>e.message.includes('Immutable receipt arrival history'));
        // Leaf tables, in particular report_ref and the quota guard, need no CASCADE to be vulnerable to accidental clearing.
        await assert.rejects(db.transaction(tx=>tx.execute(staticSql('TRUNCATE '+name))));
        assert.deepEqual(await snapshot(),before);
      }
      for(const name of ['receipt_arrival_report_ref','receipt_source_guard'])await assert.rejects(
        db.transaction(tx=>tx.execute(staticSql('TRUNCATE '+name))),e=>e.message.includes('Immutable receipt arrival history'));
    }else{
      for(const name of tables){
        await assert.rejects(db.transaction(tx=>tx.execute(staticSql('DELETE FROM '+name))),e=>e.message.includes('Invalid receipt arrival invariant'));
        assert.deepEqual(await snapshot(),before);
      }
    }
    assert.deepEqual(await snapshot(),before);
    const source=H.ok(await C.get('OWNER',rc(po).src)).lines[0];
    assert.equal(source.allowedBaseQtyE3,'10000');assert.equal(source.confirmedArrivalBaseQtyE3,'10000');
    assert.equal(source.confirmedCustodyBaseQtyE3,'8000');assert.equal(source.confirmedRejectedBaseQtyE3,'2000');assert.equal(source.remainingBaseQtyE3,'0');
    const history=H.ok(await C.get('OWNER',rc(po).base+'/'+first.id));
    assert.equal(history.splits[0].lotId,firstLot);assert.equal(history.splits[0].reports.length,2);
    assert.deepEqual(await H.counts(db,H.balanceQueries),[1n,1n,2n,1n,1n]);
    assert.equal(fieldBigInt((await db.read(sql`SELECT total_cents FROM journal_event`))[0].total_cents),9007199254740993n);
  });
}

/** Synthetic, explicit reference table copy, never a general DB backup. */
async function cloneRefs(from,to){
  const db=from.db,attachments=await db.read(sql`SELECT * FROM attachment ORDER BY id`),records=await db.read(sql`SELECT * FROM evidence_record ORDER BY id`),versions=await db.read(sql`SELECT * FROM evidence_version ORDER BY version`),events=await db.read(sql`SELECT * FROM evidence_event ORDER BY revision`);
  await to.db.transaction(async tx=>{
    for(const r of attachments)await tx.execute(sql`INSERT INTO attachment(id,org_id,project_id,uploader_id,object_key,sha256,byte_length,mime,created_ms,status) VALUES(${r.id},${r.org_id},${r.project_id},${r.uploader_id},${r.object_key},${r.sha256},${fieldBigInt(r.byte_length)},${r.mime},${fieldBigInt(r.created_ms)},${r.status})`);
    for(const r of records)await tx.execute(sql`INSERT INTO evidence_record(id,org_id,project_id,source_supplier_id,scope_kind,type,manufacturer_id,sku_id,batch_no,production_date,initial_version) VALUES(${r.id},${r.org_id},${r.project_id},${r.source_supplier_id},${r.scope_kind},${r.type},${r.manufacturer_id},${r.sku_id},${r.batch_no},${r.production_date},${fieldBigInt(r.initial_version)})`);
    for(const r of versions)await tx.execute(sql`INSERT INTO evidence_version(org_id,project_id,record_id,version,maker_id,attachment_id,created_revision,document_no,issuer,issued_on,valid_from,end_date,end_boundary,end_exclusive,applicable_scope) VALUES(${r.org_id},${r.project_id},${r.record_id},${fieldBigInt(r.version)},${r.maker_id},${r.attachment_id},${fieldBigInt(r.created_revision)},${r.document_no},${r.issuer},${r.issued_on},${r.valid_from},${r.end_date},${r.end_boundary},${r.end_exclusive},${r.applicable_scope})`);
    for(const r of events)await tx.execute(sql`INSERT INTO evidence_event(org_id,project_id,record_id,version,revision,actor_id,request_id,operation,before_state,after_state,reason,occurred_ms) VALUES(${r.org_id},${r.project_id},${r.record_id},${fieldBigInt(r.version)},${fieldBigInt(r.revision)},${r.actor_id},${r.request_id},${r.operation},${r.before_state},${r.after_state},${r.reason},${fieldBigInt(r.occurred_ms)})`);
  });
}
export async function runArrivalUpgrade(t,fixture,createFixture){
  const {db,evidenceStore:store}=fixture,p=H.plan(),tokens={},rate=randomBytes(32),clock=Date.now(),svc=AuthSessions.fixture(db,CONFIRM,rate,()=>clock);
  let ep,target,targetEp,old11,proof,poId,oldManifest,oldOwner;const others=[];
  t.after(async()=>{try{if(ep)await ep.app.close();if(targetEp)await targetEp.app.close();for(const f of others)await f.close();}finally{await fixture.close();}});
  await t.test('[示例] populate real 010, upgrade to 011 with old OWNER revoked, approved PO revisions, real report and independent disabled feature decision',async()=>{
    await H.seed(db,p);await H.credentials(db,p);await H.seedPosting(db,p);
    ep=await H.endpoint(svc,store);await loginRoles(ep,p,tokens,[...ROLE_CODES,'DUAL']);oldOwner=tokens['OWNER:MINI'];
    let C=httpClients(ep,tokens);
    await H.expect(C.get('OWNER',root(p.project.p1,p.warehouse.w1)+'/receipts'),404);
    proof=await actualReport(C,ep,p,p.project.p1,'[示例]恢复批');await reviewReport(C,proof);
    const path=H.base(p.project.p1),body=poBody(p);
    const created=H.receive(await C.post('PURCHASER',path,body),1,1,'CREATED','DRAFT');poId=created.id;
    const d=H.ok(await C.get('PURCHASER',path+'/'+poId));
    H.receive(await C.post('PURCHASER',path+'/'+poId+'/revisions',{...body,expectedVersion:'1',lines:[{...body.lines[0],lineId:d.lines[0].lineId}]}),2,2,'REVISED','DRAFT');
    H.receive(await C.post('PURCHASER',path+'/'+poId+'/submit',{expectedVersion:'2'}),3,2,'SUBMIT','SUBMITTED');
    H.receive(await C.post('OWNER',path+'/'+poId+'/approve',{expectedVersion:'3'}),4,2,'APPROVE','APPROVED');
    await ep.app.close();ep=null;await fixture.migrate();
    ep=await H.endpoint(svc,store);C=httpClients(ep,tokens);
    await H.expect(C.get('OWNER','/api/v1/auth/mini/me','MINI'),401);
    await loginRoles(ep,p,tokens,['OWNER','DUAL']);
    const f='/api/v1/core/features/delivery.prices/requests';
    const req=H.ok(await C.post('OWNER',f,{expectedVersion:'0',state:'DISABLED',allowedRoles:[]}));
    assert.equal(H.ok(await C.post('DUAL',f+'/'+req.id+'/approve',{expectedVersion:'0'})).status,'APPROVED');
    oldManifest=await buildEvidenceManifest(db,store,CONFIRM);assert.equal(oldManifest.schema.length,11);
    await H.expect(C.get('OWNER',root(p.project.p1,p.warehouse.w1)+'/receipts'),404);
  });
  await t.test('[示例] actual nonempty 11→12 upgrade preserves all previous business/feature/roles/evidence/auth rows, all valid sessions and revoked token stay exact',async()=>{
    await ep.app.close();ep=null;
    const history=await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`);assert.equal(history.length,11);
    const retained=['organization','project','project_profile','app_user','user_role','project_member','warehouse_member','permission','role_permission','doc_header','doc_line','purchase_order','purchase_order_revision','purchase_order_revision_line','purchase_order_event','purchase_order_command','attachment','evidence_record','evidence_version','evidence_event','evidence_command','feature_catalog','feature_flag_request','feature_flag_decision','feature_flag_revision','feature_flag','feature_config_event','feature_config_command','posting_event','journal_event','journal_line','idempotency','outbox'];
    const snapshot=async()=>Promise.all(retained.map(async name=>{const rows=await db.read(staticSql('SELECT * FROM '+name));return rows.map(x=>JSON.stringify(x,(_k,v)=>typeof v==='bigint'?v.toString():v)).sort();}));
    const before=await snapshot();await fixture.migrate({throughReceiptArrival:true});const upgraded=await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`);
    assert.equal(upgraded.length,12);assert.deepEqual(upgraded.slice(0,11),history);assert.deepEqual(await snapshot(),before);assert.deepEqual(await counts(db),Array(9).fill(0n));
    await fixture.migrate({throughReceiptArrival:true});assert.deepEqual(await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`),upgraded);assert.deepEqual(await snapshot(),before);
    ep=await H.endpoint(svc,store);const C=httpClients(ep,tokens);
    for(const role of [...ROLE_CODES,'DUAL'])for(const ch of ['WEB','MINI'])assert.equal(H.ok(await C.get(role,'/api/v1/auth/'+ch.toLowerCase()+'/me',ch)).userId,p.user[role]);
    await H.expect(H.http(ep,'GET','/api/v1/auth/mini/me',{authorization:'Bearer '+oldOwner}),401);
    const d=H.ok(await C.get('FINANCE',H.base(p.project.p1)+'/'+poId));assert.equal(d.status,'APPROVED');assert.equal(d.contentVersion,'2');
    assert.deepEqual((await C.get('ADMIN',proof.path+'/download','MINI')).data,proof.pdf);
    const base=root(p.project.p1,p.warehouse.w1),source=H.ok(await C.get('WAREHOUSE',base+'/receipt-sources/'+poId)),po={id:poId,cv:source.approvedContentVersion,line:source.lines[0],supplierId:source.supplierId,project:p.project.p1,warehouse:p.warehouse.w1};
    const a=await create(C,p,po,fullTemp(10,{batchNo:'[示例]恢复批',reports:[proof.ref]}));await submit(C,po,a);await approve(C,po,a);
    assert.equal(H.ok(await C.get('WAREHOUSE',rc(po).base+'/'+a.id)).splits[0].reports[0].recordId,proof.doc.recordId);
    assert.deepEqual(await H.counts(db,H.balanceQueries),[1n,1n,2n,1n,1n]);
  });
  await t.test('[示例] 12→12 actual referenced report bytes preserved across independent targets; 11→12 schema mismatch rejected',async()=>{
    const m=await buildEvidenceManifest(db,store,CONFIRM);assert.equal(m.schema.length,12);assert.deepEqual(m.schema.slice(0,11),oldManifest.schema);
    assert.deepEqual(m.bindings,oldManifest.bindings);assert.deepEqual(m.objects,oldManifest.objects);assert.equal(fieldBigInt((await db.read(sql`SELECT COUNT(*) AS n FROM receipt_arrival_report_ref`))[0].n),1n);
    target=await createFixture({throughReceiptArrival:true});others.push(target);await H.seed(target.db,p);await H.credentials(target.db,p);await cloneRefs(fixture,target);
    // Target also has genuine D1 report binding before restoring only the independently referenced originals.
    targetEp=await H.endpoint(AuthSessions.fixture(target.db,CONFIRM,randomBytes(32),()=>clock));const targetTokens={};
    await loginRoles(targetEp,p,targetTokens,['WAREHOUSE','OWNER','PURCHASER']);const C=httpClients(targetEp,targetTokens);
    const po=await approvePo(C,p),a=await create(C,p,po,fullTemp(10,{batchNo:'[示例]恢复批',reports:[proof.ref]}));await submit(C,po,a);await approve(C,po,a);
    assert.equal(H.ok(await C.get('WAREHOUSE',rc(po).base+'/'+a.id)).splits[0].reports[0].recordId,proof.doc.recordId);
    assert.deepEqual(await restoreEvidenceFixture(db,store,target.db,target.evidenceStore,m,CONFIRM),{missingIds:[],corruptIds:[],orphanKeys:[]});
    assert.deepEqual(await buildEvidenceManifest(target.db,target.evidenceStore,CONFIRM),m);
    old11=await createFixture({throughFeatureConfiguration:true});others.push(old11);await H.seed(old11.db,p);await cloneRefs(fixture,old11);
    await assert.rejects(restoreEvidenceFixture(db,store,old11.db,old11.evidenceStore,m,CONFIRM));
    await assert.rejects(restoreEvidenceFixture(old11.db,old11.evidenceStore,target.db,target.evidenceStore,oldManifest,CONFIRM));
    assert.deepEqual(await readFile(join(store.fixtureRootForTests(),m.objects[0].objectKey)),proof.pdf);
    assert.deepEqual(await readFile(join(target.evidenceStore.fixtureRootForTests(),m.objects[0].objectKey)),proof.pdf);
    assert.equal(fieldBigInt((await target.db.read(sql`SELECT COUNT(*) AS n FROM receipt_arrival_report_ref`))[0].n),1n);
  });
}
