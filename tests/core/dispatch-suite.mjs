import {sharedLayerRace,expiryRace} from './dispatch-races.mjs';
import {boundaries} from './dispatch-boundaries.mjs';
import {measure} from './reservation-probes.mjs';
import {readFile,rename} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID as u} from 'node:crypto';
import {AuthSessions,ROLE_CODES,sql,StockDispatchReader,StockReservations,buildEvidenceManifest,restoreEvidenceFixture} from '../../packages/db/dist/index.js';
import {featureFixtureHelpers as H} from './purchase-order-suite.mjs';
import {goodsReceiptFixtureHelpers as D} from './receipt-disposition-suite.mjs';
import {reservationStockFixture as stock} from './reservation-suite.mjs';
const CONFIRM='ISOLATED_TEST_ONLY';
export async function runDispatches(t,fixture,create){
 const {db,evidenceStore:store}=fixture,p=H.plan(),pid=p.project.p1,w=p.warehouse.w1,sku=p.sku.k1,c=u(),base='/api/v1/core/projects/'+pid,wh=base+'/warehouses/'+w,res=wh+'/reservations',sales=base+'/sales-orders',pol=base+'/customers/'+c+'/skus/'+sku+'/reservation-policy/requests';
 const roles=[...ROLE_CODES,'DUAL','FOREIGN_OWNER'],tokens={},rate=randomBytes(32);let ep,svc,C,A,B,Q,materials,initialKey,body,rid,order,line,sent,manifest,phase=0;
 const clk=()=>Date.now()+phase*360000;
 t.after(async()=>{if(ep)await ep.app.close();await fixture.close();});
 async function held(sale,l,qty,expectedPolicyVersion='1'){const rr=H.ok(await C.post('SALESPERSON',res,{saleId:sale,saleLineId:l,saleApprovalVersion:'3',saleContentVersion:'1',requestedBaseQtyE3:String(qty),expectedPolicyVersion}));H.ok(await C.post('WAREHOUSE',res+'/'+rr.id+'/confirm',{expectedVersion:'1'}));return rr.id;}
 async function newOrder(no,qty){const so=H.ok(await C.post('SALESPERSON',sales,{customerId:c,basisReference:'SO-MAN-2026-'+String(no).padStart(6,'0'),plannedWarehouseId:w,plannedDeliveryDate:D.day(5),lines:[{skuId:sku,unitId:p.unit.kg1,expectedUnitVersion:'1',qtyE3:String(qty),salesPriceE4:'50000',taxRateBps:'0'}]}));
  H.ok(await C.post('SALESPERSON',sales+'/'+so.id+'/submit',{expectedVersion:'1'}));H.ok(await C.post('OWNER',sales+'/'+so.id+'/approve',{expectedVersion:'2'}));return [so.id,H.ok(await C.get('OWNER',sales+'/'+so.id)).lines[0].lineId];}
 async function tally(target=db){const [r]=await target.read(sql`SELECT (SELECT SUM(qty_e3) FROM stock_move)-(SELECT COALESCE(SUM(qty_e3),0) FROM stock_out_move) AS stock,(SELECT COALESCE(SUM(qty_e3),0) FROM stock_out_move) AS transit,(SELECT COALESCE(SUM(cost_cents),0) FROM stock_out_move) AS transit_cost,(SELECT SUM(debit_cents-credit_cents) FROM journal_line WHERE account_code='INVENTORY_ASSET') AS asset,(SELECT SUM(original_gross_cents) FROM open_item WHERE direction='AP') AS ap,(SELECT COUNT(*) FROM open_item WHERE direction='AR') AS ar`);return Object.fromEntries(Object.entries(r).map(([k,v])=>[k,BigInt(v)]));}
 await t.test('[示例] populated 017: sales approval, qualified/quarantine receipts and a held + released reservation',async()=>{
  await H.seed(db,p);await db.transaction(async tx=>{
   await tx.execute(sql`INSERT INTO customer(id,org_id,code,name,status,version) VALUES(${c},${p.org},'EX_S18','[示例]客户','ACTIVE',1)`);
   await tx.execute(sql`INSERT INTO project_customer(org_id,project_id,customer_id,status,valid_from,valid_until_exclusive,version) VALUES(${p.org},${pid},${c},'ACTIVE','2000-01-01',NULL,1)`);
   await tx.execute(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${p.org},${p.user.DUAL},'WAREHOUSE')`);
   await tx.execute(sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${p.org},${p.user.DUAL},'WAREHOUSE',${pid})`);
   await tx.execute(sql`INSERT INTO warehouse_member(org_id,user_id,role_code,warehouse_id) VALUES(${p.org},${p.user.DUAL},'WAREHOUSE',${w})`);});
  await H.credentials(db,p,roles);await H.seedPosting(db,p);svc=AuthSessions.fixture(db,CONFIRM,rate,clk);ep=await H.endpoint(svc,store);await D.login(ep,p,tokens,roles);C=D.clients(ep,tokens);await D.approvePolicy(C,p);
  const refs=[(await D.evidence(C,ep,p,'SUPPLIER_BUSINESS_LICENSE')).ref,(await D.evidence(C,ep,p,'MANUFACTURER_SC_LICENSE')).ref],m={refs,title:await D.upload(C,ep,p)};
  materials=m;A=await stock(C,ep,p,m,'A',10000,10,'20000');B=await stock(C,ep,p,m,'B',10000,20,'30000');Q=await stock(C,ep,p,m,'C',5000,15,'10000',true);
  assert.equal(Q.bucket,'QUARANTINE');[order,line]=await newOrder(1,12000);
  const pp=H.ok(await C.post('OWNER',pol,{expectedVersion:'0',state:'ACTIVE',minimumRemainingDays:0,maxHoldMinutes:120,validUntilExclusive:D.day(30),basisReference:'RSV-POL-2026-000001'}));H.ok(await C.post('DUAL',pol+'/'+pp.id+'/approve',{expectedVersion:'0'},u(),'MINI'));
  const temp=await held(order,line,1000);H.ok(await C.post('WAREHOUSE',res+'/'+temp+'/release',{expectedVersion:'2',reason:'REPLAN'}));rid=await held(order,line,12000);
  await H.expect(C.get('OWNER',wh+'/dispatch-sources'),404);manifest=await buildEvidenceManifest(db,store,CONFIRM);assert.equal(manifest.schema.length,17);
 });
 await t.test('[示例] populated 17→18 preserves original refs, quantities, old 17 checksums; wrong-schema restore refused',async()=>{
  const prior=await db.read(sql`SELECT id,auth_version FROM app_user ORDER BY id`);
  await fixture.migrate();await H.expect(C.get('OWNER',wh+'/dispatch-sources'),401);phase++;await D.login(ep,p,tokens,roles);
  const after=await buildEvidenceManifest(db,store,CONFIRM);assert.equal(after.schema.length,18);assert.deepEqual(after.schema.slice(0,17),manifest.schema);for(const k of ['objects','bindings','titleProofBindings'])assert.deepEqual(after[k],manifest[k]);assert.deepEqual(after.dispatchProofBindings,[]);
  const ids=new Set([p.user.OWNER,p.user.DUAL,p.user.FINANCE,p.user.SALESPERSON,p.user.WAREHOUSE,p.user.FOREIGN_OWNER]),versions=await db.read(sql`SELECT id,auth_version FROM app_user ORDER BY id`);
  for(const [i,x] of versions.entries())if([...roles.map(k=>p.user[k])].includes(x.id))assert.equal(BigInt(x.auth_version),BigInt(prior[i].auth_version)+(ids.has(x.id)?1n:0n));
  const old=await create({throughStockReservation:true});try{await assert.rejects(restoreEvidenceFixture(db,store,old.db,old.evidenceStore,after,CONFIRM));}finally{await old.close();}
  const src=H.ok(await C.get('WAREHOUSE',wh+'/dispatch-sources/'+rid)).item;A.lotId=src.allocations[0].lotId;B.lotId=src.allocations[1].lotId;assert.equal(src.heldBaseQtyE3,'12000');assert.equal(src.dispatchVersion,'0');assert.equal(src.plannedDeliveryDate,D.day(5));assert.deepEqual(src.allocations.map(x=>[x.layerId,x.expiryExclusive]),[[A.layerId,D.day(10)],[B.layerId,D.day(20)]]);
 });
 const pick=(pos,layer,q)=>({position:pos,layerId:layer.layerId,lotId:layer.lotId,baseQtyE3:String(q)});
 const req=(v,q,picks)=>({expectedReservationVersion:'2',expectedDispatchVersion:String(v),requestedBaseQtyE3:String(q),pickedAllocations:picks});
 await t.test('[示例] role & scope checks; real manual A4 IN_TRANSIT; no AR or COGS',async()=>{
  body=req(0,4000,[pick(1,A,4000)]);const path=res+'/'+rid+'/dispatch',key=u();initialKey=key;for(const role of ['OWNER','PURCHASER','ADMIN','SALESPERSON','FINANCE','WAREHOUSE','FOREIGN_OWNER'])await H.expect(C.post(role,path,body),404);
  await H.expect(C.post('DUAL',path,req(0,4000,[pick(2,B,4000)])),422);const measured=await measure(db,()=>C.post('DUAL',path,body,key,'MINI'),{store,mayWrite:true});const a=H.ok(measured.response);
  assert.equal(measured.metrics.transactions,2);assert.equal(measured.metrics.ledgerBuilds,2);assert.equal(measured.metrics.originalsInTx,0);assert(measured.metrics.originals>0);
  const when=Date.parse(a.postedAt),auth={channel:'MINI',token:tokens['DUAL:MINI']};for(const at of [when-1,when]){
   const old=new StockReservations(svc,store,()=>at),current=new StockDispatchReader(svc,()=>at);
   for(const call of [()=>old.read(auth,pid,w,'RESERVATIONS'),()=>old.read(auth,pid,w,'RESERVATION',rid),()=>current.read(auth,pid,w,false,rid),()=>current.read(auth,pid,w,true,a.dispatchId)]){if(at<when)await assert.rejects(call(),e=>e.statusCode===409);else await call();}}
  assert.equal(a.replayed,false);sent=a.dispatchId;
  assert.equal(H.ok(await C.post('DUAL',path,body,key)).dispatchId,sent);assert.equal(H.ok(await C.post('DUAL',path,body,key)).replayed,true);
  assert.deepEqual(await tally(),{stock:21000n,transit:4000n,transit_cost:800n,asset:4700n,ap:5500n,ar:0n});assert.equal(H.ok(await C.get('FINANCE',wh+'/dispatch-sources/'+rid)).item.heldBaseQtyE3,'8000');
  const d=H.ok(await C.get('FINANCE',wh+'/dispatches/'+sent)).item;assert.equal(d.notSigned,true);assert.equal(d.notRevenueOrReceivable,true);assert.equal(d.allocations.length,1);assert(!JSON.stringify(d).match(/cost|price|gross|private|uploader|attachment/i));
  const priorPreviewTally=await tally(),previewPath=wh+'/dispatches/'+sent+'/print-preview';
  for(const role of ['OWNER','WAREHOUSE','SALESPERSON']){
   const pview=H.ok(await C.get(role,previewPath,'MINI'));
   assert.equal(pview.previewKind,'INTERNAL_SOFTWARE_PREVIEW');assert.equal(pview.notFormalDeliveryDocument,true);assert.equal(pview.formalNumberIssued,false);assert.equal(pview.printerReceiptAvailable,false);
   assert.equal(pview.header.customerName,'[示例]客户');assert.equal(pview.header.dispatchStatus,'IN_TRANSIT');
   assert.equal(pview.header.dispatchedBaseQtyE3,'4000');assert.equal(pview.rows.length,1);assert.equal(pview.rows[0].baseQtyE3,'4000');
   assert.deepEqual(Object.keys(pview.rows[0]).sort(),['position','skuName','baseUnitName','manufacturerName','manufacturerNameBasis','batchNo','productionDate','expiryExclusive','baseQtyE3'].sort());
   assert(!Object.keys(pview.header).some(key=>/id$|price|cost|cents|employee|supplier/i.test(key)));
  }
  await H.expect(C.get('FINANCE',previewPath),404);assert.deepEqual(await tally(),priorPreviewTally);
 });
 await t.test('[示例] A6+B2 full; original inventory receipts/AP unchanged; no double release',async()=>{
  const path=res+'/'+rid+'/dispatch';H.ok(await C.post('DUAL',path,req(1,8000,[pick(1,A,6000),pick(2,B,2000)])));
  assert.deepEqual(await tally(),{stock:13000n,transit:12000n,transit_cost:2600n,asset:2900n,ap:5500n,ar:0n});const src=H.ok(await C.get('WAREHOUSE',wh+'/dispatch-sources/'+rid)).item;
  assert.equal(src.status,'FULLY_DISPATCHED');assert.equal(src.heldBaseQtyE3,'0');assert.equal(src.dispatchedBaseQtyE3,'12000');await H.expect(C.post('WAREHOUSE',res+'/'+rid+'/release',{expectedVersion:'2',reason:'REPLAN'}),409);
  assert.equal(H.ok(await C.get('WAREHOUSE',wh+'/reservation-sources/'+line)).item.remainingBaseQtyE3,'0');
 });
 await t.test('[示例] partial finalization releases only the unshipped remainder; subsequent approvals cannot reserve shipped units',async()=>{
  const [so,ln]=await newOrder(2,7000),id=await held(so,ln,7000),item=H.ok(await C.get('WAREHOUSE',wh+'/dispatch-sources/'+id)).item;
  const layer=item.allocations[0];assert.equal(layer.layerId,B.layerId);const partial=H.ok(await C.post('DUAL',res+'/'+id+'/dispatch',req(0,2000,[pick(1,layer,2000)])));
  H.ok(await C.post('WAREHOUSE',res+'/'+id+'/release',{expectedVersion:'2',reason:'REPLAN'}));
  const v=H.ok(await C.get('WAREHOUSE',wh+'/dispatch-sources/'+id)).item;
  assert.deepEqual([v.dispatchedBaseQtyE3,v.heldBaseQtyE3,v.releasedBaseQtyE3],['2000','0','5000']);assert.equal(H.ok(await C.get('WAREHOUSE',wh+'/reservation-sources/'+ln)).item.remainingBaseQtyE3,'5000');
  const released=await held(so,ln,5000);H.ok(await C.post('WAREHOUSE',res+'/'+released+'/release',{expectedVersion:'2',reason:'REPLAN'}));
  assert.equal(H.ok(await C.get('WAREHOUSE',wh+'/dispatches/'+partial.dispatchId)).item.status,'IN_TRANSIT');
 });
 await t.test('[示例] three independent reservations share one real 1-cent layer: 0,1,0 only the middle one has a positive journal',async()=>{
  const tiny=await stock(C,ep,p,materials,'尾差',3000,7,'33'),zs=[];
  for(let j=0;j<3;j++){const [so,ln]=await newOrder(3+j,1000),h=await held(so,ln,1000),v=H.ok(await C.get('WAREHOUSE',wh+'/dispatch-sources/'+h)).item,a=v.allocations[0];assert.equal(a.layerId,tiny.layerId);
   zs.push(H.ok(await C.post('DUAL',res+'/'+h+'/dispatch',req(0,1000,[pick(1,a,1000)]))).dispatchId);}
  const z=await db.read(sql`SELECT m.dispatch_id,m.cost_cents,m.after_cost,t.id AS transit_id,p.event_kind,(SELECT COUNT(*) FROM journal_event j WHERE j.posting_id=p.id) AS journals,(SELECT COUNT(*) FROM journal_line j WHERE j.posting_id=p.id) AS entries FROM stock_out_move m JOIN stock_dispatch d ON d.id=m.dispatch_id JOIN transit_line t ON t.move_id=m.id JOIN posting_event p ON p.id=d.posting_id WHERE m.layer_id=${tiny.layerId} ORDER BY m.layer_seq`);
  assert.deepEqual(z.map(v=>v.dispatch_id),zs);assert.deepEqual(z.map(v=>[Number(v.cost_cents),Number(v.after_cost),Number(v.journals),Number(v.entries)]),[[0,0,0,0],[1,1,1,2],[0,1,0,0]]);assert(z.every(v=>v.transit_id&&v.event_kind==='STOCK_DISPATCH_POSTED'));
 });
 await t.test('[示例] two independent connections: overlapping same-key dispatch during original verification, then retry with lost reply',async()=>{
  const [so,ln]=await newOrder(8,1000),r=await held(so,ln,1000),v=H.ok(await C.get('DUAL',wh+'/dispatch-sources/'+r)).item,cmd=req(0,1000,[pick(1,v.allocations[0],1000)]),path=res+'/'+r+'/dispatch',key=u(),peer=await H.endpoint(AuthSessions.fixture(fixture.fork(),CONFIRM,rate,clk),store);
  const proto=Object.getPrototypeOf(store),read=proto.readVerified;let fired=false,other;
  try{proto.readVerified=async function(...args){const bytes=await read.apply(this,args);if(this===store&&!fired){fired=true;other=H.ok(await C.post('DUAL',path,cmd,key,'MINI',peer));}return bytes;};
   const outer=H.ok(await C.post('DUAL',path,cmd,key));assert(fired);assert.equal(outer.replayed,true);assert.equal(other.replayed,false);assert.equal(outer.dispatchId,other.dispatchId);
  }finally{proto.readVerified=read;await peer.app.close();}
  const replay=await measure(db,()=>C.post('DUAL',path,cmd,key),{store});assert.equal(H.ok(replay.response).dispatchId,other.dispatchId);assert.equal(replay.metrics.transactions,1);assert.equal(replay.metrics.ledgerBuilds,1);assert.equal(replay.metrics.originals,0);assert.equal(replay.metrics.writes,0);assert.equal((await db.read(sql`SELECT COUNT(*) AS n FROM stock_dispatch WHERE reservation_id=${r}`))[0].n.toString(),'1');
  await H.expect(C.post('DUAL',path,req(0,500,[pick(1,v.allocations[0],500)]),key),409);t.diagnostic('[示例] '+db.dialect+' idempotent replay: '+JSON.stringify(replay.metrics));
 });
 await t.test('[示例] independent worker, expiry & rollback, transaction interruptions at each stage, concurrent release',async()=>{
  const [so,ln]=await newOrder(9,1000),rr=await held(so,ln,1000),url=wh+'/dispatch-sources/'+rr,v=H.ok(await C.get('DUAL',url)).item,peer=await H.endpoint(AuthSessions.fixture(fixture.fork(),CONFIRM,rate,clk),store);
  try{await boundaries(t,{db,C,svc,store,tokens,w,pid,rid:rr,source:url,path:res+'/'+rr+'/dispatch',cmd:req(0,1000,[pick(1,v.allocations[0],1000)]),clk,peer,release:async endpoint=>H.ok(await C.post('WAREHOUSE',res+'/'+rr+'/release',{expectedVersion:'2',reason:'REPLAN'},u(),'MINI',endpoint))});}finally{await peer.app.close();}
 });
 await t.test('[示例] different reservations/keys on same cost layer, then confirmation races an unrelated dispatch',async()=>{
  const peer=await H.endpoint(AuthSessions.fixture(fixture.fork(),CONFIRM,rate,clk),store);try{await sharedLayerRace({db,C,store,peer,wh,res,newOrder,held,pick,req});}finally{await peer.app.close();}
 });
 await t.test('[示例] 513 ordinary one-unit shipments reuse four originals: complete, ordered offline manifest across pages',async()=>{
  const [so,ln]=await newOrder(24,513),r=await held(so,ln,513),s=H.ok(await C.get('WAREHOUSE',wh+'/dispatch-sources/'+r)).item,l=s.allocations[0],seen=new Set();
  for(let i=0;i<513;i++){const row=H.ok(await C.post('DUAL',res+'/'+r+'/dispatch',req(i,1,[pick(1,l,1)])));assert.equal(row.dispatchVersion,String(i+1));seen.add(row.dispatchId);}
  const actual=await buildEvidenceManifest(db,store,CONFIRM),refs=actual.dispatchProofBindings.filter(z=>seen.has(z.dispatchId));assert.equal(seen.size,513);assert.equal(refs.length,2052);assert.equal(new Set(refs.map(a=>a.attachmentId)).size,4);assert.equal(new Set(refs.map(a=>a.moveId+':'+a.slot)).size,2052);
  const pairs=actual.dispatchProofBindings.map(a=>a.moveId+':'+a.slot);assert.deepEqual(pairs,[...pairs].sort());assert.equal(H.ok(await C.get('WAREHOUSE',wh+'/dispatch-sources/'+r)).item.status,'FULLY_DISPATCHED');
 });
 await t.test('[示例] absent fixture original prevents a new dispatch without creating or releasing anything; earlier exact receipt remains readable',async()=>{
  const [so,ln]=await newOrder(11,1000),r=await held(so,ln,1000),url=wh+'/dispatch-sources/'+r,v=H.ok(await C.get('WAREHOUSE',url)).item,cmd=req(0,1000,[pick(1,v.allocations[0],1000)]),man=await buildEvidenceManifest(db,store,CONFIRM),title=man.objects.find(x=>x.id===materials.title.id),root=store.fixtureRootForTests(),src=join(root,title.objectKey),temp=src+'.simulated-offline';
  const before=await tally();await rename(src,temp);try{await H.expect(C.post('DUAL',res+'/'+r+'/dispatch',cmd),503);assert.deepEqual(await tally(),before);assert.equal(H.ok(await C.get('WAREHOUSE',url)).item.heldBaseQtyE3,'1000');const old=H.ok(await C.post('DUAL',res+'/'+rid+'/dispatch',body,initialKey));assert.equal(old.dispatchId,sent);assert.equal(old.replayed,true);}finally{await rename(temp,src);}
  H.ok(await C.post('WAREHOUSE',res+'/'+r+'/release',{expectedVersion:'2',reason:'REPLAN'}));
 });
 await t.test('[示例] source employee leaves after sale approval: historical identities retained; live newly disallowed shelf policy freezes, never silently releases, its holds',async()=>{
  const [so,ln]=await newOrder(10,2000),r=await held(so,ln,2000),url=wh+'/dispatch-sources/'+r,path=res+'/'+r+'/dispatch',v=H.ok(await C.get('WAREHOUSE',url)).item,cmd=req(0,1000,[pick(1,v.allocations[0],1000)]);
  const counts=await tally();await db.transaction(tx=>tx.execute(sql`UPDATE app_user SET enabled=0 WHERE org_id=${p.org} AND id=${p.user.SALESPERSON}`));
  const key=u();const first=H.ok(await C.post('DUAL',path,cmd,key));assert.equal(first.dispatchedBaseQtyE3,'1000');await H.expect(C.get('SALESPERSON',url),401);
  const pp=H.ok(await C.post('OWNER',pol,{expectedVersion:'1',state:'DISABLED',minimumRemainingDays:null,maxHoldMinutes:null,validUntilExclusive:null,basisReference:null}));H.ok(await C.post('DUAL',pol+'/'+pp.id+'/approve',{expectedVersion:'1'}));
  const remain=H.ok(await C.get('WAREHOUSE',url)).item;assert.equal(remain.policyState,'REVIEW_REQUIRED');assert.equal(remain.heldBaseQtyE3,'1000');await H.expect(C.post('DUAL',path,req(1,1000,[pick(1,v.allocations[0],1000)])),422);
  assert.equal(H.ok(await C.post('DUAL',path,cmd,key)).dispatchId,first.dispatchId);const after=await tally();assert.equal(after.ap,counts.ap);assert.equal(after.transit,counts.transit+1000n);assert.equal(after.stock,counts.stock-1000n);assert.equal(after.ar,0n);
 });
 await t.test('[示例] offline 18→18 restore: identical actual transit, original IDs and bytes, separate login and both schema mismatch directions',async()=>{
  await ep.app.close();ep=null;const manifest18=await buildEvidenceManifest(db,store,CONFIRM),balances=await tally();
  assert.equal(manifest18.format,'XPH_EVIDENCE_V4');assert(manifest18.dispatchProofBindings.length>2048);assert(manifest18.titleProofBindings.length>=3);
  const sealed=async d=>(await d.read(sql`SELECT p.id AS posting_id,d.id AS dispatch_id,d.request_hash,m.id AS move_id,t.id AS transit_id,m.layer_id,m.qty_e3,m.cost_cents FROM stock_dispatch d JOIN posting_event p ON p.id=d.posting_id JOIN stock_out_move m ON m.dispatch_id=d.id JOIN transit_line t ON t.move_id=m.id ORDER BY d.id,m.position`)).map(x=>Object.fromEntries(Object.entries(x).map(([k,v])=>[k,String(v)])));
  const accounts=async target=>({balances:await tally(target),journals:(await target.read(sql`SELECT account_code,SUM(debit_cents) AS db,SUM(credit_cents) AS cr FROM journal_line GROUP BY account_code ORDER BY account_code`)).map(r=>[r.account_code,BigInt(r.db),BigInt(r.cr)]),items:(await target.read(sql`SELECT direction,COUNT(*) AS rows,SUM(original_gross_cents) AS original FROM open_item GROUP BY direction ORDER BY direction`)).map(r=>[r.direction,BigInt(r.rows),BigInt(r.original)]),openHolds:(await target.read(sql`SELECT a.reservation_id,a.position,a.qty_e3-COALESCE((SELECT SUM(m.qty_e3) FROM stock_out_move m WHERE m.reservation_id=a.reservation_id AND m.position=a.position),0) AS held FROM stock_reservation_allocation a WHERE NOT EXISTS(SELECT 1 FROM stock_reservation_event e WHERE e.reservation_id=a.reservation_id AND e.version=3) ORDER BY a.reservation_id,a.position`)).map(r=>[r.reservation_id,BigInt(r.position),BigInt(r.held)])});
  const sourceAccounts=await accounts(db);assert(sourceAccounts.openHolds.some(r=>r[2]>0n));assert.equal(sourceAccounts.journals.find(r=>r[0]==='INVENTORY_IN_TRANSIT')[1],balances.transit_cost);assert(!sourceAccounts.items.some(r=>r[0]==='AR'));const watermark=await sealed(db);const target=await fixture.cloneDatabaseForDispatchRestore(CONFIRM);let peer=null;
  try{assert.deepEqual(await sealed(target.db),watermark);assert.deepEqual(await sealed(db),watermark);assert.deepEqual(await accounts(target.db),sourceAccounts);assert.deepEqual(await tally(db),balances);
   await assert.rejects(buildEvidenceManifest(target.db,target.evidenceStore,CONFIRM));const shortened={...manifest18,dispatchProofBindings:manifest18.dispatchProofBindings.slice(0,-1)};await assert.rejects(restoreEvidenceFixture(db,store,target.db,target.evidenceStore,shortened,CONFIRM));const result=await restoreEvidenceFixture(db,store,target.db,target.evidenceStore,manifest18,CONFIRM);assert.deepEqual(result,{missingIds:[],corruptIds:[],orphanKeys:[]});
   assert.deepEqual(await accounts(target.db),sourceAccounts);assert.deepEqual(await buildEvidenceManifest(target.db,target.evidenceStore,CONFIRM),manifest18);for(const f of manifest18.objects){assert.deepEqual(await readFile(join(target.evidenceStore.fixtureRootForTests(),f.objectKey)),await readFile(join(store.fixtureRootForTests(),f.objectKey)));}
   const old=await create({throughStockReservation:true});try{const m17=await buildEvidenceManifest(old.db,old.evidenceStore,CONFIRM);await assert.rejects(restoreEvidenceFixture(old.db,old.evidenceStore,target.db,target.evidenceStore,m17,CONFIRM));await assert.rejects(restoreEvidenceFixture(db,store,old.db,old.evidenceStore,manifest18,CONFIRM));}finally{await old.close();}
   phase++;peer=await H.endpoint(AuthSessions.fixture(target.db,CONFIRM,randomBytes(32),clk),target.evidenceStore);const fresh={};await D.login(peer,p,fresh,['FINANCE']);const T=D.clients(peer,fresh),record=H.ok(await T.get('FINANCE',wh+'/dispatches/'+sent)).item;assert.equal(record.status,'IN_TRANSIT');assert.equal(record.dispatchId,sent);
  }finally{if(peer)await peer.app.close();await target.close();}
 });
 await t.test('[示例] explicit expiry wins concurrent original verification: immutable hold terminal only, no outbound posting',async()=>{
  // Reopen a fresh pair of isolated sessions after the quiescent restore
  // demonstration. No writes follow this trusted future business-time mark.
  await db.transaction(tx=>tx.execute(sql`UPDATE app_user SET enabled=1 WHERE org_id=${p.org} AND id=${p.user.SALESPERSON}`));phase++;svc=AuthSessions.fixture(db,CONFIRM,rate,clk);ep=await H.endpoint(svc,store);await D.login(ep,p,tokens,roles);C=D.clients(ep,tokens);
  const term=H.ok(await C.post('OWNER',pol,{expectedVersion:'2',state:'ACTIVE',minimumRemainingDays:0,maxHoldMinutes:120,validUntilExclusive:D.day(30),basisReference:'RSV-POL-2026-000003'}));H.ok(await C.post('DUAL',pol+'/'+term.id+'/approve',{expectedVersion:'2'}));
  const [so,ln]=await newOrder(25,5),h=await held(so,ln,5,'3');await expiryRace({db,C,store,pid,w,wh,res,peerSession:AuthSessions.fixture(fixture.fork(),CONFIRM,rate,clk),tokens,rid:h,pick,req});
 });
 await t.test('[示例] existing zero-cost dispatch and >2048 physical evidence references survive exact 18→19 without automatic recognition; actual source pages',async()=>{
  const before=await buildEvidenceManifest(db,store,CONFIRM),zero=await db.read(sql`SELECT id FROM stock_dispatch WHERE cost_cents=0 ORDER BY id`);assert(zero.length>=2);assert(before.dispatchProofBindings.length>2048);
  const oldIds=(await db.read(sql`SELECT id FROM stock_dispatch ORDER BY id`)).map(r=>r.id);
  await fixture.migrate({throughDeliverySignature:true});phase++;await D.login(ep,p,tokens,roles);
  const after=await buildEvidenceManifest(db,store,CONFIRM);assert.equal(after.schema.length,19);assert.deepEqual(after.schema.slice(0,18),before.schema);
  for(const k of ['objects','bindings','titleProofBindings','dispatchProofBindings'])assert.deepEqual(after[k],before[k]);
  assert.deepEqual((await db.read(sql`SELECT id FROM stock_dispatch ORDER BY id`)).map(r=>r.id),oldIds);
  assert.equal((await db.read(sql`SELECT COUNT(*) AS n FROM receivable_open_item`))[0].n.toString(),'0');
  for(const r of zero){const source=H.ok(await C.get('WAREHOUSE',wh+'/signature-sources/'+r.id)).item;assert.equal(source.signedBaseQtyE3,'0');assert.equal(source.status,'IN_TRANSIT');}
  const sample=H.ok(await C.get('WAREHOUSE',wh+'/signature-sources/'+zero[0].id)).item;
  const request=H.ok(await C.post('WAREHOUSE',wh+'/dispatches/'+sample.id+'/signatures',{expectedSettlementVersion:'0',actualReceiptDate:sample.dispatchBusinessDay,proofKind:'MANUAL_CUSTOMER_ACK',proofReference:'POD-MAN-2026-000098',acceptedAllocations:[{transitLineId:sample.allocations[0].transitLineId,acceptedBaseQtyE3:'1'}]}));assert.equal(request.status,'PENDING');
  const actual=H.ok(await C.get('WAREHOUSE',wh+'/signature-sources/'+sample.id)).item;assert.equal(actual.pendingRequests,1);
  const metrics={};for(const limit of [1,50,200]){const p=await measure(db,()=>C.get('WAREHOUSE',wh+'/signature-sources?limit='+limit));const page=H.ok(p.response);assert.equal(page.total,String(oldIds.length));assert.equal(page.items.length,limit);assert.equal(p.metrics.writes,0);assert(p.metrics.queries<=40);metrics[limit]=p.metrics;if(limit===200){const next=H.ok(await C.get('WAREHOUSE',wh+'/signature-sources?limit=200&after='+page.items.at(-1).id));assert.equal(next.items.length,200);assert.equal(new Set([...page.items,...next.items].map(x=>x.id)).size,400);}}
  assert(metrics[200].queries<=metrics[1].queries+8);t.diagnostic('[示例] '+db.dialect+' real source pages 513+ with pending event '+JSON.stringify(metrics));
 });
 await t.test('[示例] actual 513+ old dispatch sources migrate 19→20 and remain fully queryable as unconfirmed outcomes',async()=>{
  const before=await buildEvidenceManifest(db,store,CONFIRM),oldIds=(await db.read(sql`SELECT id FROM stock_dispatch ORDER BY id`)).map(r=>r.id);assert(oldIds.length>513);assert.equal(before.schema.length,19);
  await fixture.migrate({throughRejectedReturn:true});phase++;await D.login(ep,p,tokens,roles);const after=await buildEvidenceManifest(db,store,CONFIRM);assert.equal(after.schema.length,20);assert.deepEqual(after.schema.slice(0,19),before.schema);for(const k of ['objects','bindings','titleProofBindings','dispatchProofBindings'])assert.deepEqual(after[k],before[k]);
  const counts=await db.read(sql`SELECT (SELECT COUNT(*) FROM transit_outcome_guard) AS guards,(SELECT COUNT(*) FROM transit_outcome_order) AS outcomes,(SELECT COUNT(*) FROM rejected_return_posting) AS returns`);assert.equal(String(counts[0].guards),String(oldIds.length));assert.equal(String(counts[0].outcomes),'0');assert.equal(String(counts[0].returns),'0');
  const metrics={};for(const limit of [1,50,200]){const result=await measure(db,()=>C.get('WAREHOUSE',wh+'/refusal-sources?limit='+limit));const page=H.ok(result.response);assert.equal(page.total,String(oldIds.length));assert.equal(page.items.length,limit);assert.equal(result.metrics.writes,0);assert(result.metrics.queries<=40);assert(page.items.every(r=>r.resolutionVersion==='0'&&r.rejectedBaseQtyE3==='0'&&r.returnedBaseQtyE3==='0'));metrics[limit]=result.metrics;if(limit===200){const next=H.ok(await C.get('WAREHOUSE',wh+'/refusal-sources?limit=200&after='+page.items.at(-1).id));assert.equal(next.items.length,200);assert.equal(new Set([...page.items,...next.items].map(r=>r.id)).size,400);}}
  assert(metrics[200].queries<=metrics[1].queries+8);t.diagnostic('[示例] '+db.dialect+' real 020 refusal source pages 513+ '+JSON.stringify(metrics));
 });
}
