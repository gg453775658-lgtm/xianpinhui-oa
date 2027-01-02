import {afterGradeAction} from './reservation-permissions.mjs';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {Buffer} from 'node:buffer';
import {readFile,writeFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {buildApp} from '../../apps/api/dist/app.js';
import {AuthSessions,ComplianceRules,ReceiptDispositions,ACTION_CODES,ROLE_CODES,definition,sql,fieldBigInt,buildEvidenceManifest,restoreEvidenceFixture} from '../../packages/db/dist/index.js';
import {featureFixtureHelpers as H} from './purchase-order-suite.mjs';
const CONFIRM='ISOLATED_TEST_ONLY',u=()=>randomUUID(),n=fieldBigInt;
const dateFormat=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'});
const day=(offset=0)=>new Date(Date.parse(dateFormat.format(new Date())+'T00:00:00Z')+offset*86400000).toISOString().slice(0,10);
const root=(p,w)=>'/api/v1/core/projects/'+p+'/warehouses/'+w;
const policyRoot=(p,s)=>'/api/v1/core/projects/'+p+'/compliance-rules'+(s?'/'+s:'');
const query=q=>({sqlite:q,postgres:q,values:[]});
const later=a=>a.startsWith('compliance.policy.')||a.startsWith('receipt.disposition.')||a.startsWith('customer.grade.')||afterGradeAction(a);
const NEW=['compliance_rule_request','compliance_rule_decision','compliance_rule_revision','compliance_rule','compliance_rule_event','compliance_rule_command','receipt_disposition','receipt_disposition_event','receipt_disposition_command','receipt_disposition_report_ref','receipt_disposition_evidence_check','receipt_disposition_title_proof','receipt_disposition_source_guard'];
const count=async(db,name)=>n((await db.read(query('SELECT COUNT(*) AS n FROM '+name)))[0].n);
async function allCounts(db,names=NEW){return Promise.all(names.map(x=>count(db,x)));}
function clients(ep,tokens){
  const head=(r,c='WEB',write=false,e=ep)=>H.auth(tokens[r+':'+c],c,e,write);
  return {head,get:(r,path,c='WEB',e=ep)=>H.http(e,'GET',path,head(r,c,false,e)),post:(r,path,body,key=u(),c='WEB',e=ep,extra={})=>H.http(e,'POST',path,{...head(r,c,true,e),'idempotency-key':key,...extra},body)};
}
async function login(ep,p,tokens,roles){for(const r of roles)for(const c of ['WEB','MINI'])tokens[r+':'+c]=await H.login(ep,p,r,c);}
const config=(expected='0',extra={})=>({expectedVersion:expected,state:'ACTIVE',requiredSupplierSubjectTypes:['BUSINESS_LICENSE'],requiredManufacturerSubjectTypes:['SC_LICENSE'],requiredBatchTypes:['INSPECTION_REPORT'],minimumRemainingDays:3,validUntilExclusive:day(30),allowOwnedQuarantine:true,costBasis:'GROSS_CENTS',...extra});
async function approvePolicy(C,p,expected='0',extra={},sku=p.sku.k1){
  const path=policyRoot(p.project.p1,sku)+'/requests';
  const req=H.ok(await C.post('OWNER',path,config(expected,extra)));
  assert.equal(req.event,'REQUESTED');
  const ok=H.ok(await C.post('DUAL',path+'/'+req.id+'/approve',{expectedVersion:expected},u(),'MINI'));
  assert.equal(ok.event,'APPROVED');assert.equal(ok.resultVersion,String(BigInt(expected)+1n));return ok;
}
async function approvedPo(C,p,project=p.project.p1,warehouse=p.warehouse.w1,qty='10000',deferArrivalSource=false){
  const path=H.base(project),b=H.po(p,{warehouseId:warehouse,lines:[{skuId:p.sku.k1,unitId:p.unit.kg1,expectedUnitVersion:'1',qtyE3:qty,purchasePriceE4:'22500',taxRateBps:'1300',expectedManufacturerId:p.manufacturer.m1}]});
  const d=H.receive(await C.post('PURCHASER',path,b),1,1,'CREATED','DRAFT');
  H.receive(await C.post('PURCHASER',path+'/'+d.id+'/submit',{expectedVersion:'1'},u(),'MINI'),2,1,'SUBMIT','SUBMITTED');
  H.receive(await C.post('OWNER',path+'/'+d.id+'/approve',{expectedVersion:'2'}),3,1,'APPROVE','APPROVED');
  if(deferArrivalSource)return {id:d.id,project,warehouse,supplierId:b.supplierId,source:null,cv:null};
  const x=H.ok(await C.get('WAREHOUSE',root(project,warehouse)+'/receipt-sources/'+d.id));
  return {id:d.id,project,warehouse,source:x.lines[0],supplierId:b.supplierId,cv:x.approvedContentVersion};
}
const BATCH='[示例]D2-批次-A';
async function arrival(C,p,po,arrived='8000',custody='6000',rejected='2000',extra={}){
  const path=root(po.project,po.warehouse)+'/receipts',b={poId:po.id,expectedApprovedContentVersion:po.cv,observedSupplierId:po.supplierId,splits:[
    {sourceLineId:po.source.sourceLineId,observedSkuId:po.source.skuId,baseUnitId:po.source.baseUnitId,baseUnitVersion:po.source.baseUnitVersion,
      arrivedBaseQtyE3:arrived,temporaryCustodyBaseQtyE3:custody,immediateRejectedBaseQtyE3:rejected,rejectionReason:rejected==='0'?null:'DAMAGED_PACKAGING',actualManufacturerId:p.manufacturer.m1,batchNo:BATCH,productionDate:day(-10),endDate:day(20),endBoundary:'EXCLUSIVE_DATE',...extra}]};
  const a=H.receive(await C.post('WAREHOUSE',path,b),1,1,'CREATED','DRAFT');
  H.receive(await C.post('WAREHOUSE',path+'/'+a.id+'/submit',{expectedVersion:'1'}),2,1,'SUBMIT','SUBMITTED');
  H.receive(await C.post('OWNER',path+'/'+a.id+'/approve',{expectedVersion:'2'},u(),'MINI'),3,1,'APPROVE','APPROVED');
  const d=H.ok(await C.get('WAREHOUSE',path+'/'+a.id));return {id:a.id,cv:d.contentVersion,split:d.splits[0],project:po.project,warehouse:po.warehouse};
}
const disp=a=>root(a.project,a.warehouse)+'/receipt-dispositions';
const input=(a,qty,target='READY_OWNED_QUALIFIED',refs=[],version='1')=>({receiptId:a.id,contentVersion:a.cv,splitId:a.split.splitId,qtyE3:String(qty),target,...(target==='REJECTED'?{rejectionReason:'QUALITY_FAILED'}:{expectedPolicyVersion:version,evidenceRefs:refs})});
async function upload(C,ep,p,project=p.project.p1){
  const pdf=H.examplePdf();const out=H.ok(await H.http(ep,'POST','/api/v1/core/projects/'+project+'/evidence-attachments',{...C.head('PURCHASER','MINI',true),'idempotency-key':u(),'content-type':'application/pdf'},pdf));
  return {...out,pdf};
}
async function evidence(C,ep,p,slot,{project=p.project.p1,approve=true,extra={}}={}){
  const scope=slot.startsWith('SUPPLIER_')?'SUPPLIER_SUBJECT':slot.startsWith('MANUFACTURER_')?'MANUFACTURER_SUBJECT':'PRODUCTION_BATCH';
  const type=slot.replace(/^(SUPPLIER_|MANUFACTURER_|BATCH_)/,''),raw=await upload(C,ep,p,project);
  const doc=H.ok(await C.post('PURCHASER','/api/v1/core/projects/'+project+'/evidence-records',{
    scopeKind:scope,type,supplierId:p.supplier.s1,...(scope==='SUPPLIER_SUBJECT'?{}:{manufacturerId:p.manufacturer.m1}),...(scope==='PRODUCTION_BATCH'?{skuId:p.sku.k1,batchNo:BATCH,productionDate:day(-10)}:{}),
    attachmentId:raw.id,documentNo:'[示例]独立材料',issuer:'[示例]签发',issuedOn:day(-7),validFrom:day(-7),endDate:day(15),endBoundary:'EXCLUSIVE_DATE',applicableScope:'[示例]适用范围',...extra}));
  const url='/api/v1/core/projects/'+project+'/evidence-records/'+doc.recordId,version=url+'/versions/1';
  if(approve){
    assert.equal(H.ok(await C.post('PURCHASER',version+'/submit',{expectedRevision:'1'})).revision,'2');
    assert.equal(H.ok(await C.post('ADMIN',version+'/approve',{expectedRevision:'2'},u(),'MINI')).revision,'3');
  }
  return {raw,url,version,slot,ref:{slot,recordId:doc.recordId,version:'1'}};
}
const financeBody=(v,title)=>({expectedVersion:String(v),titleAndCostConfirmed:true,proofKind:'SIGNED_DELIVERY_ACCEPTANCE',proofRef:'EXAMPLE-INTERNAL-1',attachmentId:title.id});
const qualityBody=v=>({expectedVersion:String(v),physicalCheck:'CHECKED_NO_BLOCKING_PHYSICAL_DEFECT'});
const receive=(r,version,event,replayed=false)=>{const d=H.ok(r);assert.equal(d.version,String(version));assert.equal(d.event,event);assert.equal(d.replayed,replayed);return d;};
const begin=(C,a,b,key=u(),ch='WEB',e)=>C.post('WAREHOUSE',disp(a),b,key,ch,e);
const decide=(C,a,d,action,role,body,key=u(),ch='WEB',e)=>C.post(role,disp(a)+'/'+d.id+'/'+action,body,key,ch,e);
async function approvedRead(C,a,d,role='OWNER',ch='MINI'){
  return H.ok(await C.get(role,disp(a)+'/'+d.id,ch));
}
const ledger=async db=>Promise.all(['posting_event','journal_event','journal_line','idempotency','outbox'].map(async t=>(await db.read(query('SELECT * FROM '+t))).map(x=>JSON.stringify(x,(_k,v)=>typeof v==='bigint'?v.toString():v)).sort()));
function denySensitive(obj,owner=false){
  const walk=x=>{if(x&&typeof x==='object')for(const [k,v] of Object.entries(x)){assert(!/(price|cents|amount|tax|profit|documentNo|issuer|objectKey|password|token|proofRef|sha256|attachment)/i.test(k)||(owner&&k==='titleAttachmentId'),'private field '+k);walk(v);}};walk(obj);
}
export async function runDispositionSuite(t,fixture,createFixture){
  const {db,evidenceStore:store}=fixture,p=H.plan(),rate=randomBytes(32),tokens={},clock=Date.now();
  let ep,two,C,po,a,b,subject,factory,report,title,refs,k,qualified,quarantine,oldLedger,clone,extraSource;
  const peers=[];const svc=AuthSessions.fixture(db,CONFIRM,rate,()=>clock);
  t.after(async()=>{try{if(ep)await ep.app.close();if(two)await two.app.close();for(const f of peers)await f.close();}finally{await fixture.close();}});
  await t.test('[示例] exact fresh 14, authentic six roles/two channels, default health only and no configured policy',async()=>{
    const h=await db.read(sql`SELECT migration_name FROM _prisma_migrations ORDER BY migration_name`);assert.equal(h.length,29);assert.equal(h[28].migration_name,'20261230002900_delivery_picking_internal_trips');assert.equal(h[27].migration_name,'20261230002800_intake_source_and_confirmed_drafts');assert.equal(h[26].migration_name,'20261230002700_core_inventory_count');assert.equal(h[25].migration_name,'20261230002600_core_quarantine_recheck');assert.equal(h[24].migration_name,'20261230002500_smart_text_intake');assert.equal(h[23].migration_name,'20261230002400_delivery_price_and_order_draft');assert.equal(h[22].migration_name,'20261230002300_core_invoice_matching_project_ledger');assert.equal(h[21].migration_name,'20261230002200_core_cash_registration_allocation');assert.equal(h[20].migration_name,'20261230002100_core_signed_return_and_red_correction');assert.equal(h[19].migration_name,'20261230002000_core_delivery_reject_return_quarantine');assert.equal(h[18].migration_name,'20261230001900_core_delivery_signature_receivable');assert.equal(h[16].migration_name,'20261230001700_core_stock_reservation');assert.equal(h[17].migration_name,'20261230001800_core_stock_dispatch_transit');assert.equal(h[15].migration_name,'20261230001600_core_manual_sales_order');assert.equal(h[14].migration_name,'20261230001500_core_customer_grade');assert.equal(h[13].migration_name,'20261230001400_core_goods_receipt_posting');assert.equal(h[12].migration_name,'20261230001300_core_receipt_disposition');
    assert.deepEqual(await allCounts(db),Array(NEW.length).fill(0n));
    assert.deepEqual((await db.read(sql`SELECT code FROM permission ORDER BY code`)).map(r=>r.code),[...ACTION_CODES].sort());
    assert.deepEqual((await db.read(sql`SELECT role_code,permission_code FROM role_permission ORDER BY role_code,permission_code`)).map(x=>x.role_code+':'+x.permission_code),ACTION_CODES.flatMap(a=>definition(a).roles.map(r=>r+':'+a)).sort());
    const base=buildApp();try{assert.equal((await base.inject({method:'GET',url:policyRoot(p.project.p1)})).statusCode,404);}finally{await base.close();}
    await H.seed(db,p);await H.credentials(db,p);await H.seedPosting(db,p);oldLedger=await ledger(db);
    ep=await H.endpoint(svc,store);two=await H.endpoint(AuthSessions.fixture(fixture.fork(),CONFIRM,rate,()=>clock),store);
    await login(ep,p,tokens,[...ROLE_CODES,'DUAL','MIXED','ONLY_PROJECT','FOREIGN_OWNER','NOROLE']);C=clients(ep,tokens);
    for(const role of ROLE_CODES)for(const channel of ['WEB','MINI'])assert.equal(H.ok(await C.get(role,'/api/v1/auth/'+channel.toLowerCase()+'/me',channel)).userId,p.user[role]);
    const path=policyRoot(p.project.p1,p.sku.k1),r=H.ok(await C.get('OWNER',path));
    assert.equal(r.isConfigured,false);assert.equal(r.policyVersion,'0');assert.equal(r.policyCurrent,false);
    for(const role of ['ADMIN','FINANCE','PURCHASER','WAREHOUSE','SALESPERSON','FOREIGN_OWNER','NOROLE'])await H.expect(C.get(role,path),404);
    po=await approvedPo(C,p);a=await arrival(C,p,po);b=await arrival(C,p,po,'2000','2000','0');
    assert.equal(a.split.temporaryCustodyBaseQtyE3,'6000');assert.equal(a.split.immediateRejectedBaseQtyE3,'2000');assert.equal(a.split.lotId,b.split.lotId);
    await H.expect(begin(C,a,input(a,'1000')),422);
    const s=H.ok(await C.get('ADMIN',disp(a)+'/sources/'+a.id));assert.equal(s.splits[0].remainingTemporaryBaseQtyE3,'6000');denySensitive(s);
    assert.deepEqual(await ledger(db),oldLedger);
  });
  await t.test('[示例] independent two-OWNER explicit policy, CAS, prior token scope, strict required subject/batch slots and no implicit default',async()=>{
    const path=policyRoot(p.project.p1,p.sku.k1),request=path+'/requests';
    await H.expect(C.post('WAREHOUSE',request,config()),404);
    await H.expect(C.post('OWNER',request,config('0',{requiredBatchTypes:[]})),400);
    await H.expect(C.post('OWNER',request,config('0',{validUntilExclusive:day()})),422);
    const key=u(),body=config(),r=H.ok(await C.post('OWNER',request,body,key));
    assert.equal(H.ok(await C.post('OWNER',request,body,key,'MINI')).replayed,true);
    await H.expect(C.post('OWNER',request,config('0',{minimumRemainingDays:2}),key),409);
    await H.expect(C.post('OWNER',request+'/'+r.id+'/approve',{expectedVersion:'0'}),404);
    const parallel=H.ok(await C.post('OWNER',request,config()));
    const k=u(),results=await Promise.all([C.post('DUAL',request+'/'+r.id+'/approve',{expectedVersion:'0'},k,'MINI',ep),C.post('DUAL',request+'/'+parallel.id+'/approve',{expectedVersion:'0'},u(),'WEB',two)]);
    assert.deepEqual(results.map(v=>v.status).sort(),[200,409]);
    const winner=results[0].status===200?r:parallel,loser=winner.id===r.id?parallel:r;
    assert.equal(H.ok(await C.get('OWNER',path)).policyVersion,'1');
    assert.equal(H.ok(await C.get('OWNER',path)).policyCurrent,true);
    assert.equal(H.ok(await C.get('OWNER',path)).costBasis,'GROSS_CENTS');
    assert.equal(H.ok(await C.post('DUAL',request+'/'+loser.id+'/reject',{expectedVersion:'0',reason:'STALE_VERSION'})).event,'REJECTED');
    if(winner.id===r.id)assert.equal(H.ok(await C.post('DUAL',request+'/'+r.id+'/approve',{expectedVersion:'0'},k)).replayed,true);
    assert.equal(H.ok(await C.get('OWNER',request+'?limit=1')).total,'2');
  });
  await t.test('[示例] exact material identities and raw originals, valid current policy, five read roles not raw/price',async()=>{
    subject=await evidence(C,ep,p,'SUPPLIER_BUSINESS_LICENSE');factory=await evidence(C,ep,p,'MANUFACTURER_SC_LICENSE');report=await evidence(C,ep,p,'BATCH_INSPECTION_REPORT');
    title=await upload(C,ep,p);refs=[subject.ref,factory.ref,report.ref];
    const options=disp(a)+'/sources/'+a.id+'/splits/'+a.split.splitId+'/evidence-options?contentVersion='+a.cv;
    const beforeOptions=await ledger(db),op=H.ok(await C.get('WAREHOUSE',options,'MINI'));
    assert.equal(op.policyVersion,'1');assert.equal(op.currentReadinessNotEvaluated,true);
    assert.deepEqual([...op.requiredSlots].sort(),refs.map(x=>x.slot).sort());
    assert.deepEqual(op.items.map(x=>[x.slot,x.recordId,x.version]).sort(),refs.map(x=>[x.slot,x.recordId,x.version]).sort());
    for(const x of op.items){assert.deepEqual(Object.keys(x).sort(),['slot','recordId','version','type','documentNo','reviewState','dateState','notFoodSafetyApproval','physicalIntegrityNotRechecked'].sort());assert.equal(x.reviewState,'APPROVED');assert.equal(x.dateState,'CURRENT_PERIOD');assert.equal(x.notFoodSafetyApproval,true);assert.equal(x.physicalIntegrityNotRechecked,true);}
    await H.expect(C.get('FINANCE',options),404);await H.expect(C.get('ADMIN',options),404);
    assert.deepEqual(await ledger(db),beforeOptions);
    for(const role of ['OWNER','FINANCE','ADMIN','WAREHOUSE','PURCHASER'])for(const ch of ['WEB','MINI']){
      const x=H.ok(await C.get(role,disp(a)+'/sources/'+a.id,ch));assert.equal(x.splits[0].remainingTemporaryBaseQtyE3,'6000');denySensitive(x);
    }
    for(const role of ['FOREIGN_OWNER','SALESPERSON','ONLY_PROJECT','MIXED','NOROLE'])await H.expect(C.get(role,disp(a)+'/sources/'+a.id),404);
    await H.expect(C.get('OWNER',root(a.project,p.warehouse.w2)+'/receipt-dispositions/sources/'+a.id),404);
    await H.expect(C.get('ADMIN','/api/v1/core/projects/'+a.project+'/evidence-attachments/'+title.id+'/download','MINI'),404);
    await H.expect(begin(C,a,input(a,6001,'READY_OWNED_QUALIFIED',refs)),422);
    await H.expect(begin(C,a,{...input(a,1000,'READY_OWNED_QUALIFIED',refs),splitId:u()}),404);
    await H.expect(begin(C,a,input(a,1000,'READY_OWNED_QUALIFIED',[{...report.ref,slot:'SUPPLIER_BUSINESS_LICENSE'}])),404);
    await H.expect(begin(C,a,input(a,1000,'READY_OWNED_QUALIFIED',[...refs,{slot:'BATCH_CONFORMITY_CERTIFICATE',recordId:u(),version:'1'}])),422);
    await H.expect(C.post('WAREHOUSE',disp(a),input(a,1000,'READY_OWNED_QUALIFIED',refs),u(),'WEB',ep,{'x-csrf-token':'invalid'}),403);
  });
  await t.test('[示例] true four independent people, actual quality and title bytes, historical approved 4 of original 6, no monetary write',async()=>{
    const body=input(a,4000,'READY_OWNED_QUALIFIED',refs),key=u();qualified=receive(await begin(C,a,body,key),1,'SUBMITTED');
    assert.equal(receive(await begin(C,a,body,key,'MINI'),1,'SUBMITTED',true).id,qualified.id);
    await H.expect(begin(C,a,input(a,3999,'READY_OWNED_QUALIFIED',refs),key),409);
    await H.expect(decide(C,a,qualified,'approve','OWNER',{expectedVersion:'1'}),422);
    await H.expect(decide(C,a,qualified,'quality-review','OWNER',qualityBody(1)),404);
    await H.expect(decide(C,a,qualified,'quality-review','ADMIN',{...qualityBody(1),physicalCheck:'UNCHECKED'}),400);
    await H.expect(decide(C,a,qualified,'finance-review','FINANCE',financeBody(1,report.raw)),422);
    await H.expect(decide(C,a,qualified,'finance-review','FINANCE',{...financeBody(1,title),titleAndCostConfirmed:false}),422);
    const fk=u();receive(await decide(C,a,qualified,'finance-review','FINANCE',financeBody(1,title),fk,'MINI'),2,'FINANCE_REVIEWED');
    assert.equal(receive(await decide(C,a,qualified,'finance-review','FINANCE',financeBody(1,title),fk),2,'FINANCE_REVIEWED',true).id,qualified.id);
    receive(await decide(C,a,qualified,'quality-review','ADMIN',qualityBody(2)),3,'QUALITY_REVIEWED');
    k=u();receive(await decide(C,a,qualified,'approve','OWNER',{expectedVersion:'3'},k,'MINI'),4,'APPROVED');
    assert.equal(receive(await decide(C,a,qualified,'approve','OWNER',{expectedVersion:'3'},k),4,'APPROVED',true).id,qualified.id);
    for(const role of ['OWNER','FINANCE','ADMIN','WAREHOUSE','PURCHASER']){
      const d=await approvedRead(C,a,qualified,role);denySensitive(d,role==='OWNER');assert.equal(d.qtyE3,'4000');assert.equal(d.status,'APPROVED');assert.equal(d.currentReadinessNotEvaluated,true);assert.equal(d.notInventory,true);assert.equal(d.notPosted,true);assert.equal(d.evidenceChecks.length,3);
      assert.equal(d.qualityReviewerId,p.user.ADMIN);assert.equal(d.financeReviewerId,p.user.FINANCE);assert.equal(d.ownerReviewerId,p.user.OWNER);assert.equal(d.makerId,p.user.WAREHOUSE);
      if(role==='OWNER')assert.equal(d.titleAttachmentId,title.id);else assert(!Object.hasOwn(d,'titleAttachmentId'));
    }
    assert.equal(H.ok(await C.get('WAREHOUSE',disp(a)+'/sources/'+a.id)).splits[0].remainingTemporaryBaseQtyE3,'2000');
    assert.deepEqual(await ledger(db),oldLedger);
  });
  await t.test('[示例] missing batch report permits explicit quarantine only; missing subject never permitted; true second 2kg, no over-allocation',async()=>{
    const missing=[subject.ref,factory.ref];
    const wrong=receive(await begin(C,a,input(a,2000,'READY_OWNED_QUARANTINE',[factory.ref])),1,'SUBMITTED');
    await H.expect(decide(C,a,wrong,'quality-review','ADMIN',qualityBody(1)),422);
    receive(await decide(C,a,wrong,'reject','OWNER',{expectedVersion:'1',reason:'SOURCE_OR_POLICY_NOT_ACCEPTABLE'}),2,'REJECTED');
    const bad=receive(await begin(C,a,input(a,2000,'READY_OWNED_QUALIFIED',missing)),1,'SUBMITTED');
    await H.expect(decide(C,a,bad,'quality-review','ADMIN',qualityBody(1)),422);
    quarantine=receive(await begin(C,a,input(a,2000,'READY_OWNED_QUARANTINE',missing)),1,'SUBMITTED');
    receive(await decide(C,a,quarantine,'quality-review','ADMIN',qualityBody(1),u(),'MINI'),2,'QUALITY_REVIEWED');
    receive(await decide(C,a,quarantine,'finance-review','FINANCE',financeBody(2,title)),3,'FINANCE_REVIEWED');
    receive(await decide(C,a,quarantine,'approve','DUAL',{expectedVersion:'3'}),4,'APPROVED');
    const d=await approvedRead(C,a,quarantine,'WAREHOUSE');assert.equal(d.holdBatchReport,true);assert.equal(d.holdRemainingDays,false);
    const x=H.ok(await C.get('WAREHOUSE',disp(a)+'/sources/'+a.id)).splits[0];assert.equal(x.approvedQualifiedBaseQtyE3,'4000');assert.equal(x.approvedQuarantineBaseQtyE3,'2000');assert.equal(x.approvedRejectedBaseQtyE3,'0');assert.equal(x.remainingTemporaryBaseQtyE3,'0');
    await H.expect(begin(C,a,input(a,1,'REJECTED')),422);
    const los=receive(await begin(C,b,input(b,2000,'REJECTED')),1,'SUBMITTED');
    const los2=receive(await begin(C,b,input(b,2000,'REJECTED')),1,'SUBMITTED');
    const decisions=await Promise.all([decide(C,b,los,'approve','OWNER',{expectedVersion:'1'},u(),'WEB',ep),decide(C,b,los2,'approve','DUAL',{expectedVersion:'1'},u(),'MINI',two)]);
    assert.deepEqual(decisions.map(v=>v.status).sort(),[200,422]);
    assert.equal(H.ok(await C.get('WAREHOUSE',disp(b)+'/sources/'+b.id)).splits[0].approvedRejectedBaseQtyE3,'2000');
    assert.deepEqual(await ledger(db),oldLedger);
  });
  await t.test('[示例] immutable actual 13 new tables, maintenance safeguard, old ledger, V3 actual finance-proof binding',async()=>{
    const before=await allCounts(db);assert(before.every(x=>x>0n));
    for(const table of NEW){
      await assert.rejects(db.transaction(tx=>tx.execute(query('DELETE FROM '+table))));
      if(db.dialect==='postgres')await assert.rejects(db.transaction(tx=>tx.execute(query('TRUNCATE TABLE '+table+' CASCADE'))));
      else await assert.rejects(db.transaction(tx=>tx.execute(query('INSERT OR REPLACE INTO '+table+' SELECT * FROM '+table+' LIMIT 1'))));
      if(!['compliance_rule','receipt_disposition_source_guard'].includes(table)){
        const column=table==='compliance_rule_request'||table==='compliance_rule_decision'||table==='compliance_rule_event'||table==='receipt_disposition'?'id':'org_id';
        await assert.rejects(db.transaction(tx=>tx.execute(query('UPDATE '+table+' SET '+column+'='+column))));
      }
    }
    assert.deepEqual(await allCounts(db),before);assert.deepEqual(await ledger(db),oldLedger);
    const m=await buildEvidenceManifest(db,store,CONFIRM);assert.equal(m.format,'XPH_EVIDENCE_V4');assert.equal(m.schema.length,29);assert.equal(m.schema[28].name,'20261230002900_delivery_picking_internal_trips');assert.equal(m.schema[27].name,'20261230002800_intake_source_and_confirmed_drafts');assert.equal(m.schema[26].name,'20261230002700_core_inventory_count');assert.equal(m.schema[25].name,'20261230002600_core_quarantine_recheck');assert.equal(m.schema[24].name,'20261230002500_smart_text_intake');assert.equal(m.schema[23].name,'20261230002400_delivery_price_and_order_draft');assert.equal(m.schema[22].name,'20261230002300_core_invoice_matching_project_ledger');assert.equal(m.schema[21].name,'20261230002200_core_cash_registration_allocation');assert.equal(m.schema[20].name,'20261230002100_core_signed_return_and_red_correction');assert.equal(m.schema[19].name,'20261230002000_core_delivery_reject_return_quarantine');assert.equal(m.schema[18].name,'20261230001900_core_delivery_signature_receivable');assert.equal(m.schema[16].name,'20261230001700_core_stock_reservation');assert.equal(m.schema[17].name,'20261230001800_core_stock_dispatch_transit');assert.equal(m.schema[15].name,'20261230001600_core_manual_sales_order');assert(m.titleProofBindings.some(x=>x.dispositionId===qualified.id&&x.attachmentId===title.id&&x.financeReviewEventVersion==='2'));
    assert(m.titleProofBindings.some(x=>x.dispositionId===quarantine.id&&x.attachmentId===title.id&&x.financeReviewEventVersion==='3'));
    const item=m.objects.find(x=>x.id===title.id);assert.deepEqual(await readFile(join(store.fixtureRootForTests(),item.objectKey)),title.pdf);
    clone=await createFixture({throughReceiptArrival:true});peers.push(clone);await H.seed(clone.db,p);
    await assert.rejects(restoreEvidenceFixture(db,store,clone.db,clone.evidenceStore,m,CONFIRM));
    const dst=await createFixture();peers.push(dst);await H.seed(dst.db,p);await H.credentials(dst.db,p);
    await cloneEvidenceReferences(db,dst.db);
    const targetEp=await H.endpoint(AuthSessions.fixture(dst.db,CONFIRM,randomBytes(32),()=>clock),dst.evidenceStore),targetTokens={};
    try{
      await login(targetEp,p,targetTokens,['OWNER','DUAL','WAREHOUSE','PURCHASER']);
      const T=clients(targetEp,targetTokens);await approvePolicy(T,p);
      const targetPo=await approvedPo(T,p,p.project.p1,p.warehouse.w1,'30000'),targetArrival=await arrival(T,p,targetPo,'30000','30000','0');
      // Independent [示例] target metadata reconstructed under the real DB constraints.
      // This only models the reference component of backup; not a new operational approval.
      for(const proof of m.titleProofBindings)await cloneTitleReference(db,dst.db,proof,targetArrival);
      assert.deepEqual(await readdir(dst.evidenceStore.fixtureRootForTests()),[]);
      const bad=JSON.parse(JSON.stringify(m));bad.titleProofBindings[0].uploaderId=u();
      await assert.rejects(restoreEvidenceFixture(db,store,dst.db,dst.evidenceStore,bad,CONFIRM));
      assert.deepEqual(await readdir(dst.evidenceStore.fixtureRootForTests()),[]);
      assert.deepEqual(await restoreEvidenceFixture(db,store,dst.db,dst.evidenceStore,m,CONFIRM),{missingIds:[],corruptIds:[],orphanKeys:[]});
      assert.deepEqual(await buildEvidenceManifest(dst.db,dst.evidenceStore,CONFIRM),m);
      assert.deepEqual(await readFile(join(dst.evidenceStore.fixtureRootForTests(),item.objectKey)),title.pdf);
    }finally{await targetEp.app.close();}
    assert.deepEqual(await buildEvidenceManifest(db,store,CONFIRM),m);
  });
  await t.test('[示例] actual civil remaining-day gate, expired/unknown lot cannot READY, and same actual employee cannot combine review roles',async()=>{
    const zpo=await approvedPo(C,p,p.project.p1,p.warehouse.w1,'5000');
    const shortBatch='[示例]D2-临期';
    const short=await arrival(C,p,zpo,'3000','3000','0',{batchNo:shortBatch,endDate:day(2)});
    const shortProof=await evidence(C,ep,p,'BATCH_INSPECTION_REPORT',{extra:{batchNo:shortBatch}});
    const shortRefs=[subject.ref,factory.ref,shortProof.ref];
    const d=receive(await begin(C,short,input(short,1000,'READY_OWNED_QUALIFIED',shortRefs)),1,'SUBMITTED');
    await H.expect(decide(C,short,d,'quality-review','ADMIN',qualityBody(1)),422);
    const hold=receive(await begin(C,short,input(short,1000,'READY_OWNED_QUARANTINE',shortRefs)),1,'SUBMITTED');
    receive(await decide(C,short,hold,'quality-review','ADMIN',qualityBody(1)),2,'QUALITY_REVIEWED');
    const hd=await approvedRead(C,short,hold);assert.equal(hd.holdBatchReport,false);assert.equal(hd.holdRemainingDays,true);
    const expired=await arrival(C,p,zpo,'1000','1000','0',{batchNo:'[示例]D2-已过期',endDate:day(-1)});
    assert.equal(expired.split.expiryAtArrival,'EXPIRED_AT_ARRIVAL');
    await H.expect(begin(C,expired,input(expired,100,'READY_OWNED_QUARANTINE',[])),422);
    await H.expect(begin(C,expired,input(expired,100,'READY_OWNED_QUALIFIED',[])),422);
    const unknown=await arrival(C,p,zpo,'1000','1000','0',{actualManufacturerId:null});
    assert.equal(unknown.split.lotIdentityState,'MANUFACTURER_UNKNOWN');await H.expect(begin(C,unknown,input(unknown,100,'READY_OWNED_QUARANTINE',[])),422);
    const actualReject=receive(await begin(C,unknown,input(unknown,1000,'REJECTED')),1,'SUBMITTED');
    receive(await decide(C,unknown,actualReject,'approve','OWNER',{expectedVersion:'1'}),2,'APPROVED');
    // Independently assign synthetic additional roles on the OWNER review account.
    await db.transaction(async tx=>{for(const role of ['WAREHOUSE','ADMIN']){
      await tx.execute(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${p.org},${p.user.DUAL},${role})`);
      await tx.execute(sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${p.org},${p.user.DUAL},${role},${p.project.p1})`);
      await tx.execute(sql`INSERT INTO warehouse_member(org_id,user_id,role_code,warehouse_id) VALUES(${p.org},${p.user.DUAL},${role},${p.warehouse.w1})`);
    }});
    await login(ep,p,tokens,['DUAL']);
    const self=receive(await C.post('DUAL',disp(short),input(short,1000,'READY_OWNED_QUARANTINE',shortRefs)),1,'SUBMITTED');
    await H.expect(decide(C,short,self,'quality-review','DUAL',qualityBody(1)),404);
    await H.expect(decide(C,short,self,'approve','DUAL',{expectedVersion:'1'}),404);
    const separate=receive(await begin(C,short,input(short,1000,'READY_OWNED_QUARANTINE',shortRefs)),1,'SUBMITTED');
    receive(await decide(C,short,separate,'quality-review','DUAL',qualityBody(1)),2,'QUALITY_REVIEWED');
    receive(await decide(C,short,separate,'finance-review','FINANCE',financeBody(2,title)),3,'FINANCE_REVIEWED');
    await H.expect(decide(C,short,separate,'approve','DUAL',{expectedVersion:'3'}),404);
    receive(await decide(C,short,separate,'approve','OWNER',{expectedVersion:'3'}),4,'APPROVED');
    assert.equal(H.ok(await C.get('WAREHOUSE',disp(short)+'/sources/'+short.id)).splits[0].remainingTemporaryBaseQtyE3,'2000');
    assert.deepEqual(await ledger(db),oldLedger);
  });
  await t.test('[示例] corrupt actual file is 503 not a hold; role change during lock-out bytes cannot commit; final current materials and reviewers rechecked',async()=>{
    const freshPo=await approvedPo(C,p,p.project.p1,p.warehouse.w1,'9000'),x=await arrival(C,p,freshPo,'9000','9000','0');extraSource=x;
    const d=receive(await begin(C,x,input(x,1000,'READY_OWNED_QUALIFIED',refs)),1,'SUBMITTED');
    const m=await buildEvidenceManifest(db,store,CONFIRM),doc=m.objects.find(v=>v.id===subject.raw.id),location=join(store.fixtureRootForTests(),doc.objectKey);
    const bytes=await readFile(location),corrupt=Buffer.from(bytes);corrupt[2]^=1;
    const old=await allCounts(db);
    try{
      await writeFile(location,corrupt);
      await H.expect(decide(C,x,d,'quality-review','ADMIN',qualityBody(1)),503);
      assert.deepEqual(await allCounts(db),old);
    }finally{await writeFile(location,bytes);}
    const proto=Object.getPrototypeOf(store),original=proto.readVerified;
    let once=false;
    try{
      proto.readVerified=async function(...args){const buf=await original.apply(this,args);if(this===store&&!once){once=true;await db.transaction(tx=>tx.execute(sql`UPDATE app_user SET enabled=0 WHERE org_id=${p.org} AND id=${p.user.ADMIN}`));}return buf;};
      await H.expect(decide(C,x,d,'quality-review','ADMIN',qualityBody(1)),401);assert(once);
    }finally{proto.readVerified=original;await db.transaction(tx=>tx.execute(sql`UPDATE app_user SET enabled=1 WHERE org_id=${p.org} AND id=${p.user.ADMIN}`));}
    assert.deepEqual(await allCounts(db),old);await login(ep,p,tokens,['ADMIN']);
    receive(await decide(C,x,d,'quality-review','ADMIN',qualityBody(1)),2,'QUALITY_REVIEWED');
    const otherTitle=await upload(C,ep,p,p.project.p2);await H.expect(decide(C,x,d,'finance-review','FINANCE',financeBody(2,otherTitle)),404);
    receive(await decide(C,x,d,'finance-review','FINANCE',financeBody(2,title)),3,'FINANCE_REVIEWED');
    once=false;
    try{
      proto.readVerified=async function(...args){const buf=await original.apply(this,args);if(this===store&&!once){once=true;await db.transaction(tx=>tx.execute(sql`UPDATE app_user SET enabled=0 WHERE org_id=${p.org} AND id=${p.user.FINANCE}`));}return buf;};
      await H.expect(decide(C,x,d,'approve','OWNER',{expectedVersion:'3'}),422);assert(once);
    }finally{proto.readVerified=original;await db.transaction(tx=>tx.execute(sql`UPDATE app_user SET enabled=1 WHERE org_id=${p.org} AND id=${p.user.FINANCE}`));}
    await login(ep,p,tokens,['FINANCE']);assert.equal((await approvedRead(C,x,d)).version,'3');
    // Actual error in the immutable command append must roll back final approval and quota.
    const snapshot=await allCounts(db);
    if(db.dialect==='postgres')await db.transaction(tx=>tx.execute(query("CREATE FUNCTION ex_d2_fail_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'example rollback'; END; $$")));
    await db.transaction(tx=>tx.execute(query(db.dialect==='postgres'?'CREATE TRIGGER ex_d2_fail BEFORE INSERT ON receipt_disposition_command FOR EACH ROW EXECUTE FUNCTION ex_d2_fail_fn()':"CREATE TRIGGER ex_d2_fail BEFORE INSERT ON receipt_disposition_command BEGIN SELECT RAISE(ABORT,'example rollback'); END")));
    try{await H.expect(decide(C,x,d,'approve','OWNER',{expectedVersion:'3'}),500);assert.deepEqual(await allCounts(db),snapshot);}
    finally{await db.transaction(async tx=>{await tx.execute(query(db.dialect==='postgres'?'DROP TRIGGER ex_d2_fail ON receipt_disposition_command':'DROP TRIGGER ex_d2_fail'));if(db.dialect==='postgres')await tx.execute(query('DROP FUNCTION ex_d2_fail_fn()'));});}
    await H.expect(decide(C,x,d,'approve','OWNER',{expectedVersion:'2'}),409);
    receive(await decide(C,x,d,'approve','OWNER',{expectedVersion:'3'}),4,'APPROVED');
    // Old approved evidence must not become current if its latest material is an invisible draft.
    const pending=receive(await begin(C,x,input(x,1000,'READY_OWNED_QUALIFIED',refs)),1,'SUBMITTED');
    const newRaw=await upload(C,ep,p);
    H.ok(await C.post('PURCHASER',report.url+'/versions',{expectedRevision:'3',expectedLatestVersion:'1',attachmentId:newRaw.id,documentNo:'[示例]新版待审核',issuer:'[示例]签发',issuedOn:day(-7),validFrom:day(-7),endDate:day(15),endBoundary:'EXCLUSIVE_DATE',applicableScope:'[示例]适用范围'}));
    const hidden=await H.expect(decide(C,x,pending,'quality-review','ADMIN',qualityBody(1)),422);
    assert.deepEqual(Object.keys(hidden.data).sort(),['code','message','requestId']);
    const noDraft=await H.expect(begin(C,x,input(x,1000,'READY_OWNED_QUALIFIED',[subject.ref,factory.ref,{...report.ref,version:'2'}])),404);
    assert.deepEqual(Object.keys(noDraft.data).sort(),['code','message','requestId']);
    assert.equal((await approvedRead(C,x,d)).status,'APPROVED');assert.deepEqual(await ledger(db),oldLedger);
  });
  await t.test('[示例] current rule change and report revocation do not reclassify historical approved units or duplicate exact replay',async()=>{
    H.ok(await C.post('ADMIN',report.version+'/revoke',{expectedRevision:'4',reason:'DOCUMENT_WITHDRAWN'}));
    const hist=await approvedRead(C,a,qualified);assert.equal(hist.status,'APPROVED');assert.equal(hist.currentReadinessNotEvaluated,true);
    assert.equal(receive(await decide(C,a,qualified,'approve','OWNER',{expectedVersion:'3'},k),4,'APPROVED',true).id,qualified.id);
    const path=policyRoot(p.project.p1,p.sku.k1)+'/requests',r=H.ok(await C.post('OWNER',path,{expectedVersion:'1',state:'DISABLED'}));
    assert.equal(H.ok(await C.post('DUAL',path+'/'+r.id+'/approve',{expectedVersion:'1'})).resultVersion,'2');
    const disabled=H.ok(await C.get('OWNER',policyRoot(p.project.p1,p.sku.k1)));assert.equal(disabled.policyVersion,'2');assert.equal(disabled.policyCurrent,false);await H.expect(begin(C,extraSource,input(extraSource,1,'READY_OWNED_QUARANTINE',[subject.ref,factory.ref])),422);
    assert.equal((await approvedRead(C,a,qualified)).status,'APPROVED');assert.equal(H.ok(await C.get('OWNER',disp(a)+'/sources/'+a.id)).splits[0].remainingTemporaryBaseQtyE3,'0');
    assert.equal(H.ok(await C.get('OWNER',disp(a)+'?limit=1')).items.length,1);
    await H.expect(C.get('OWNER',disp(a)+'/'+qualified.id+'?other=1'),400);
    const newReq=H.ok(await C.post('OWNER',policyRoot(p.project.p1,p.sku.k2)+'/requests',config()));
    await db.transaction(tx=>tx.execute(sql`UPDATE app_user SET enabled=0 WHERE org_id=${p.org} AND id=${p.user.OWNER}`));
    try{
      await H.expect(C.post('DUAL',policyRoot(p.project.p1,p.sku.k2)+'/requests/'+newReq.id+'/approve',{expectedVersion:'0'}),422);
      assert.equal(H.ok(await C.post('DUAL',policyRoot(p.project.p1,p.sku.k2)+'/requests/'+newReq.id+'/reject',{expectedVersion:'0',reason:'POLICY_NOT_ACCEPTABLE'})).event,'REJECTED');
    }finally{await db.transaction(tx=>tx.execute(sql`UPDATE app_user SET enabled=1 WHERE org_id=${p.org} AND id=${p.user.OWNER}`));}
  });

}

/** Explicit fixture-only evidence metadata copy; not a general database backup. */
async function cloneEvidenceReferences(src,dst){
  const attachments=await src.read(sql`SELECT * FROM attachment ORDER BY id`),records=await src.read(sql`SELECT * FROM evidence_record ORDER BY id`),versions=await src.read(sql`SELECT * FROM evidence_version ORDER BY version`),events=await src.read(sql`SELECT * FROM evidence_event ORDER BY revision`);
  await dst.transaction(async tx=>{
    for(const r of attachments)await tx.execute(sql`INSERT INTO attachment(id,org_id,project_id,uploader_id,object_key,sha256,byte_length,mime,created_ms,status) VALUES(${r.id},${r.org_id},${r.project_id},${r.uploader_id},${r.object_key},${r.sha256},${n(r.byte_length)},${r.mime},${n(r.created_ms)},${r.status})`);
    for(const r of records)await tx.execute(sql`INSERT INTO evidence_record(id,org_id,project_id,source_supplier_id,scope_kind,type,manufacturer_id,sku_id,batch_no,production_date,initial_version) VALUES(${r.id},${r.org_id},${r.project_id},${r.source_supplier_id},${r.scope_kind},${r.type},${r.manufacturer_id},${r.sku_id},${r.batch_no},${r.production_date},${n(r.initial_version)})`);
    // Version creation is revision-ordered and must precede only its own real event sequence.
    for(const record of records){
      const relevant=events.filter(e=>e.record_id===record.id).sort((a,b)=>n(a.revision)<n(b.revision)?-1:1);
      for(const e of relevant){
        if(e.operation==='VERSION_CREATED'){
          const r=versions.find(v=>v.record_id===e.record_id&&n(v.version)===n(e.version));
          assert(r);
          await tx.execute(sql`INSERT INTO evidence_version(org_id,project_id,record_id,version,maker_id,attachment_id,created_revision,document_no,issuer,issued_on,valid_from,end_date,end_boundary,end_exclusive,applicable_scope) VALUES(${r.org_id},${r.project_id},${r.record_id},${n(r.version)},${r.maker_id},${r.attachment_id},${n(r.created_revision)},${r.document_no},${r.issuer},${r.issued_on},${r.valid_from},${r.end_date},${r.end_boundary},${r.end_exclusive},${r.applicable_scope})`);
        }
        await tx.execute(sql`INSERT INTO evidence_event(org_id,project_id,record_id,version,revision,actor_id,request_id,operation,before_state,after_state,reason,occurred_ms) VALUES(${e.org_id},${e.project_id},${e.record_id},${n(e.version)},${n(e.revision)},${e.actor_id},${e.request_id},${e.operation},${e.before_state},${e.after_state},${e.reason},${n(e.occurred_ms)})`);
      }
    }
  });
}
async function cloneTitleReference(src,dst,binding,target){
  // Model an independent synthetic database restored separately: only the immutable
  // reference identity is required by V3; target is a genuine approved D1 fact.
  const d=(await src.read(sql`SELECT * FROM receipt_disposition WHERE id=${binding.dispositionId}`))[0],proof=(await src.read(sql`SELECT * FROM receipt_disposition_title_proof WHERE disposition_id=${binding.dispositionId}`))[0];
  const ev=await src.read(sql`SELECT * FROM receipt_disposition_event WHERE disposition_id=${binding.dispositionId} ORDER BY event_version`);
  const prior=await src.read(sql`SELECT * FROM receipt_disposition_report_ref WHERE disposition_id=${binding.dispositionId} ORDER BY slot`);
  const quality=ev.find(e=>e.operation==='QUALITY_REVIEWED'),finance=ev.find(e=>e.operation==='FINANCE_REVIEWED');
  assert(d&&proof&&finance);assert.equal(n(finance.event_version).toString(),binding.financeReviewEventVersion);
  // Restore the source's actual previously verified immutable reference and review
  // results in the independently seeded database, before copying original bytes.
  // No new business approval or quantity allocation; this is attachment-reference
  // recovery evidence only, not a full database backup or re-performance of review.
  const now=BigInt(Date.now()),did=d.id,org=d.org_id,project=d.project_id;
  const historicalChecks=quality?await src.read(sql`SELECT * FROM receipt_disposition_evidence_check WHERE disposition_id=${did} AND event_version=${n(quality.event_version)}`):[];
  await dst.transaction(async tx=>{
    await tx.execute(sql`INSERT INTO receipt_disposition(id,org_id,project_id,warehouse_id,receipt_id,receipt_content_version,split_id,sku_id,maker_id,qty_e3,target,policy_version,rejection_reason,created_ms,initial_version,initial_operation)
      VALUES(${did},${org},${project},${target.warehouse},${target.id},${BigInt(target.cv)},${target.split.splitId},${d.sku_id},${d.maker_id},${n(d.qty_e3)},${d.target},1,NULL,${now},1,'SUBMITTED')`);
    for(const r of prior)await tx.execute(sql`INSERT INTO receipt_disposition_report_ref(org_id,project_id,disposition_id,slot,record_id,evidence_version) VALUES(${org},${project},${did},${r.slot},${r.record_id},${n(r.evidence_version)})`);
    const write=async(ver,actor,op,physical=null,holdBatch=null,holdDays=null)=>{
      await tx.execute(sql`INSERT INTO receipt_disposition_event(org_id,project_id,disposition_id,event_version,actor_id,operation,reason,physical_check,hold_batch,hold_days,occurred_ms,request_id)
       VALUES(${org},${project},${did},${ver},${actor},${op},NULL,${physical},${holdBatch},${holdDays},${now},${u()})`);
      await tx.execute(sql`INSERT INTO receipt_disposition_command(org_id,project_id,disposition_id,event_version,actor_id,operation,idem_key,request_hash) VALUES(${org},${project},${did},${ver},${actor},${op},${u()},${'1'.repeat(64)})`);
    };
    await write(1n,d.maker_id,'SUBMITTED');
    if(n(finance.event_version)===3n){
      assert(quality&&historicalChecks.length===3);
      for(const r of historicalChecks)await tx.execute(sql`INSERT INTO receipt_disposition_evidence_check(org_id,project_id,disposition_id,event_version,slot,actor_id,operation,outcome,checked_day,record_id,evidence_version,evidence_revision,attachment_id,uploader_id)
        VALUES(${org},${project},${did},2,${r.slot},${quality.actor_id},'QUALITY_REVIEWED',${r.outcome},${day()},${r.record_id},${r.evidence_version===null?null:n(r.evidence_version)},${r.evidence_revision===null?null:n(r.evidence_revision)},${r.attachment_id},${r.uploader_id})`);
      await write(2n,quality.actor_id,'QUALITY_REVIEWED',quality.physical_check,Number(n(quality.hold_batch)),Number(n(quality.hold_days)));
    }
    const v=n(finance.event_version);
    await tx.execute(sql`INSERT INTO receipt_disposition_title_proof(org_id,project_id,disposition_id,event_version,actor_id,operation,proof_kind,proof_ref,attachment_id,uploader_id,cost_basis,confirmed)
      VALUES(${org},${project},${did},${v},${finance.actor_id},'FINANCE_REVIEWED',${proof.proof_kind},${proof.proof_ref},${proof.attachment_id},${proof.uploader_id},${proof.cost_basis},1)`);
    await write(v,finance.actor_id,'FINANCE_REVIEWED');
  });
}

export async function runDispositionUpgrade(t,fixture){
  const {db,evidenceStore:store}=fixture,p=H.plan(),rate=randomBytes(32),tokens={};let clock=Date.now();const svc=AuthSessions.fixture(db,CONFIRM,rate,()=>clock);
  let ep,C,oldOwner,po,a,b,report,oldManifest;
  t.after(async()=>{try{if(ep)await ep.app.close();}finally{await fixture.close();}});
  await t.test('[示例] actual 10, independent 11 feature decision, 12 two projects with company lot and D1 report reference; historical sessions',async()=>{
    await H.seed(db,p);await H.credentials(db,p);await H.seedPosting(db,p);
    ep=await H.endpoint(svc,store);await login(ep,p,tokens,[...ROLE_CODES,'DUAL','NOROLE','FOREIGN_OWNER']);C=clients(ep,tokens);oldOwner=tokens['OWNER:MINI'];
    await H.expect(C.get('OWNER',policyRoot(p.project.p1,p.sku.k1)),404);
    po=await approvedPo(C,p,p.project.p1,p.warehouse.w1,'10000',true);report=await evidence(C,ep,p,'BATCH_INSPECTION_REPORT');
    await ep.app.close();ep=null;await fixture.migrate(); // exact 010→011
    ep=await H.endpoint(svc,store);C=clients(ep,tokens);await H.expect(C.get('OWNER','/api/v1/auth/mini/me','MINI'),401);
    await login(ep,p,tokens,['OWNER','DUAL','FOREIGN_OWNER']);
    const path='/api/v1/core/features/delivery.prices/requests',r=H.ok(await C.post('OWNER',path,{expectedVersion:'0',state:'DISABLED',allowedRoles:[]}));
    assert.equal(H.ok(await C.post('DUAL',path+'/'+r.id+'/approve',{expectedVersion:'0'})).status,'APPROVED');
    await ep.app.close();ep=null;await fixture.migrate({throughReceiptArrival:true});
    ep=await H.endpoint(svc,store);C=clients(ep,tokens);
    const actualSource=H.ok(await C.get('WAREHOUSE',root(po.project,po.warehouse)+'/receipt-sources/'+po.id));po={...po,source:actualSource.lines[0],cv:actualSource.approvedContentVersion};
    a=await arrival(C,p,po,'8000','6000','2000',{reports:[{type:'INSPECTION_REPORT',recordId:report.ref.recordId,version:'1'}]});
    const other=await approvedPo(C,p,p.project.p2);b=await arrival(C,p,other,'2000','2000','0');
    assert.equal(a.split.lotId,b.split.lotId);assert.equal(a.split.reports[0].recordId,report.ref.recordId);
    assert.equal(n((await db.read(sql`SELECT COUNT(*) AS n FROM receipt_arrival_report_ref`))[0].n),1n);
    oldManifest=await buildEvidenceManifest(db,store,CONFIRM);assert.equal(oldManifest.format,'XPH_EVIDENCE_V2');assert.equal(oldManifest.schema.length,12);
    for(const r of [...ROLE_CODES,'DUAL','NOROLE','FOREIGN_OWNER'])for(const ch of ['WEB','MINI'])assert.equal(H.ok(await C.get(r,'/api/v1/auth/'+ch.toLowerCase()+'/me',ch)).userId,p.user[r]);
    await H.expect(C.get('OWNER',disp(a)+'/sources/'+a.id),404);
    await H.expect(H.http(ep,'GET','/api/v1/auth/mini/me',{authorization:'Bearer '+oldOwner}),401);
  });
  await t.test('[示例] genuine nonempty 12→13 migration preserves old fields/bytes/lot/feature; precisely five role groups +1 once, no data or default policy',async()=>{
    await ep.app.close();ep=null;
    const history=await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`);assert.equal(history.length,12);
    const retained=['organization','project','project_profile','warehouse','warehouse_profile','project_warehouse','user_role','project_member','warehouse_member','customer','project_customer','sku','sku_unit','sku_unit_version','project_sku','supplier','manufacturer','project_supplier','supplier_manufacturer','doc_header','doc_line','purchase_order','purchase_order_revision','purchase_order_revision_line','purchase_order_event','purchase_order_command','attachment','attachment_audit_event','attachment_command','evidence_record','evidence_version','evidence_event','evidence_command','feature_catalog','feature_flag_request','feature_flag_decision','feature_flag_revision','feature_flag','feature_config_event','feature_config_command','receipt_arrival','receipt_arrival_revision','receipt_arrival_revision_line','receipt_arrival_event','receipt_arrival_command','receipt_arrival_report_ref','receipt_arrival_fact','receipt_source_guard','production_lot','posting_event','journal_event','journal_line','idempotency','outbox'];
    const snapshot=async()=>Promise.all(retained.map(async name=>(await db.read(query('SELECT * FROM '+name))).map(x=>JSON.stringify(x,(_k,v)=>typeof v==='bigint'?v.toString():v)).sort()));
    const before=await snapshot(),users=await db.read(sql`SELECT * FROM app_user ORDER BY id`),oldRoles=await db.read(sql`SELECT DISTINCT user_id FROM user_role WHERE role_code IN ('OWNER','FINANCE','ADMIN','WAREHOUSE','PURCHASER')`),affected=new Set(oldRoles.map(r=>r.user_id));
    const old=ACTION_CODES.filter(x=>!later(x));
    assert.deepEqual((await db.read(sql`SELECT code FROM permission ORDER BY code`)).map(r=>r.code),[...old].sort());
    assert.deepEqual((await db.read(sql`SELECT role_code,permission_code FROM role_permission ORDER BY role_code,permission_code`)).map(x=>x.role_code+':'+x.permission_code),old.flatMap(a=>definition(a).roles.map(r=>r+':'+a)).sort());
    const expected=users.map(x=>({...x,auth_version:db.dialect==='sqlite'?n(x.auth_version)+(affected.has(x.id)?1n:0n):String(n(x.auth_version)+(affected.has(x.id)?1n:0n))}));
    await fixture.migrate({throughReceiptDisposition:true});const next=await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`);
    assert.equal(next.length,13);assert.equal(next[12].migration_name,'20261230001300_core_receipt_disposition');assert.deepEqual(next.slice(0,12),history);
    assert.deepEqual(await snapshot(),before);assert.deepEqual((await db.read(sql`SELECT * FROM app_user ORDER BY id`)).map(x=>({...x})),expected);
    assert.deepEqual(await allCounts(db),Array(NEW.length).fill(0n));
    assert.deepEqual((await db.read(sql`SELECT code FROM permission ORDER BY code`)).map(r=>r.code),ACTION_CODES.filter(a=>!a.startsWith('customer.grade.')&&!afterGradeAction(a)).sort());
    assert.deepEqual((await db.read(sql`SELECT role_code,permission_code FROM role_permission ORDER BY role_code,permission_code`)).map(x=>x.role_code+':'+x.permission_code),ACTION_CODES.filter(a=>!a.startsWith('customer.grade.')&&!afterGradeAction(a)).flatMap(a=>definition(a).roles.map(r=>r+':'+a)).sort());
    await fixture.migrate({throughReceiptDisposition:true});assert.deepEqual(await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`),next);assert.deepEqual(await snapshot(),before);
    assert.deepEqual((await db.read(sql`SELECT * FROM app_user ORDER BY id`)).map(x=>({...x})),expected);
    ep=await H.endpoint(svc,store);C=clients(ep,tokens);
    for(const role of [...ROLE_CODES,'DUAL','NOROLE','FOREIGN_OWNER'])for(const ch of ['WEB','MINI']){
      const x=await C.get(role,'/api/v1/auth/'+ch.toLowerCase()+'/me',ch);
      if(affected.has(p.user[role]))assert.equal(x.status,401);else assert.equal(H.ok(x).userId,p.user[role]);
    }
    await H.expect(H.http(ep,'GET','/api/v1/auth/mini/me',{authorization:'Bearer '+oldOwner}),401);
    // Auth test clock moves one actual configured five-minute limiter window; old-token checks above were already performed within their TTL.
    clock+=300000;await login(ep,p,tokens,['OWNER','DUAL','ADMIN','PURCHASER','WAREHOUSE','FINANCE']);
    const source=H.ok(await C.get('ADMIN',disp(a)+'/sources/'+a.id,'MINI'));assert.equal(source.splits[0].temporaryCustodyBaseQtyE3,'6000');
    assert.equal(source.splits[0].remainingTemporaryBaseQtyE3,'6000');assert.equal(source.splits[0].lotId,b.split.lotId);
    const policy=H.ok(await C.get('OWNER',policyRoot(p.project.p1,p.sku.k1)));assert.equal(policy.policyVersion,'0');assert.equal(policy.policyCurrent,false);
    await H.expect(begin(C,a,input(a,1)),422);assert.deepEqual(await allCounts(db),Array(NEW.length).fill(0n));
    assert.deepEqual((await C.get('ADMIN',report.version+'/download','MINI')).data,report.raw.pdf);
    const manifest=await buildEvidenceManifest(db,store,CONFIRM);assert.equal(manifest.format,'XPH_EVIDENCE_V3');
    assert.deepEqual(manifest.schema.slice(0,12),oldManifest.schema);assert.deepEqual(manifest.objects,oldManifest.objects);assert.deepEqual(manifest.bindings,oldManifest.bindings);assert.deepEqual(manifest.titleProofBindings,[]);
    assert.equal(n((await db.read(sql`SELECT total_cents FROM journal_event`))[0].total_cents),9007199254740993n);
  });
}

/** Actual two-dialect causal-clock regression using trusted service injection only.
 * Auth and all setup originate from the same real isolated Web/Mini sessions.
 * No system-clock change, client clock parameter, production data or network provider.
 */
export async function runDispositionClockSuite(t,fixture){
  const {db,evidenceStore:store}=fixture,p=H.plan(),rate=randomBytes(32),tokens={},authClock=Date.now(),svc=AuthSessions.fixture(db,CONFIRM,rate,()=>authClock);
  let ep,C,a,b,firstApproval,secondApproval,policyApproval,requestId,policyBody,subject,factory,report,title,request,requestBody,requestClock,titleClock,reportClock,oldLedger;
  let trusted=Date.now();
  const rules=new ComplianceRules(svc,()=>trusted),service=new ReceiptDispositions(svc,store,()=>trusted);
  const session=r=>({channel:'MINI',token:tokens[r+':MINI'],csrfToken:undefined});
  const changePolicy=(r,op,rid,body,key=u())=>rules.mutate(session(r),op,p.project.p1,p.sku.k1,rid,body,key,u());
  const change=(r,op,x,did,body,key=u())=>service.mutate(session(r),op,x.project,x.warehouse,did,body,key,u());
  const denied=(promise,status)=>assert.rejects(promise,e=>e.statusCode===status);
  const rejectInvariant=fn=>assert.rejects(db.transaction(fn),/Invalid receipt disposition invariant/);
  const eventMs=async x=>n((await db.read(sql`SELECT e.occurred_ms FROM receipt_arrival_fact f JOIN receipt_arrival_event e
    ON e.org_id=f.org_id AND e.project_id=f.project_id AND e.header_id=f.header_id AND e.header_version=f.approval_header_version AND e.content_version=f.content_version AND e.operation=f.approval_operation
    WHERE f.header_id=${x.id} AND f.line_id=${x.split.splitId}`))[0].occurred_ms);
  const stamp=()=>BigInt(Date.now());
  t.after(async()=>{try{if(ep)await ep.app.close();}finally{await fixture.close();}});
  const policyKey=u(),policyApprovalKey=u(),historyKey=u(),financeKey=u(),finalKey=u();
  await t.test('[示例] R2 actual current policy approval lower instant and date, new policy version ordering, exact history unaffected',async()=>{
    await H.seed(db,p);await H.credentials(db,p);await H.seedPosting(db,p);oldLedger=await ledger(db);
    ep=await H.endpoint(svc,store);await login(ep,p,tokens,[...ROLE_CODES,'DUAL']);C=clients(ep,tokens);
    const po=await approvedPo(C,p);a=await arrival(C,p,po);firstApproval=await eventMs(a);
    policyBody=config('0',{minimumRemainingDays:30});const path=policyRoot(p.project.p1,p.sku.k1)+'/requests';
    const req=H.ok(await C.post('OWNER',path,policyBody,policyKey));requestId=req.id;
    H.ok(await C.post('DUAL',path+'/'+req.id+'/approve',{expectedVersion:'0'},policyApprovalKey));
    policyApproval=n((await db.read(sql`SELECT occurred_ms FROM compliance_rule_decision WHERE request_id=${req.id} AND operation='APPROVED'`))[0].occurred_ms);
    assert(policyApproval>firstApproval);
    const before=await allCounts(db);
    trusted=Number(policyApproval-1n);
    const future=await rules.list(session('OWNER'),p.project.p1,1,'',p.sku.k1);
    assert.equal(future.policyVersion,'1');assert.equal(future.policyCurrent,false);assert.equal(future.state,'ACTIVE');
    await denied(change('WAREHOUSE','SUBMITTED',a,undefined,input(a,100,'READY_OWNED_QUARANTINE')),422);
    await denied(changePolicy('OWNER','REQUESTED',undefined,config('1')),422);
    assert.equal((await changePolicy('OWNER','REQUESTED',undefined,policyBody,policyKey)).replayed,true);
    assert.equal((await changePolicy('DUAL','APPROVED',requestId,{expectedVersion:'0'},policyApprovalKey)).replayed,true);
    trusted=Date.parse(day(-1)+'T00:00:00+08:00');
    assert.equal((await rules.list(session('OWNER'),p.project.p1,1,'',p.sku.k1)).policyCurrent,false);
    await denied(change('WAREHOUSE','SUBMITTED',a,undefined,input(a,100,'READY_OWNED_QUARANTINE')),422);
    assert.deepEqual(await allCounts(db),before);
    // An approved current revision cannot be used for a subsequent request stamped before its real approval.
    await rejectInvariant(tx=>tx.execute(sql`INSERT INTO compliance_rule_request(id,org_id,project_id,sku_id,expected_version,maker_id,created_ms,request_operation,event_id,state,require_supplier_license,require_manufacturer_license,require_manufacturer_sc,require_batch_inspection,require_batch_conformity,minimum_remaining_days,valid_until_exclusive,allow_owned_quarantine,cost_basis)
      SELECT ${u()},org_id,project_id,sku_id,1,maker_id,${policyApproval-1n},'REQUESTED',${u()},state,require_supplier_license,require_manufacturer_license,require_manufacturer_sc,require_batch_inspection,require_batch_conformity,minimum_remaining_days,valid_until_exclusive,allow_owned_quarantine,cost_basis FROM compliance_rule_request WHERE id=${requestId}`));
    const pending=H.ok(await C.post('OWNER',path,config('1')));
    trusted=Number(policyApproval-1n);
    await denied(changePolicy('DUAL','APPROVED',pending.id,{expectedVersion:'1'}),422);
    trusted=Date.now();
    assert.equal((await changePolicy('DUAL','REJECTED',pending.id,{expectedVersion:'1',reason:'REQUEST_NOT_NEEDED'})).event,'REJECTED');
  });
  await t.test('[示例] R2 actual D1 approved event lower bound for all targets, both clocks and strict historical replay',async()=>{
    const po=await approvedPo(C,p);b=await arrival(C,p,po);secondApproval=await eventMs(b);assert(secondApproval>policyApproval);
    const physical=input(b,100,'REJECTED'),before=await allCounts(db);
    trusted=Number(secondApproval-1n);
    await denied(change('WAREHOUSE','SUBMITTED',b,undefined,physical),422);
    await denied(change('WAREHOUSE','SUBMITTED',b,undefined,input(b,100,'READY_OWNED_QUARANTINE')),422);
    trusted=Date.parse(day(-1)+'T00:00:00+08:00');
    await denied(change('WAREHOUSE','SUBMITTED',b,undefined,physical),422);
    assert.deepEqual(await allCounts(db),before);
    const snapshot=await service.source(session('ADMIN'),b.project,b.warehouse,b.id);assert.equal(snapshot.splits[0].temporaryCustodyBaseQtyE3,'6000');
    trusted=Date.now();
    const actual=await change('WAREHOUSE','SUBMITTED',b,undefined,physical,historyKey);assert.equal(actual.version,'1');
    trusted=Number(secondApproval-1n);assert.equal((await change('WAREHOUSE','SUBMITTED',b,undefined,physical,historyKey)).replayed,true);
    const after=await allCounts(db);
    const direct=(x,ms,target,policy,rejection)=>rejectInvariant(tx=>tx.execute(sql`INSERT INTO receipt_disposition(id,org_id,project_id,warehouse_id,receipt_id,receipt_content_version,split_id,sku_id,maker_id,qty_e3,target,policy_version,rejection_reason,created_ms,initial_version,initial_operation)
      VALUES(${u()},${p.org},${x.project},${x.warehouse},${x.id},${BigInt(x.cv)},${x.split.splitId},${p.sku.k1},${p.user.WAREHOUSE},100,${target},${policy},${rejection},${ms},1,'SUBMITTED')`));
    await direct(b,secondApproval-1n,'REJECTED',null,'QUALITY_FAILED');
    await direct(a,policyApproval-1n,'READY_OWNED_QUARANTINE',1n,null);
    assert.deepEqual(await allCounts(db),after);
  });
  await t.test('[示例] R2 selected report event lower bound, actual approved/required slots and future state cannot be treated as missing quarantine',async()=>{
    subject=await evidence(C,ep,p,'SUPPLIER_BUSINESS_LICENSE');factory=await evidence(C,ep,p,'MANUFACTURER_SC_LICENSE');
    report=await evidence(C,ep,p,'BATCH_INSPECTION_REPORT',{approve:false});
    H.ok(await C.post('PURCHASER',report.version+'/submit',{expectedRevision:'1'}));
    requestBody=input(b,1000,'READY_OWNED_QUARANTINE',[subject.ref,factory.ref,report.ref]);
    request=receive(await begin(C,b,requestBody),1,'SUBMITTED');
    requestClock=n((await db.read(sql`SELECT created_ms FROM receipt_disposition WHERE id=${request.id}`))[0].created_ms);
    H.ok(await C.post('ADMIN',report.version+'/approve',{expectedRevision:'2'},u(),'MINI'));
    reportClock=n((await db.read(sql`SELECT occurred_ms FROM evidence_event WHERE record_id=${report.ref.recordId} AND operation='APPROVED'`))[0].occurred_ms);
    assert(reportClock>requestClock);
    const old=await allCounts(db);trusted=Number(reportClock-1n);
    await denied(change('WAREHOUSE','SUBMITTED',b,undefined,requestBody),404);
    await denied(change('ADMIN','QUALITY_REVIEWED',b,request.id,qualityBody(1)),422);
    assert.deepEqual(await allCounts(db),old);
    // Direct DB reference insertion at an otherwise valid chronological request,
    // before the selected actual version's last event, must fail at statement time.
    await rejectInvariant(async tx=>{
      const did=u();
      await tx.execute(sql`INSERT INTO receipt_disposition(id,org_id,project_id,warehouse_id,receipt_id,receipt_content_version,split_id,sku_id,maker_id,qty_e3,target,policy_version,rejection_reason,created_ms,initial_version,initial_operation)
        VALUES(${did},${p.org},${b.project},${b.warehouse},${b.id},${BigInt(b.cv)},${b.split.splitId},${p.sku.k1},${p.user.WAREHOUSE},100,'READY_OWNED_QUARANTINE',1,NULL,${reportClock-1n},1,'SUBMITTED')`);
      await tx.execute(sql`INSERT INTO receipt_disposition_report_ref(org_id,project_id,disposition_id,slot,record_id,evidence_version)
        VALUES(${p.org},${b.project},${did},'BATCH_INSPECTION_REPORT',${report.ref.recordId},1)`);
    });
    // Actual current material IDs valid for the day, but real event millisecond
    // is later than the forged chronological parent. The sealed event must fail.
    const documents=[subject,factory,report],details=[];
    for(const doc of documents){
      const r=(await db.read(sql`SELECT v.attachment_id,v.maker_id,e.revision FROM evidence_version v JOIN evidence_event e ON e.org_id=v.org_id AND e.project_id=v.project_id AND e.record_id=v.record_id AND e.version=v.version
        WHERE v.record_id=${doc.ref.recordId} AND v.version=1 AND e.after_state='APPROVED'`))[0];
      details.push({doc,r});
    }
    await rejectInvariant(async tx=>{
      for(const {doc,r} of details)await tx.execute(sql`INSERT INTO receipt_disposition_evidence_check(org_id,project_id,disposition_id,event_version,slot,actor_id,operation,outcome,checked_day,record_id,evidence_version,evidence_revision,attachment_id,uploader_id)
       VALUES(${p.org},${b.project},${request.id},2,${doc.slot},${p.user.ADMIN},'QUALITY_REVIEWED','CURRENT_APPROVED_VERIFIED',${day()},${doc.ref.recordId},1,${n(r.revision)},${r.attachment_id},${r.maker_id})`);
      await tx.execute(sql`INSERT INTO receipt_disposition_event(org_id,project_id,disposition_id,event_version,actor_id,operation,reason,physical_check,hold_batch,hold_days,occurred_ms,request_id)
        VALUES(${p.org},${b.project},${request.id},2,${p.user.ADMIN},'QUALITY_REVIEWED',NULL,'CHECKED_NO_BLOCKING_PHYSICAL_DEFECT',0,1,${reportClock-1n},${u()})`);
    });
    assert.deepEqual(await allCounts(db),old);
  });
  await t.test('[示例] R2 actual title creation lower bound and same-day lock-out rollback, final read and historical receipts unchanged',async()=>{
    title=await upload(C,ep,p);
    titleClock=n((await db.read(sql`SELECT created_ms FROM attachment WHERE id=${title.id}`))[0].created_ms);
    assert(titleClock>reportClock&&titleClock>requestClock);
    const initial=await allCounts(db),finance=financeBody(1,title);
    trusted=Number(titleClock-1n);
    await denied(change('FINANCE','FINANCE_REVIEWED',b,request.id,finance),422);
    const actual=(await db.read(sql`SELECT uploader_id FROM attachment WHERE id=${title.id}`))[0];
    await rejectInvariant(async tx=>{
      await tx.execute(sql`INSERT INTO receipt_disposition_title_proof(org_id,project_id,disposition_id,event_version,actor_id,operation,proof_kind,proof_ref,attachment_id,uploader_id,cost_basis,confirmed)
        VALUES(${p.org},${b.project},${request.id},2,${p.user.FINANCE},'FINANCE_REVIEWED','SIGNED_DELIVERY_ACCEPTANCE','EXAMPLE-TIME',${title.id},${actual.uploader_id},'GROSS_CENTS',1)`);
      await tx.execute(sql`INSERT INTO receipt_disposition_event(org_id,project_id,disposition_id,event_version,actor_id,operation,reason,physical_check,hold_batch,hold_days,occurred_ms,request_id)
        VALUES(${p.org},${b.project},${request.id},2,${p.user.FINANCE},'FINANCE_REVIEWED',NULL,NULL,NULL,NULL,${titleClock-1n},${u()})`);
    });
    assert.deepEqual(await allCounts(db),initial);
    const proto=Object.getPrototypeOf(store),real=proto.readVerified;
    let hit=false;
    try{
      trusted=Number(stamp())+1000;
      proto.readVerified=async function(...args){const bytes=await real.apply(this,args);if(this===store&&!hit){hit=true;trusted-=1;}return bytes;};
      await denied(change('FINANCE','FINANCE_REVIEWED',b,request.id,finance,financeKey),409);assert(hit);
    }finally{proto.readVerified=real;}
    assert.deepEqual(await allCounts(db),initial);
    trusted=Number(stamp())+1000;
    assert.equal((await change('FINANCE','FINANCE_REVIEWED',b,request.id,finance,financeKey)).event,'FINANCE_REVIEWED');
    trusted+=1;
    assert.equal((await change('ADMIN','QUALITY_REVIEWED',b,request.id,qualityBody(2))).event,'QUALITY_REVIEWED');
    const preFinal=await allCounts(db);hit=false;
    try{
      trusted+=1000;
      proto.readVerified=async function(...args){const bytes=await real.apply(this,args);if(this===store&&!hit){hit=true;trusted-=1;}return bytes;};
      await denied(change('OWNER','APPROVED',b,request.id,{expectedVersion:'3'},finalKey),409);assert(hit);
    }finally{proto.readVerified=real;}
    assert.deepEqual(await allCounts(db),preFinal);
    trusted+=1000;
    const confirmed=await change('OWNER','APPROVED',b,request.id,{expectedVersion:'3'},finalKey);assert.equal(confirmed.version,'4');
    const historical=await allCounts(db);
    trusted=Number(firstApproval-1n);
    assert.equal((await change('FINANCE','FINANCE_REVIEWED',b,request.id,finance,financeKey)).replayed,true);
    assert.equal((await change('OWNER','APPROVED',b,request.id,{expectedVersion:'3'},finalKey)).replayed,true);
    const d=await service.list(session('OWNER'),b.project,b.warehouse,1,'',request.id);
    assert.equal(d.status,'APPROVED');assert.equal(d.currentReadinessNotEvaluated,true);
    assert.deepEqual(await allCounts(db),historical);
    assert.equal((await service.source(session('ADMIN'),b.project,b.warehouse,b.id)).splits[0].remainingTemporaryBaseQtyE3,'5000');
    assert.deepEqual(await ledger(db),oldLedger);
  });
}

export const goodsReceiptFixtureHelpers=Object.freeze({clients,login,config,approvePolicy,approvedPo,arrival,upload,evidence,disp,input,financeBody,qualityBody,receive,begin,decide,approvedRead,ledger,cloneEvidenceReferences,cloneTitleReference,day,denySensitive});
