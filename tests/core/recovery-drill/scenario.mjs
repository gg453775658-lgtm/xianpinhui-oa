// Only synthetic new fixtures, never existing data, an external report or a supplied database.
import assert from 'node:assert/strict';
import {Buffer} from 'node:buffer';
import {randomBytes,randomUUID as u} from 'node:crypto';
import {AuthSessions,sql} from '../../../packages/db/dist/index.js';
import {createSQLiteFixture,createPostgresFixture} from '../../../packages/db/dist/fixture.js';
import {assertNotProduction,TEST_CONFIRM} from '../../../packages/db/dist/fixture-guard.js';
import {outcomeFixture} from '../rejected-return-suite.mjs';
import {reservationStockFixture as stock} from '../reservation-suite.mjs';
import {featureFixtureHelpers as H} from '../purchase-order-suite.mjs';
import {goodsReceiptFixtureHelpers as D} from '../receipt-disposition-suite.mjs';
import {recoverFromIndependentFixtureSnapshot} from './runner.mjs';

const vals=n=>({grossCents:String(n),netCents:String(n),taxCents:'0'});
const ledgerPath=base=>base+'/ledger-summary?from=2000-01-01&toExclusive=2099-01-01';
const roles=['OWNER','FINANCE','ADMIN','WAREHOUSE','PURCHASER','SALESPERSON','FOREIGN_OWNER'];
const shown=(a)=>({receivable:a.recognized.grossCents,matched:a.matched.grossCents,unmatched:a.available.grossCents,outstanding:a.outstandingCents});
async function establishFinance(x,ar,ap,date){
 const {db,p,pid,w,C,customer,base}=x;
 // An ordinary additional fixture finance employee; no change to the application role mechanism.
 await db.transaction(async tx=>{
  await tx.execute(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${p.org},${p.user.BUYER2},'FINANCE')`);
  await tx.execute(sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${p.org},${p.user.BUYER2},'FINANCE',${pid})`);
  await tx.execute(sql`INSERT INTO warehouse_member(org_id,user_id,role_code,warehouse_id) VALUES(${p.org},${p.user.BUYER2},'FINANCE',${w})`);
 });await x.relogin();
 const cash='/api/v1/core/cash-records',alloc=base+'/cash-allocations',paper='/api/v1/core/invoice-records',match=base+'/invoice-matches';
 let seq=100;const reference=()=> 'CASH-MAN-2027-'+String(++seq).padStart(6,'0');
 const post=async(path,body)=>{
  const r=H.ok(await C.post('BUYER2',path,body,u()));
  H.ok(await C.post('OWNER',path+'/'+r.id+'/approve',{expectedVersion:'1',manualReviewed:true},u()));
  H.ok(await C.post('FINANCE',path+'/'+r.id+'/post',{expectedVersion:'2',manualReviewed:true},u()));
  return r.id;
 };
 const settled=async(kind,id,party,direction,amt,number)=>{
  const cc=await post(cash,{direction,partyId:party,proofReference:reference(),actualDate:date,totalCents:String(amt),parts:[{projectId:pid,amountCents:String(amt)}]});
  const detail=H.ok(await C.get('FINANCE',cash+'/'+cc)),part=(detail.item??detail).parts[0].id;
  await post(alloc,{direction,partyId:party,proofReference:reference(),actualDate:date,lines:[{cashPartId:part,itemKind:kind,itemId:id,amountCents:String(amt)}]});
  const invpath=base+'/invoice-sources/'+kind+'/'+id;
  const source=H.ok(await C.get('FINANCE',invpath));
  const paperId=await post(paper,{direction:kind==='AR'?'SALES':'PURCHASE',paperKind:'BLUE',invoiceType:'PAPER_ORDINARY',invoiceNumber:number,invoiceCode:null,issueDate:date,partyId:party,...vals(amt),lines:[{projectId:pid,taxRateBps:'0',...vals(amt)}]});
  const inv=H.ok(await C.get('FINANCE',paper+'/'+paperId)).lines[0].id;
  await post(match,{kind:'MATCH',lines:[{invoiceLineId:inv,itemKind:kind,itemId:id,expectedSourceVersion:source.sourceVersion,...vals(amt)}]});
  const actual=H.ok(await C.get('FINANCE',invpath));assert.equal(actual.matched.grossCents,String(amt));
  return shown(actual);
 };
 const before=H.ok(await C.get('FINANCE',base+'/invoice-sources/AR/'+ar));assert.equal(before.recognized.grossCents,'2500');
 const arExpected=await settled('AR',ar,customer,'RECEIPT',2500,'230001011');assert.deepEqual(arExpected,{receivable:'2500',matched:'2500',unmatched:'0',outstanding:'0'});
 const apExpected=await settled('AP',ap,p.supplier.s1,'PAYMENT',1200,'230001012');assert.deepEqual(apExpected,{receivable:'2400',matched:'1200',unmatched:'1200',outstanding:'1200'});
 return {arExpected,apExpected};
}
async function prepareScenario(f){
 const x=await outcomeFixture(f);let stopped=false;
 try{
  const {db,p,pid,ep,C,m,wh,base}=x;
  // Populate real, nonempty v26 history before migration to the actual latest.
  const normal=await stock(C,ep,p,m,'恢复-正常',12000,25,'20000');
  const isolated=await stock(C,ep,p,m,'恢复-隔离',5000,25,'20000',true);
  const history=await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`);
  assert.equal(history.length,26);
  const before=await db.read(sql`SELECT id,qty_e3,cost_cents,bucket FROM cost_layer ORDER BY id`);
  await f.migrate({});const current=await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`);
  assert.deepEqual(current.slice(0,26),history);assert.equal(current[26].migration_name,'20261230002700_core_inventory_count');
  assert.deepEqual(await db.read(sql`SELECT id,qty_e3,cost_cents,bucket FROM cost_layer ORDER BY id`),before);await x.relogin();
  const sale=await x.sale(12000),d=await x.send(await x.hold(sale,12000),12000);
  let src=await x.src(d);const sig=await x.sign(d,x.signBody(src,[[src.allocations[0],6000]]));await x.approveSign(sig);
  const posted=await x.signPost(sig,src),ar=posted.receivableId;assert(ar);const date=src.dispatchBusinessDay;
  src=await x.src(d);const refusal=await x.refuse(d,x.refuseBody(src,[[src.allocations[0],2000]]));await x.confirm(refusal);
  src=await x.src(d);const rs=await x.rsource(refusal),ret=await x.recordReturn(refusal,x.returnBody(src,rs,[[rs.allocations[0],2000]]));await x.approveReturn(ret);await x.returnPost(ret,src);
  const ss=H.ok(await C.get('WAREHOUSE',wh+'/signed-return-sources/'+sig.id)).item,one=ss.allocations[0];
  const sr=H.ok(await C.post('WAREHOUSE',wh+'/signatures/'+sig.id+'/signed-returns',{kind:'PHYSICAL_RETURN',expectedCorrectionVersion:'0',actualDate:ss.actualReceiptDate,proofReference:'SRET-MAN-2027-000801',receivedAllocations:[{transitLineId:one.transitLineId,lotId:one.lotId,returnedBaseQtyE3:'1000'}]}));
  H.ok(await C.post('OWNER',wh+'/signed-returns/'+sr.id+'/approve',{expectedVersion:'1',manualProofReviewed:true}));H.ok(await C.post('FINANCE',wh+'/signed-returns/'+sr.id+'/post',{expectedVersion:'2',expectedCorrectionVersion:'0',manualProofReviewed:true}));
  const [payable]=await db.read(sql`SELECT a.id FROM open_item a JOIN cost_layer c ON c.receipt_id=a.receipt_id AND c.org_id=a.org_id AND c.project_id=a.project_id WHERE c.id=${normal.layerId} AND a.org_id=${p.org} AND a.project_id=${pid}`);
  assert(payable);
  const finance=await establishFinance(x,ar,payable.id,date);
  const recheckBase=wh+'/quarantine-rechecks',r=H.ok(await C.post('WAREHOUSE',recheckBase,{sourceKind:'PROCUREMENT',sourceLayerId:isolated.layerId,actualInspectionDate:D.day(0),observedQtyE3:'5000',physicalResult:'CHECKED_NO_VISIBLE_ABNORMALITY',reasonCode:'ROUTINE_RECHECK'}));
  const recheck=H.ok(await C.post('ADMIN',recheckBase+'/'+r.id+'/review',{expectedVersion:'1',decision:'CONTINUE_QUARANTINE',reasonCode:'OTHER_HOLD',evidenceRefs:[]}));
  assert.equal(recheck.isSellable,false);
  const cb=wh+'/inventory-count-tasks',task=H.ok(await C.post('OWNER',cb,{title:'[示例] 恢复盲盘',sourceRefs:[{sourceKind:'PROCUREMENT',sourceLayerId:isolated.layerId}],primaryAssigneeId:p.user.WAREHOUSE,secondaryAssigneeId:p.user.BUYER2}));
  for(const [role,stage] of [['WAREHOUSE','primary'],['BUYER2','secondary']]){
   const item=H.ok(await C.get(role,cb+'/'+task.id,'MINI')).item;
   assert.equal(item.reporting,false);
   H.ok(await C.post(role,cb+'/'+task.id+'/'+stage,{expectedVersion:item.version,actualCountDay:item.businessDay,counts:item.lines.map(l=>({lineId:l.lineId,observedQtyE3:'5000'}))},u(),'MINI'));
  }
  assert.equal(H.ok(await C.post('OWNER',cb+'/'+task.id+'/review',{expectedVersion:'3'})).status,'REVIEWED_MATCH');
  const ledger=H.ok(await C.get('FINANCE',ledgerPath(base)));
  assert.equal(ledger.current.receivables.outstanding,'0');assert.equal(ledger.current.receivables.recognized,'2500');assert.equal(ledger.current.salesInvoices.matched,'2500');
  assert.equal(ledger.period.netRevenueCents,'2500');assert.equal(ledger.period.costCents,'1000');
  const expected={ar:finance.arExpected,ap:finance.apExpected,ledger:ledger.current,period:ledger.period};
  // End all source application I/O *before* the snapshot and independent copy.
  await ep.app.close();stopped=true;
  return {x,expected,refs:{ar,ap:payable.id,sale:sale.id,layer:isolated.layerId,recheck:r.id,count:task.id,title:m.title.id,pdf:m.title.pdf},history:current.length};
 }catch(error){if(!stopped)await x.ep.app.close();throw error;}
}
async function replay(target,prepared){
 const {x,expected,refs}=prepared,{p,pid,base,wh,clock}=x;
 const ep=await H.endpoint(AuthSessions.fixture(target.db,TEST_CONFIRM,randomBytes(32),clock),target.evidenceStore),tokens={};
 try{
  await D.login(ep,p,tokens,roles);const C=D.clients(ep,tokens);let reads=0;
  for(const channel of ['WEB','MINI']){
   const ledger=H.ok(await C.get('FINANCE',ledgerPath(base),channel));
   assert.deepEqual(ledger.current,expected.ledger);assert.deepEqual(ledger.period,expected.period);
   assert.deepEqual(shown(H.ok(await C.get('FINANCE',base+'/invoice-sources/AR/'+refs.ar,channel))),expected.ar);
   assert.deepEqual(shown(H.ok(await C.get('FINANCE',base+'/invoice-sources/AP/'+refs.ap,channel))),expected.ap);reads+=3;
   const recheck=H.ok(await C.get('ADMIN',wh+'/quarantine-rechecks/'+refs.recheck,channel)).item;
   assert.equal(recheck.status,'REVIEWED_CONTINUE_QUARANTINE');assert.equal(recheck.isSellable,false);
   const count=H.ok(await C.get('OWNER',wh+'/inventory-count-tasks/'+refs.count,channel)).item;assert.equal(count.status,'REVIEWED_MATCH');reads+=2;
   const layer=H.ok(await C.get('WAREHOUSE',wh+'/inventory-layers/'+refs.layer+'/eligibility',channel));assert.equal(layer.eligibility,'INELIGIBLE');assert.equal(layer.reason,'QUARANTINE');reads++;
   const sale=H.ok(await C.get('SALESPERSON',base+'/sales-orders/'+refs.sale,channel));assert.equal(sale.id,refs.sale);reads++;
   const raw=await C.get('PURCHASER','/api/v1/core/projects/'+pid+'/evidence-attachments/'+refs.title+'/download',channel);
   assert.equal(raw.status,200);assert(Buffer.isBuffer(raw.data)&&raw.data.equals(refs.pdf));reads++;
   await H.expect(C.get('FOREIGN_OWNER',wh+'/quarantine-rechecks/'+refs.recheck,channel),404);
   await H.expect(C.get('SALESPERSON',ledgerPath(base),channel),404);
  }
  return {channels:['WEB','MINI'],ordinaryRoles:['OWNER','FINANCE','ADMIN','WAREHOUSE','PURCHASER','SALESPERSON'],freshLogins:roles.length*2,authorizedBusinessReads:reads,foreignProjectAndOutOfRoleReadsBlocked:true,attachmentReadBackByteEqual:true};
 }finally{await ep.app.close();}
}
export async function runIsolatedRecoveryDrill(dialect){
 assertNotProduction(process.env);
 assert(dialect==='sqlite'||dialect==='postgres','Choose only the built-in isolated fixture dialect');
 const source=await (dialect==='sqlite'?createSQLiteFixture:createPostgresFixture)({throughQuarantineRecheck:true});
 try{
  const prepared=await prepareScenario(source);
  const report=await recoverFromIndependentFixtureSnapshot(source,target=>replay(target,prepared));
  assert.equal(report.checks.business.inventory.inboundQtyE3,'17000');assert.equal(report.checks.business.inventory.transitQtyE3,'4000');assert.equal(report.checks.business.inventory.warehouseQtyE3,'8000');
  for(const name of ['purchase_order','goods_receipt','stock_out_move','delivery_signature_posting','rejected_return_post_line','signed_return_post_line','receivable_open_item','open_item','cash_allocation_post_line','invoice_match_post_line','quarantine_recheck_case','inventory_count_task','attachment'])assert(report.checks.tableCounts[name]>0,'missing real fixture '+name);
  return {...report,oldPrefixPreserved:{initialMigrations:26,restoredMigrations:prepared.history,priorChecksumsAndStockEqual:true}};
 }finally{await source.close();}
}
