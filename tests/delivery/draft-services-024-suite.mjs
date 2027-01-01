import {currentPriceApproval} from './current-price-approval.mjs';
import assert from 'node:assert/strict';
import {randomUUID as u,randomBytes} from 'node:crypto';
import {buildApp} from '../../apps/api/dist/app.js';
import {AuthSessions,FeatureConfiguration,fieldBigInt,sql} from '../../packages/db/dist/index.js';
import {DeliveryTerms} from '../../packages/db/dist/delivery/order-draft/price-store.js';
import {DeliveryPriceLifecycle} from '../../packages/db/dist/delivery/order-draft/price-lifecycle.js';
import {ProxyDrafts} from '../../packages/db/dist/delivery/order-draft/proxy-store.js';
import {featureFixtureHelpers as H} from '../core/purchase-order-suite.mjs';

export async function runDraftServicesSuite(t,f){
 t.after(()=>f.close());
 const {db}=f,p=H.plan(),project=p.project.p1,wh=p.warehouse.w1,customer=u();await H.seed(db,p);
 await db.transaction(async tx=>{
  await tx.execute(sql`INSERT INTO customer(id,org_id,code,name,status,version) VALUES(${customer},${p.org},'EX_DS','[示例] 配送客户','ACTIVE',1)`);
  await tx.execute(sql`INSERT INTO project_customer(org_id,project_id,customer_id,status,valid_from,valid_until_exclusive,version) VALUES(${p.org},${project},${customer},'ACTIVE','2000-01-01',NULL,1)`);
 });
 await H.credentials(db,p,['OWNER','DUAL','SALESPERSON']);
 const sessions=AuthSessions.fixture(db,'ISOLATED_TEST_ONLY',randomBytes(32)), cfg=new FeatureConfiguration(sessions),
   terms=new DeliveryTerms(sessions);
 async function login(r,ch){const x=await sessions.login(ch,{orgCode:'EX_PO_ORG',login:'ex_po_'+r.toLowerCase(),password:p.password[r]},{requestId:u(),ip:'127.0.0.1'});assert.equal(x.kind,'ok');return {channel:ch,token:x.token,csrfToken:x.csrf};}
 const owner=await login('OWNER','WEB'),reviewer=await login('DUAL','WEB'),seller=await login('SALESPERSON','MINI');
 const request=(k,v,state,roles)=>cfg.mutate(owner,'REQUESTED',k,null,{expectedVersion:String(v),state,allowedRoles:roles},u(),u());
 const accept=(a,k,id,v)=>cfg.mutate(a,'APPROVED',k,id,{expectedVersion:String(v)},u(),u());
 await assert.rejects(()=>request('smart.aiCloudFree',0,'ENABLED',['OWNER']));
 await assert.rejects(()=>request('smart.aiIntake',0,'ENABLED',['OWNER']));
 for(const k of ['delivery.prices','delivery.orders']){
 const r=await request(k,0,'ENABLED',['OWNER','SALESPERSON']);
  await assert.rejects(()=>accept(owner,k,r.id,0));assert.equal((await accept(reviewer,k,r.id,0)).status,'APPROVED');
  assert.equal((await cfg.list(owner,k)).state,'ENABLED');
 }
 const proposal={skuId:p.sku.k1,baseUnitId:p.unit.kg1,baseUnitVersion:'1',tier:'PROJECT_BASE',version:'1',customerId:null,gradeId:null,validFrom:'2026-01-01',validUntilExclusive:null,taxRateBps:'1300',basis:{kind:'FIXED',priceE4:'40000'}};
 await assert.rejects(()=>terms.propose(seller,project,null,proposal,u()));
 const pi=u(),proposed=await terms.propose(owner,project,null,proposal,pi);assert.equal((await terms.propose(owner,project,null,proposal,pi)).ruleId,proposed.ruleId);
 await assert.rejects(()=>terms.decide(owner,project,proposed.ruleId,'1','APPROVED',u()));
 const di=u();assert.equal((await terms.decide(reviewer,project,proposed.ruleId,'1','APPROVED',di)).event,'APPROVED');
 assert.equal((await terms.decide(reviewer,project,proposed.ruleId,'1','APPROVED',di)).replayed,true);
 assert.equal(fieldBigInt((await db.read(sql`SELECT COUNT(*) AS n FROM sales_order`))[0].n),0n);
 const ds=new ProxyDrafts(sessions),target={projectId:project,customerId:customer,warehouseId:wh,deliveryDate:'2099-01-01'};
 const picks=[{lineRef:u(),skuId:p.sku.k1,unitId:p.unit.kg1,qtyE3:'2000'}];
 const draft=await ds.preview(seller,target,picks,u()),oid=await ds.confirm(seller,project,draft.intentId,draft.fingerprint,u());assert.equal(oid.status,'DRAFT');
 assert.equal((await ds.confirm(seller,project,draft.intentId,draft.fingerprint,u())).id,oid.id);
 assert.equal(fieldBigInt((await db.read(sql`SELECT COUNT(*) AS n FROM posting_event`))[0].n),0n);
 const app=buildApp({fixtureAuth:{sessions,confirm:'ISOLATED_TEST_ONLY',webOrigin:'http://127.0.0.1:31239'}});t.after(()=>app.close());
 const auth={authorization:'Bearer '+seller.token,'idempotency-key':u()};
 const durl='/api/v1/delivery/projects/'+project+'/draft-intents';
 const dres=await app.inject({method:'POST',url:durl,headers:auth,payload:{warehouseId:wh,customerId:customer,deliveryDate:target.deliveryDate,picks}});
 assert.equal(dres.statusCode,200,dres.body);const view=dres.json();assert.equal(view.orderCreated,false);
 const created=await app.inject({method:'POST',url:durl+'/'+view.intentId+'/confirm',headers:{...auth,'idempotency-key':u()},payload:{fingerprint:view.fingerprint}});
 assert.equal(created.statusCode,200,created.body);assert.equal(created.json().status,'DRAFT');
 const life=new DeliveryPriceLifecycle(sessions);
 const until='2098-01-01';await assert.rejects(()=>life.requestEnd(owner,project,proposed.ruleId,'1','2020-01-01',u()));
 const er=await life.requestEnd(owner,project,proposed.ruleId,'1',until,u());await assert.rejects(()=>life.decideEnd(owner,project,er.requestId,'APPROVED',u()));
 await life.decideEnd(reviewer,project,er.requestId,'APPROVED',u());
 const oldRule=(await life.list(owner,project,p.sku.k1,null,null,1)).items[0];
 assert.equal(oldRule.originalValidUntilExclusive,null);assert.equal(oldRule.validUntilExclusive,until);
 const nextPrice=await terms.propose(owner,project,proposed.ruleId,{...proposal,version:'2',validFrom:until,basis:{kind:'FIXED',priceE4:'50000'}},u());
 await terms.decide(reviewer,project,nextPrice.ruleId,'2','APPROVED',u());
 const first=await life.list(owner,project,p.sku.k1,null,null,1);assert.ok(first.next);
 const next=await life.list(owner,project,p.sku.k1,first.next.afterId,first.next.afterVersion,1);assert.equal(next.items[0].version,'2');
 const realCaps=await app.inject({method:'GET',url:'/api/v1/delivery/projects/'+project+'/capabilities?warehouseId='+wh,headers:auth});
 assert.equal(realCaps.statusCode,200,realCaps.body);assert.deepEqual(realCaps.json(),{managePrices:false,proxyDraft:true,manageAliases:false,textDraft:false,imageIntake:false,cloudIntake:false});
 await currentPriceApproval({db,app,login,seller,owner,reviewer,project,target,picks,ds,terms,proposal});
 const off=await request('delivery.prices',1,'DISABLED',['OWNER','SALESPERSON']);await accept(reviewer,'delivery.prices',off.id,1);
 const historical=await app.inject({method:'GET',url:'/api/v1/core/projects/'+project+'/sales-orders/'+oid.id,headers:auth});
 assert.equal(historical.statusCode,200,historical.body);assert.equal(historical.json().source,'INTERNAL_PROXY');assert.equal(historical.json().basisType,'APPROVED_PRICE_RULES');
}
