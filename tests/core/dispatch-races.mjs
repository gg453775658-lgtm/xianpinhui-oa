import assert from 'node:assert/strict';
import {randomUUID as u} from 'node:crypto';
import {sql,StockReservations} from '../../packages/db/dist/index.js';
import {featureFixtureHelpers as H} from './purchase-order-suite.mjs';

/** Rendezvous only at the fixture's original-file read, after the first
 * transaction is closed. Both actors still execute their genuine operations. */
async function duringOriginal(store,peerAction,outerAction){
 const proto=Object.getPrototypeOf(store),read=proto.readVerified;let fired=false,peer;
 try{proto.readVerified=async function(...args){const bytes=await read.apply(this,args);if(this===store&&!fired){fired=true;peer=await peerAction();}return bytes;};
  const result=await outerAction();assert(fired);return {result,peer};
 }finally{proto.readVerified=read;}
}
export async function sharedLayerRace({db,C,store,peer,wh,res,newOrder,held,pick,req}){
 const subset=async (n,quantity)=>{const [s,l]=await newOrder(n,quantity),r=await held(s,l,quantity);const a=H.ok(await C.get('WAREHOUSE',wh+'/dispatch-sources/'+r)).item.allocations[0];return {r,a,key:u(),cmd:req(0,quantity,[pick(1,a,quantity)])};};
 const a=await subset(18,25),b=await subset(19,25);assert.equal(a.a.layerId,b.a.layerId);assert.notEqual(a.r,b.r);assert.notEqual(a.key,b.key);
 const post=(v,endpoint)=>C.post('DUAL',res+'/'+v.r+'/dispatch',v.cmd,v.key,'MINI',endpoint);
 const book=async()=>{const [r]=await db.read(sql`SELECT COALESCE(MAX(layer_seq),0) AS seq,COALESCE(SUM(qty_e3),0) AS qty,COALESCE(SUM(cost_cents),0) AS cost FROM stock_out_move WHERE layer_id=${a.a.layerId}`);return Object.fromEntries(Object.entries(r).map(([k,v])=>[k,BigInt(v)]));};
 const prior=await book();const outcome=await duringOriginal(store,()=>post(b,peer).then(H.ok),()=>H.expect(post(a),409));assert.equal(outcome.peer.replayed,false);
 const retry=H.ok(await post(a));assert(!retry.replayed);assert.equal(H.ok(await post(a)).dispatchId,retry.dispatchId);
 const after=await book();assert.equal(after.seq,prior.seq+2n);assert.equal(after.qty,prior.qty+50n);
 const moved=await db.read(sql`SELECT m.layer_seq,m.before_qty,m.after_qty,m.before_cost,m.after_cost,m.cost_cents FROM stock_out_move m WHERE m.dispatch_id IN (${retry.dispatchId},${outcome.peer.dispatchId}) ORDER BY layer_seq`);
 assert.equal(moved.length,2);assert.equal(BigInt(moved[0].before_qty),prior.qty);assert.equal(BigInt(moved[0].after_qty),BigInt(moved[1].before_qty));assert.equal(BigInt(moved[0].before_cost),prior.cost);assert.equal(BigInt(moved[1].before_cost),BigInt(moved[0].after_cost));assert.equal(BigInt(moved[1].after_cost),after.cost);
 // A confirmation legitimately changes the same SKU guard between the two
 // snapshots. Its hold survives; the other dispatch may retry its original key.
 const sender=await subset(20,25),[so,ln]=await newOrder(21,25),pending=H.ok(await C.post('SALESPERSON',res,{saleId:so,saleLineId:ln,saleApprovalVersion:'3',saleContentVersion:'1',requestedBaseQtyE3:'25',expectedPolicyVersion:'1'}));
 await duringOriginal(store,()=>C.post('WAREHOUSE',res+'/'+pending.id+'/confirm',{expectedVersion:'1'},u(),'MINI',peer).then(H.ok),()=>H.expect(post(sender),409));H.ok(await post(sender));
 const locked=H.ok(await C.get('WAREHOUSE',wh+'/dispatch-sources/'+pending.id)).item;assert.equal(locked.heldBaseQtyE3,'25');assert.equal(locked.dispatchedBaseQtyE3,'0');
}
export async function expiryRace({db,C,store,pid,w,wh,res,peerSession,tokens,rid,pick,req}){
 const source=H.ok(await C.get('WAREHOUSE',wh+'/dispatch-sources/'+rid)).item,at=Date.parse(source.expiresAt),cmd=req(0,5,[pick(1,source.allocations[0],5)]),peer=new StockReservations(peerSession,store,()=>at);
 const auth={channel:'MINI',token:tokens['WAREHOUSE:MINI']};const post=()=>C.post('DUAL',res+'/'+rid+'/dispatch',cmd);
 const verdict=await duringOriginal(store,()=>peer.mutate(auth,pid,w,'EXPIRED',rid,{expectedVersion:'2'},u(),u()),()=>H.expect(post(),409));assert.equal(verdict.peer.status,'EXPIRED');
 const end=(await peer.read(auth,pid,w,'RESERVATION',rid)).item;assert.equal(end.status,'EXPIRED');assert.equal(end.heldBaseQtyE3,'0');assert.equal(end.releasedBaseQtyE3,'5');assert.equal(end.dispatchedBaseQtyE3,'0');
 const [n]=await db.read(sql`SELECT COUNT(*) AS n FROM stock_dispatch WHERE reservation_id=${rid}`);assert.equal(BigInt(n.n),0n);
}