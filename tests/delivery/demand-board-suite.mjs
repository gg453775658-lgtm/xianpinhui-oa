// Final-product acceptance: real migrated fixture, real login and ordinary business commands.
// No stubs of actual quantities/approval/stock. No production or external network.
import assert from 'node:assert/strict';
import {createServer} from 'node:net';
import {randomBytes,randomUUID as u} from 'node:crypto';
import {AuthSessions,ROLE_CODES,sql} from '../../packages/db/dist/index.js';
import {buildApp} from '../../apps/api/dist/app.js';
import {registerDemandBoardCandidate} from '../../apps/api/dist/modules/delivery/demand-board-candidate-routes.js';
import {featureFixtureHelpers as H} from '../core/purchase-order-suite.mjs';
import {goodsReceiptFixtureHelpers as D} from '../core/receipt-disposition-suite.mjs';
import {reservationStockFixture as stock} from '../core/reservation-suite.mjs';

const CONFIRM='ISOLATED_TEST_ONLY';
async function endpoint(sessions,evidence){
 const socket=createServer();await new Promise((resolve,reject)=>{socket.once('error',reject);socket.listen(0,'127.0.0.1',resolve);});
 const port=socket.address().port;await new Promise((resolve,reject)=>socket.close(e=>e?reject(e):resolve()));
 const origin='http://127.0.0.1:'+port,fixtureAuth={confirm:CONFIRM,sessions,webOrigin:origin};
 const app=buildApp({fixtureAuth,fixtureEvidence:evidence});
 try{registerDemandBoardCandidate(app,fixtureAuth,evidence);await app.listen({host:'127.0.0.1',port});}catch(e){await app.close();throw e;}
 return {app,origin,fixtureAuth};
}
const checkedTables=['doc_header','doc_line','sales_order_revision_line','stock_reservation_request','stock_reservation_event','stock_dispatch','stock_out_move','cost_layer','stock_move','posting_event','journal_event','journal_line','open_item','outbox','purchase_order','purchase_order_revision_line'];
async function snapshot(db){
 return Object.fromEntries(await Promise.all(checkedTables.map(async table=>[table,(await db.read({sqlite:'SELECT * FROM '+table,postgres:'SELECT * FROM '+table,values:[]})).map(x=>JSON.stringify(x,(_k,v)=>typeof v==='bigint'?v.toString():v)).sort()])));
}
export async function runDemandBoard(t,fixture){
 const {db,evidenceStore}=fixture,p=H.plan(),pid=p.project.p1,wid=p.warehouse.w1,sku=p.sku.k1,first=u(),second=u(),roles=[...ROLE_CODES,'DUAL','FOREIGN_OWNER'],tokens={};
 let ep;
 t.after(async()=>{if(ep)await ep.app.close();await fixture.close();});
 await H.seed(db,p);
 await db.transaction(async tx=>{
  for(const [id,code] of [[first,'EX_DEMAND_A'],[second,'EX_DEMAND_B']]){
   await tx.execute(sql`INSERT INTO customer(id,org_id,code,name,status,version) VALUES(${id},${p.org},${code},'[示例]客户','ACTIVE',1)`);
   await tx.execute(sql`INSERT INTO project_customer(org_id,project_id,customer_id,status,valid_from,valid_until_exclusive,version) VALUES(${p.org},${pid},${id},'ACTIVE','2000-01-01',NULL,1)`);
  }
  await tx.execute(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${p.org},${p.user.DUAL},'WAREHOUSE')`);
  await tx.execute(sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${p.org},${p.user.DUAL},'WAREHOUSE',${pid})`);
  await tx.execute(sql`INSERT INTO warehouse_member(org_id,user_id,role_code,warehouse_id) VALUES(${p.org},${p.user.DUAL},'WAREHOUSE',${wid})`);
 });
 await H.credentials(db,p,roles);await H.seedPosting(db,p);
 const sessions=AuthSessions.fixture(db,CONFIRM,randomBytes(32));
 ep=await endpoint(sessions,evidenceStore);await D.login(ep,p,tokens,roles);const C=D.clients(ep,tokens);
 const base='/api/v1/core/projects/'+pid,wh=base+'/warehouses/'+wid,sales=base+'/sales-orders',res=wh+'/reservations',pol=base+'/customers/'+first+'/skus/'+sku+'/reservation-policy/requests';
 const path='/api/v1/delivery/projects/'+pid+'/warehouses/'+wid+'/demand-board?skuId='+sku+'&throughDay='+D.day(5);
 const defaultApp=buildApp({fixtureAuth:ep.fixtureAuth,fixtureEvidence:evidenceStore});
 try{assert.equal((await defaultApp.inject({method:'GET',url:path})).statusCode,404);}finally{await defaultApp.close();}
 await D.approvePolicy(C,p);
 const material={refs:[(await D.evidence(C,ep,p,'SUPPLIER_BUSINESS_LICENSE')).ref,(await D.evidence(C,ep,p,'MANUFACTURER_SC_LICENSE')).ref],title:await D.upload(C,ep,p)};
 await stock(C,ep,p,material,'需求合格',8000,20,'20000');
 await stock(C,ep,p,material,'目标交期效期不足',1000,4,'10000');
 await stock(C,ep,p,material,'需求隔离',2000,15,'10000',true);
 async function order(customerId,qty,no,approved=true){
  const r=H.ok(await C.post('SALESPERSON',sales,{customerId,basisReference:'SO-MAN-2026-'+String(no).padStart(6,'0'),plannedWarehouseId:wid,plannedDeliveryDate:D.day(5),lines:[{skuId:sku,unitId:p.unit.kg1,expectedUnitVersion:'1',qtyE3:String(qty),salesPriceE4:'50000',taxRateBps:'0'}]}));
  if(approved){H.ok(await C.post('SALESPERSON',sales+'/'+r.id+'/submit',{expectedVersion:'1'}));H.ok(await C.post('OWNER',sales+'/'+r.id+'/approve',{expectedVersion:'2'}));}
  return {id:r.id,line:H.ok(await C.get('OWNER',sales+'/'+r.id)).lines[0].lineId};
 }
 const a=await order(first,10000,1),b=await order(second,4000,2);await order(first,9999,3,false);
 const policy=H.ok(await C.post('OWNER',pol,{expectedVersion:'0',state:'ACTIVE',minimumRemainingDays:0,maxHoldMinutes:120,validUntilExclusive:D.day(30),basisReference:'RSV-POL-2026-000001'}));
 H.ok(await C.post('DUAL',pol+'/'+policy.id+'/approve',{expectedVersion:'0'},u(),'MINI'));
 const req=H.ok(await C.post('SALESPERSON',res,{saleId:a.id,saleLineId:a.line,saleApprovalVersion:'3',saleContentVersion:'1',requestedBaseQtyE3:'5000',expectedPolicyVersion:'1'}));
 H.ok(await C.post('WAREHOUSE',res+'/'+req.id+'/confirm',{expectedVersion:'1'}));
 const source=H.ok(await C.get('WAREHOUSE',wh+'/dispatch-sources/'+req.id)).item,allocation=source.allocations[0];
 H.ok(await C.post('DUAL',res+'/'+req.id+'/dispatch',{expectedReservationVersion:'2',expectedDispatchVersion:'0',requestedBaseQtyE3:'3000',pickedAllocations:[{position:allocation.position,layerId:allocation.layerId,lotId:allocation.lotId,baseQtyE3:'3000'}]}));
 // A real approved PO without any confirmed arrival is NOT inbound supply.
 const poPath=H.base(pid),pp=H.receive(await C.post('PURCHASER',poPath,H.po(p,{warehouseId:wid,lines:[{skuId:sku,unitId:p.unit.kg1,expectedUnitVersion:'1',qtyE3:'100000',purchasePriceE4:'20000',taxRateBps:'0',expectedManufacturerId:p.manufacturer.m1}]})),1,1,'CREATED','DRAFT');
 H.ok(await C.post('PURCHASER',poPath+'/'+pp.id+'/submit',{expectedVersion:'1'}));H.ok(await C.post('OWNER',poPath+'/'+pp.id+'/approve',{expectedVersion:'2'}));
 const before=await snapshot(db);
 for(const role of ['OWNER','WAREHOUSE','FINANCE']){
  const d=H.ok(await C.get(role,path,'MINI'));assert.equal(d.calculationState,'REVIEW_REQUIRED');assert.equal(d.supplyState,'UNCONFIRMED');assert.equal(d.rows.length,2);
  assert.deepEqual(d.summary,{approvedBaseQtyE3:'14000',dispatchedBaseQtyE3:'3000',heldBaseQtyE3:'2000',remainingBaseQtyE3:'9000',knownDemandUnheldBaseQtyE3:'5000',reviewRequiredUnheldBaseQtyE3:'4000',verifiedCandidateCoverageBaseQtyE3:'3000',knownDemandUncoveredBaseQtyE3:'2000',quarantineBaseQtyE3:'2000',stockReviewRequiredBaseQtyE3:'0',confirmedInboundBaseQtyE3:null,netPurchaseGapBaseQtyE3:null});
  const aa=d.rows.find(x=>x.saleLineId===a.line),bb=d.rows.find(x=>x.saleLineId===b.line);
  assert.deepEqual([aa.remainingBaseQtyE3,aa.verifiedCandidateCoverageBaseQtyE3,bb.policyState,bb.verifiedCandidateCoverageBaseQtyE3],['5000','3000','UNCONFIGURED',null]);
  assert(!JSON.stringify(d).match(/customerId|customerName|supplier|costCents|priceE4|attachment|actorId|makerId/i));
 }
 for(const role of ['PURCHASER','SALESPERSON','ADMIN','FOREIGN_OWNER'])await H.expect(C.get(role,path),404);
 await H.expect(C.get('OWNER',path.replace(wid,u())),404);
 await H.expect(C.get('OWNER',path+'&anotherProject='+u()),400);
 assert.deepEqual(await snapshot(db),before);
 const earlier=await order(first,1000,4);
 const repeat=await snapshot(db),d=H.ok(await C.get('OWNER',path));
 assert.equal(d.rows.length,3);assert.equal(d.summary.verifiedCandidateCoverageBaseQtyE3,'3000');
 assert(d.rows.some(x=>x.saleLineId===earlier.line));assert.equal(d.summary.knownDemandUncoveredBaseQtyE3,'3000');
 assert.deepEqual(await snapshot(db),repeat);
}
