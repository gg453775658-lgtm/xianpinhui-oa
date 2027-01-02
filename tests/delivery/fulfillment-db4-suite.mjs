import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {sql,buildEvidenceManifest} from '../../packages/db/dist/index.js';
import {outcomeFixture} from '../core/rejected-return-suite.mjs';
import {reservationStockFixture as stock} from '../core/reservation-suite.mjs';
import {featureFixtureHelpers as H} from '../core/purchase-order-suite.mjs';
import {goodsReceiptFixtureHelpers as D} from '../core/receipt-disposition-suite.mjs';
const serialize=x=>JSON.stringify(x,(_k,v)=>typeof v==='bigint'?v.toString():v);
async function books(db){const result={};for(const t of ['stock_reservation_guard','stock_reservation_request','stock_reservation_event','stock_reservation_allocation','stock_dispatch','stock_out_move','stock_move','transit_line','cost_layer','goods_receipt','delivery_signature_posting','delivery_signature_post_line','delivery_refusal_event','rejected_return_posting','rejected_return_post_line','posting_event','journal_event','journal_line','open_item','receivable_open_item','outbox']){const q='SELECT * FROM '+t;result[t]=(await db.read({sqlite:q,postgres:q,values:[]})).map(serialize).sort();}return result;}
export async function runDeliveryFulfillment(_t,f){
 let x;try{
 x=await outcomeFixture(f);const {db,C,p,m,ep,pid,w}=x,base='/api/v1/delivery/projects/'+pid+'/warehouses/'+w,pick=base+'/pick-tasks',trip=base+'/trips';
 const feature=async(k,v,state,roles)=>{const path='/api/v1/core/features/'+k+'/requests',r=H.ok(await C.post('OWNER',path,{expectedVersion:String(v),state,allowedRoles:roles}));H.ok(await C.post('DUAL',path+'/'+r.id+'/approve',{expectedVersion:String(v)}));};
 const layer=await stock(C,ep,p,m,'拣配',10000,30,'20000'),reservationId=await x.hold(await x.sale(10000),10000);
 const hist=await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`),pre=await books(db);assert.equal(hist.length,28);await H.expect(C.get('OWNER',pick),404);await f.migrate({});
 const after=await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`);assert.equal(after.length,29);assert.equal(after[28].migration_name,'20261230002900_delivery_picking_internal_trips');assert.deepEqual(after.slice(0,28),hist);assert.deepEqual(await books(db),pre);await x.relogin();
 const body={reservationId,expectedReservationVersion:'2',assigneeId:p.user.WAREHOUSE,plannedDay:D.day(0)};
 await H.expect(C.post('OWNER',pick,body),404);await feature('delivery.pick',0,'ENABLED',['OWNER','WAREHOUSE']);await H.expect(C.get('OWNER',trip),404);
 await H.expect(C.post('OWNER',pick,{...body,assigneeId:p.user.PURCHASER}),422);const b0=await books(db);
 const key=uuid(),t=H.ok(await C.post('OWNER',pick,body,key));assert.equal(H.ok(await C.post('OWNER',pick,body,key)).auditEventId,t.auditEventId);await H.expect(C.post('OWNER',pick,body),409);await H.expect(C.get('FOREIGN_OWNER',pick+'/'+t.id),404);
 const detail=async(id,role='OWNER',ch='WEB')=>H.ok(await C.get(role,pick+'/'+id,ch)).item;
 const obs=(d,n)=>({expectedVersion:d.version,observedAllocations:d.lines.map(l=>({position:l.position,layerId:l.layerId,lotId:l.lotId,observedQtyE3:n}))});
 let d=await detail(t.id,'WAREHOUSE','MINI');assert.equal(d.lines[0].layerId,layer.layerId);assert.equal(d.lines[0].expectedQtyE3,'10000');await H.expect(C.post('BUYER2',pick+'/'+t.id+'/record',obs(d,'10000')),404);H.ok(await C.post('WAREHOUSE',pick+'/'+t.id+'/record',obs(d,'9000'),uuid(),'MINI'));
 await H.expect(C.post('WAREHOUSE',pick+'/'+t.id+'/review',{expectedVersion:'2'}),404);assert.equal(H.ok(await C.post('BUYER2',pick+'/'+t.id+'/review',{expectedVersion:'2'})).status,'REVIEW_REQUIRED');assert.deepEqual(await books(db),b0);
 const good=H.ok(await C.post('OWNER',pick,body));d=await detail(good.id,'WAREHOUSE','MINI');H.ok(await C.post('WAREHOUSE',pick+'/'+good.id+'/record',obs(d,'10000')));H.ok(await C.post('BUYER2',pick+'/'+good.id+'/review',{expectedVersion:'2'}));assert.deepEqual(await books(db),b0);await H.expect(C.post('OWNER',pick+'/'+good.id+'/link-dispatch',{expectedVersion:'3',dispatchId:uuid()}),409);
 const d1=await x.send(reservationId,3000),b1=await books(db);assert.equal((await detail(good.id)).nextDispatchId,d1);assert.equal(H.ok(await C.post('OWNER',pick+'/'+good.id+'/link-dispatch',{expectedVersion:'3',dispatchId:d1})).status,'PARTIALLY_DISPATCHED');assert.deepEqual(await books(db),b1);
 const d2=await x.send(reservationId,7000),b2=await books(db);assert.equal(H.ok(await C.post('OWNER',pick+'/'+good.id+'/link-dispatch',{expectedVersion:'4',dispatchId:d2})).status,'DISPATCH_LINKED');assert.deepEqual(await books(db),b2);
 await feature('delivery.dispatch',0,'ENABLED',['OWNER','WAREHOUSE','SALESPERSON']);const route={internalAssigneeId:p.user.BUYER2,plannedDay:D.day(0),orderedDispatchIds:[d1,d2]},r=H.ok(await C.post('OWNER',trip,route));await H.expect(C.post('OWNER',trip,route),409);await H.expect(C.get('WAREHOUSE',trip+'/'+r.id),404);
 const get=async(role='OWNER',ch='WEB')=>H.ok(await C.get(role,trip+'/'+r.id,ch)).item;assert.deepEqual((await get('BUYER2','MINI')).stops.map(s=>s.id),[d1,d2]);for(const s of (await get()).stops)for(const k of ['costCents','grossCents','phone','address','proofReference'])assert(!Object.hasOwn(s,k));
 H.ok(await C.post('OWNER',trip+'/'+r.id+'/replan',{expectedVersion:'1',internalAssigneeId:p.user.WAREHOUSE,orderedDispatchIds:[d2,d1],reasonCode:'INTERNAL_FOLLOWUP_HANDOVER'}));await H.expect(C.get('BUYER2',trip+'/'+r.id,'MINI'),404);assert.deepEqual((await get('WAREHOUSE','MINI')).stops.map(s=>s.id),[d2,d1]);assert.deepEqual(await books(db),b2);
 let src=await x.src(d1),sig=await x.sign(d1,x.signBody(src,[[src.allocations[0],2000]]));await x.approveSign(sig);await x.signPost(sig,src);src=await x.src(d1);const refuse=await x.refuse(d1,x.refuseBody(src,[[src.allocations[0],1000,'PACKAGE_DAMAGE']]));await x.confirm(refuse);
 let stop=(await get()).stops.find(s=>s.id===d1);assert.deepEqual([stop.signedQtyE3,stop.refusedQtyE3,stop.returnedQtyE3],['2000','1000','0']);src=await x.src(d1);const rs=await x.rsource(refuse),ret=await x.recordReturn(refuse,x.returnBody(src,rs,[[rs.allocations[0],1000]]));await x.approveReturn(ret);await x.returnPost(ret,src);stop=(await get()).stops.find(s=>s.id===d1);assert.equal(stop.returnedQtyE3,'1000');assert(stop.stopsResolved);
 src=await x.src(d2);sig=await x.sign(d2,x.signBody(src,[[src.allocations[0],7000]]));await x.approveSign(sig);await x.signPost(sig,src);assert.equal((await get()).coreOutcome,'ALL_CORE_RESOLVED');const end=await books(db);
 await feature('delivery.pick',1,'DISABLED',[]);await H.expect(C.get('OWNER',pick),404);assert.equal((await get()).coreOutcome,'ALL_CORE_RESOLVED');await feature('delivery.dispatch',1,'DISABLED',[]);await H.expect(C.get('OWNER',trip),404);assert.deepEqual(await books(db),end);
 assert.equal((await buildEvidenceManifest(db,f.evidenceStore,'ISOLATED_TEST_ONLY')).schema.length,29);
 }finally{if(x)await x.ep.app.close();await f.close();}
}
