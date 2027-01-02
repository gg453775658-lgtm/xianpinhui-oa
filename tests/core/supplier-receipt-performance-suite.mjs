import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {AuthSessions,sql,ROLE_CODES} from '../../packages/db/dist/index.js';
import {featureFixtureHelpers as H} from './purchase-order-suite.mjs';
import {goodsReceiptFixtureHelpers as D} from './receipt-disposition-suite.mjs';

const u=()=>randomUUID(),stringify=v=>JSON.stringify(v,(_k,x)=>typeof x==='bigint'?x.toString():x);
const tables=['purchase_order','purchase_order_revision','purchase_order_event','receipt_arrival','receipt_arrival_fact','receipt_arrival_revision_line','receipt_arrival_event','receipt_disposition','receipt_disposition_event','goods_receipt','cost_layer','stock_move','posting_event','journal_event','journal_line','open_item','outbox','quarantine_recheck_case','quarantine_recheck_event'];
async function snapshot(db){
 const out={};for(const name of tables){const q='SELECT * FROM '+name;out[name]=(await db.read({sqlite:q,postgres:q,values:[]})).map(stringify).sort();}
 return out;
}
const facts=data=>Object.fromEntries(Object.entries(data).filter(([key])=>key!=='requestId'&&key!=='asOfUTC'));
export async function runSupplierReceiptPerformance(t,fixture){
 const {db,evidenceStore:store}=fixture,p=H.plan(),tokens={},roles=[...ROLE_CODES,'DUAL','ONLY_PROJECT','FOREIGN_OWNER'];
 const pid=p.project.p1,w=p.warehouse.w1,root='/api/v1/core/projects/'+pid+'/warehouses/'+w,poPath=H.base(pid);
 const today=D.day(),yesterday=D.day(-1),authNow=Date.now();
 let ep;
 t.after(async()=>{try{if(ep)await ep.app.close();}finally{await fixture.close();}});
 await H.seed(db,p);
 // Standard fixture role and posting setup; actual order/receipt/disposition facts are only created by their ordinary authenticated business paths.
 await db.transaction(async tx=>{
  const dual=p.user.DUAL;
  await tx.execute(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${p.org},${dual},'WAREHOUSE')`);
  await tx.execute(sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${p.org},${dual},'WAREHOUSE',${pid})`);
  await tx.execute(sql`INSERT INTO warehouse_member(org_id,user_id,role_code,warehouse_id) VALUES(${p.org},${dual},'WAREHOUSE',${w})`);
 });
 await H.credentials(db,p,roles);await H.seedPosting(db,p);
 const svc=AuthSessions.fixture(db,'ISOLATED_TEST_ONLY',randomBytes(32),()=>authNow);
 ep=await H.endpoint(svc,store);await D.login(ep,p,tokens,roles);const C=D.clients(ep,tokens);
 await D.approvePolicy(C,p);await D.approvePolicy(C,p,'0',{},p.sku.k2);
 const subject=await D.evidence(C,ep,p,'SUPPLIER_BUSINESS_LICENSE'),factory=await D.evidence(C,ep,p,'MANUFACTURER_SC_LICENSE'),title=await D.upload(C,ep,p),subjectRefs=[subject.ref,factory.ref];
 const item=(skuId,unitId,qtyE3)=>({skuId,unitId,qtyE3,expectedUnitVersion:'1',purchasePriceE4:'20000',taxRateBps:'0',expectedManufacturerId:p.manufacturer.m1});
 const k1=(q)=>item(p.sku.k1,p.unit.kg1,String(q)),k2=(q)=>item(p.sku.k2,p.unit.kg2,String(q));
 async function purchase(lines,plannedDay,approve=true){
  const po=H.receive(await C.post('PURCHASER',poPath,H.po(p,{plannedDeliveryDate:plannedDay,lines})),1,1,'CREATED','DRAFT');
  if(approve){
   H.receive(await C.post('PURCHASER',poPath+'/'+po.id+'/submit',{expectedVersion:'1'}),2,1,'SUBMIT','SUBMITTED');
   H.receive(await C.post('OWNER',poPath+'/'+po.id+'/approve',{expectedVersion:'2'}),3,1,'APPROVE','APPROVED');
  }
  return po.id;
 }
 const batchA='[示例]统计-A',batchB='[示例]统计-B',batchC='[示例]统计-C';
 async function arrive(po,observations,{approve=true}={}){
  const src=H.ok(await C.get('WAREHOUSE',root+'/receipt-sources/'+po));
  const splits=observations.map(({sku,arrived,immediate,batch})=>{
   const line=src.lines.find(l=>l.skuId===sku);assert(line);
   return {sourceLineId:line.sourceLineId,observedSkuId:sku,baseUnitId:line.baseUnitId,baseUnitVersion:line.baseUnitVersion,arrivedBaseQtyE3:String(arrived),temporaryCustodyBaseQtyE3:String(arrived-immediate),immediateRejectedBaseQtyE3:String(immediate),rejectionReason:immediate?'DAMAGED_PACKAGING':null,actualManufacturerId:p.manufacturer.m1,batchNo:batch,productionDate:D.day(-10),endDate:D.day(20),endBoundary:'EXCLUSIVE_DATE'};
  });
  const path=root+'/receipts',r=H.receive(await C.post('WAREHOUSE',path,{poId:po,expectedApprovedContentVersion:src.approvedContentVersion,observedSupplierId:p.supplier.s1,splits}),1,1,'CREATED','DRAFT');
  if(!approve)return r.id;
  H.receive(await C.post('WAREHOUSE',path+'/'+r.id+'/submit',{expectedVersion:'1'}),2,1,'SUBMIT','SUBMITTED');
  H.receive(await C.post('OWNER',path+'/'+r.id+'/approve',{expectedVersion:'2'}),3,1,'APPROVE','APPROVED');
  const d=H.ok(await C.get('WAREHOUSE',path+'/'+r.id));return {id:r.id,cv:d.contentVersion,splits:d.splits,project:pid,warehouse:w};
 }
 function split(a,sku){const s=a.splits.find(r=>r.skuId===sku);assert(s);return {id:a.id,cv:a.cv,split:s,project:pid,warehouse:w};}
 async function disposition(a,qty,target,refs,approve=true){
  const d=D.receive(await D.begin(C,a,D.input(a,qty,target,refs)),1,'SUBMITTED');
  if(!approve)return d;
  let version=1;
  if(target!=='REJECTED'){
   D.receive(await D.decide(C,a,d,'quality-review','ADMIN',D.qualityBody(1)),2,'QUALITY_REVIEWED');
   D.receive(await D.decide(C,a,d,'finance-review','FINANCE',D.financeBody(2,title)),3,'FINANCE_REVIEWED');version=3;
  }
  return D.receive(await D.decide(C,a,d,'approve','OWNER',{expectedVersion:String(version)}),version+1,'APPROVED');
 }
 const route=root+'/supplier-receipt-performance?fromDay='+today+'&throughDay='+today;
 let timely,late,ab,c,a,b,sc,quarantine,reportA,layer;
 await t.test('[示例] 真实内部计划日内与晚登记各一张、同单多拆分，未批采购和到货不计',async sub=>{
  timely=await purchase([k1(12000),k2(3000)],today);
  // The original purchase service uses the server calendar. Advance between real commands using the same controlled Date fixture as the existing purchase rollover suite.
  sub.mock.timers.enable({apis:['Date'],now:new Date(yesterday+'T12:00:00+08:00')});
  try{late=await purchase([k1(7000)],yesterday);}finally{sub.mock.timers.reset();}
  ab=await arrive(timely,[{sku:p.sku.k1,arrived:10000,immediate:1000,batch:batchA},{sku:p.sku.k2,arrived:3000,immediate:0,batch:batchB}]);
  c=await arrive(late,[{sku:p.sku.k1,arrived:5000,immediate:0,batch:batchC}]);
  a=split(ab,p.sku.k1);b=split(ab,p.sku.k2);sc=split(c,p.sku.k1);
  await arrive(late,[{sku:p.sku.k1,arrived:1000,immediate:0,batch:'[示例]未批到货'}],{approve:false});
  await purchase([k1(1000)],today,false);
  const report=H.ok(await C.get('OWNER',route));assert.equal(report.dataComplete,true);assert.equal(report.items.length,1);const g=report.items[0];
  assert.equal(g.confirmedArrivalDocumentsN,2);assert.equal(g.planDateKnownDocumentsN,2);assert.equal(g.atOrBeforePlanN,1);assert.equal(g.afterPlanN,1);assert.equal(g.confirmedSplitN,3);assert.equal(g.completedDispositionSplitN,0);
 });
 await t.test('[示例] 实物拆分处置金样、各单位精确守恒、真实原单版本',async()=>{
  // A: first explicitly quarantine without the batch report. Afterwards register the genuine batch report; qualify only 6 and independently reject 1.
  quarantine=await disposition(a,2000,'READY_OWNED_QUARANTINE',subjectRefs);
  layer=H.ok(await C.post('DUAL',root+'/goods-receipts',{dispositionId:quarantine.id,expectedApprovalVersion:'4',qtyE3:'2000',expectedPostedQtyE3:'0'},u(),'MINI'));
  reportA=await D.evidence(C,ep,p,'BATCH_INSPECTION_REPORT',{extra:{batchNo:batchA,skuId:p.sku.k1}});
  const reportB=await D.evidence(C,ep,p,'BATCH_INSPECTION_REPORT',{extra:{batchNo:batchB,skuId:p.sku.k2}});
  const reportC=await D.evidence(C,ep,p,'BATCH_INSPECTION_REPORT',{extra:{batchNo:batchC,skuId:p.sku.k1}});
  await disposition(a,6000,'READY_OWNED_QUALIFIED',[...subjectRefs,reportA.ref]);
  await disposition(a,1000,'REJECTED',[]);
  await disposition(b,3000,'READY_OWNED_QUALIFIED',[...subjectRefs,reportB.ref]);
  await disposition(sc,4000,'READY_OWNED_QUALIFIED',[...subjectRefs,reportC.ref]);
  await disposition(sc,1000,'REJECTED',[],false);
  const actual=H.ok(await C.get('OWNER',route));assert.equal(actual.dataComplete,true);assert.equal(actual.asOfBusinessDay,today);assert.equal(actual.items.length,1);
  const g=actual.items[0];assert.equal(g.supplierId,p.supplier.s1);
  const counts={confirmedArrivalDocumentsN:2,planDateKnownDocumentsN:2,atOrBeforePlanN:1,afterPlanN:1,confirmedSplitN:3,completedDispositionSplitN:2,fullyApprovedQualifiedSplitN:1,withImmediateRejectN:1,withLaterRejectN:1,withApprovedQuarantineN:1,pendingDispositionSplitN:1};
  for(const [name,value] of Object.entries(counts))assert.equal(g[name],value,name);
  assert.equal(g.documents.length,2);assert.deepEqual(g.documents.map(x=>x.receiptId).sort(),[ab.id,c.id].sort());
  for(const [r,po,plan,count] of [[ab,timely,today,2],[c,late,yesterday,1]]){
   const actual=H.ok(await C.get('OWNER',root+'/receipts/'+r.id));const x=g.documents.find(y=>y.receiptId===r.id);
   assert.deepEqual([x.poId,x.contentVersion,x.captureDay,x.plannedDay,x.splitN],[po,actual.contentVersion,today,plan,count]);
   assert.equal(H.ok(await C.get('OWNER',poPath+'/'+po)).contentVersion,x.approvedPoContentVersion);
  }
  const fields=['arrivedBaseQtyE3','immediateRejectedBaseQtyE3','temporaryCustodyBaseQtyE3','approvedQualifiedBaseQtyE3','approvedQuarantineBaseQtyE3','approvedRejectedBaseQtyE3','remainingTemporaryBaseQtyE3'];
  assert.equal(g.units.length,2);
  for(const [sku,unit,expected] of [[p.sku.k1,p.unit.kg1,['15000','1000','14000','10000','2000','1000','1000']],[p.sku.k2,p.unit.kg2,['3000','0','3000','3000','0','0','0']]]){
   const x=g.units.find(v=>v.skuId===sku&&v.baseUnitId===unit);assert(x);
   assert.deepEqual(fields.map(k=>x[k]),expected);assert.equal(BigInt(x.arrivedBaseQtyE3),BigInt(x.immediateRejectedBaseQtyE3)+BigInt(x.temporaryCustodyBaseQtyE3));
   assert.equal(BigInt(x.temporaryCustodyBaseQtyE3),fields.slice(3).reduce((n,k)=>n+BigInt(x[k]),0n));
  }
  D.denySensitive(actual);
 });
 await t.test('[示例] 实际角色范围，空样本、日期窗和反复查询均无写入',async()=>{
  const prior=await snapshot(db),before=facts(H.ok(await C.get('OWNER',route)));
  for(const role of ['PURCHASER','FINANCE'])assert.deepEqual(facts(H.ok(await C.get(role,route))),before);
  for(const role of ['ADMIN','WAREHOUSE','SALESPERSON','ONLY_PROJECT','FOREIGN_OWNER'])await H.expect(C.get(role,route),404);
  for(const uri of [route+'&supplierId='+p.supplier.s2,route.replace(w,p.warehouse.w2),route.replace(pid,p.project.p2),route.replaceAll(today,yesterday)]){
   const r=H.ok(await C.get('OWNER',uri));assert.equal(r.dataComplete,true);assert.deepEqual(r.items,[]);
  }
  await H.expect(C.get('OWNER',route.replace('fromDay='+today,'fromDay=2026-02-30')),400);
  await H.expect(C.get('OWNER',route.replace('throughDay='+today,'throughDay='+yesterday)),400);
  assert.deepEqual(await snapshot(db),prior);
 });
 await t.test('[示例] 实际隔离过账和独立复检后，历史验收统计不回写',async()=>{
  const before=facts(H.ok(await C.get('OWNER',route)));
  const recheck=root+'/quarantine-rechecks';
  const source=H.ok(await C.get('WAREHOUSE',recheck+'/sources/PROCUREMENT')).items.find(x=>x.sourceLayerId===layer.layerId);assert(source);
  const r=H.ok(await C.post('WAREHOUSE',recheck,{sourceKind:'PROCUREMENT',sourceLayerId:source.sourceLayerId,observedQtyE3:'2000',actualInspectionDate:today,physicalResult:'CHECKED_NO_VISIBLE_ABNORMALITY',reasonCode:'ROUTINE_RECHECK'},u(),'MINI'));
  const detail=H.ok(await C.get('ADMIN',recheck+'/'+r.id)).item;assert(detail);
  const reviewed=H.ok(await C.post('ADMIN',recheck+'/'+r.id+'/review',{expectedVersion:'1',decision:'CONTINUE_QUARANTINE',reasonCode:'OTHER_HOLD',evidenceRefs:[]},u()));
  assert.equal(reviewed.isSellable,false);
  const prior=await snapshot(db);
  assert.deepEqual(facts(H.ok(await C.get('OWNER',route))),before);
  assert.deepEqual(await snapshot(db),prior);
 });
}
