import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {buildEvidenceManifest,sql,QuarantineRechecks} from '../../packages/db/dist/index.js';
import {featureFixtureHelpers as H} from './purchase-order-suite.mjs';
import {goodsReceiptFixtureHelpers as D} from './receipt-disposition-suite.mjs';
import {reservationStockFixture as stock} from './reservation-suite.mjs';
import {outcomeFixture} from './rejected-return-suite.mjs';
import {roles26} from './reservation-permissions.mjs';

const confirm='ISOLATED_TEST_ONLY',serial=v=>JSON.stringify(v,(_k,x)=>typeof x==='bigint'?x.toString():x);
async function books(db){
 const tables=['goods_receipt','cost_layer','stock_move','stock_out_move','transit_line','rejected_return_post_line','signed_return_post_line','posting_event','journal_event','journal_line','open_item','receivable_open_item','receivable_adjustment','stock_reservation_allocation','outbox'];
 const out={};for(const t of tables){const q='SELECT * FROM '+t;out[t]=(await db.read({sqlite:q,postgres:q,values:[]})).map(serial).sort();}return out;
}
export async function runRechecks(t,f){
 let x;try{
  // Populated real v25, not a new empty schema. Verify the complete old prefix after upgrading.
  x=await outcomeFixture(f);const {db,p,ep,C,m,wh}=x;
  const base=wh+'/quarantine-rechecks',read=async id=>H.ok(await C.get('ADMIN',base+'/'+id)).item;
  const original=await stock(C,ep,p,m,'复检-隔离',5000,15,'20000',true);
  await stock(C,ep,p,m,'复检-正常',10000,20,'20000');
  const before25=await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`),refs25=await buildEvidenceManifest(db,f.evidenceStore,confirm);
  assert.equal(before25.length,25);assert.equal(refs25.schema.length,25);
  assert.equal((await C.get('WAREHOUSE',base)).status,404);const oldBooks=await books(db);
  await f.migrate({throughQuarantineRecheck:true});const after26=await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`);assert.deepEqual(after26.slice(0,25),before25);assert.equal(after26[25].migration_name,'20261230002600_core_quarantine_recheck');
  assert.deepEqual(await books(db),oldBooks);await x.relogin();
  const actualRoles=await db.read(sql`SELECT permission_code,role_code FROM role_permission WHERE permission_code LIKE 'quarantine.recheck.%'`);
  assert.deepEqual(actualRoles.map(r=>r.permission_code+':'+r.role_code).sort(),Object.entries(roles26).flatMap(([k,rs])=>rs.map(r=>k+':'+r)).sort());
  assert(H.ok(await C.get('ADMIN','/api/v1/core/my/quarantine-recheck-scopes')).items.some(s=>s.projectId===x.pid&&s.warehouseId===x.w));
  const rows=async kind=>H.ok(await C.get('WAREHOUSE',base+'/sources/'+kind)).items,make=(kind,layer,amount,physicalResult='CHECKED_NO_VISIBLE_ABNORMALITY')=>({sourceKind:kind,sourceLayerId:layer,observedQtyE3:String(amount),actualInspectionDate:D.day(0),physicalResult,reasonCode:'ROUTINE_RECHECK'});
  const release=c=>({expectedVersion:'1',decision:'RELEASE_PENDING',reasonCode:'CHECKS_CONFIRMED',evidenceRefs:c.current.evidenceRefs}),hold=()=>({expectedVersion:'1',decision:'CONTINUE_QUARANTINE',reasonCode:'OTHER_HOLD',evidenceRefs:[]});
  const inspect=async(body,key=randomUUID())=>H.ok(await C.post('WAREHOUSE',base,body,key,'MINI')),review=async(id,body,key=randomUUID())=>H.ok(await C.post('ADMIN',base+'/'+id+'/review',body,key));
  const choose=async(c,b)=>H.expect(C.post('ADMIN',base+'/'+c.id+'/review',b),422);
  const listed=(await rows('PROCUREMENT')).find(r=>r.sourceLayerId===original.layerId);assert(listed);
  const submit=make('PROCUREMENT',listed.sourceLayerId,5000),key=randomUUID(),first=await inspect(submit,key);
  assert.equal((await inspect(submit,key)).id,first.id);await H.expect(C.post('WAREHOUSE',base,{...submit,observedQtyE3:'4999'},key),409);
  await H.expect(C.post('WAREHOUSE',base,submit),409);
  // Normal multi-role employee must not review the same case they entered.
  await db.transaction(async tx=>{
   const emp=p.user.WAREHOUSE;await tx.execute(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${p.org},${emp},'ADMIN')`);
   await tx.execute(sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${p.org},${emp},'ADMIN',${x.pid})`);
   await tx.execute(sql`INSERT INTO warehouse_member(org_id,user_id,role_code,warehouse_id) VALUES(${p.org},${emp},'ADMIN',${x.w})`);
  });await x.relogin();
  await H.expect(C.get('FOREIGN_OWNER',base+'/'+first.id),404);
  let c=await read(first.id);assert.equal(c.current.currentChecksComplete,false);assert(c.current.missingSlots.includes('BATCH_INSPECTION_REPORT'));
  await choose(c,release(c));await H.expect(C.post('WAREHOUSE',base+'/'+first.id+'/review',hold()),404);
  const snapshot=await books(db),rKey=randomUUID();const remain=await review(first.id,hold(),rKey);assert.equal(remain.isSellable,false);assert.equal((await review(first.id,hold(),rKey)).auditEventId,remain.auditEventId);
  const report=await D.evidence(C,ep,p,'BATCH_INSPECTION_REPORT',{extra:{batchNo:'[示例]预占-复检-隔离'}});
  const next=await inspect({...submit,observedQtyE3:'4999'});c=await read(next.id);assert.equal(c.roundNo,'2');await choose(c,release(c));await review(c.id,hold());
  const abnormal=await inspect({...submit,physicalResult:'ABNORMAL'});c=await read(abnormal.id);await choose(c,release(c));await review(c.id,hold());
  const ok=await inspect(submit);c=await read(ok.id);assert(c.current.currentChecksComplete);const decision=release(c);assert(decision.evidenceRefs.some(v=>v.recordId===report.ref.recordId));
  const r=await review(c.id,decision);assert.equal(r.status,'REVIEWED_RELEASE_PENDING');assert.equal(r.isSellable,false);assert.equal(r.qualityState,'QUARANTINE');assert.deepEqual((await read(first.id)).history[0].evidence.find(v=>v.slot==='BATCH_INSPECTION_REPORT').checkState,'NOT_CONFIRMED');
  assert.deepEqual(await books(db),snapshot);const unchanged=H.ok(await C.get('WAREHOUSE',wh+'/inventory-layers/'+original.layerId+'/eligibility'));assert.equal(unchanged.eligibility,'INELIGIBLE');assert.equal(unchanged.reason,'QUARANTINE');
  // Both kinds of returns are created by their real issue, sign/refuse, return and posting services.
  const dispatch=await x.send(await x.hold(await x.sale(10000),10000),10000);let source=await x.src(dispatch);
  const s=await x.sign(dispatch,x.signBody(source,[[source.allocations[0],6000]]));await x.approveSign(s);await x.signPost(s,source);
  source=await x.src(dispatch);const refuse=await x.refuse(dispatch,x.refuseBody(source,[[source.allocations[0],2000]]));await x.confirm(refuse);
  source=await x.src(dispatch);const rs=await x.rsource(refuse),ret=await x.recordReturn(refuse,x.returnBody(source,rs,[[rs.allocations[0],2000]]));await x.approveReturn(ret);await x.returnPost(ret,source);
  const src=H.ok(await C.get('WAREHOUSE',wh+'/signed-return-sources/'+s.id)).item,one=src.allocations[0],sx=H.ok(await C.post('WAREHOUSE',wh+'/signatures/'+s.id+'/signed-returns',{kind:'PHYSICAL_RETURN',expectedCorrectionVersion:'0',actualDate:src.actualReceiptDate,proofReference:'SRET-MAN-2027-000701',receivedAllocations:[{transitLineId:one.transitLineId,lotId:one.lotId,returnedBaseQtyE3:'1000'}]}));
  H.ok(await C.post('OWNER',wh+'/signed-returns/'+sx.id+'/approve',{expectedVersion:'1',manualProofReviewed:true}));H.ok(await C.post('FINANCE',wh+'/signed-returns/'+sx.id+'/post',{expectedVersion:'2',expectedCorrectionVersion:'0',manualProofReviewed:true}));
  const beforeReturns=await books(db);
  for(const [kind,amount] of [['REFUSED_RETURN','2000'],['SIGNED_RETURN','1000']]){
   const [l]=await rows(kind);assert.equal(l.recordedQtyE3,amount);const v=await inspect(make(kind,l.sourceLayerId,amount)),det=await read(v.id);assert.equal(det.expectedQtyE3,amount);assert.notEqual(det.originalLayerId,det.sourceLayerId);
   const success=await review(v.id,release(det));assert.equal(success.isSellable,false);assert.equal(success.status,'REVIEWED_RELEASE_PENDING');
  }
  assert.deepEqual(await books(db),beforeReturns);
  const cancelled=await inspect(submit);H.ok(await C.post('WAREHOUSE',base+'/'+cancelled.id+'/cancel',{expectedVersion:'1',reasonCode:'ENTRY_WITHDRAWN'}));assert.equal((await read(cancelled.id)).status,'CANCELLED');
  const late=await inspect(submit);c=await read(late.id);const advanced=new QuarantineRechecks(x.svc,f.evidenceStore,()=>Date.now()+40*86400000);
  const auth=x.tokens['ADMIN:MINI'];await assert.rejects(advanced.mutate({channel:'MINI',token:auth,csrfToken:undefined},x.pid,x.w,'REVIEW',late.id,release(c),randomUUID(),randomUUID()),err=>err.statusCode===409||err.statusCode===422);
  H.ok(await C.post('ADMIN',report.version+'/revoke',{expectedRevision:'3',reason:'DOCUMENT_WITHDRAWN'}));c=await read(late.id);assert.equal(c.current.currentChecksComplete,false);await choose(c,release(c));await review(c.id,hold());
  const pol=x.base+'/compliance-rules/'+x.sku+'/requests',disabled=H.ok(await C.post('OWNER',pol,{expectedVersion:'1',state:'DISABLED'}));H.ok(await C.post('DUAL',pol+'/'+disabled.id+'/approve',{expectedVersion:'1'}));
  const noPolicy=await inspect(submit);c=await read(noPolicy.id);assert.equal(c.current.ruleVersion,null);await choose(c,release(c));await review(c.id,hold());
  const manifest=await buildEvidenceManifest(db,f.evidenceStore,confirm);assert.equal(manifest.schema.length,26);assert.deepEqual(manifest.schema.slice(0,25),refs25.schema);const copy=await f.cloneDatabaseForDispatchRestore(confirm);try{assert.deepEqual((await copy.db.read(sql`SELECT state,version,request_hash FROM quarantine_recheck_event ORDER BY case_id,version`)),await db.read(sql`SELECT state,version,request_hash FROM quarantine_recheck_event ORDER BY case_id,version`));}finally{await copy.close();}
 }finally{if(x)await x.ep.app.close();await f.close();}
}
