import assert from 'node:assert/strict';
import {randomBytes,randomUUID as u} from 'node:crypto';
import {buildApp} from '../../apps/api/dist/app.js';
import {AuthSessions,FeatureConfiguration,sql} from '../../packages/db/dist/index.js';
import {verifyMigrationHistory} from '../../packages/db/dist/fixture.js';
import {featureFixtureHelpers as H} from '../core/purchase-order-suite.mjs';
import {goodsReceiptFixtureHelpers as D} from '../core/receipt-disposition-suite.mjs';

// [示例] A populated genuine 023 fixture upgrades through both new migration slots.
export async function runHistoricalDraftUpgrade(t,f){
 t.after(()=>f.close());
 const {db}=f,p=H.plan(),project=p.project.p1,customer=u();
 await H.seed(db,p);
 await db.transaction(async tx=>{
  await tx.execute(sql`INSERT INTO customer(id,org_id,code,name,status,version) VALUES(${customer},${p.org},'EX_OLD_DS','[示例] 历史客户','ACTIVE',1)`);
  await tx.execute(sql`INSERT INTO project_customer(org_id,project_id,customer_id,status,valid_from,valid_until_exclusive,version) VALUES(${p.org},${project},${customer},'ACTIVE','2000-01-01',NULL,1)`);
 });
 await H.credentials(db,p,['OWNER','DUAL','SALESPERSON']);
 const sessions=AuthSessions.fixture(db,'ISOLATED_TEST_ONLY',randomBytes(32)),cfg=new FeatureConfiguration(sessions);
 async function login(role){const v=await sessions.login('MINI',{orgCode:'EX_PO_ORG',login:'ex_po_'+role.toLowerCase(),password:p.password[role]},{requestId:u(),ip:'127.0.0.1'});assert.equal(v.kind,'ok');return {channel:'MINI',token:v.token,csrfToken:v.csrf};}
 const owner=await login('OWNER'),reviewer=await login('DUAL'),seller=await login('SALESPERSON'),key='delivery.prices';
 const q=await cfg.mutate(owner,'REQUESTED',key,null,{expectedVersion:'0',state:'DISABLED',allowedRoles:[]},u(),u());
 assert.equal((await cfg.mutate(reviewer,'APPROVED',key,q.id,{expectedVersion:'0'},u(),u())).status,'APPROVED');
 const app=buildApp({fixtureAuth:{sessions,confirm:'ISOLATED_TEST_ONLY',webOrigin:'http://127.0.0.1:31239'}});t.after(()=>app.close());
 const base='/api/v1/core/projects/'+project+'/sales-orders',headers=(s)=>({authorization:'Bearer '+s.token,'idempotency-key':u()});
 const input={customerId:customer,basisReference:'SO-MAN-2026-000001',plannedWarehouseId:p.warehouse.w1,plannedDeliveryDate:D.day(5),lines:[{skuId:p.sku.k1,unitId:p.unit.case1,expectedUnitVersion:'1',qtyE3:'2500',salesPriceE4:'22500',taxRateBps:'1300'}]};
 const made=await app.inject({method:'POST',url:base,headers:headers(seller),payload:input});assert.equal(made.statusCode,200,made.body);
 const id=made.json().id,sub=await app.inject({method:'POST',url:base+'/'+id+'/submit',headers:headers(seller),payload:{expectedVersion:'1'}});assert.equal(sub.statusCode,200,sub.body);
 const approved=await app.inject({method:'POST',url:base+'/'+id+'/approve',headers:headers(reviewer),payload:{expectedVersion:sub.json().headerVersion}});assert.equal(approved.statusCode,200,approved.body);
 const original=async()=>{
  const result=await app.inject({method:'GET',url:base+'/'+id,headers:headers(seller)});assert.equal(result.statusCode,200,result.body);
  const row=result.json(),flag=await cfg.list(owner,key);
  return {status:row.status,source:row.source,basisType:row.basisType,basisReference:row.basisReference,lines:row.lines,grossCents:row.grossCents,netCents:row.netCents,taxCents:row.taxCents,state:flag.state,configVersion:flag.configVersion};
 };
 const initial=await original();assert.deepEqual([initial.status,initial.source,initial.grossCents,initial.netCents,initial.taxCents,initial.state],['APPROVED','MANUAL','6750','5973','777','DISABLED']);
 const history=()=>db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`);
 const old=await history();assert.equal(old.length,23);
 await f.migrate({throughDeliveryDraft:true});await verifyMigrationHistory(db,{throughDeliveryDraft:true});
 const h24=await history();assert.equal(h24.length,24);assert.deepEqual(h24.slice(0,23),old);assert.deepEqual(await original(),initial);
 await f.migrate({throughSmartIntake:true});await verifyMigrationHistory(db,{throughSmartIntake:true});
 const h25=await history();assert.equal(h25.length,25);assert.deepEqual(h25.slice(0,24),h24);assert.deepEqual(await original(),initial);
 const [manual]=await db.read(sql`SELECT source_object_id,source_version FROM sales_order WHERE id=${id}`);assert.equal(manual.source_object_id,null);assert.equal(manual.source_version,null);
 assert.equal(String((await db.read(sql`SELECT COUNT(*) AS n FROM posting_event`))[0].n),'0');
}
