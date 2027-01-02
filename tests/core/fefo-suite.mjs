import {lockAt200,lockAt201} from './reservation-probes.mjs';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {Buffer} from 'node:buffer';
import {readFile,writeFile,rename} from 'node:fs/promises';
import {join} from 'node:path';
import {AuthSessions,FefoCandidates,GoodsReceiptPosting,sql,fieldBigInt,buildEvidenceManifest,restoreEvidenceFixture,ACTION_CODES,definition} from '../../packages/db/dist/index.js';
import {buildApp} from '../../apps/api/dist/app.js';
import {featureFixtureHelpers as H} from './purchase-order-suite.mjs';
import {goodsReceiptFixtureHelpers as D} from './receipt-disposition-suite.mjs';
const CONFIRM='ISOLATED_TEST_ONLY',u=()=>randomUUID(),MAX=9223372036854775807n;
const RAW=q=>({sqlite:q,postgres:q,values:[]}),n=fieldBigInt;
const root=(p,w)=>'/api/v1/core/projects/'+p+'/warehouses/'+w;
const postPath=(p,w)=>root(p,w)+'/goods-receipts';
const planPath=(p,w,sku,q)=>root(p,w)+'/fefo-candidates/'+sku+'?qtyE3='+q;
const detailPath=(p,w,lid)=>root(p,w)+'/inventory-layers/'+lid+'/eligibility';
const BOOKS=['goods_receipt','goods_receipt_source_guard','cost_layer','stock_move','open_item','posting_event','journal_event','journal_line','idempotency','outbox','receipt_disposition','receipt_disposition_event','receipt_disposition_command','receipt_disposition_evidence_check','receipt_disposition_title_proof','receipt_arrival','receipt_arrival_event','production_lot','receipt_arrival_fact','evidence_record','evidence_version','evidence_event','attachment','compliance_rule','compliance_rule_request','compliance_rule_revision','compliance_rule_decision'];
const SECURITY=['app_user','employee_credential','auth_session','login_rate_bucket','auth_audit_event','attachment_audit_event','evidence_download_audit'];
const stable=x=>JSON.stringify(x,(_k,v)=>typeof v==='bigint'?v.toString():v);
async function snapshot(db,names=[...BOOKS,...SECURITY]){return Promise.all(names.map(async t=>(await db.read(RAW('SELECT * FROM '+t))).map(stable).sort()));}
function safe(x){if(x&&typeof x==='object')for(const [k,v] of Object.entries(x)){assert(!/(price|cost|cents|amount|tax|proof|attachment|descriptor|sha256|token|objectKey|actor|maker|reviewer|reportId|recordId)/i.test(k),'unexpected private field '+k);safe(v);}}
function marks(r){for(const k of ['snapshotOnly','notReservation','notDispatch','noNewPosting','customerShelfLifeNotEvaluated','notFoodSafetyCertification'])assert.equal(r[k],true,k);}
async function addPoster(db,p,role){
  await db.transaction(async tx=>{
    await tx.execute(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${p.org},${p.user[role]},'WAREHOUSE')`);
    await tx.execute(sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${p.org},${p.user[role]},'WAREHOUSE',${p.project.p1})`);
    await tx.execute(sql`INSERT INTO warehouse_member(org_id,user_id,role_code,warehouse_id) VALUES(${p.org},${p.user[role]},'WAREHOUSE',${p.warehouse.w1})`);
    if(role==='DUAL')await tx.execute(sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${p.org},${p.user[role]},'WAREHOUSE',${p.project.pool})`);
  });
}
async function purchase(C,p,qty,{project=p.project.p1,warehouse=p.warehouse.w1,sku=p.sku.k1,unit=p.unit.kg1,price='20000'}={}){
  const path=H.base(project),b=H.po(p,{warehouseId:warehouse,lines:[{skuId:sku,unitId:unit,expectedUnitVersion:'1',qtyE3:String(qty),purchasePriceE4:price,taxRateBps:'0',expectedManufacturerId:p.manufacturer.m1}]});
  const a=H.receive(await C.post('PURCHASER',path,b),1,1,'CREATED','DRAFT');
  H.receive(await C.post('PURCHASER',path+'/'+a.id+'/submit',{expectedVersion:'1'},u(),'MINI'),2,1,'SUBMIT','SUBMITTED');
  H.receive(await C.post('OWNER',path+'/'+a.id+'/approve',{expectedVersion:'2'}),3,1,'APPROVE','APPROVED');
  const x=H.ok(await C.get('WAREHOUSE',root(project,warehouse)+'/receipt-sources/'+a.id));return {id:a.id,project,warehouse,source:x.lines[0],supplierId:b.supplierId,cv:x.approvedContentVersion};
}
async function disposition(C,a,qty,refs,title,target='READY_OWNED_QUALIFIED',policy='1'){
  const d=D.receive(await D.begin(C,a,D.input(a,qty,target,refs,policy)),1,'SUBMITTED');
  D.receive(await D.decide(C,a,d,'quality-review','ADMIN',D.qualityBody(1),u(),'MINI'),2,'QUALITY_REVIEWED');
  D.receive(await D.decide(C,a,d,'finance-review','FINANCE',D.financeBody(2,title)),3,'FINANCE_REVIEWED');
  return D.receive(await D.decide(C,a,d,'approve','OWNER',{expectedVersion:'3'},u(),'MINI'),4,'APPROVED');
}
const cmd=(d,qty,prev=0n)=>({dispositionId:d.id,expectedApprovalVersion:d.version,qtyE3:String(qty),expectedPostedQtyE3:String(prev)});
/** [示例] Inject a missing or malformed *read adapter result* for one real
 * historical association. No database write, constraint alteration or fake
 * source is involved; the genuine business rows are preserved. */
async function historicalFault(db,did,kind,work){
  const selectors={policy:'SELECT q.*,v.version AS approved_version',ref:'SELECT rr.slot,rr.record_id,rr.evidence_version',check:'SELECT ec.event_version,ec.slot,ec.actor_id',title:'SELECT t.event_version,t.actor_id,t.operation,t.proof_kind',wrongRef:'SELECT rr.slot,rr.record_id,rr.evidence_version',wrongTitle:'SELECT t.event_version,t.actor_id,t.operation,t.proof_kind',badDescriptor:'SELECT t.event_version,t.actor_id,t.operation,t.proof_kind',otherProject:'SELECT rr.slot,rr.record_id,rr.evidence_version'};
  const original=db.transaction;let hit=false;
  try{
    db.transaction=function(fn){return original.call(this,tx=>{
      const query=tx.query;tx.query=async statement=>{
        const rows=await query.call(tx,statement);
        if(!statement.sqlite.startsWith(selectors[kind])||(kind!=='policy'&&!statement.values.includes(did)))return rows;
        hit=true;
        if(kind==='ref')return rows.filter(r=>r.slot!=='SUPPLIER_BUSINESS_LICENSE');
        if(kind==='check')return rows.slice(1);
        if(kind==='wrongRef')return rows.map(r=>r.slot==='BATCH_INSPECTION_REPORT'?{...r,sku_id:u()}:r);
        if(kind==='badDescriptor')return rows.map(r=>({...r,id:'invalid',title_attachment:'invalid'}));
        if(kind==='otherProject')return rows.map(r=>({...r,project_id:u()}));
        if(kind==='wrongTitle')return rows.map(r=>({...r,confirmed:0n}));
        return [];
      };
      return fn(tx);
    });};
    await work();assert(hit,'historical adapter fault must exercise the actual read');
  }finally{db.transaction=original;}
}

async function setupMaterials(C,ep,p,project=p.project.p1){
  const supplier=await D.evidence(C,ep,p,'SUPPLIER_BUSINESS_LICENSE',{project}),factory=await D.evidence(C,ep,p,'MANUFACTURER_SC_LICENSE',{project}),title=await D.upload(C,ep,p,project);
  return {supplier,factory,title,refs:[supplier.ref,factory.ref]};
}
export async function preparedFefoReceipt(C,ep,p,materials,{tag,qty,days=20,target='READY_OWNED_QUALIFIED',sku=p.sku.k1,unit=p.unit.kg1,project=p.project.p1,warehouse=p.warehouse.w1,price='20000'}){
  const batchNo='[示例]FEFO-'+tag,po=await purchase(C,p,qty,{sku,unit,project,warehouse,price});
  const a=await D.arrival(C,p,po,String(qty),String(qty),'0',{batchNo,endDate:D.day(days)});
  const report=target==='READY_OWNED_QUARANTINE'?null:await D.evidence(C,ep,p,'BATCH_INSPECTION_REPORT',{project,extra:{batchNo,skuId:sku}});
  const d=await disposition(C,a,qty,[...materials.refs,...(report?[report.ref]:[])],materials.title,target);
  return {a,d,report,batchNo,qty,po};
}
const source=preparedFefoReceipt;
export async function runFefoSuite(t,fixture){
  const {db,evidenceStore:store}=fixture,p=H.plan(),rate=randomBytes(32),tokens={};let authClock=Date.now();
  const svc=AuthSessions.fixture(db,CONFIRM,rate,()=>authClock),fork=fixture.fork(),secondSvc=AuthSessions.fixture(fork,CONFIRM,rate,()=>authClock);
  let ep,other,C,materials,A,B,E,Q,late,got,added,cap,heldProof;
  const proj=p.project.p1,wid=p.warehouse.w1,sku=p.sku.k1,src=postPath(proj,wid),plan=q=>planPath(proj,wid,sku,q),detail=l=>detailPath(proj,wid,l);
  const mini=r=>({channel:'MINI',token:tokens[r+':MINI']});
  t.after(async()=>{try{if(ep)await ep.app.close();if(other)await other.app.close();}finally{await fixture.close();}});
  await t.test('[示例] schema15 exact fresh, real six-role/two-channel login, default health-only, actual posted batches',async()=>{
    const h=await db.read(sql`SELECT migration_name FROM _prisma_migrations ORDER BY migration_name`);assert.equal(h.length,29);assert.equal(h[28].migration_name,'20261230002900_delivery_picking_internal_trips');assert.equal(h[27].migration_name,'20261230002800_intake_source_and_confirmed_drafts');assert.equal(h[26].migration_name,'20261230002700_core_inventory_count');assert.equal(h[25].migration_name,'20261230002600_core_quarantine_recheck');assert.equal(h[24].migration_name,'20261230002500_smart_text_intake');assert.equal(h[23].migration_name,'20261230002400_delivery_price_and_order_draft');assert.equal(h[22].migration_name,'20261230002300_core_invoice_matching_project_ledger');assert.equal(h[21].migration_name,'20261230002200_core_cash_registration_allocation');assert.equal(h[20].migration_name,'20261230002100_core_signed_return_and_red_correction');assert.equal(h[19].migration_name,'20261230002000_core_delivery_reject_return_quarantine');assert.equal(h[18].migration_name,'20261230001900_core_delivery_signature_receivable');assert.equal(h[16].migration_name,'20261230001700_core_stock_reservation');assert.equal(h[17].migration_name,'20261230001800_core_stock_dispatch_transit');assert.equal(h[15].migration_name,'20261230001600_core_manual_sales_order');assert.equal(h[14].migration_name,'20261230001500_core_customer_grade');
    assert.deepEqual((await db.read(sql`SELECT code FROM permission ORDER BY code`)).map(x=>x.code),[...ACTION_CODES].sort());
    assert.deepEqual((await db.read(sql`SELECT role_code,permission_code FROM role_permission ORDER BY role_code,permission_code`)).map(x=>x.role_code+':'+x.permission_code),ACTION_CODES.flatMap(x=>definition(x).roles.map(r=>r+':'+x)).sort());
    const plain=buildApp();try{assert.equal((await plain.inject({method:'GET',url:plan(1)})).statusCode,404);}finally{await plain.close();}
    await H.seed(db,p);await addPoster(db,p,'DUAL');await addPoster(db,p,'BUYER2');await H.credentials(db,p);await H.seedPosting(db,p);
    ep=await H.endpoint(svc,store);other=await H.endpoint(secondSvc,store);await D.login(ep,p,tokens,['OWNER','DUAL','FINANCE','ADMIN','WAREHOUSE','PURCHASER','SALESPERSON','BUYER2','MIXED','FOREIGN_OWNER','ONLY_PROJECT']);C=D.clients(ep,tokens);
    const initial=await snapshot(db),empty=H.ok(await C.get('WAREHOUSE',plan(1000),'MINI'));
    assert.equal(empty.status,'INSUFFICIENT');assert.equal(empty.allocatedBaseQtyE3,'0');assert.equal(empty.shortageBaseQtyE3,'1000');marks(empty);assert.deepEqual(await snapshot(db),initial);
    await D.approvePolicy(C,p);materials=await setupMaterials(C,ep,p);
    A=await source(C,ep,p,materials,{tag:'late',qty:4000n,days:20});B=await source(C,ep,p,materials,{tag:'early-B',qty:3000n,days:10});
    E=await source(C,ep,p,materials,{tag:'early-E',qty:5000n,days:10});Q=await source(C,ep,p,materials,{tag:'quarantine',qty:7000n,days:8,target:'READY_OWNED_QUARANTINE'});
    late=await source(C,ep,p,materials,{tag:'lock-out',qty:1000n,days:9});
    got={};for(const [k,s] of [['A',A],['B',B],['E',E],['Q',Q]])got[k]=H.ok(await C.post('DUAL',src,cmd(s.d,s.qty),u(),'MINI'));
    assert.equal((await db.read(RAW('SELECT * FROM cost_layer'))).length,4);
  });
  await t.test('[示例] real stable expiry/capture/layer order, exact partial quantity, safe historical quarantine and no writes',async()=>{
    const before=await snapshot(db),want=[got.B.layerId,got.E.layerId].sort();
    for(const role of ['OWNER','FINANCE','WAREHOUSE'])for(const ch of ['WEB','MINI']){
      const r=H.ok(await C.get(role,plan(9000),ch));safe(r);marks(r);assert.equal(r.status,'CANDIDATE_ONLY');assert.equal(r.requestedBaseQtyE3,'9000');assert.equal(r.allocatedBaseQtyE3,'9000');assert.equal(r.shortageBaseQtyE3,'0');
      assert.deepEqual(r.allocations.map(x=>x.layerId),[...want,got.A.layerId]);assert.equal(r.allocations.at(-1).baseQtyE3,'1000');
      assert.equal(r.baseUnitId,p.unit.kg1);assert.equal(r.baseUnitVersion,'1');assert.equal(r.allocations.every(x=>x.projectId===proj&&x.warehouseId===wid),true);
      const d=H.ok(await C.get(role,detail(got.B.layerId),ch));safe(d);marks(d);assert.equal(d.eligibility,'ELIGIBLE_FOR_CANDIDATE');assert.equal(d.historicalBucket,'QUALIFIED');assert.equal(d.quantityE3,'3000');
      const q=H.ok(await C.get(role,detail(got.Q.layerId),ch));safe(q);assert.equal(q.eligibility,'INELIGIBLE');assert.equal(q.reason,'QUARANTINE');
    }
    const r=H.ok(await C.get('WAREHOUSE',plan(14000)));assert.equal(r.status,'INSUFFICIENT');assert.equal(r.allocatedBaseQtyE3,'12000');assert.equal(r.shortageBaseQtyE3,'2000');assert(!r.allocations.some(x=>x.layerId===got.Q.layerId));
    const old=H.ok(await C.get('WAREHOUSE',root(proj,wid)+'/inventory-layers/'+got.B.layerId));assert.equal(old.currentSellabilityNotEvaluated,true);
    assert.deepEqual(await snapshot(db),before);
  });
  await t.test('[示例] actual role/scope/company/warehouse and pool isolation, canonical quantity and no client eligibility or substitute unit',async()=>{
    for(const r of ['ADMIN','SALESPERSON','PURCHASER','MIXED','ONLY_PROJECT','FOREIGN_OWNER']){
      await H.expect(C.get(r,plan(1000),'MINI'),404);await H.expect(C.get(r,detail(got.B.layerId)),404);
    }
    for(const p2 of [p.project.p2,p.project.pool])await H.expect(C.get('OWNER',detailPath(p2,wid,got.B.layerId)),404);
    await H.expect(C.get('OWNER',detailPath(proj,p.warehouse.w2,got.B.layerId)),404);
    await H.expect(C.get('OWNER',planPath(proj,p.warehouse.unlinked,sku,1000)),404);
    await H.expect(C.get('OWNER',planPath(p.project.overhead,wid,sku,1000)),404);
    const pool=H.ok(await C.get('OWNER',planPath(p.project.pool,wid,sku,1000)));assert.equal(pool.status,'INSUFFICIENT');assert.equal(pool.allocatedBaseQtyE3,'0');marks(pool);
    const invalid=plan(0);await H.expect(C.get('OWNER',invalid),422);await H.expect(C.get('OWNER',plan(MAX+1n)),422);await H.expect(C.get('OWNER',plan('001')),400);
    await H.expect(C.get('OWNER',plan(1)+'&unitId='+p.unit.case1),400);await H.expect(C.get('OWNER',plan(1)+'&eligible=true'),400);await H.expect(C.get('OWNER',detail(got.B.layerId)+'?now=2020-01-01'),400);
    await H.expect(C.get('OWNER',root(proj,wid)+'/fefo-candidates/'+sku),400);
    await H.expect(H.http(ep,'GET',plan(1)),401);await H.expect(H.http(ep,'GET',plan(1),{...C.head('OWNER','WEB'),...C.head('OWNER','MINI')}),401);
    await H.expect(C.get('OWNER',planPath(proj,wid,p.sku.foreign,1000)),404);
    // An actual separately approved pool-owned layer is visible only inside
    // that pool's own warehouse check, never borrowed by a business project.
    const poolP={...p,project:{...p.project,p1:p.project.pool}};
    await D.approvePolicy(C,poolP);
    const local=await setupMaterials(C,ep,p,p.project.pool),poolSource=await source(C,ep,p,local,{tag:'pool',qty:2000n,days:7,project:p.project.pool});
    const poolGot=H.ok(await C.post('DUAL',postPath(p.project.pool,wid),cmd(poolSource.d,2000n),u(),'MINI'));
    const poolPlan=H.ok(await C.get('OWNER',planPath(p.project.pool,wid,sku,1000)));assert.equal(poolPlan.allocations[0].layerId,poolGot.layerId);marks(poolPlan);
    assert(!H.ok(await C.get('OWNER',plan(14000))).allocations.some(x=>x.layerId===poolGot.layerId));
    await H.expect(C.get('OWNER',detail(poolGot.layerId)),404);
  });
  await t.test('[示例] all four historical reviewers leaving is not physical loss of quality; real current read session still required',async()=>{
    for(const role of ['WAREHOUSE','ADMIN','FINANCE','OWNER']){
      await db.transaction(tx=>tx.execute(sql`UPDATE app_user SET enabled=0 WHERE org_id=${p.org} AND id=${p.user[role]}`));
      try{const before=await snapshot(db);const x=H.ok(await C.get('DUAL',detail(got.B.layerId),'MINI'));assert.equal(x.eligibility,'ELIGIBLE_FOR_CANDIDATE');marks(x);assert.deepEqual(await snapshot(db),before);}
      finally{await db.transaction(tx=>tx.execute(sql`UPDATE app_user SET enabled=1 WHERE org_id=${p.org} AND id=${p.user[role]}`));}
      // Reestablish real sessions; disabling users invalidates previous credentials.
      await D.login(ep,p,tokens,[role]);
    }
  });
  await t.test('[示例] verified original bytes, actual lock-out reauthorization and new real matching layer force replan',async()=>{
    const before=await snapshot(db),m=await buildEvidenceManifest(db,store,CONFIRM),obj=m.objects.find(x=>x.id===materials.title.id),path=join(store.fixtureRootForTests(),obj.objectKey),bytes=await readFile(path);
    await writeFile(path,Buffer.alloc(bytes.length,3));
    try{await H.expect(C.get('WAREHOUSE',detail(got.B.layerId),'MINI'),503);await H.expect(C.get('WAREHOUSE',plan(1)),503);assert.deepEqual(await snapshot(db),before);}
    finally{await writeFile(path,bytes);}
    const material=m.objects.find(x=>x.id===B.report.raw.id),reportPath=join(store.fixtureRootForTests(),material.objectKey),held=reportPath+'.held-example';
    await rename(reportPath,held);
    try{await H.expect(C.get('WAREHOUSE',detail(got.B.layerId),'MINI'),503);await H.expect(C.get('WAREHOUSE',plan(1)),503);assert.deepEqual(await snapshot(db),before);}
    finally{await rename(held,reportPath);}
    const proto=Object.getPrototypeOf(store),orig=proto.readVerified;let hit=false,innerState;
    try{
      proto.readVerified=async function(...args){const raw=await orig.apply(this,args);if(this===store&&!hit){hit=true;added=H.ok(await C.post('BUYER2',src,cmd(late.d,late.qty),u(),'MINI',other));innerState=await snapshot(db);}return raw;};
      await H.expect(C.get('DUAL',plan(1000),'MINI'),409);assert(hit&&added);assert.deepEqual(await snapshot(db),innerState);
    }finally{proto.readVerified=orig;}
    assert.equal(H.ok(await C.get('DUAL',plan(1000),'MINI')).allocations[0].layerId,added.layerId);
    hit=false;
    try{
      proto.readVerified=async function(...args){const raw=await orig.apply(this,args);if(this===store&&!hit){hit=true;await db.transaction(tx=>tx.execute(sql`UPDATE app_user SET enabled=0 WHERE org_id=${p.org} AND id=${p.user.BUYER2}`));innerState=await snapshot(db);}return raw;};
      await H.expect(C.get('BUYER2',plan(1),'MINI'),401);assert(hit);assert.deepEqual(await snapshot(db),innerState);
    }finally{proto.readVerified=orig;await db.transaction(tx=>tx.execute(sql`UPDATE app_user SET enabled=1 WHERE org_id=${p.org} AND id=${p.user.BUYER2}`));}
    // A genuine new session, not recovery of revoked credentials. Advance only
    // the existing isolated auth limiter clock so the test cannot exhaust quotas.
    authClock+=300001;await D.login(ep,p,tokens,['BUYER2']);
  });
  await t.test('[示例] trusted-time actual expiry and future facts, backwards milliseconds/days and structural adapter fault fail closed',async()=>{
    const before=await snapshot(db);let virtual=Date.now()-86400000;
    const service=new FefoCandidates(svc,store,()=>virtual);
    const d=await service.eligibility(mini('DUAL'),proj,wid,got.B.layerId);assert.equal(d.eligibility,'INELIGIBLE');assert.equal(d.reason,'REVIEW_REQUIRED');
    virtual=Date.parse(D.day(8)+'T00:00:00+08:00');assert.equal((await service.eligibility(mini('DUAL'),proj,wid,got.B.layerId)).reason,'REVIEW_REQUIRED');
    virtual=Date.parse(D.day(10)+'T00:00:00+08:00');const expired=await service.eligibility(mini('DUAL'),proj,wid,got.B.layerId);assert.equal(expired.reason,'EXPIRED');
    const proto=Object.getPrototypeOf(store),real=proto.readVerified;
    for(const [start,back] of [[Date.now()+100,1],[Date.parse(D.day(1)+'T00:00:00+08:00')+1,2]]){
      let hit=false;virtual=start;
      try{proto.readVerified=async function(...args){const bytes=await real.apply(this,args);if(this===store&&!hit){hit=true;virtual-=back;}return bytes;};
        await assert.rejects(service.candidates(mini('DUAL'),proj,wid,sku,'1000'),e=>e.statusCode===409);assert(hit);
      }finally{proto.readVerified=real;}
    }
    // Synthetic adapter omission under the genuine authenticated transaction;
    // prove no INNER-JOIN disappearance is returned as a shortage. Never alter
    // real immutable records or disable any database constraint.
    const original=db.transaction;let hit=false;
    try{db.transaction=function(work){return original.call(this,tx=>{const q=tx.query;tx.query=async s=>{const rows=await q.call(tx,s);if(s.sqlite.startsWith('SELECT c.id,c.receipt_id,c.posting_id')){hit=true;return rows.map(r=>({...r,mv_id:null}));}return rows;};return work(tx);});};
      await H.expect(C.get('DUAL',detail(got.B.layerId),'MINI'),503);await H.expect(C.get('DUAL',plan(1000),'MINI'),503);assert(hit);
    }finally{db.transaction=original;}
    assert.deepEqual(await snapshot(db),before);
  });
  await t.test('[示例] R2 immutable historical refs/checks/title verified before quarantine or expiry; real nullable missing batch is valid',async()=>{
    const original=Object.getPrototypeOf(store).readVerified,proto=Object.getPrototypeOf(store);
    let reads=0;
    try{
      proto.readVerified=async function(...args){if(this===store)reads++;return original.apply(this,args);};
      assert.equal(H.ok(await C.get('WAREHOUSE',detail(got.Q.layerId))).reason,'QUARANTINE');assert.equal(reads,0);
      const before=await snapshot(db);
      const now=()=>Date.parse(D.day(10)+'T00:00:00+08:00'),expired=new FefoCandidates(svc,store,now);
      assert.equal((await expired.eligibility(mini('DUAL'),proj,wid,got.B.layerId)).reason,'EXPIRED');assert.equal(reads,0);
      for(const kind of ['policy','ref','check','title','wrongTitle','badDescriptor','otherProject']){
        await historicalFault(db,Q.d.id,kind,async()=>{
          await H.expect(C.get('WAREHOUSE',detail(got.Q.layerId),'MINI'),503);
          const whole=await H.expect(C.get('WAREHOUSE',plan(1),'MINI'),503);assert(!Object.hasOwn(whole.data,'allocations'));safe(whole.data);
        });
        await historicalFault(db,B.d.id,kind,async()=>{
          await assert.rejects(expired.eligibility(mini('DUAL'),proj,wid,got.B.layerId),e=>e.statusCode===503);
        });
        assert.equal(reads,0);assert.deepEqual(await snapshot(db),before);
      }
    }finally{proto.readVerified=original;}
    // A second actual quarantine has an originally recorded but SUBMITTED
    // batch version. Both historical check rows have the permitted five
    // null references. That original recorded identity must still be intact,
    // and later approval/revocation is not historical corruption or a release.
    const tag='[示例]FEFO-R2-held-ref',po=await purchase(C,p,1000),a=await D.arrival(C,p,po,'1000','1000','0',{batchNo:tag,endDate:D.day(8)});
    const report=await D.evidence(C,ep,p,'BATCH_INSPECTION_REPORT',{approve:false,extra:{batchNo:tag}});
    H.ok(await C.post('PURCHASER',report.version+'/submit',{expectedRevision:'1'}));
    const held=await disposition(C,a,1000,[...materials.refs,report.ref],materials.title,'READY_OWNED_QUARANTINE');
    const posted=H.ok(await C.post('DUAL',src,cmd(held,1000),u(),'MINI'));
    heldProof={did:held.id,lid:posted.layerId,record:report.ref.recordId};
    const heldRows=await db.read(sql`SELECT outcome,record_id,evidence_version,evidence_revision,attachment_id,uploader_id FROM receipt_disposition_evidence_check WHERE disposition_id=${held.id} AND slot='BATCH_INSPECTION_REPORT'`);
    assert.equal(heldRows.length,2);assert(heldRows.every(r=>r.outcome==='BATCH_REPORT_MISSING_OR_NOT_CURRENT_APPROVED'&&[r.record_id,r.evidence_version,r.evidence_revision,r.attachment_id,r.uploader_id].every(v=>v===null)));
    for(const step of [0,1,2]){
      if(step===1)H.ok(await C.post('ADMIN',report.version+'/approve',{expectedRevision:'2'}));
      if(step===2)H.ok(await C.post('ADMIN',report.version+'/revoke',{expectedRevision:'3',reason:'INVALIDATED'}));
      const before=await snapshot(db);reads=0;
      try{
        proto.readVerified=async function(...args){if(this===store)reads++;return original.apply(this,args);};
        assert.equal(H.ok(await C.get('WAREHOUSE',detail(posted.layerId))).reason,'QUARANTINE');assert.equal(reads,0);
      }finally{proto.readVerified=original;}
      await historicalFault(db,held.id,'wrongRef',async()=>{await H.expect(C.get('WAREHOUSE',detail(posted.layerId),'MINI'),503);await H.expect(C.get('WAREHOUSE',plan(1)),503);});
      assert.deepEqual(await snapshot(db),before);
    }
  });
  await t.test('[示例] historical quarantine on remaining days alone keeps every verified slot and reads no original',async()=>{
    const batchNo='[示例]FEFO-R2-only-days',po=await purchase(C,p,1000),a=await D.arrival(C,p,po,'1000','1000','0',{batchNo,endDate:D.day(2)});
    const report=await D.evidence(C,ep,p,'BATCH_INSPECTION_REPORT',{extra:{batchNo}});
    const held=await disposition(C,a,1000,[...materials.refs,report.ref],materials.title,'READY_OWNED_QUARANTINE');
    const posted=H.ok(await C.post('DUAL',src,cmd(held,1000),u(),'MINI'));
    const events=await db.read(sql`SELECT hold_days,hold_batch FROM receipt_disposition_event WHERE disposition_id=${held.id} AND operation IN ('QUALITY_REVIEWED','APPROVED')`);
    assert.equal(events.length,2);assert(events.every(e=>n(e.hold_days)===1n&&n(e.hold_batch)===0n));
    const checks=await db.read(sql`SELECT outcome,record_id FROM receipt_disposition_evidence_check WHERE disposition_id=${held.id}`);
    assert.equal(checks.length,6);assert(checks.every(r=>r.outcome==='CURRENT_APPROVED_VERIFIED'&&typeof r.record_id==='string'));
    const before=await snapshot(db),proto=Object.getPrototypeOf(store),original=proto.readVerified;let reads=0;
    try{
      proto.readVerified=async function(...args){if(this===store)reads++;return original.apply(this,args);};
      const out=H.ok(await C.get('WAREHOUSE',detail(posted.layerId),'MINI'));assert.equal(out.reason,'QUARANTINE');assert.equal(out.eligibility,'INELIGIBLE');safe(out);
      assert.equal(reads,0);assert.deepEqual(await snapshot(db),before);
    }finally{proto.readVerified=original;}
  });
  await t.test('[示例] real exact signed-int64 inventory and 200/201 actual sealed layer boundary, no aggregate overflow',async()=>{
    const secondSku=p.sku.k2,secondUnit=p.unit.kg2;
    await D.approvePolicy(C,p,'0',{},secondSku);
    // Actual maximum-width layer is valid, even though multi-layer aggregate
    // might exceed a per-request int64. The planner only returns bounded sums.
    const huge=await source(C,ep,p,materials,{tag:'MAX',qty:MAX,sku:secondSku,unit:secondUnit,days:20,price:'100000'});
    const post=new GoodsReceiptPosting(svc,store);
    const h=await post.post(mini('DUAL'),proj,wid,cmd(huge.d,MAX),u(),u());
    const exact=H.ok(await C.get('WAREHOUSE',planPath(proj,wid,secondSku,MAX),'MINI'));assert.equal(exact.allocations[0].layerId,h.layerId);assert.equal(exact.allocatedBaseQtyE3,String(MAX));
    cap=await source(C,ep,p,materials,{tag:'cap',qty:200000n,sku:secondSku,unit:secondUnit,days:10});
    // All 200 additional layers are truly posted by the existing independent
    // goods-receipt service against the original authorized source. No fake
    // rows, disabled triggers, or test-only inventory writer.
    for(let i=0;i<199;i++)await post.post(mini('DUAL'),proj,wid,cmd(cap.d,1000n,BigInt(i)*1000n),u(),u());
    assert.equal(n((await db.read(sql`SELECT COUNT(*) AS n FROM cost_layer WHERE sku_id=${secondSku}`))[0].n),200n);
    const before=await snapshot(db),at200=H.ok(await C.get('WAREHOUSE',planPath(proj,wid,secondSku,MAX),'MINI'));assert.equal(at200.status,'CANDIDATE_ONLY');assert.equal(at200.allocatedBaseQtyE3,String(MAX));assert.equal(at200.shortageBaseQtyE3,'0');assert.equal(at200.allocations.length,200);assert.deepEqual(await snapshot(db),before);
    const reservedAtCap=await lockAt200(db,C,p,at200,h);
    await post.post(mini('DUAL'),proj,wid,cmd(cap.d,1000n,199000n),u(),u());
    const after=await snapshot(db),over=H.ok(await C.get('WAREHOUSE',planPath(proj,wid,secondSku,MAX),'MINI'));assert.equal(over.status,'INCOMPLETE');assert.equal(over.allocatedBaseQtyE3,null);assert.equal(over.shortageBaseQtyE3,null);assert.deepEqual(over.allocations,[]);marks(over);assert.deepEqual(await snapshot(db),after);
    await lockAt201(db,C,p,reservedAtCap);
  });
  await t.test('[示例] current 009 draft/revocation and policy replacement never promote old or quarantined stock; no private reference returned',async()=>{
    const raw=await D.upload(C,ep,p);
    const d=H.ok(await C.post('PURCHASER',B.report.url+'/versions',{expectedRevision:'3',expectedLatestVersion:'1',attachmentId:raw.id,documentNo:'[示例] draft new',issuer:'[示例] issuer',issuedOn:D.day(-1),validFrom:D.day(-1),endDate:D.day(15),endBoundary:'EXCLUSIVE_DATE',applicableScope:'[示例] draft'}));
    assert(d);
    H.ok(await C.post('ADMIN',E.report.version+'/revoke',{expectedRevision:'3',reason:'INVALIDATED'}));
    const before=await snapshot(db);
    for(const x of [got.B.layerId,got.E.layerId]){const q=H.ok(await C.get('WAREHOUSE',detail(x),'MINI'));assert.equal(q.eligibility,'INELIGIBLE');assert.equal(q.reason,'REVIEW_REQUIRED');safe(q);}
    const q=H.ok(await C.get('WAREHOUSE',plan(12000)));assert.equal(q.status,'INSUFFICIENT');assert.deepEqual(q.allocations.map(x=>x.layerId),[added.layerId,got.A.layerId]);assert.equal(q.allocatedBaseQtyE3,'5000');safe(q);
    assert.deepEqual(await snapshot(db),before);
    // A true new report for historical quarantine does not alter its bucket.
    await D.evidence(C,ep,p,'BATCH_INSPECTION_REPORT',{extra:{batchNo:Q.batchNo}});
    assert.equal(H.ok(await C.get('WAREHOUSE',detail(got.Q.layerId))).reason,'QUARANTINE');
    // Existing authorized historical relation remains readable but inactive
    // warehouse link cannot yield any current FEFO allocation.
    const link='/api/v1/core/master/projects/'+proj+'/warehouse-links/'+wid;
    H.ok(await H.http(ep,'PATCH',link,{...C.head('OWNER','WEB',true),'idempotency-key':u()},{expectedVersion:'1',status:'INACTIVE'}));
    const inactive=H.ok(await C.get('WAREHOUSE',detail(got.A.layerId)));assert.equal(inactive.eligibility,'INELIGIBLE');assert.equal(inactive.reason,'REVIEW_REQUIRED');
    assert.deepEqual(H.ok(await C.get('WAREHOUSE',plan(1))).allocations,[]);
    const inactiveBefore=await snapshot(db);
    for(const kind of ['policy','ref','check','title'])await historicalFault(db,A.d.id,kind,async()=>{
      await H.expect(C.get('WAREHOUSE',detail(got.A.layerId)),503);await H.expect(C.get('WAREHOUSE',plan(1),'MINI'),503);
    });
    assert.deepEqual(await snapshot(db),inactiveBefore);
    H.ok(await H.http(ep,'PATCH',link,{...C.head('OWNER','WEB',true),'idempotency-key':u()},{expectedVersion:'2',status:'ACTIVE'}));
    await D.approvePolicy(C,p,'1',{minimumRemainingDays:4});
    const stableBefore=await snapshot(db);
    assert.equal(H.ok(await C.get('WAREHOUSE',detail(got.A.layerId))).reason,'REVIEW_REQUIRED');
    const postChange=H.ok(await C.get('WAREHOUSE',plan(1)));assert.equal(postChange.status,'INSUFFICIENT');assert.deepEqual(postChange.allocations,[]);assert.deepEqual(await snapshot(db),stableBefore);
    for(const kind of ['policy','ref','check','title'])await historicalFault(db,A.d.id,kind,async()=>{
      await H.expect(C.get('WAREHOUSE',detail(got.A.layerId)),503);await H.expect(C.get('WAREHOUSE',plan(1),'MINI'),503);
    });
    assert.deepEqual(await snapshot(db),stableBefore);
  });
  await t.test('[示例] R3 replay actual 09 revision cuts/013 replacements before, equal, and after D2 and GR; broken clock never a shortage',async()=>{
    // Actual document mutations, events, decisions and attachments already exist.
    // This adapter moves only the clock boundary used by the real SQL SELECT in
    // the same isolated transaction. It never substitutes manufactured event rows.
    async function atCuts(did,step,stamp,work){
      const orig=db.transaction;let hit=0;
      try{db.transaction=function(fn){return orig.call(this,tx=>{const oq=tx.query;tx.query=function(st){
        if(st.sqlite.startsWith('SELECT rr.slot AS timeline_slot')&&st.values.includes(did)){
          hit++;const values=st.values.map((v,i)=>i>=step&&i<4?stamp:v);return oq.call(this,{...st,values});
        }return oq.call(this,st);
      };return fn(tx);});};await work();assert(hit>0);}finally{db.transaction=orig;}
    }
    async function getTime(record,op,version){const rr=await db.read(sql`SELECT occurred_ms FROM evidence_event WHERE record_id=${record} AND operation=${op} AND version=${version}`);assert.equal(rr.length,1);return n(rr[0].occurred_ms);}
    const private503=async role=>{const response=await H.expect(role,503);safe(response.data);assert(!Object.hasOwn(response.data,'allocations'));};
    const before=await snapshot(db);
    for(const [obj,lid,op,ver] of [[B,got.B.layerId,'VERSION_CREATED',2n],[E,got.E.layerId,'REVOKED',1n]]){
      const stamp=await getTime(obj.report.ref.recordId,op,ver);
      for(const step of [1,2,3]){ // quality, final, independent actual receipt posting
        for(const offset of [-1n,0n])await atCuts(obj.d.id,step,stamp+offset,async()=>{
          const out=H.ok(await C.get('WAREHOUSE',detail(lid),'MINI'));assert.equal(out.reason,'REVIEW_REQUIRED');safe(out);
        });
        await atCuts(obj.d.id,step,stamp+1n,async()=>{await private503(C.get('WAREHOUSE',detail(lid)));await private503(C.get('WAREHOUSE',plan(1),'MINI'));});
      }
    }
    // Same actual all-null historical slot, same scoped ref, genuinely SUBMITTED,
    // subsequently APPROVED then REVOKED. Equal milliseconds allow the known
    // original receipt sequence; an unambiguously approved window cannot be null.
    const ap=await getTime(heldProof.record,'APPROVED',1n),rev=await getTime(heldProof.record,'REVOKED',1n);
    assert(rev>ap+1n);
    for(const tms of [ap-1n,ap,rev,rev+1n])await atCuts(heldProof.did,1,tms,async()=>assert.equal(H.ok(await C.get('WAREHOUSE',detail(heldProof.lid))).reason,'QUARANTINE'));
    for(const step of [1,2,3])await atCuts(heldProof.did,step,ap+1n,async()=>{await private503(C.get('WAREHOUSE',detail(heldProof.lid)));await private503(C.get('WAREHOUSE',plan(1)));});
    // The genuinely approved successor policy is unchanged in the fixture. Replay
    // its observed decision timestamp at the boundary of the immutable true GR.
    const gr=(await db.read(sql`SELECT posted_ms FROM goods_receipt WHERE layer_id=${got.A.layerId}`))[0],posted=n(gr.posted_ms);
    for(const delta of [-1n,0n,1n]){
      const orig=db.transaction;let hit=0;
      try{db.transaction=function(fn){return orig.call(this,tx=>{const q=tx.query;tx.query=async function(st){
        const rows=await q.call(this,st);if(st.sqlite.startsWith('SELECT q.*,v.version AS approved_version')&&st.values.includes(sku)){
          assert(rows.length===1&&rows[0].replaced_ms!==null);hit++;return rows.map(r=>({...r,replaced_ms:posted+delta}));
        }return rows;
      };return fn(tx);});};if(delta<0n)await private503(C.get('WAREHOUSE',detail(got.A.layerId)));
      else assert.equal(H.ok(await C.get('WAREHOUSE',detail(got.A.layerId))).reason,'REVIEW_REQUIRED');assert(hit>0);}finally{db.transaction=orig;}
    }
    assert.deepEqual(await snapshot(db),before);
    // Real 009 writer timestamps at Date.now(), not an HTTP timestamp. In this
    // isolated test only, a later revision of B/2 is genuinely submitted after
    // its draft but stamped before the historical quality event. No timestamp
    // can order these cross-table records consistently at the old Q boundary.
    const q=(await db.read(sql`SELECT occurred_ms FROM receipt_disposition_event WHERE disposition_id=${B.d.id} AND operation='QUALITY_REVIEWED'`))[0];
    const originalClock=Date.now;
    try{Date.now=()=>Number(n(q.occurred_ms)-1n);H.ok(await C.post('PURCHASER',B.report.url+'/versions/2/submit',{expectedRevision:'4'}));}finally{Date.now=originalClock;}
    const frozen=await snapshot(db),proto=Object.getPrototypeOf(store),readVerified=proto.readVerified;let reads=0;
    try{proto.readVerified=async function(...args){if(this===store)reads++;return readVerified.apply(this,args);};
      assert.equal(H.ok(await C.get('WAREHOUSE',detail(got.B.layerId))).reason,'REVIEW_REQUIRED');
      const out=H.ok(await C.get('WAREHOUSE',plan(1),'MINI'));assert.equal(out.status,'INCOMPLETE');assert.deepEqual(out.allocations,[]);assert.equal(out.allocatedBaseQtyE3,null);assert.equal(out.shortageBaseQtyE3,null);safe(out);
      assert.equal(reads,0);assert.deepEqual(await snapshot(db),frozen);
    }finally{proto.readVerified=readVerified;}
  });
}
export async function runFefoUpgrade(t,fixture,createFixture){
  const {db,evidenceStore:store}=fixture,p=H.plan(),tokens={},rate=randomBytes(32);let authClock=Date.now(),ep,C,posted,oldManifest,target,te,upgradeBatch;
  const svc=AuthSessions.fixture(db,CONFIRM,rate,()=>authClock),proj=p.project.p1,wid=p.warehouse.w1,plan=planPath(proj,wid,p.sku.k1,1000);
  const roles=['OWNER','DUAL','WAREHOUSE','FINANCE','ADMIN','PURCHASER','SALESPERSON'];
  t.after(async()=>{try{if(te)await te.app.close();if(target)await target.close();if(ep)await ep.app.close();}finally{await fixture.close();}});
  await t.test('[示例] real populated 14→15 retains approved PO/D1/D2/GR/IN/AP/journal and original attachment identities',async()=>{
    await H.seed(db,p);await addPoster(db,p,'DUAL');await H.credentials(db,p,roles);await H.seedPosting(db,p);
    ep=await H.endpoint(svc,store);await D.login(ep,p,tokens,roles);C=D.clients(ep,tokens);
    await D.approvePolicy(C,p);const m=await setupMaterials(C,ep,p),a=await source(C,ep,p,m,{tag:'upgrade',qty:10000n});
    upgradeBatch=a.batchNo;posted=H.ok(await C.post('DUAL',postPath(proj,wid),cmd(a.d,a.qty),u(),'MINI'));
    oldManifest=await buildEvidenceManifest(db,store,CONFIRM);assert.equal(oldManifest.schema.length,14);
    await H.expect(C.get('WAREHOUSE',plan),404);await H.expect(C.get('WAREHOUSE',detailPath(proj,wid,posted.layerId),'MINI'),404);
    const history=await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`),prior=await snapshot(db,BOOKS);
    await fixture.migrate();const current=await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`);
    assert.equal(current.length,15);assert.deepEqual(current.slice(0,14),history);assert.deepEqual(await snapshot(db,BOOKS),prior);
    await fixture.migrate();assert.deepEqual(await snapshot(db,BOOKS),prior);
    for(const role of roles)for(const ch of ['WEB','MINI']){
      const me=C.get(role,'/api/v1/auth/'+ch.toLowerCase()+'/me',ch);
      if(['OWNER','DUAL','FINANCE','SALESPERSON'].includes(role))await H.expect(me,401);else assert.equal(H.ok(await me).userId,p.user[role]);
    }
    authClock+=300001;await D.login(ep,p,tokens,['OWNER','DUAL','FINANCE','SALESPERSON']);
    const before=await snapshot(db),m15=await buildEvidenceManifest(db,store,CONFIRM);assert.equal(m15.schema.length,15);
    assert.deepEqual(m15.schema.slice(0,14),oldManifest.schema);assert.deepEqual(m15.objects,oldManifest.objects);assert.deepEqual(m15.bindings,oldManifest.bindings);assert.deepEqual(m15.titleProofBindings,oldManifest.titleProofBindings);
    const r=H.ok(await C.get('WAREHOUSE',plan,'MINI'));assert.equal(r.status,'CANDIDATE_ONLY');assert.equal(r.allocations[0].layerId,posted.layerId);
    for(const role of ['OWNER','FINANCE','WAREHOUSE'])for(const ch of ['WEB','MINI'])assert.equal(H.ok(await C.get(role,detailPath(proj,wid,posted.layerId),ch)).eligibility,'ELIGIBLE_FOR_CANDIDATE');
    assert.deepEqual(await snapshot(db),before);assert.deepEqual(await buildEvidenceManifest(db,store,CONFIRM),m15);
  });
  await t.test('[示例] exact same-schema 15 V3 original restoration, unchanged after new authorized read; no raw attachment returned',async()=>{
    const m=await buildEvidenceManifest(db,store,CONFIRM);
    assert.equal(m.format,'XPH_EVIDENCE_V3');assert.equal(m.titleProofBindings.length,1);
    target=await createFixture({throughGrade:true});await H.seed(target.db,p);await H.credentials(target.db,p,['OWNER','DUAL','PURCHASER','WAREHOUSE']);await D.cloneEvidenceReferences(db,target.db);
    te=await H.endpoint(AuthSessions.fixture(target.db,CONFIRM,randomBytes(32)),target.evidenceStore);
    const tt={};await D.login(te,p,tt,['OWNER','DUAL','PURCHASER','WAREHOUSE']);const T=D.clients(te,tt);
    await D.approvePolicy(T,p);const targetPo=await D.approvedPo(T,p,proj,wid,'10000'),targetArrival=await D.arrival(T,p,targetPo,'10000','10000','0',{batchNo:upgradeBatch});
    await D.cloneTitleReference(db,target.db,m.titleProofBindings[0],targetArrival);
    assert.deepEqual(await restoreEvidenceFixture(db,store,target.db,target.evidenceStore,m,CONFIRM),{missingIds:[],corruptIds:[],orphanKeys:[]});
    assert.deepEqual(await buildEvidenceManifest(target.db,target.evidenceStore,CONFIRM),m);
    assert.deepEqual(await buildEvidenceManifest(db,store,CONFIRM),m);
    const before=await snapshot(db),q=H.ok(await C.get('OWNER',plan));safe(q);marks(q);assert.deepEqual(await snapshot(db),before);assert.deepEqual(await buildEvidenceManifest(db,store,CONFIRM),m);
  });
}
