import {realReadBudgets,storageRejections,failClosedReads,measure,assertReplay} from './reservation-probes.mjs';
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {Buffer} from 'node:buffer';
import {randomUUID as u,randomBytes} from 'node:crypto';
import {AuthSessions,ACTION_CODES,definition,ROLE_CODES,sql,StockReservations,FefoCandidates,buildEvidenceManifest,restoreEvidenceFixture} from '../../packages/db/dist/index.js';
import {featureFixtureHelpers as H} from './purchase-order-suite.mjs';
import {goodsReceiptFixtureHelpers as D} from './receipt-disposition-suite.mjs';
import {holdAction,roles17} from './reservation-permissions.mjs';
const CONFIRM='ISOLATED_TEST_ONLY', TABLES=['doc_header','doc_line','sales_order','sales_order_revision','sales_order_revision_line','sales_order_event','sales_order_command','cost_layer','stock_move','goods_receipt','open_item','journal_event','journal_line','posting_event','outbox','production_lot','receipt_disposition','customer_grade_version','project_customer_grade_version'];
const stable=x=>JSON.stringify(x,(_k,v)=>typeof v==='bigint'?v.toString():v);
async function snapshot(db,ts=TABLES){return Object.fromEntries(await Promise.all(ts.map(async t=>[t,(await db.read({sqlite:'SELECT * FROM '+t,postgres:'SELECT * FROM '+t,values:[]})).map(stable).sort()])));}
async function tableRows(db,t){
 assert.match(t,/^[a-z_][a-z_0-9]*$/);return db.read({sqlite:'SELECT * FROM '+t,postgres:'SELECT * FROM '+t,values:[]});
}
async function oldTablesSnapshot(db,ts){
 const m=new Map();for(const t of ts){const rows=await tableRows(db,t);m.set(t,rows.map(stable).sort());}return m;
}
async function names16(db){
 const rows=await db.read({sqlite:"SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name",postgres:"SELECT table_name AS name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' ORDER BY table_name",values:[]});
 return rows.map(x=>x.name).filter(x=>!['app_user','permission','role_permission','_prisma_migrations'].includes(x));
}
export async function reservationStockFixture(C,ep,p,m,tag,qty,days,price,quarantine=false,{warehouseId=p.warehouse.w1,skuId=p.sku.k1,unitId=p.unit.kg1}={}){
 const pid=p.project.p1,w=warehouseId,root='/api/v1/core/projects/'+pid+'/warehouses/'+w;
 const path=H.base(pid),b=H.po(p,{warehouseId:w,lines:[{skuId,unitId,expectedUnitVersion:'1',qtyE3:String(qty),purchasePriceE4:price,taxRateBps:'0',expectedManufacturerId:p.manufacturer.m1}]});
 const po=H.receive(await C.post('PURCHASER',path,b),1,1,'CREATED','DRAFT');
 H.ok(await C.post('PURCHASER',path+'/'+po.id+'/submit',{expectedVersion:'1'}));H.ok(await C.post('OWNER',path+'/'+po.id+'/approve',{expectedVersion:'2'}));
 const v=H.ok(await C.get('WAREHOUSE',root+'/receipt-sources/'+po.id));
 const batchNo='[示例]预占-'+tag,arr=await D.arrival(C,p,{id:po.id,project:pid,warehouse:w,source:v.lines[0],supplierId:b.supplierId,cv:v.approvedContentVersion},String(qty),String(qty),'0',{batchNo,endDate:D.day(days)});
 const rpt=quarantine?null:await D.evidence(C,ep,p,'BATCH_INSPECTION_REPORT',{project:pid,extra:{batchNo,skuId}});
 const d=D.receive(await D.begin(C,arr,D.input(arr,BigInt(qty),quarantine?'READY_OWNED_QUARANTINE':'READY_OWNED_QUALIFIED',[...m.refs,...(rpt?[rpt.ref]:[])])),1,'SUBMITTED');
 D.receive(await D.decide(C,arr,d,'quality-review','ADMIN',D.qualityBody(1)),2,'QUALITY_REVIEWED');D.receive(await D.decide(C,arr,d,'finance-review','FINANCE',D.financeBody(2,m.title)),3,'FINANCE_REVIEWED');D.receive(await D.decide(C,arr,d,'approve','OWNER',{expectedVersion:'3'}),4,'APPROVED');
 return H.ok(await C.post('DUAL',root+'/goods-receipts',{dispositionId:d.id,expectedApprovalVersion:'4',qtyE3:String(qty),expectedPostedQtyE3:'0'},u(),'MINI'));
}
export async function runReservations(t,fixture,create){
 const {db,evidenceStore:store}=fixture,p=H.plan(),project=p.project.p1,w=p.warehouse.w1,c=u(),sku=p.sku.k1,rate=randomBytes(32),tokens={},roles=[...ROLE_CODES,'DUAL','MIXED','FOREIGN_OWNER'];
 let authOffset=0;const authClock=()=>Date.now()+authOffset;
 let ep,other,C,SO,line,SO2,line2,advance,source,pol,A,B,Q,books,ref16,oldTables,oldData,oldRolePairs,oldUsers,prevUsers,scopeState,locked,confirmKey,confirmedReceipt,baseReq,remain,clockDb,svc,second;
 const pf='/api/v1/core/projects/'+project,root=pf+'/warehouses/'+w,policy=pf+'/customers/'+c+'/skus/'+sku+'/reservation-policy',requests=policy+'/requests',res=root+'/reservations',src=root+'/reservation-sources',fefo=root+'/fefo-candidates/'+sku+'?qtyE3=20000',detail=l=>root+'/inventory-layers/'+l+'/eligibility';
 t.after(async()=>{if(ep)await ep.app.close();if(other)await other.app.close();await fixture.close();});
 await t.test('[示例] populated 016: actual 3 goods receipts, explicit sales source and tokens, no stock-hold endpoint',async()=>{
  await H.seed(db,p);await db.transaction(async tx=>{
   await tx.execute(sql`INSERT INTO customer(id,org_id,code,name,status,version) VALUES(${c},${p.org},'EX_RES','[示例] 客户','ACTIVE',1)`);await tx.execute(sql`INSERT INTO project_customer(org_id,project_id,customer_id,status,valid_from,valid_until_exclusive,version) VALUES(${p.org},${project},${c},'ACTIVE','2000-01-01',NULL,1)`);
   await tx.execute(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${p.org},${p.user.DUAL},'WAREHOUSE')`);await tx.execute(sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${p.org},${p.user.DUAL},'WAREHOUSE',${project})`);await tx.execute(sql`INSERT INTO warehouse_member(org_id,user_id,role_code,warehouse_id) VALUES(${p.org},${p.user.DUAL},'WAREHOUSE',${w})`);
  });await H.credentials(db,p,roles);await H.seedPosting(db,p);
  svc=AuthSessions.fixture(db,CONFIRM,rate,authClock);ep=await H.endpoint(svc,store);await D.login(ep,p,tokens,roles);C=D.clients(ep,tokens);await H.expect(C.get('OWNER',requests),404);
  await D.approvePolicy(C,p);const supplier=await D.evidence(C,ep,p,'SUPPLIER_BUSINESS_LICENSE'),factory=await D.evidence(C,ep,p,'MANUFACTURER_SC_LICENSE'),m={refs:[supplier.ref,factory.ref],title:await D.upload(C,ep,p)};
  A=await reservationStockFixture(C,ep,p,m,'早',10000,10,'20000');B=await reservationStockFixture(C,ep,p,m,'晚',10000,20,'30000');Q=await reservationStockFixture(C,ep,p,m,'隔离',5000,15,'10000',true);
  assert.equal(A.bucket,'QUALIFIED');assert.equal(Q.bucket,'QUARANTINE');
  const sales=pf+'/sales-orders';SO=H.ok(await C.post('SALESPERSON',sales,{customerId:c,basisReference:'SO-MAN-2026-000001',plannedWarehouseId:w,plannedDeliveryDate:D.day(5),lines:[{skuId:sku,unitId:p.unit.kg1,expectedUnitVersion:'1',qtyE3:'12000',salesPriceE4:'50000',taxRateBps:'0'}]}));
  H.ok(await C.post('SALESPERSON',sales+'/'+SO.id+'/submit',{expectedVersion:'1'}));H.ok(await C.post('OWNER',sales+'/'+SO.id+'/approve',{expectedVersion:'2'}));line=H.ok(await C.get('OWNER',sales+'/'+SO.id)).lines[0].lineId;
  SO2=H.ok(await C.post('SALESPERSON',sales,{customerId:c,basisReference:'SO-MAN-2026-000002',plannedWarehouseId:w,plannedDeliveryDate:D.day(5),lines:[{skuId:sku,unitId:p.unit.kg1,expectedUnitVersion:'1',qtyE3:'12000',salesPriceE4:'50000',taxRateBps:'0'}]}));
  H.ok(await C.post('SALESPERSON',sales+'/'+SO2.id+'/submit',{expectedVersion:'1'}));H.ok(await C.post('OWNER',sales+'/'+SO2.id+'/approve',{expectedVersion:'2'}));line2=H.ok(await C.get('OWNER',sales+'/'+SO2.id)).lines[0].lineId;
  const gr=H.ok(await C.post('OWNER','/api/v1/core/master/customer-grades/requests',{expectedVersion:'0',code:'EX_RS',label:'[示例] 预占客户',status:'ACTIVE'}));const gd=H.ok(await C.post('DUAL','/api/v1/core/master/customer-grades/requests/'+gr.id+'/approve',{expectedVersion:'0'}));
  const gp='/api/v1/core/master/projects/'+project+'/customers/'+c+'/grade-requests';
  const asg=H.ok(await C.post('OWNER',gp,{expectedVersion:'0',expectedProjectVersion:'1',expectedCustomerVersion:'1',expectedLinkVersion:'1',state:'ASSIGNED',gradeId:gd.gradeId,expectedGradeVersion:'1',validUntilExclusive:null}));H.ok(await C.post('DUAL',gp+'/'+asg.id+'/approve',{expectedVersion:'0'}));
  assert.equal(BigInt((await db.read(sql`SELECT SUM(original_gross_cents) AS ap FROM open_item`))[0].ap),5500n);
  assert.equal(BigInt((await db.read(sql`SELECT SUM(qty_e3) AS q FROM cost_layer`))[0].q),25000n);
  oldTables=await names16(db);assert(oldTables.length>90);oldData=await oldTablesSnapshot(db,oldTables);oldRolePairs=Object.fromEntries(await Promise.all(['permission','role_permission'].map(async t=>[t,(await tableRows(db,t)).map(stable).sort()])));oldUsers=(await tableRows(db,'app_user')).map(row=>stable(Object.fromEntries(Object.entries(row).filter(([k])=>k!=='auth_version')))).sort();
  books=await snapshot(db);ref16=await buildEvidenceManifest(db,store,CONFIRM);assert.equal(ref16.schema.length,16);assert.equal(ref16.format,'XPH_EVIDENCE_V3');prevUsers=await db.read(sql`SELECT id,auth_version FROM app_user ORDER BY id`);scopeState=new Set((await db.read(sql`SELECT DISTINCT user_id FROM user_role WHERE role_code IN ('OWNER','FINANCE','WAREHOUSE','SALESPERSON')`)).map(r=>r.user_id));
 });
 await t.test('[示例] real 16→17: old original bytes, posted financial rows, old SQL and exactly affected sessions preserved or revoked',async()=>{
  await fixture.migrate();assert.deepEqual(await oldTablesSnapshot(db,oldTables),oldData);assert.deepEqual((await tableRows(db,'app_user')).map(row=>stable(Object.fromEntries(Object.entries(row).filter(([k])=>k!=='auth_version')))).sort(),oldUsers);for(const name of ['permission','role_permission'])assert.deepEqual((await tableRows(db,name)).filter(r=>!holdAction(r.code??r.permission_code)).map(stable).sort(),oldRolePairs[name]);assert.deepEqual(await snapshot(db),books);const cur=await buildEvidenceManifest(db,store,CONFIRM);assert.equal(cur.schema.length,17);assert.equal(cur.schema[16].name,'20261230001700_core_stock_reservation');assert.deepEqual(cur.schema.slice(0,16),ref16.schema);for(const k of ['objects','bindings','titleProofBindings'])assert.deepEqual(cur[k],ref16[k]);
  const users=await db.read(sql`SELECT id,auth_version FROM app_user ORDER BY id`);assert.deepEqual(users.map(r=>[r.id,BigInt(r.auth_version)]),prevUsers.map(r=>[r.id,BigInt(r.auth_version)+(scopeState.has(r.id)?1n:0n)]));
  assert.deepEqual(ACTION_CODES.filter(holdAction).sort(),Object.keys(roles17).sort());const pairs=await db.read(sql`SELECT role_code,permission_code FROM role_permission ORDER BY role_code,permission_code`);for(const [code,roles] of Object.entries(roles17)){const d=definition(code);assert.deepEqual([...d.roles].sort(),[...roles].sort());assert.deepEqual(pairs.filter(r=>r.permission_code===code).map(r=>r.role_code).sort(),[...roles].sort());assert.equal(d.scope,code.includes('.policy.')?'PROJECT':'PROJECT_WAREHOUSE');assert.equal(d.separation,['stock.reservation.policy.review','stock.reservation.confirm'].includes(code)?'REVIEW':'NONE');assert.equal(d.own,code==='stock.reservation.cancel');}
  for(const role of ROLE_CODES)for(const ch of ['WEB','MINI'])await H.expect(C.get(role,'/api/v1/auth/'+ch.toLowerCase()+'/me',ch),scopeState.has(p.user[role])?401:200);
  const old=await create({throughManualSalesOrder:true});try{await assert.rejects(restoreEvidenceFixture(db,store,old.db,old.evidenceStore,cur,CONFIRM));}finally{await old.close();}
  authOffset=6*60000;await D.login(ep,p,tokens,roles);second=AuthSessions.fixture(fixture.fork(),CONFIRM,rate,authClock);other=await H.endpoint(second,store);await fixture.migrate();assert.deepEqual((await db.read(sql`SELECT id,auth_version FROM app_user ORDER BY id`)),users);
 });
 await t.test('[示例] six real roles, explicit two-Owner terms, both clients and independent scope',async()=>{
  const terms={expectedVersion:'0',state:'ACTIVE',minimumRemainingDays:0,maxHoldMinutes:1,validUntilExclusive:D.day(30),basisReference:'RSV-POL-2026-000001'};
  for(const role of ['FINANCE','ADMIN','PURCHASER','WAREHOUSE','SALESPERSON','FOREIGN_OWNER'])await H.expect(C.post(role,requests,terms),404);
  assert.equal(H.ok(await C.get('OWNER',policy)).policy.state,'UNCONFIGURED');await H.expect(C.post('OWNER',requests,{...terms,maxHoldMinutes:null}),422);
  pol=H.ok(await C.post('OWNER',requests,terms));await H.expect(C.post('OWNER',requests+'/'+pol.id+'/approve',{expectedVersion:'0'}),404);H.ok(await C.post('DUAL',requests+'/'+pol.id+'/approve',{expectedVersion:'0'},u(),'MINI'));
  assert.equal(H.ok(await C.get('OWNER',policy)).policy.current,true);assert.equal(H.ok(await C.get('OWNER',policy+'/versions/1','MINI')).policy.minimumRemainingDays,0);
  assert.equal(H.ok(await C.get('WAREHOUSE',src+'?limit=1')).total,'2');assert.deepEqual(H.ok(await C.get('WAREHOUSE',src+'?limit=1&after='+[line,line2].sort().at(-1))).items,[]);source=H.ok(await C.get('WAREHOUSE',src+'/'+line)).item;assert.equal(source.remainingBaseQtyE3,'12000');for(const name of ['cost','customerName','grossCents','price','makerId','basisReference'])assert(!Object.hasOwn(source,name));
  baseReq={saleId:SO.id,saleLineId:line,saleApprovalVersion:'3',saleContentVersion:'1',requestedBaseQtyE3:'12000',expectedPolicyVersion:'1'};
  for(const role of ['OWNER','WAREHOUSE','FINANCE','ADMIN','PURCHASER','FOREIGN_OWNER'])await H.expect(C.post(role,res,baseReq),404);
  await H.expect(C.post('SALESPERSON',res,{...baseReq,saleApprovalVersion:'2'}),409);await H.expect(C.post('SALESPERSON',res,{...baseReq,layerId:A.layerId,lotId:u()}),400);
 });
 await t.test('[示例] actual FEFO A10+B2; prior-book and AP unaffected, B8 left eligible and isolated 5 never counted as saleable',async()=>{
  const key=u(),cmd=u();confirmKey=cmd;locked=H.ok(await C.post('SALESPERSON',res,baseReq,key));assert.equal(locked.status,'PENDING');assert.equal(H.ok(await C.post('SALESPERSON',res,baseReq,key,'MINI')).id,locked.id);assert.equal(H.ok(await C.get('WAREHOUSE',src+'/'+line)).item.heldBaseQtyE3,'0');
  await H.expect(C.post('SALESPERSON',res+'/'+locked.id+'/confirm',{expectedVersion:'1'}),404);const path=res+'/'+locked.id+'/confirm',v1={expectedVersion:'1'},first=await measure(db,()=>C.post('WAREHOUSE',path,v1,cmd,'MINI'),{store,mayWrite:true});confirmedReceipt=H.ok(first.response);assert.equal(confirmedReceipt.status,'HELD');assert.equal(first.metrics.transactions,2);assert(first.metrics.writes>0&&first.metrics.originals>0);assert.equal(first.metrics.originalsInTx,0);
  const tables=['stock_reservation_guard','stock_reservation_allocation','stock_reservation_command','stock_reservation_event',...TABLES],keep=await snapshot(db,tables),probe=await measure(db,()=>C.post('WAREHOUSE',path,v1,cmd),{store});assertReplay(probe,confirmedReceipt);
  await H.expect(C.post('WAREHOUSE',path,{expectedVersion:'2'},cmd),409);await H.expect(C.post('WAREHOUSE',path,v1,cmd,'WEB',ep,{'x-csrf-token':'invalid'}),403);
  await H.expect(C.post('WAREHOUSE',pf+'/warehouses/'+p.warehouse.w2+'/reservations/'+locked.id+'/confirm',v1,cmd),404);assert.deepEqual(await snapshot(db,tables),keep);
  t.diagnostic('[示例] '+db.dialect+' actual authenticated first confirm / replay '+stable([first.metrics,probe.metrics]));
  await H.expect(C.post('SALESPERSON',res,{...baseReq,requestedBaseQtyE3:'1000'},key),409);const item=H.ok(await C.get('FINANCE',res+'/'+locked.id)).item;assert.equal(item.approvedBaseQtyE3,'12000');assert.equal(H.ok(await C.get('SALESPERSON',res)).total,'1');assert.deepEqual(item.allocations.map(x=>[x.layerId,x.baseQtyE3]),[[A.layerId,'10000'],[B.layerId,'2000']]);assert.equal(H.ok(await C.get('WAREHOUSE',src+'/'+line)).item.remainingBaseQtyE3,'0');assert.equal(H.ok(await C.get('SALESPERSON',pf+'/sales-orders/'+SO.id)).notReserved,true);
  const layer=H.ok(await C.get('WAREHOUSE',detail(A.layerId)));assert.equal(layer.quantityE3,'10000');assert.equal(layer.reservedBaseQtyE3,'10000');assert.equal(layer.availableBaseQtyE3,'0');const cand=H.ok(await C.get('WAREHOUSE',fefo));assert.equal(cand.allocatedBaseQtyE3,'8000');assert.equal(cand.allocations[0].layerId,B.layerId);assert.deepEqual(await snapshot(db),books);
  remain=H.ok(await C.post('SALESPERSON',res,{...baseReq,requestedBaseQtyE3:'1000'}));await H.expect(C.post('WAREHOUSE',res+'/'+remain.id+'/confirm',{expectedVersion:'1'}),422);
  await H.expect(C.post('WAREHOUSE',res+'/'+locked.id+'/expire',{expectedVersion:'2'}),409);
 });
 await t.test('[示例] same-key confirmation committed by second endpoint during real evidence read has exactly one event and guard increment',async()=>{
  const r=H.ok(await C.post('SALESPERSON',res,{...baseReq,saleId:SO2.id,saleLineId:line2,requestedBaseQtyE3:'1000'})),key=u(),v={expectedVersion:'1'},path=res+'/'+r.id+'/confirm';
  const generation=async()=>BigInt((await db.read(sql`SELECT generation FROM stock_reservation_guard WHERE org_id=${p.org} AND project_id=${project} AND warehouse_id=${w} AND sku_id=${sku}`))[0].generation);
  const before=await generation(),proto=Object.getPrototypeOf(store),original=proto.readVerified;let fired=false,peerReceipt;
  try{proto.readVerified=async function(...args){const bytes=await original.apply(this,args);if(this===store&&!fired){fired=true;peerReceipt=H.ok(await C.post('WAREHOUSE',path,v,key,'MINI',other));}return bytes;};
   const outer=H.ok(await C.post('WAREHOUSE',path,v,key));assert(fired);assert.equal(peerReceipt.replayed,false);assert.equal(outer.replayed,true);for(const k of ['id','operation','version','expiresAt','status'])assert.equal(outer[k],peerReceipt[k]);
  }finally{proto.readVerified=original;}
  for(const table of ['stock_reservation_command','stock_reservation_event']){const q="SELECT version FROM "+table+" WHERE reservation_id=";assert.equal((await db.read({sqlite:q+"? AND operation='CONFIRMED'",postgres:q+"$1 AND operation='CONFIRMED'",values:[r.id]})).length,1);}
  assert.equal(await generation(),before+1n);assert.equal((await db.read(sql`SELECT SUM(qty_e3) AS total FROM stock_reservation_allocation WHERE reservation_id=${r.id}`))[0].total.toString(),'1000');
  assert.equal(H.ok(await C.post('WAREHOUSE',res+'/'+r.id+'/release',{expectedVersion:'2',reason:'REPLAN'})).status,'RELEASED');assert.deepEqual(await snapshot(db),books);
 });
 await t.test('[示例] actual SQL transaction and commit constraints prevent malformed holds without accounting changes',async()=>storageRejections(t,db,C,p,{req:baseReq,otherSale:SO2.id,otherLine:line2,id:locked.id,A}));
 await t.test('[示例] actual deadline and explicit terminal, no implicit recycle on reads, no rollback resurrection',async()=>{
  const old=H.ok(await C.get('WAREHOUSE',res+'/'+locked.id)).item;const due=Date.parse(old.expiresAt);let clock=due;clockDb=new StockReservations(svc,store,()=>clock);const login={channel:'MINI',token:tokens['WAREHOUSE:MINI'],csrfToken:undefined};
  assert.equal((await clockDb.read(login,project,w,'RESERVATION',locked.id)).item.expiredPendingRelease,true);assert.equal(H.ok(await C.get('OWNER',detail(A.layerId))).reservedBaseQtyE3,'10000');
  const key=u();assert.equal((await clockDb.mutate(login,project,w,'EXPIRED',locked.id,{expectedVersion:'2'},key,u())).status,'EXPIRED');clock=due-1;
  assert.equal((await clockDb.mutate(login,project,w,'EXPIRED',locked.id,{expectedVersion:'2'},key,u())).replayed,true);assert.equal((await clockDb.read(login,project,w,'RESERVATION',locked.id)).item.status,'EXPIRED');
  const oldClockFefo=new FefoCandidates(svc,store,()=>clock);
  await assert.rejects(oldClockFefo.eligibility(login,project,w,A.layerId),e=>e.statusCode===409);
  await assert.rejects(clockDb.read(login,project,w,'SOURCE',line),e=>e.statusCode===409);
  await assert.rejects(clockDb.read(login,project,w,'SOURCES'),e=>e.statusCode===409);
  const incomplete=await oldClockFefo.candidates(login,project,w,sku,'12000');assert.equal(incomplete.status,'INCOMPLETE');assert.deepEqual(incomplete.allocations,[]);assert.equal(incomplete.allocatedBaseQtyE3,null);
  clock=due;assert.equal((await oldClockFefo.eligibility(login,project,w,A.layerId)).availableBaseQtyE3,'10000');
  const svc2=new StockReservations(second,store,()=>due+1);clock=due+1;advance=due+1000;
  const b=H.ok(await C.post('SALESPERSON',res,baseReq)),d=H.ok(await C.post('SALESPERSON',res,baseReq));
  const attempts=await Promise.allSettled([clockDb.mutate(login,project,w,'CONFIRMED',b.id,{expectedVersion:'1'},u(),u()),svc2.mutate(login,project,w,'CONFIRMED',d.id,{expectedVersion:'1'},u(),u())]);assert.equal(attempts.filter(x=>x.status==='fulfilled').length,1,stable(attempts));assert.equal(attempts.filter(x=>x.status==='rejected').length,1);const winner=attempts.find(x=>x.status==='fulfilled').value.id;
  assert.equal((await clockDb.mutate(login,project,w,'RELEASED',winner,{expectedVersion:'2',reason:'REPLAN'},u(),u())).status,'RELEASED');assert.equal((await clockDb.read(login,project,w,'SOURCE',line)).item.remainingBaseQtyE3,'12000');assert.deepEqual(await snapshot(db),books);
 });
 await t.test('[示例] independent orders share actual stock, partial reservations preserve each sale ceiling; cancel/reject do not move stock',async()=>{
  const login={channel:'MINI',token:tokens['WAREHOUSE:MINI']},left=new StockReservations(svc,store,()=>advance),right=new StockReservations(second,store,()=>advance);
  const make=async(body)=>H.ok(await C.post('SALESPERSON',res,{...baseReq,...body})),confirm=(svc,r)=>svc.mutate(login,project,w,'CONFIRMED',r.id,{expectedVersion:'1'},u(),u()),release=(svc,r)=>svc.mutate(login,project,w,'RELEASED',r.id,{expectedVersion:'2',reason:'REPLAN'},u(),u());
  const a=await make({}),b=await make({saleId:SO2.id,saleLineId:line2});
  const both=await Promise.allSettled([confirm(left,a),confirm(right,b)]);assert.equal(both.filter(z=>z.status==='fulfilled').length,1,stable(both));const won=both.find(z=>z.status==='fulfilled').value;await release(left,won);
  const small=await make({requestedBaseQtyE3:'7000'}),rest=await make({requestedBaseQtyE3:'5000'});await confirm(left,small);await confirm(right,rest);assert.equal((await left.read(login,project,w,'SOURCE',line)).item.remainingBaseQtyE3,'0');await release(left,small);await release(right,rest);
  const pending=await make({requestedBaseQtyE3:'1000'}),otherPending=await make({requestedBaseQtyE3:'1000'});
  assert.equal(H.ok(await C.post('SALESPERSON',res+'/'+pending.id+'/cancel',{expectedVersion:'1',reason:'CUSTOMER_CANCELLED'})).status,'CANCELLED');
  await H.expect(C.post('SALESPERSON',res+'/'+otherPending.id+'/reject',{expectedVersion:'1',reason:'REPLAN'}),404);assert.equal(H.ok(await C.post('WAREHOUSE',res+'/'+otherPending.id+'/reject',{expectedVersion:'1',reason:'REPLAN'})).status,'REJECTED');
  await H.expect(C.get('WAREHOUSE',pf+'/warehouses/'+p.warehouse.w2+'/reservations/'+pending.id),404);await H.expect(C.get('FOREIGN_OWNER',res+'/'+pending.id),404);
  assert.deepEqual(await snapshot(db),books);
 });
 await t.test('[示例] original verification, identical-quantity generation change, and command failure all preserve pending and original books',async()=>{
  const login={channel:'MINI',token:tokens['WAREHOUSE:MINI']},ss=new StockReservations(svc,store,()=>advance),rr=new StockReservations(second,store,()=>advance);
  const held=H.ok(await C.post('SALESPERSON',res,{...baseReq,requestedBaseQtyE3:'2000'})),side=H.ok(await C.post('SALESPERSON',res,{...baseReq,requestedBaseQtyE3:'1000'}));
  const confirm=(sv,r,key=u())=>sv.mutate(login,project,w,'CONFIRMED',r.id,{expectedVersion:'1'},key,u()),release=(sv,r)=>sv.mutate(login,project,w,'RELEASED',r.id,{expectedVersion:'2',reason:'REPLAN'},u(),u()),proto=Object.getPrototypeOf(store),real=proto.readVerified;let hit=false;
  try{proto.readVerified=async function(...args){const result=await real.apply(this,args);if(this===store&&!hit){hit=true;await confirm(rr,side);await release(rr,side);}return result;};await assert.rejects(confirm(ss,held),e=>e.statusCode===409);assert(hit);}finally{proto.readVerified=real;}
  assert.equal((await ss.read(login,project,w,'RESERVATION',held.id)).item.status,'PENDING');
  const att=ref16.objects.find(x=>ref16.titleProofBindings.some(t=>t.attachmentId===x.id)),f=join(store.fixtureRootForTests(),att.objectKey),bytes=await readFile(f);
  try{await writeFile(f,Buffer.from('not the verified original'));await assert.rejects(confirm(ss,held),e=>e.statusCode===503);}finally{await writeFile(f,bytes);}
  assert.equal((await ss.read(login,project,w,'RESERVATION',held.id)).item.status,'PENDING');
  const pre=await snapshot(db,['stock_reservation_event','stock_reservation_allocation','stock_reservation_guard','stock_reservation_command']),orig=db.transaction;let fired=false;const key=u();
  try{db.transaction=function(fn){return orig.call(this,tx=>{const exec=tx.execute;tx.execute=async function(q){if(q.sqlite.startsWith('INSERT INTO stock_reservation_command')&&!fired){fired=true;throw Error('fixture command write interrupted');}return exec.call(this,q);};return fn(tx);});};await assert.rejects(confirm(ss,held,key),/fixture command write interrupted/);assert(fired);}finally{db.transaction=orig;}
  assert.deepEqual(await snapshot(db,['stock_reservation_event','stock_reservation_allocation','stock_reservation_guard','stock_reservation_command']),pre);
  await confirm(ss,held,key);assert.equal((await confirm(ss,held,key)).replayed,true);await release(ss,held);assert.deepEqual(await snapshot(db),books);
 });
 await t.test('[示例] customer-specific remaining shelf life and policy revocation do not silently free physical holds',async()=>{
  const set=async(version,state,min)=>{const x=H.ok(await C.post('OWNER',requests,{expectedVersion:version,state,minimumRemainingDays:min,maxHoldMinutes:state==='ACTIVE'?1:null,validUntilExclusive:state==='ACTIVE'?D.day(30):null,basisReference:state==='ACTIVE'?'RSV-POL-2026-000002':null}));return H.ok(await C.post('DUAL',requests+'/'+x.id+'/approve',{expectedVersion:version}));};
  assert.equal((await set('1','ACTIVE',12)).resultVersion,'2');await H.expect(C.post('SALESPERSON',res,baseReq),422);
  const b=H.ok(await C.post('SALESPERSON',res,{...baseReq,requestedBaseQtyE3:'4000',expectedPolicyVersion:'2'})),p2=H.ok(await C.post('SALESPERSON',res,{...baseReq,requestedBaseQtyE3:'2000',expectedPolicyVersion:'2'})),login={channel:'MINI',token:tokens['WAREHOUSE:MINI']},rs=new StockReservations(svc,store,()=>Math.max(advance,Date.now()));
  await rs.mutate(login,project,w,'CONFIRMED',b.id,{expectedVersion:'1'},u(),u());let actual=(await rs.read(login,project,w,'RESERVATION',b.id)).item;assert.deepEqual(actual.allocations.map(x=>[x.layerId,x.baseQtyE3]),[[B.layerId,'4000']]);
  assert.equal((await set('2','DISABLED',null)).resultVersion,'3');await assert.rejects(rs.mutate(login,project,w,'CONFIRMED',p2.id,{expectedVersion:'1'},u(),u()),e=>e.statusCode===422);
  actual=(await rs.read(login,project,w,'SOURCE',line)).item;assert.equal(actual.heldBaseQtyE3,'4000');assert.equal(actual.policyState,'REVIEW_REQUIRED');assert.equal(actual.minimumRemainingDays,null);
  await rs.mutate(login,project,w,'RELEASED',b.id,{expectedVersion:'2',reason:'POLICY_REVIEW_REQUIRED'},u(),u());assert.equal((await rs.read(login,project,w,'SOURCE',line)).item.heldBaseQtyE3,'0');assert.deepEqual(await snapshot(db),books);
 });
 await t.test('[示例] historical/current source and reservation pages never substitute stale decisions or partially sealed receipts',async()=>failClosedReads(t,db,C,p,{policyPath:policy,url:res,record:locked.id,line,confirmKey}));
 await t.test('[示例] immutable reservation, policy, allocation and transaction journal; a missing matching event cannot advance the guard',async()=>{
  const frozen=await snapshot(db,['stock_reservation_request','stock_reservation_event','stock_reservation_command','stock_reservation_allocation','stock_reservation_guard','stock_reservation_policy_request','stock_reservation_policy_decision','stock_reservation_policy_command']);
  for(const table of Object.keys(frozen)){const col=table==='stock_reservation_guard'?'last_trace':table.includes('allocation')?'layer_id':table.includes('event')||table.includes('command')?'actor_id':'id';const q='UPDATE '+table+' SET '+col+'='+col;await assert.rejects(db.transaction(tx=>tx.execute({sqlite:q,postgres:q,values:[]})));const del='DELETE FROM '+table;await assert.rejects(db.transaction(tx=>tx.execute({sqlite:del,postgres:del,values:[]})));}
  await assert.rejects(db.transaction(tx=>tx.execute(sql`UPDATE stock_reservation_guard SET generation=generation+1,last_trace=${u()}`)));
  assert.deepEqual(await snapshot(db,Object.keys(frozen)),frozen);assert.deepEqual(await snapshot(db),books);
 });
 await t.test('[示例] populated 17↔17 real original evidence restore, both wrong schema directions rejected',async()=>{
  const references=await buildEvidenceManifest(db,store,CONFIRM);assert.equal(references.titleProofBindings.length,3);const target=await create({throughStockReservation:true});let e;
  try{
   await H.seed(target.db,p);await H.credentials(target.db,p,['OWNER','DUAL','WAREHOUSE','PURCHASER']);await D.cloneEvidenceReferences(db,target.db);
   e=await H.endpoint(AuthSessions.fixture(target.db,CONFIRM,randomBytes(32)),target.evidenceStore);const tks={};await D.login(e,p,tks,['OWNER','DUAL','WAREHOUSE','PURCHASER']);const T=D.clients(e,tks);await D.approvePolicy(T,p);
   for(const proof of references.titleProofBindings){
    const rows=await db.read(sql`SELECT d.qty_e3,l.batch_no,l.production_date,l.expiry_exclusive FROM receipt_disposition d JOIN cost_layer cl ON cl.disposition_id=d.id JOIN production_lot l ON l.id=cl.lot_id WHERE d.id=${proof.dispositionId}`);assert.equal(rows.length,1);
    const qty=String(rows[0].qty_e3),po=await D.approvedPo(T,p,project,w,qty),arr=await D.arrival(T,p,po,qty,qty,'0',{batchNo:rows[0].batch_no,productionDate:rows[0].production_date,endDate:rows[0].expiry_exclusive});await D.cloneTitleReference(db,target.db,proof,arr);
   }
   assert.deepEqual(await restoreEvidenceFixture(db,store,target.db,target.evidenceStore,references,CONFIRM),{missingIds:[],corruptIds:[],orphanKeys:[]});assert.deepEqual(await buildEvidenceManifest(target.db,target.evidenceStore,CONFIRM),references);
   for(const f of references.objects)assert.deepEqual(await readFile(join(target.evidenceStore.fixtureRootForTests(),f.objectKey)),await readFile(join(store.fixtureRootForTests(),f.objectKey)));
   const old=await create({throughManualSalesOrder:true});try{
    const fifteenPlusOne=await buildEvidenceManifest(old.db,old.evidenceStore,CONFIRM);
    await assert.rejects(restoreEvidenceFixture(db,store,old.db,old.evidenceStore,references,CONFIRM));
    await assert.rejects(restoreEvidenceFixture(old.db,old.evidenceStore,target.db,target.evidenceStore,fifteenPlusOne,CONFIRM));
   }finally{await old.close();}
  }finally{if(e)await e.app.close();await target.close();}
 });

 await t.test('[示例] real 200-row authorized reads, bounded actual query counts and no business mutations',async()=>realReadBudgets(t,db,C,p,c));
 await t.test('[示例] historical confirm after expiry/policy disable: one real authorized transaction; revocation cannot replay',async()=>{
  const path=res+'/'+locked.id+'/confirm',v={expectedVersion:'1'},tab=['stock_reservation_event','stock_reservation_allocation','stock_reservation_guard','stock_reservation_command',...TABLES],keep=await snapshot(db,tab);
  assert.equal(H.ok(await C.get('WAREHOUSE',res+'/'+locked.id)).item.status,'EXPIRED');for(const ch of ['MINI','WEB']){const m=await measure(db,()=>C.post('WAREHOUSE',path,v,confirmKey,ch),{store});assertReplay(m,confirmedReceipt);}
  await db.transaction(tx=>tx.execute(sql`DELETE FROM warehouse_member WHERE org_id=${p.org} AND user_id=${p.user.WAREHOUSE} AND role_code='WAREHOUSE' AND warehouse_id=${w}`));
  await H.expect(C.post('WAREHOUSE',path,v,confirmKey),401);authOffset+=6*60000;await D.login(ep,p,tokens,['WAREHOUSE']);await H.expect(C.post('WAREHOUSE',path,v,confirmKey,'MINI'),404);assert.deepEqual(await snapshot(db,tab),keep);
 });
 await t.test('[示例] upgraded 018 keeps original multi-customer/two-SKU bounded read budget for all 203 genuine reservation records',async()=>{
  await fixture.migrate({});authOffset+=6*60000;await D.login(ep,p,tokens,['WAREHOUSE']);
  const prefix=pf+'/warehouses/'+p.warehouse.w2;
  for(const [path,key] of [['/reservations','id'],['/reservation-sources','saleLineId']]){
   const metrics={};for(const limit of [1,50,200]){const result=await measure(db,()=>C.get('WAREHOUSE',prefix+path+'?limit='+limit,'MINI'));const v=H.ok(result.response);assert.equal(v.total,'203');assert.equal(v.items.length,limit);assert.equal(result.metrics.writes,0);assert(result.metrics.queries<=40);metrics[limit]=result.metrics;
    if(limit===200){const rest=H.ok(await C.get('WAREHOUSE',prefix+path+'?limit=200&after='+v.items.at(-1)[key]));const all=[...v.items,...rest.items];assert.equal(new Set(all.map(x=>x[key])).size,203);assert.equal(new Set(all.map(x=>x.skuId)).size,2);}}
   assert(metrics[200].queries<=metrics[1].queries+8);t.diagnostic('[示例] '+db.dialect+' upgraded-018 '+path+' '+stable(metrics));
  }
 });
}
