import {runS1GuardSuite} from './sales-order-r2-suite.mjs';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID as u} from 'node:crypto';
import {AuthSessions,SalesOrders,ROLE_CODES,sql} from '../../packages/db/dist/index.js';
import {buildApp} from '../../apps/api/dist/app.js';
import {featureFixtureHelpers as H} from './purchase-order-suite.mjs';
import {goodsReceiptFixtureHelpers as D} from './receipt-disposition-suite.mjs';
const CONFIRM='ISOLATED_TEST_ONLY',seller='SALESPERSON',path=pid=>'/api/v1/core/projects/'+pid+'/sales-orders';
const jt=(q)=>({sqlite:q,postgres:q,values:[]});
const tables=['goods_receipt','cost_layer','stock_move','posting_event','outbox','journal_event','journal_line','open_item','idempotency','goods_receipt_source_guard'];
const rows=async(db,names)=>Promise.all(names.map(async n=>(await db.read(jt('SELECT * FROM '+n))).map(r=>JSON.stringify(r,(_,x)=>typeof x==='bigint'?x.toString():x)).sort()));
const history=db=>db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`);
const ci=(p,x={})=>({skuId:p.sku.k1,unitId:p.unit.case1,expectedUnitVersion:'1',qtyE3:'2500',salesPriceE4:'22500',taxRateBps:'1300',...x});
const value=(p,c,lines=[ci(p)])=>({customerId:c,basisReference:'SO-MAN-2026-000001',plannedWarehouseId:p.warehouse.w1,plannedDeliveryDate:D.day(5),lines});
async function seed(db,p){
 await H.seed(db,p);const c=u();
 await db.transaction(async tx=>{
  await tx.execute(sql`INSERT INTO customer(id,org_id,code,name,status,version) VALUES(${c},${p.org},'EX_S1','[示例] 甲','ACTIVE',1)`);
  for(const pid of [p.project.p1,p.project.p2])await tx.execute(sql`INSERT INTO project_customer(org_id,project_id,customer_id,status,valid_from,valid_until_exclusive,version) VALUES(${p.org},${pid},${c},'ACTIVE','2000-01-01',NULL,1)`);
  for(const role of ['DUAL','MIXED']){const who=p.user[role];await tx.execute(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${p.org},${who},'SALESPERSON')`);await tx.execute(sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${p.org},${who},'SALESPERSON',${p.project.p1})`);if(role==='DUAL')await tx.execute(sql`INSERT INTO warehouse_member(org_id,user_id,role_code,warehouse_id) VALUES(${p.org},${who},'SALESPERSON',${p.warehouse.w1})`);}
 });return c;
}
const roles=[...ROLE_CODES,'DUAL','MIXED','FOREIGN_OWNER'];
export async function runSalesSuite(t,fx){
 const {db,evidenceStore:store}=fx,p=H.plan(),tokens={},rate=randomBytes(32),base=path(p.project.p1);
 const c=await seed(db,p);await H.credentials(db,p,roles);await H.seedPosting(db,p);
 let ep,second,C,r,id,rev,priorMoney,concurrent;const original=value(p,c),key=u(),uri=()=>base+'/'+id;
 t.after(async()=>{try{if(second)await second.app.close();if(ep)await ep.app.close();}finally{await fx.close();}});
 await t.test('[示例] fresh 19 retains 18, 17 and 16, distinct authenticated Web/Mini roles, explicit fixture only, unchanged books',async()=>{
  assert.equal((await history(db))[15].migration_name,'20261230001600_core_manual_sales_order');assert.equal((await history(db))[16].migration_name,'20261230001700_core_stock_reservation');assert.equal((await history(db))[17].migration_name,'20261230001800_core_stock_dispatch_transit');assert.equal((await history(db))[18].migration_name,'20261230001900_core_delivery_signature_receivable');
  ep=await H.endpoint(AuthSessions.fixture(db,CONFIRM,rate),store);C=D.clients(ep,tokens);await D.login(ep,p,tokens,roles);
  const app=buildApp();try{assert.equal((await app.inject({method:'GET',url:base})).statusCode,404);}finally{await app.close();}
  priorMoney=await rows(db,tables);
  for(const ch of ['WEB','MINI']){for(const a of ['OWNER','FINANCE',seller])assert.equal(H.ok(await C.get(a,base,ch)).total,'0');for(const a of ['ADMIN','WAREHOUSE','PURCHASER','FOREIGN_OWNER'])await H.expect(C.get(a,base,ch),404);}
 });
 await t.test('[示例] manual terms only, current BUSINESS/coherent project/warehouse role, closed field surface',async()=>{
  for(const a of ['OWNER','ADMIN','FINANCE','WAREHOUSE','PURCHASER','FOREIGN_OWNER','MIXED'])await H.expect(C.post(a,base,original),404);
  for(const x of [{source:'AI'},{warehouseId:p.warehouse.w1},{pricePolicy:'CONTRACT'},{actorId:p.user.OWNER},{basisReference:'https://example.com'},{basisReference:'private note'}])await H.expect(C.post(seller,base,{...original,...x}),400);
  for(const r of [path(p.project.pool),path(p.project.foreign)])await H.expect(C.post(seller,r,original),404);
  await H.expect(C.post(seller,base,{...original,plannedWarehouseId:p.warehouse.unlinked}),404);await H.expect(C.post(seller,base,{...original,customerId:u()}),404);
  await H.expect(C.post(seller,base,value(p,c,[ci(p,{unitId:p.unit.third,qtyE3:'1'})])),422);
  await H.expect(C.post(seller,base,value(p,c,[ci(p,{expectedUnitVersion:'2'})])),409);
  await H.expect(C.post(seller,base,value(p,c,[ci(p,{qtyE3:'9223372036854775807'})])),422);
  await H.expect(C.post(seller,base,value(p,c,[ci(p,{salesPriceE4:'9223372036854775807',qtyE3:'100000'}),ci(p,{salesPriceE4:'9223372036854775807',qtyE3:'100000'})])),422);
 });
 await t.test('[示例] independent arithmetic, stable same-SKU line identities, no anonymous IDs or stock guarantees',async()=>{
  r=H.ok(await C.post(seller,base,original,key));id=r.id;assert.equal(r.status,'DRAFT');const d=H.ok(await C.get('FINANCE',uri(),'MINI'));assert.equal(d.source,'MANUAL');assert.equal(d.channel,'WEB');assert.equal(d.basisType,'MANUAL_ORDER_TERMS');assert.equal(d.basisReference,original.basisReference);assert.equal(d.lines[0].baseQtyE3,'30000');assert.deepEqual([d.grossCents,d.netCents,d.taxCents],['6750','5973','777']);assert.equal(d.notReserved,true);assert.equal(d.notDispatched,true);assert.equal(d.notPosted,true);assert(!('costCents' in d.lines[0]));assert.equal(d.lines[0].unitEffectiveFrom,'2000-01-01');
  const x=H.ok(await C.post(seller,base,original,key,'MINI'));assert.equal(x.id,id);assert.equal(x.replayed,true);
  await H.expect(C.post(seller,base,{...original,basisReference:'SO-MAN-2026-000002'},key),409);await H.expect(C.get('OWNER',path(p.project.p2)+'/'+id),404);
  const use=ci(p,{lineId:d.lines[0].lineId});await H.expect(C.post(seller,uri()+'/revisions',{...original,lines:[use],expectedVersion:'1'}),409);
  const line2=ci(p,{unitId:p.unit.kg1,qtyE3:'12000',salesPriceE4:'50000',taxRateBps:'0'});rev={...original,expectedVersion:'1',lines:[use,line2]};assert.equal(H.ok(await C.post(seller,uri()+'/revisions',rev)).contentVersion,'2');
  const now=H.ok(await C.get('OWNER',uri()));assert.equal(now.lines.length,2);assert.equal(now.lines[1].grossCents,'6000');assert.equal(now.lines[1].taxCents,'0');assert.equal(now.lines[0].lineId,use.lineId);assert.notEqual(now.lines[1].lineId,use.lineId);assert.equal(H.ok(await C.get('FINANCE',uri()+'/revisions/1')).grossCents,'6750');
 });
 await t.test('[示例] rejection permits no unchanged resubmission; independently approved fixed revision; no ledger mutation',async()=>{
  assert.equal(H.ok(await C.post(seller,uri()+'/submit',{expectedVersion:'2'})).status,'SUBMITTED');
  await H.expect(C.post('FINANCE',uri()+'/approve',{expectedVersion:'3'}),404);
  assert.equal(H.ok(await C.post('OWNER',uri()+'/reject',{expectedVersion:'3',reason:'PRICE_OR_TAX'})).status,'DRAFT');
  await H.expect(C.post(seller,uri()+'/submit',{expectedVersion:'4'}),409);
  const old=H.ok(await C.get(seller,uri()));assert.equal(old.lastRejectReason,'PRICE_OR_TAX');
  rev={...original,basisReference:'SO-MAN-2026-000003',lines:[{...ci(p),lineId:old.lines[0].lineId}],expectedVersion:'4'};
  assert.equal(H.ok(await C.post(seller,uri()+'/revisions',rev)).contentVersion,'3');
  H.ok(await C.post(seller,uri()+'/submit',{expectedVersion:'5'}));const akey=u();const ok=H.ok(await C.post('OWNER',uri()+'/approve',{expectedVersion:'6'},akey,'MINI'));assert.equal(ok.status,'APPROVED');assert.equal(ok.headerVersion,'7');
  const twice=H.ok(await C.post('OWNER',uri()+'/approve',{expectedVersion:'6'},akey));assert.equal(twice.replayed,true);
  assert.equal(H.ok(await C.post(seller,base,original,key)).status,'DRAFT');await H.expect(C.post('OWNER',uri()+'/reject',{expectedVersion:'7',reason:'OTHER_REVIEW'}),409);
  assert.deepEqual(await rows(db,tables),priorMoney);const events=await db.read(sql`SELECT * FROM sales_order_event WHERE header_id=${id}`);assert.equal(events.length,7);
  await assert.rejects(db.transaction(tx=>tx.execute(sql`UPDATE sales_order_revision SET basis_reference='EX-REWRITE' WHERE header_id=${id}`)));await assert.rejects(db.transaction(tx=>tx.execute(sql`DELETE FROM sales_order_event WHERE header_id=${id}`)));
 });
 await t.test('[示例] independent maker/checker; simultaneous conflicting decisions on two actual connections',async()=>{
  const own=H.ok(await C.post('DUAL',base,original));const concern=base+'/'+own.id;H.ok(await C.post('DUAL',concern+'/submit',{expectedVersion:'1'}));await H.expect(C.post('DUAL',concern+'/approve',{expectedVersion:'2'}),404);
  second=await H.endpoint(AuthSessions.fixture(fx.fork(),CONFIRM,rate));concurrent=H.ok(await C.post(seller,base,original));const o=base+'/'+concurrent.id;
  H.ok(await C.post(seller,o+'/submit',{expectedVersion:'1'}));const result=await Promise.all([C.post('OWNER',o+'/approve',{expectedVersion:'2'},u(),'WEB'),C.post('DUAL',o+'/reject',{expectedVersion:'2',reason:'OTHER_REVIEW'},u(),'MINI',second)]);assert.deepEqual(result.map(r=>r.status).sort(),[200,409]);assert.equal((await db.read(sql`SELECT * FROM sales_order_event WHERE header_id=${concurrent.id}`)).length,3);assert.deepEqual(await rows(db,tables),priorMoney);
 });
 await t.test('[示例] line half-cent rounding, total overflow, old line cannot revive; failed event/command rolls back all writes',async()=>{
  const half=ci(p,{unitId:p.unit.kg1,qtyE3:'1000',salesPriceE4:'50',taxRateBps:'0'});
  const rr=H.ok(await C.post(seller,base,value(p,c,[half])));assert.equal(H.ok(await C.get('FINANCE',base+'/'+rr.id)).grossCents,'1');
  const max=ci(p,{unitId:p.unit.kg1,qtyE3:'100000',salesPriceE4:'9223372036854775807',taxRateBps:'0'});
  const maxR=H.ok(await C.post(seller,base,value(p,c,[max])));assert.equal(H.ok(await C.get('FINANCE',base+'/'+maxR.id)).grossCents,'9223372036854775807');await H.expect(C.post(seller,base,value(p,c,[max,half])),422);
  const retired=H.ok(await C.get('OWNER',uri()+'/revisions/2')).lines[1].lineId;
  const draft=H.ok(await C.post(seller,base,original));await H.expect(C.post(seller,base+'/'+draft.id+'/revisions',{...original,expectedVersion:'1',lines:[{...ci(p),lineId:retired}]}),404);
  const touch=['doc_header','doc_line','sales_order','sales_order_event','sales_order_command','sales_order_revision','sales_order_revision_line',...tables],before=await rows(db,touch);
  if(db.dialect==='sqlite')await db.transaction(tx=>tx.execute(sql`CREATE TRIGGER ex_so_fail BEFORE INSERT ON sales_order_command BEGIN SELECT RAISE(ABORT,'example failure'); END`));
  else await db.transaction(async tx=>{await tx.execute(sql`CREATE FUNCTION ex_so_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'example failure'; END; $$`);await tx.execute(sql`CREATE TRIGGER ex_so_fail BEFORE INSERT ON sales_order_command FOR EACH ROW EXECUTE FUNCTION ex_so_fail()`);});
  try{await H.expect(C.post(seller,base,original),500);assert.deepEqual(await rows(db,touch),before);}finally{
   if(db.dialect==='sqlite')await db.transaction(tx=>tx.execute(sql`DROP TRIGGER ex_so_fail`));else await db.transaction(async tx=>{await tx.execute(sql`DROP TRIGGER ex_so_fail ON sales_order_command`);await tx.execute(sql`DROP FUNCTION ex_so_fail()`);});}
 });
 await t.test('[示例] changed current master blocks approval, historical finance read and safe rejection remain',async()=>{
  const some=H.ok(await C.post(seller,base,original));const o=base+'/'+some.id;H.ok(await C.post(seller,o+'/submit',{expectedVersion:'1'}));
  await db.transaction(tx=>tx.execute(sql`UPDATE customer SET name='[示例] 改名',version=2 WHERE org_id=${p.org} AND id=${c}`));
  await H.expect(C.post('OWNER',o+'/approve',{expectedVersion:'2'}),409);assert.equal(H.ok(await C.get('FINANCE',o)).customerName,'[示例] 甲');H.ok(await C.post('OWNER',o+'/reject',{expectedVersion:'2',reason:'CUSTOMER_OR_PROJECT'}));assert.deepEqual(await rows(db,tables),priorMoney);
 });
 await t.test('[示例] trusted clock cannot regress, exact prior replay remains read-only, withdrawn maker cannot approve',async()=>{
  const makeKey=u(),maker='DUAL',created=H.ok(await C.post(maker,base,original,makeKey,'MINI'));
  const at=Number((await db.read(sql`SELECT occurred_ms FROM sales_order_event WHERE header_id=${created.id} AND header_version=1`))[0].occurred_ms);
  const back=new SalesOrders(AuthSessions.fixture(db,CONFIRM,rate),()=>at-1),a={channel:'MINI',token:tokens[ maker+':MINI'],csrfToken:undefined};
  await assert.rejects(back.mutate(a,'SUBMIT',p.project.p1,created.id,{expectedVersion:'1'},u(),u()),err=>err.statusCode===409);
  const replay=await back.mutate(a,'CREATE',p.project.p1,null,original,makeKey,u());assert.equal(replay.replayed,true);assert.equal(replay.id,created.id);assert.equal((await db.read(sql`SELECT * FROM sales_order_event WHERE header_id=${created.id}`)).length,1);
  const o=base+'/'+created.id;H.ok(await C.post(maker,o+'/submit',{expectedVersion:'1'}));
  await db.transaction(tx=>tx.execute(sql`DELETE FROM warehouse_member WHERE org_id=${p.org} AND user_id=${p.user.DUAL} AND role_code='SALESPERSON' AND warehouse_id=${p.warehouse.w1}`));
  await H.expect(C.post('OWNER',o+'/approve',{expectedVersion:'2'}),422);H.ok(await C.post('OWNER',o+'/reject',{expectedVersion:'2',reason:'OTHER_REVIEW'}));assert.deepEqual(await rows(db,tables),priorMoney);
 });
 await runS1GuardSuite(t,{db,p,C,c,base,original,ci,value,rows,tables,priorMoney});
}
