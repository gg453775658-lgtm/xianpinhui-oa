import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {sql,buildEvidenceManifest} from '../../packages/db/dist/index.js';
import {featureFixtureHelpers as H} from './purchase-order-suite.mjs';
import {goodsReceiptFixtureHelpers as D} from './receipt-disposition-suite.mjs';
import {reservationStockFixture as stock} from './reservation-suite.mjs';
import {outcomeFixture} from './rejected-return-suite.mjs';
import {roles27} from './reservation-permissions.mjs';
const local='ISOLATED_TEST_ONLY';
const serialize=v=>JSON.stringify(v,(_k,x)=>typeof x==='bigint'?x.toString():x);
async function books(db){const snap={};for(const t of ['cost_layer','goods_receipt','stock_move','stock_out_move','stock_reservation_guard','stock_reservation_allocation','stock_reservation_event','transit_line','posting_event','journal_event','journal_line','open_item','receivable_open_item','outbox','quarantine_recheck_case','signed_return_post_line','rejected_return_post_line']){const q='SELECT * FROM '+t;snap[t]=(await db.read({sqlite:q,postgres:q,values:[]})).map(serialize).sort();}return snap;}
function blind(r){assert.equal(r.reporting,false);assert(r.lines.length>0);for(const l of r.lines)for(const k of ['expectedQtyE3','primaryQtyE3','secondaryQtyE3','varianceQtyE3','costCents','watermark'])assert(!Object.hasOwn(l,k),k);}
export async function runInventoryCounts(_t,f){
 let x;try{
 x=await outcomeFixture(f);const {db,C,p,wh,ep,m}=x,base=wh+'/inventory-count-tasks',ref=(sourceKind,sourceLayerId)=>({sourceKind,sourceLayerId});
 const normal=await stock(C,ep,p,m,'盘普通',10000,25,'20000'),isolated=await stock(C,ep,p,m,'盘隔离',5000,15,'20000',true);
 const h=await x.hold(await x.sale(2000),2000);
 const prev=await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`),snap=await books(db);
 assert.equal(prev.length,26);assert.equal((await C.get('OWNER',base)).status,404);
 await f.migrate({throughInventoryCount:true});const hist=await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`);assert.deepEqual(hist.slice(0,26),prev);assert.equal(hist.length,27);assert.equal(hist[26].migration_name,'20261230002700_core_inventory_count');assert.deepEqual(await books(db),snap);await x.relogin();
 const perm=await db.read(sql`SELECT permission_code,role_code FROM role_permission WHERE permission_code LIKE 'inventory.count.%'`);assert.deepEqual(perm.map(v=>v.permission_code+':'+v.role_code).sort(),Object.entries(roles27).flatMap(([k,v])=>v.map(r=>k+':'+r)).sort());
 const body=refs=>({title:'[示例] 基础实物盲盘',sourceRefs:refs,primaryAssigneeId:p.user.WAREHOUSE,secondaryAssigneeId:p.user.BUYER2});
 const make=async(refs,key=uuid())=>H.ok(await C.post('OWNER',base,body(refs),key));
 const det=async(id,role='OWNER',ch='WEB')=>H.ok(await C.get(role,base+'/'+id,ch)).item;
 const round=async(id,role,stage,qtys,key=uuid())=>{const d=await det(id,role,'MINI');blind(d);const b={expectedVersion:d.version,actualCountDay:d.businessDay,counts:d.lines.map(l=>({lineId:l.lineId,observedQtyE3:qtys[l.sourceLayerId]}))};return H.ok(await C.post(role,base+'/'+id+'/'+stage,b,key,'MINI'));};
 const review=async r=>H.ok(await C.post('OWNER',base+'/'+r.id+'/review',{expectedVersion:'3'}));
 const refs=[ref('PROCUREMENT',normal.layerId),ref('PROCUREMENT',isolated.layerId)],qtys={[normal.layerId]:'10000',[isolated.layerId]:'4000'};
 const key=uuid(),task=await make(refs,key);assert.equal((await make(refs,key)).auditEventId,task.auditEventId);
 assert.equal((await C.post('OWNER',base,{...body(refs),title:'[示例] 另一任务'},key)).status,409);
 for(const role of ['ADMIN','SALESPERSON','PURCHASER','FOREIGN_OWNER'])await H.expect(C.get(role,base+'/'+task.id),404);
 await H.expect(C.post('WAREHOUSE',base,body(refs)),404);await H.expect(C.post('OWNER',base,{...body(refs),secondaryAssigneeId:p.user.WAREHOUSE}),422);
 await H.expect(C.post('OWNER',base,body(refs)),409);
 let d=await det(task.id);assert.equal(d.lines.find(l=>l.sourceLayerId===normal.layerId).expectedQtyE3,'10000');assert.equal(d.lines.find(l=>l.sourceLayerId===isolated.layerId).expectedQtyE3,'5000');
 await H.expect(C.post('BUYER2',base+'/'+task.id+'/primary',{expectedVersion:'1',actualCountDay:d.businessDay,counts:[{lineId:d.lines[0].lineId,observedQtyE3:'0'}]}),404);
 await H.expect(C.post('WAREHOUSE',base+'/'+task.id+'/primary',{expectedVersion:'1',actualCountDay:d.businessDay,counts:[{lineId:d.lines[0].lineId,observedQtyE3:'0'}]}),422);
 await round(task.id,'WAREHOUSE','primary',qtys);blind(await det(task.id,'BUYER2','MINI'));await round(task.id,'BUYER2','secondary',qtys);
 assert.equal((await review(task)).status,'REVIEWED_VARIANCE');d=await det(task.id,'FINANCE');assert.equal(d.lines.find(l=>l.sourceLayerId===isolated.layerId).varianceQtyE3,'-1000');assert.equal(d.lines.find(l=>l.sourceLayerId===normal.layerId).varianceQtyE3,'0');assert.deepEqual(await books(db),snap);
 const zero=await make([refs[1]]);await round(zero.id,'WAREHOUSE','primary',{[isolated.layerId]:'0'});await round(zero.id,'BUYER2','secondary',{[isolated.layerId]:'1'});assert.equal((await review(zero)).status,'RECOUNT_REQUIRED');assert.equal((await det(zero.id)).lines[0].varianceQtyE3,null);
 const stale=await make([refs[0]]);await round(stale.id,'WAREHOUSE','primary',qtys);await round(stale.id,'BUYER2','secondary',qtys);
 // A real dispatch, not an invented INSERT or free-quantity reading.
 const dispatch=await x.send(h,2000);assert.equal((await review(stale)).status,'STALE_RECOUNT');const next=await make([refs[0]]);assert.equal((await det(next.id)).lines[0].expectedQtyE3,'8000');await H.expect(C.post('OWNER',base+'/'+next.id+'/cancel',{expectedVersion:'1'}),200);
 await H.expect(C.post('OWNER',base,body([ref('PROCUREMENT',dispatch)])),404);
 let src=await x.src(dispatch);const sig=await x.sign(dispatch,x.signBody(src,[[src.allocations[0],1000]]));await x.approveSign(sig);await x.signPost(sig,src);
 src=await x.src(dispatch);const refusal=await x.refuse(dispatch,x.refuseBody(src,[[src.allocations[0],1000]]));await x.confirm(refusal);assert.equal(H.ok(await C.get('OWNER',base+'/choices/REFUSED_RETURN')).items.length,0);
 src=await x.src(dispatch);const rs=await x.rsource(refusal),ret=await x.recordReturn(refusal,x.returnBody(src,rs,[[rs.allocations[0],1000]]));await x.approveReturn(ret);await x.returnPost(ret,src);
 const ss=H.ok(await C.get('WAREHOUSE',wh+'/signed-return-sources/'+sig.id)).item,one=ss.allocations[0],sr=H.ok(await C.post('WAREHOUSE',wh+'/signatures/'+sig.id+'/signed-returns',{kind:'PHYSICAL_RETURN',expectedCorrectionVersion:'0',actualDate:ss.actualReceiptDate,proofReference:'SRET-MAN-2027-000702',receivedAllocations:[{transitLineId:one.transitLineId,lotId:one.lotId,returnedBaseQtyE3:'1000'}]}));
 H.ok(await C.post('OWNER',wh+'/signed-returns/'+sr.id+'/approve',{expectedVersion:'1',manualProofReviewed:true}));H.ok(await C.post('FINANCE',wh+'/signed-returns/'+sr.id+'/post',{expectedVersion:'2',expectedCorrectionVersion:'0',manualProofReviewed:true}));
 const rr=[];for(const k of ['REFUSED_RETURN','SIGNED_RETURN'])rr.push(ref(k,H.ok(await C.get('OWNER',base+'/choices/'+k)).items[0].sourceLayerId));assert.notEqual(rr[0].sourceLayerId,rr[1].sourceLayerId);
 const tup=await make(rr),values=Object.fromEntries(rr.map(r=>[r.sourceLayerId,'1000'])),pre=await books(db);
 await round(tup.id,'WAREHOUSE','primary',values);await round(tup.id,'BUYER2','secondary',values);assert.equal((await review(tup)).status,'REVIEWED_MATCH');assert.deepEqual(await books(db),pre);
 assert.deepEqual((await det(tup.id)).lines.map(l=>l.qualityBucket),['QUARANTINE','QUARANTINE']);assert.equal((await det(task.id)).history.length,4);
 const mf=await buildEvidenceManifest(db,f.evidenceStore,local);assert.equal(mf.schema.length,27);const copy=await f.cloneDatabaseForDispatchRestore(local);try{assert.deepEqual(await copy.db.read(sql`SELECT task_id,version,request_hash FROM inventory_count_event ORDER BY task_id,version`),await db.read(sql`SELECT task_id,version,request_hash FROM inventory_count_event ORDER BY task_id,version`));}finally{await copy.close();}
 }finally{if(x)await x.ep.app.close();await f.close();}
}
