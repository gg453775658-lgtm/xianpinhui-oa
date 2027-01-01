import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {featureFixtureHelpers as H} from '../purchase-order-suite.mjs';
import {reservationStockFixture as stock} from '../reservation-suite.mjs';
import {roles21} from '../reservation-permissions.mjs';
import {ACTION_CODES,definition,sql} from '../../../packages/db/dist/index.js';
import {outcomeFixture} from '../rejected-return-suite.mjs';
export async function signedReturnHttp(fixture){
 let ep;
 try{
  const x=await outcomeFixture(fixture);ep=x.ep;
  const {C,p,m,wh,db}=x;
  const grants=await db.read(sql`SELECT permission_code,role_code FROM role_permission WHERE permission_code LIKE 'delivery.signedReturn.%'`);
  assert.deepEqual(ACTION_CODES.filter(k=>k.startsWith('delivery.signedReturn.')).sort(),Object.keys(roles21).sort());
  for(const [action,roles] of Object.entries(roles21)){assert.deepEqual([...definition(action).roles].sort(),[...roles].sort());assert.deepEqual(grants.filter(r=>r.permission_code===action).map(r=>r.role_code).sort(),[...roles].sort());}
  await stock(C,ep,p,m,'CB2-EXAMPLE',10000,10,'20000');
  const d=await x.send(await x.hold(await x.sale(10000),10000),10000),src=await x.src(d);
  const s=await x.sign(d,x.signBody(src,[[src.allocations[0],10000]]));await x.approveSign(s);
  const original=await x.signPost(s,src);assert.ok(original.receivableId);
  const sp=wh+'/signed-return-sources/'+s.id,read=async role=>H.ok(await C.get(role,sp)).item;
  const source=await read('WAREHOUSE');assert.equal(source.originalGrossCents,undefined);assert.equal(source.correctionVersion,'0');
  const {transitLineId,lotId}=source.allocations[0],path=wh+'/signatures/'+s.id+'/signed-returns',base=wh+'/signed-returns/';
  const physical=(qty,version,proof)=>({kind:'PHYSICAL_RETURN',expectedCorrectionVersion:version,actualDate:source.actualReceiptDate,proofReference:proof,receivedAllocations:[{transitLineId,lotId,returnedBaseQtyE3:qty}]});
  const b=physical('3750','0','SRET-MAN-2027-000001'),key=randomUUID();
  const req=H.ok(await C.post('WAREHOUSE',path,b,key));assert.equal(H.ok(await C.post('WAREHOUSE',path,b,key)).id,req.id);
  const approve={expectedVersion:'1',manualProofReviewed:true};
  H.ok(await C.post('OWNER',base+req.id+'/approve',approve));
  const post=(v)=>({expectedVersion:'2',expectedCorrectionVersion:v,manualProofReviewed:true});
  const k=randomUUID(),fin=H.ok(await C.post('FINANCE',base+req.id+'/post',post('0'),k));
  assert.equal(H.ok(await C.post('FINANCE',base+req.id+'/post',post('0'),k)).postingId,fin.postingId);
  const detail=H.ok(await C.get('FINANCE',base+req.id)).item;
  assert.deepEqual([detail.grossCents,detail.costCents,detail.status],['1875','750','POSTED']);
  assert.equal((await read('WAREHOUSE')).allocations[0].remainingReturnBaseQtyE3,'6250');
  const ar=H.ok(await C.get('FINANCE',x.base+'/receivables/'+original.receivableId)).item;
  assert.deepEqual([ar.originalGrossCents,ar.physicalReturnGrossCents,ar.recognizedNetCents,ar.outstandingCents],['5000','1875','3125','3125']);
  const [h]=await db.read(sql`SELECT COUNT(*) AS n FROM signed_return_posting WHERE signature_id=${s.id}`);assert.equal(BigInt(h.n),1n);
  const position=H.ok(await C.get('WAREHOUSE',wh+'/inventory-positions/'+x.sku)).item;
  assert.equal(position.returnedQuarantineOnHandBaseQtyE3,'3750');
  const layers=H.ok(await C.get('WAREHOUSE',wh+'/return-quarantine-layers')).items;
  assert.ok(layers.some(l=>l.isSellable===false&&l.returnRequestId===req.id&&l.lotId===lotId&&l.costCents===undefined));
  const over=await C.post('WAREHOUSE',path,physical('6251','1','SRET-MAN-2027-000002'));assert.equal(over.status,422);
  const sel=await C.get('FOREIGN_OWNER',sp);assert.equal(sel.status,404);
  const unpaid=await C.post('WAREHOUSE',path,{kind:'VALUE_CORRECTION',expectedCorrectionVersion:'1',actualDate:source.actualReceiptDate,proofReference:'COR-MAN-2027-000003'});assert.equal(unpaid.status,404);

  // Authorize a distinct staff identity for this isolated fixture only.
  await db.transaction(async tx=>{
   await tx.execute(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${p.org},${p.user.BUYER2},'FINANCE')`);
   await tx.execute(sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${p.org},${p.user.BUYER2},'FINANCE',${x.pid})`);
   await tx.execute(sql`INSERT INTO warehouse_member(org_id,user_id,role_code,warehouse_id) VALUES(${p.org},${p.user.BUYER2},'FINANCE',${x.w})`);
  });
  await x.relogin();
  const value=H.ok(await C.post('BUYER2',path,{kind:'VALUE_CORRECTION',expectedCorrectionVersion:'1',actualDate:source.actualReceiptDate,proofReference:'COR-MAN-2027-000003'}));
  H.ok(await C.post('OWNER',base+value.id+'/approve',approve));
  await H.expect(C.post('BUYER2',base+value.id+'/post',post('1')),404);
  H.ok(await C.post('FINANCE',base+value.id+'/post',post('1')));
  const afterValue=H.ok(await C.get('FINANCE',x.base+'/receivables/'+original.receivableId)).item;
  assert.deepEqual([afterValue.valueCorrectionGrossCents,afterValue.recognizedNetCents,afterValue.outstandingCents],['3125','0','0']);
  assert.equal(H.ok(await C.get('WAREHOUSE',wh+'/inventory-positions/'+x.sku)).item.returnedQuarantineOnHandBaseQtyE3,'3750');
  const tail=H.ok(await C.post('WAREHOUSE',path,physical('6250','2','SRET-MAN-2027-000004')));
  H.ok(await C.post('OWNER',base+tail.id+'/approve',approve));H.ok(await C.post('FINANCE',base+tail.id+'/post',post('2')));
  const tailDetail=H.ok(await C.get('FINANCE',base+tail.id)).item;
  assert.deepEqual([tailDetail.grossCents,tailDetail.costCents,tailDetail.priorCorrectionId],['0','1250',value.id]);
  const [bal]=await db.read(sql`SELECT SUM(credit_cents) AS credit FROM receivable_adjustment WHERE receivable_id=${original.receivableId}`);assert.equal(BigInt(bal.credit),5000n);
  const pos=H.ok(await C.get('FINANCE',wh+'/inventory-positions/'+x.sku)).item;
  assert.deepEqual([pos.originalQualifiedBucketOnHandBaseQtyE3,pos.returnedQuarantineOnHandBaseQtyE3,pos.returnedQuarantineOnHandCostCents],['0','10000','2000']);
 }finally{if(ep)await ep.app.close();await fixture.close();}
}
