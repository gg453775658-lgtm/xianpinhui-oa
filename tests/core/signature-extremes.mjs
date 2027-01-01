import assert from 'node:assert/strict';
import {randomBytes,randomUUID as u} from 'node:crypto';
import {AuthSessions,ROLE_CODES,sql} from '../../packages/db/dist/index.js';
import {featureFixtureHelpers as H} from './purchase-order-suite.mjs';
import {goodsReceiptFixtureHelpers as D} from './receipt-disposition-suite.mjs';
import {reservationStockFixture as stock} from './reservation-suite.mjs';
import {measure} from './reservation-probes.mjs';
export async function runSignatureExtremes(t,fixture){
 const max=(1n<<63n)-1n,{db,evidenceStore:store}=fixture,p=H.plan(),pid=p.project.p1,w=p.warehouse.w1,sku=p.sku.k1,c=u(),base='/api/v1/core/projects/'+pid,wh=base+'/warehouses/'+w;
 let ep;const roles=[...ROLE_CODES,'DUAL'],tokens={};
 t.after(async()=>{if(ep)await ep.app.close();await fixture.close();});
 await H.seed(db,p);await db.transaction(async tx=>{
  await tx.execute(sql`INSERT INTO customer(id,org_id,code,name,status,version) VALUES(${c},${p.org},'EX_EXACT_19','[示例] 整数边界','ACTIVE',1)`);
  await tx.execute(sql`INSERT INTO project_customer(org_id,project_id,customer_id,status,valid_from,valid_until_exclusive,version) VALUES(${p.org},${pid},${c},'ACTIVE','2000-01-01',NULL,1)`);
  await tx.execute(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${p.org},${p.user.DUAL},'WAREHOUSE')`);
  await tx.execute(sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${p.org},${p.user.DUAL},'WAREHOUSE',${pid})`);
  await tx.execute(sql`INSERT INTO warehouse_member(org_id,user_id,role_code,warehouse_id) VALUES(${p.org},${p.user.DUAL},'WAREHOUSE',${w})`);
 });await H.credentials(db,p,roles);ep=await H.endpoint(AuthSessions.fixture(db,'ISOLATED_TEST_ONLY',randomBytes(32)),store);await D.login(ep,p,tokens,roles);const C=D.clients(ep,tokens);await D.approvePolicy(C,p);
 const evidence={refs:[(await D.evidence(C,ep,p,'SUPPLIER_BUSINESS_LICENSE')).ref,(await D.evidence(C,ep,p,'MANUFACTURER_SC_LICENSE')).ref],title:await D.upload(C,ep,p)};
 const original=await stock(C,ep,p,evidence,'最大精确总量',max,20,'100000');
 const policy=base+'/customers/'+c+'/skus/'+sku+'/reservation-policy/requests',rule=H.ok(await C.post('OWNER',policy,{expectedVersion:'0',state:'ACTIVE',minimumRemainingDays:0,maxHoldMinutes:120,validUntilExclusive:D.day(30),basisReference:'RSV-POL-2026-000091'}));H.ok(await C.post('DUAL',policy+'/'+rule.id+'/approve',{expectedVersion:'0'}));
 const sales=base+'/sales-orders',o=H.ok(await C.post('SALESPERSON',sales,{customerId:c,basisReference:'SO-MAN-2026-000091',plannedWarehouseId:w,plannedDeliveryDate:D.day(4),lines:[{skuId:sku,unitId:p.unit.kg1,expectedUnitVersion:'1',qtyE3:String(max),salesPriceE4:'100000',taxRateBps:'0'}]}));
 H.ok(await C.post('SALESPERSON',sales+'/'+o.id+'/submit',{expectedVersion:'1'}));H.ok(await C.post('OWNER',sales+'/'+o.id+'/approve',{expectedVersion:'2'}));const line=H.ok(await C.get('OWNER',sales+'/'+o.id)).lines[0];assert.equal(line.grossCents,String(max));
 const res=wh+'/reservations',h=H.ok(await C.post('SALESPERSON',res,{saleId:o.id,saleLineId:line.lineId,saleApprovalVersion:'3',saleContentVersion:'1',requestedBaseQtyE3:String(max),expectedPolicyVersion:'1'}));
 H.ok(await C.post('WAREHOUSE',res+'/'+h.id+'/confirm',{expectedVersion:'1'}));const a=H.ok(await C.get('WAREHOUSE',wh+'/dispatch-sources/'+h.id)).item.allocations[0];assert.equal(a.layerId,original.layerId);
 const sent=H.ok(await C.post('DUAL',res+'/'+h.id+'/dispatch',{expectedReservationVersion:'2',expectedDispatchVersion:'0',requestedBaseQtyE3:String(max),pickedAllocations:[{position:1,layerId:a.layerId,lotId:a.lotId,baseQtyE3:String(max)}]}));
 const path=wh+'/dispatches/'+sent.dispatchId+'/signatures',signs=wh+'/signatures',src=H.ok(await C.get('WAREHOUSE',wh+'/signature-sources/'+sent.dispatchId)).item,transit=src.allocations[0].transitLineId;
 let sequence=0;const create=async(q,v)=>{const r=H.ok(await C.post('WAREHOUSE',path,{expectedSettlementVersion:String(v),actualReceiptDate:src.dispatchBusinessDay,proofKind:'MANUAL_CUSTOMER_ACK',proofReference:'POD-MAN-2026-'+String(++sequence).padStart(6,'0'),acceptedAllocations:[{transitLineId:transit,acceptedBaseQtyE3:String(q)}]}));H.ok(await C.post('OWNER',signs+'/'+r.id+'/approve',{expectedVersion:'1',manualProofReviewed:true}));return r;};
 const post=(r,v)=>C.post('FINANCE',signs+'/'+r.id+'/post',{expectedVersion:'2',expectedSettlementVersion:String(v),expectedSaleRecognitionVersion:String(v),manualProofReviewed:true});
 const bad=await create(max,0);await H.expect(post(bad,0),422);
 assert.equal((await db.read(sql`SELECT COUNT(*) AS n FROM delivery_signature_posting`))[0].n.toString(),'0');
 assert.equal((await db.read(sql`SELECT COUNT(*) AS n FROM receivable_open_item`))[0].n.toString(),'0');
 assert.equal(H.ok(await C.get('WAREHOUSE',wh+'/signature-sources/'+sent.dispatchId)).item.remainingInTransitBaseQtyE3,String(max));
 H.ok(await C.post('OWNER',signs+'/'+bad.id+'/void',{expectedVersion:'2',reason:'OTHER_REVIEW'}));
 // Real positive tiny receipts and later large accepted parts at int64 bounds.
 // More than 200 actual AR rows exercise pagination, not fabricated rows.
 const quantities=[...Array(199).fill(1n),max/2n-199n,1n,max/2n];
 for(const [i,q] of quantities.entries()){
  const r=await create(q,i),result=H.ok(await post(r,i));assert(result.receivableCreated);
  if(i===0||i>=quantities.length-3){const preview=H.ok(await C.get('FINANCE',signs+'/'+r.id+'/financial-preview')).item;assert.equal(preview.grossCents,String(q));assert.equal(preview.costCents,String(q));}
 }
 const [ledger]=await db.read(sql`SELECT (SELECT SUM(original_gross_cents) FROM receivable_open_item) AS ar,(SELECT SUM(qty_e3) FROM delivery_signature_post_line) AS qty,(SELECT SUM(cost_cents) FROM delivery_signature_post_line) AS cost,(SELECT SUM(original_gross_cents) FROM open_item) AS ap,(SELECT SUM(debit_cents-credit_cents) FROM journal_line WHERE account_code='INVENTORY_IN_TRANSIT') AS in_transit`);
 for(const name of ['ar','qty','cost','ap'])assert.equal(BigInt(ledger[name]),max);assert.equal(BigInt(ledger.in_transit),0n);
 assert.equal(H.ok(await C.get('WAREHOUSE',wh+'/dispatches/'+sent.dispatchId)).item.status,'FULLY_SIGNED');
 const sequenceRows=await db.read(sql`SELECT qty_e3,gross_cents,cost_cents FROM delivery_signature_posting ORDER BY recognition_version`);assert.deepEqual(sequenceRows.map(r=>[BigInt(r.qty_e3),BigInt(r.gross_cents),BigInt(r.cost_cents)]),quantities.map(q=>[q,q,q]));
 for(const [url,total] of [[signs,quantities.length+1],[base+'/receivables',quantities.length]]){
  const metrics={};for(const limit of [1,50,200]){
   const result=await measure(db,()=>C.get('OWNER',url+'?limit='+limit));const value=H.ok(result.response);metrics[limit]=result.metrics;
   t.diagnostic('[示例] '+db.dialect+' actual '+url.split('/').at(-1)+' limit '+limit+' '+JSON.stringify(result.metrics));
   assert.equal(value.total,String(total));assert.equal(value.items.length,limit);assert.equal(result.metrics.writes,0);assert(result.metrics.queries<=40);
   if(limit===200){const after=H.ok(await C.get('OWNER',url+'?limit=200&after='+value.items.at(-1).id));assert.equal(after.items.length,total-200);assert.equal(new Set([...value.items,...after.items].map(r=>r.id)).size,total);}
  }assert(metrics[200].queries<=metrics[1].queries+8);t.diagnostic('[示例] '+db.dialect+' actual '+url.split('/').at(-1)+' 1/50/200 queries/ms '+JSON.stringify(metrics));
 }
 t.diagnostic('[示例] '+db.dialect+' real int64 max qty/G/C/AP conserved; single over-bound journal rejected and '+quantities.length+' true independently reviewed receipts exact');
}
