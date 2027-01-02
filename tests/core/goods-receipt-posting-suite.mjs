import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {Buffer} from 'node:buffer';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {AuthSessions,ACTION_CODES,definition,sql,fieldBigInt,buildEvidenceManifest,restoreEvidenceFixture,GoodsReceiptPosting,recordFoundationPosting} from '../../packages/db/dist/index.js';
import {allocateGoodsReceipt,GoodsAllocationError} from '../../packages/domain/dist/index.js';
import {featureFixtureHelpers as H} from './purchase-order-suite.mjs';
import {goodsReceiptFixtureHelpers as D} from './receipt-disposition-suite.mjs';
const CONFIRM='ISOLATED_TEST_ONLY',u=()=>randomUUID(),MAX=9223372036854775807n;
const raw=q=>({sqlite:q,postgres:q,values:[]});
const root=(p,w)=>'/api/v1/core/projects/'+p+'/warehouses/'+w;
const query=async(db,q)=>db.read(raw(q));
const stable=x=>JSON.stringify(x,(_k,v)=>typeof v==='bigint'?v.toString():v);
const snapshot=async(db,tables)=>Promise.all(tables.map(async t=>(await query(db,'SELECT * FROM '+t)).map(stable).sort()));
const OLD=['posting_event','journal_event','journal_line','idempotency','outbox'];
const NEW=['goods_receipt','goods_receipt_source_guard','cost_layer','stock_move','open_item'];
const BOTH=[...OLD,...NEW];
const n=(row,key)=>fieldBigInt(row[key]);
function noMoney(x){if(x&&typeof x==='object')for(const [k,v] of Object.entries(x)){assert(!/(price|cost|cents|amount|tax|proof|attachment|token|objectKey)/i.test(k),'unexpected private field '+k);noMoney(v);}}
export function runAllocationTests(){
  const calc=({Q,G,N,q0,q,basis='GROSS_CENTS'})=>allocateGoodsReceipt({approvedQty:Q,gross:G,net:N,tax:G-N,previousQty:q0,qty:q,basis});
  assert.throws(()=>calc({Q:1000n,G:1n,N:1n,q0:0n,q:1n}),e=>e instanceof GoodsAllocationError&&e.code==='ZERO_VALUE');
  assert.throws(()=>calc({Q:2n,G:2n,N:1n,q0:1n,q:1n,basis:'NET_CENTS'}),e=>e instanceof GoodsAllocationError&&e.code==='ZERO_VALUE');
  // Naive independent quantity rounding makes net share larger than gross for some intervals.
  const tiny=calc({Q:3n,G:4n,N:3n,q0:1n,q:1n});
  assert(tiny.tax>=0n);
  const g=MAX-129n,nv=MAX/2n+117n,q=MAX/3n;
  const a=calc({Q:MAX,G:g,N:nv,q0:0n,q,basis:'NET_CENTS'}),b=calc({Q:MAX,G:g,N:nv,q0:q,q:MAX-q,basis:'NET_CENTS'});
  assert.equal(a.gross+b.gross,g);assert.equal(a.net+b.net,nv);assert.equal(a.tax+b.tax,g-nv);
  for(let Q=1n;Q<=10n;Q++)for(let G=1n;G<13n;G++)for(let N=1n;N<=G;N++){
    let prev=0n,sg=0n,sn=0n,st=0n;
    for(let i=1n;i<=Q;i++){try{const x=calc({Q,G,N,q0:prev,q:i-prev});sg+=x.gross;sn+=x.net;st+=x.tax;prev=i;}catch(e){assert(e instanceof GoodsAllocationError&&e.code==='ZERO_VALUE');}}
    if(prev===Q){assert.equal(sg,G);assert.equal(sn,N);assert.equal(st,G-N);}
    else { // trailing quantity may carry no additional cent: contract keeps it waiting, not free.
      assert.equal(sg,G);assert.equal(sn,N);
    }
  }
}
async function addPoster(db,p,role){
  await db.transaction(async tx=>{
    await tx.execute(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${p.org},${p.user[role]},'WAREHOUSE')`);
    await tx.execute(sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${p.org},${p.user[role]},'WAREHOUSE',${p.project.p1})`);
    await tx.execute(sql`INSERT INTO warehouse_member(org_id,user_id,role_code,warehouse_id) VALUES(${p.org},${p.user[role]},'WAREHOUSE',${p.warehouse.w1})`);
  });
}
async function po(C,p,qty,price,tax='0'){
  const path=H.base(p.project.p1),b=H.po(p,{lines:[{skuId:p.sku.k1,unitId:p.unit.kg1,expectedUnitVersion:'1',qtyE3:String(qty),purchasePriceE4:String(price),taxRateBps:tax,expectedManufacturerId:p.manufacturer.m1}]});
  const a=H.receive(await C.post('PURCHASER',path,b),1,1,'CREATED','DRAFT');
  H.receive(await C.post('PURCHASER',path+'/'+a.id+'/submit',{expectedVersion:'1'},u(),'MINI'),2,1,'SUBMIT','SUBMITTED');
  H.receive(await C.post('OWNER',path+'/'+a.id+'/approve',{expectedVersion:'2'}),3,1,'APPROVE','APPROVED');
  const x=H.ok(await C.get('WAREHOUSE',root(p.project.p1,p.warehouse.w1)+'/receipt-sources/'+a.id));
  return {id:a.id,project:p.project.p1,warehouse:p.warehouse.w1,source:x.lines[0],supplierId:b.supplierId,cv:x.approvedContentVersion};
}
async function approve(C,a,qty,target,refs,title,policy='1'){
  const d=D.receive(await D.begin(C,a,D.input(a,qty,target,refs,policy)),1,'SUBMITTED');
  D.receive(await D.decide(C,a,d,'quality-review','ADMIN',D.qualityBody(1),u(),'MINI'),2,'QUALITY_REVIEWED');
  D.receive(await D.decide(C,a,d,'finance-review','FINANCE',D.financeBody(2,title)),3,'FINANCE_REVIEWED');
  return D.receive(await D.decide(C,a,d,'approve','OWNER',{expectedVersion:'3'},u(),'MINI'),4,'APPROVED');
}
const request=(d,qty,before=0)=>({dispositionId:d.id,expectedApprovalVersion:d.version,qtyE3:String(qty),expectedPostedQtyE3:String(before)});
function checkPosting(db,receipt,expected){
  return db.transaction(async tx=>{
    const g=(await tx.query(sql`SELECT * FROM goods_receipt WHERE id=${receipt.receiptId}`))[0];
    assert.equal(g.posting_id,receipt.postingId);
    for(const [k,v] of Object.entries(expected))assert.equal(n(g,k),BigInt(v),k);
    const layer=(await tx.query(sql`SELECT * FROM cost_layer WHERE posting_id=${g.posting_id}`))[0];
    const move=(await tx.query(sql`SELECT * FROM stock_move WHERE posting_id=${g.posting_id}`))[0];
    const ap=(await tx.query(sql`SELECT * FROM open_item WHERE posting_id=${g.posting_id}`))[0];
    const journal=await tx.query(sql`SELECT * FROM journal_line WHERE posting_id=${g.posting_id} ORDER BY line_no`),je=(await tx.query(sql`SELECT * FROM journal_event WHERE posting_id=${g.posting_id}`))[0];
    const event=(await tx.query(sql`SELECT * FROM posting_event WHERE id=${g.posting_id}`))[0];
    assert.equal(event.event_kind,'GOODS_RECEIPT_POSTED');assert.equal(event.occurrence,g.id);assert.equal(g.bucket,move.bucket);assert.equal(g.bucket,layer.bucket);
    assert.equal(n(layer,'qty_e3'),n(g,'qty_e3'));assert.equal(n(move,'qty_e3'),n(g,'qty_e3'));assert.equal(n(move,'cost_cents'),n(g,'cost_cents'));assert.equal(n(ap,'original_gross_cents'),n(g,'gross_cents'));
    assert.equal(ap.due_date,null);assert.equal(ap.due_date_state,'UNCONFIRMED');assert.equal(ap.direction,'AP');assert.equal(n(je,'total_cents'),n(g,'gross_cents'));
    assert.equal(journal.reduce((z,r)=>z+n(r,'debit_cents'),0n),n(g,'gross_cents'));assert.equal(journal.reduce((z,r)=>z+n(r,'credit_cents'),0n),n(g,'gross_cents'));
    assert.equal(journal.length,g.cost_basis==='NET_CENTS'&&n(g,'tax_cents')>0n?3:2);
    assert.equal(journal[0].account_code,'INVENTORY_ASSET');assert.equal(journal.at(-1).account_code,'ACCOUNTS_PAYABLE');
    assert.equal(n(journal[0],'debit_cents'),n(g,'cost_cents'));return {g,layer,move,ap};
  });
}
export async function runGoodsSuite(t,fixture,createFixture){
  const {db,evidenceStore:store}=fixture,p=H.plan(),rate=randomBytes(32),tokens={},clock=Date.now(),svc=AuthSessions.fixture(db,CONFIRM,rate,()=>clock);
  let ep,other,C,A,Bc,Qc,title,refs,subject,factory,old,gotA,gotB,gotC,tinySource,manifest;
  const peers=[],base=root(p.project.p1,p.warehouse.w1),sources=base+'/goods-receipt-sources',receipts=base+'/goods-receipts',layers=base+'/inventory-layers',payables='/api/v1/core/projects/'+p.project.p1+'/payables';
  t.after(async()=>{try{if(ep)await ep.app.close();if(other)await other.app.close();for(const x of peers)await x.close();}finally{await fixture.close();}});
  await t.test('[示例] actual fresh14, exact catalog, six role two-channel sessions, genuine independent poster and no default policy',async()=>{
    const history=await db.read(sql`SELECT migration_name FROM _prisma_migrations ORDER BY migration_name`);
    assert.equal(history.length,29);assert.equal(history[28].migration_name,'20261230002900_delivery_picking_internal_trips');assert.equal(history[27].migration_name,'20261230002800_intake_source_and_confirmed_drafts');assert.equal(history[26].migration_name,'20261230002700_core_inventory_count');assert.equal(history[25].migration_name,'20261230002600_core_quarantine_recheck');assert.equal(history[24].migration_name,'20261230002500_smart_text_intake');assert.equal(history[23].migration_name,'20261230002400_delivery_price_and_order_draft');assert.equal(history[22].migration_name,'20261230002300_core_invoice_matching_project_ledger');assert.equal(history[21].migration_name,'20261230002200_core_cash_registration_allocation');assert.equal(history[20].migration_name,'20261230002100_core_signed_return_and_red_correction');assert.equal(history[19].migration_name,'20261230002000_core_delivery_reject_return_quarantine');assert.equal(history[18].migration_name,'20261230001900_core_delivery_signature_receivable');assert.equal(history[16].migration_name,'20261230001700_core_stock_reservation');assert.equal(history[17].migration_name,'20261230001800_core_stock_dispatch_transit');assert.equal(history[15].migration_name,'20261230001600_core_manual_sales_order');assert.equal(history[14].migration_name,'20261230001500_core_customer_grade');assert.equal(history[13].migration_name,'20261230001400_core_goods_receipt_posting');
    assert.deepEqual((await db.read(sql`SELECT code FROM permission ORDER BY code`)).map(r=>r.code),[...ACTION_CODES].sort());
    assert.deepEqual((await db.read(sql`SELECT role_code,permission_code FROM role_permission ORDER BY role_code,permission_code`)).map(r=>r.role_code+':'+r.permission_code),ACTION_CODES.flatMap(a=>definition(a).roles.map(r=>r+':'+a)).sort());
    await H.seed(db,p);await addPoster(db,p,'DUAL');await addPoster(db,p,'BUYER2');await H.credentials(db,p);await H.seedPosting(db,p);old=await snapshot(db,OLD);
    ep=await H.endpoint(svc,store);other=await H.endpoint(AuthSessions.fixture(fixture.fork(),CONFIRM,rate,()=>clock),store);await D.login(ep,p,tokens,['OWNER','DUAL','FINANCE','ADMIN','WAREHOUSE','PURCHASER','SALESPERSON','BUYER2','MIXED','FOREIGN_OWNER','ONLY_PROJECT']);
    C=D.clients(ep,tokens);assert.equal(H.ok(await C.get('WAREHOUSE',receipts)).total,'0');
    assert.equal(H.ok(await C.get('OWNER',payables)).total,'0');
    await H.expect(C.get('SALESPERSON',layers),404);
    await H.expect(C.get('WAREHOUSE',payables),404);
    await D.approvePolicy(C,p);
    subject=await D.evidence(C,ep,p,'SUPPLIER_BUSINESS_LICENSE');factory=await D.evidence(C,ep,p,'MANUFACTURER_SC_LICENSE');title=await D.upload(C,ep,p);
    refs=[subject.ref,factory.ref];assert.deepEqual(await snapshot(db,OLD),old);
  });
  await t.test('[示例] actual A10×2, B10×3, C5×1 approved purchase/arrival/D2 independently; no premature accounting',async()=>{
    for(const [tag,qty,price,target] of [['A',10000n,20000n,'READY_OWNED_QUALIFIED'],['B',10000n,30000n,'READY_OWNED_QUALIFIED'],['C',5000n,10000n,'READY_OWNED_QUARANTINE']]){
      const batchNo='[示例]GR-'+tag,order=await po(C,p,qty,price),arr=await D.arrival(C,p,order,String(qty),String(qty),'0',{batchNo});
      const report=tag==='C'?null:await D.evidence(C,ep,p,'BATCH_INSPECTION_REPORT',{extra:{batchNo}});
      const d=await approve(C,arr,qty,target,[...refs,...(report?[report.ref]:[])],title);
      if(tag==='A')A=d;else if(tag==='B')Bc=d;else Qc=d;
    }
    assert.deepEqual(await snapshot(db,OLD),old);for(const tbl of NEW)assert.equal(n((await query(db,'SELECT COUNT(*) AS n FROM '+tbl))[0],'n'),0n);
    const source=H.ok(await C.get('WAREHOUSE',sources+'/'+A.id,'MINI'));assert.equal(source.approvedQtyE3,'10000');assert.equal(source.remainingQtyE3,'10000');assert.equal(source.currentReadinessNotEvaluated,true);noMoney(source);
    for(const role of ['OWNER','FINANCE','ADMIN','WAREHOUSE','PURCHASER'])for(const ch of ['WEB','MINI'])noMoney(H.ok(await C.get(role,sources+'/'+A.id,ch)));
    for(const r of ['FOREIGN_OWNER','SALESPERSON','MIXED','ONLY_PROJECT'])await H.expect(C.get(r,sources+'/'+A.id,'MINI'),404);
    await H.expect(C.get('WAREHOUSE',root(p.project.p1,p.warehouse.w2)+'/goods-receipt-sources/'+A.id),404);
  });
  await t.test('[示例] actual atomic 25 units/5500 cents; 20 historical qualified and 5 quarantined; no double post',async()=>{
    for(const r of ['WAREHOUSE','OWNER','ADMIN','FINANCE','PURCHASER','MIXED','FOREIGN_OWNER'])await H.expect(C.post(r,receipts,request(A,10000),u(),'MINI'),404);
    const k=u();await H.expect(C.post('DUAL',receipts,request(A,10001)),422);assert.deepEqual(await snapshot(db,OLD),old);
    gotA=H.ok(await C.post('DUAL',receipts,request(A,10000),k,'WEB'));noMoney(gotA);
    const replay=H.ok(await C.post('DUAL',receipts,request(A,10000),k,'MINI'));assert.equal(replay.replayed,true);assert.equal(replay.postingId,gotA.postingId);
    await H.expect(C.post('DUAL',receipts,request(A,9999),k),409);await H.expect(C.post('DUAL',receipts,request(A,1)),409);
    gotB=H.ok(await C.post('BUYER2',receipts,request(Bc,10000),u(),'MINI'));gotC=H.ok(await C.post('DUAL',receipts,request(Qc,5000),u(),'WEB'));
    assert.equal(gotA.bucket,'QUALIFIED');assert.equal(gotB.bucket,'QUALIFIED');assert.equal(gotC.bucket,'QUARANTINE');
    for(const [r,qty,value] of [[gotA,10000,2000],[gotB,10000,3000],[gotC,5000,500]])await checkPosting(db,r,{qty_e3:qty,gross_cents:value,net_cents:value,tax_cents:0,cost_cents:value});
    assert.equal(n((await query(db,'SELECT SUM(qty_e3) AS n FROM stock_move'))[0],'n'),25000n);
    assert.equal(n((await query(db,'SELECT SUM(cost_cents) AS n FROM cost_layer'))[0],'n'),5500n);
    assert.equal(n((await query(db,'SELECT SUM(original_gross_cents) AS n FROM open_item'))[0],'n'),5500n);
    const prior=await snapshot(db,OLD);for(let i=0;i<old.length;i++)for(const row of old[i])assert(prior[i].includes(row));
    const source=H.ok(await C.get('WAREHOUSE',sources+'/'+A.id));assert.equal(source.postedQtyE3,'10000');assert.equal(source.remainingQtyE3,'0');
    const last=H.ok(await C.get('WAREHOUSE',receipts+'/'+gotA.receiptId));noMoney(last);
    for(const r of ['OWNER','FINANCE','WAREHOUSE'])for(const ch of ['WEB','MINI']){
      const detail=H.ok(await C.get(r,layers+'/'+gotA.layerId,ch)),list=H.ok(await C.get(r,layers,ch)),layer=list.items.find(x=>x.id===gotA.layerId);
      assert(layer);
      for(const row of [detail,layer]){
        assert.equal(row.quantityE3,'10000');assert.equal(row.currentSellabilityNotEvaluated,true);assert.equal(row.notFoodSafetyCertification,true);
        if(r==='WAREHOUSE')assert(!('costCents' in row));else assert.equal(row.costCents,'2000');
      }
    }
    for(const r of ['ADMIN','PURCHASER','SALESPERSON','FOREIGN_OWNER'])await H.expect(C.get(r,layers+'/'+gotA.layerId),404);
    for(const r of ['OWNER','FINANCE']){const ap=H.ok(await C.get(r,payables,'MINI'));assert.equal(ap.total,'3');assert.equal(ap.items.reduce((z,x)=>z+BigInt(x.originalGrossCents),0n),5500n);assert(ap.items.every(x=>x.dueDate===null&&x.dueDateState==='UNCONFIRMED'&&x.paidCents==='0'));}
    await H.expect(C.get('WAREHOUSE',payables,'MINI'),404);await H.expect(C.get('PURCHASER',payables),404);
    const paged=H.ok(await C.get('WAREHOUSE',receipts+'?limit=1'));assert.equal(paged.total,'3');assert.equal(paged.items.length,1);
    const next=H.ok(await C.get('WAREHOUSE',receipts+'?limit=2&after='+paged.items[0].id));assert.equal(next.items.length,2);assert.equal(next.total,'3');
  });
  await t.test('[示例] NET taxed exact signed-int64 cumulative partial amounts, distinct dispositions and concurrent CAS',async()=>{
    await D.approvePolicy(C,p,'1',{costBasis:'NET_CENTS'});
    const batchNo='[示例]GR-MAX',order=await po(C,p,MAX,99999n,'1300'),arr=await D.arrival(C,p,order,String(MAX),String(MAX),'0',{batchNo}),report=await D.evidence(C,ep,p,'BATCH_INSPECTION_REPORT',{extra:{batchNo}});
    const half=MAX/2n,d=await approve(C,arr,half,'READY_OWNED_QUALIFIED',[...refs,report.ref],title,'2'),d2=await approve(C,arr,MAX-half,'READY_OWNED_QUALIFIED',[...refs,report.ref],title,'2');
    const k1=u(),k2=u(),q1=request(d,half),q2=request(d2,MAX-half);
    const both=await Promise.all([C.post('DUAL',receipts,q1,k1,'MINI'),C.post('BUYER2',receipts,q2,k2,'MINI',other)]);
    assert(both.some(x=>x.status===200));assert(both.every(x=>x.status===200||x.status===409));
    const first=both[0].status===200?both[0].data:H.ok(await C.post('DUAL',receipts,q1,k1,'MINI'));
    const second=both[1].status===200?both[1].data:H.ok(await C.post('BUYER2',receipts,q2,k2,'MINI',other));
    const a=await checkPosting(db,first,{qty_e3:half}),b=await checkPosting(db,second,{qty_e3:MAX-half});
    for(const [dest,all] of [['gross_cents','po_gross_cents'],['net_cents','po_net_cents'],['tax_cents','po_tax_cents']])assert.equal(n(a.g,dest)+n(b.g,dest),n(a.g,all));
    assert.equal(n(a.g,'cost_cents'),n(a.g,'net_cents'));
    assert(n(a.g,'po_gross_cents')>9007199254740991n);
    assert.equal(n(a.g,'tax_cents')>=0n,true);assert.equal(n(b.g,'tax_cents')>=0n,true);
    await H.expect(C.post('DUAL',receipts,request(d,1,half)),422);
  });
  await t.test('[示例] zero-cent partial remains pending; verified proof corruption fails closed and preserves all books',async()=>{
    const batchNo='[示例]GR-small',order=await po(C,p,1000n,100n),arr=await D.arrival(C,p,order,'1000','1000','0',{batchNo}),report=await D.evidence(C,ep,p,'BATCH_INSPECTION_REPORT',{extra:{batchNo}});
    tinySource=await approve(C,arr,1000,'READY_OWNED_QUALIFIED',[...refs,report.ref],title,'2');
    const before=await snapshot(db,BOTH);await H.expect(C.post('DUAL',receipts,request(tinySource,1)),422);assert.deepEqual(await snapshot(db,BOTH),before);
    manifest=await buildEvidenceManifest(db,store,CONFIRM);
    const f=manifest.objects.find(o=>o.id===title.id),path=join(store.fixtureRootForTests(),f.objectKey),bytes=await readFile(path);
    await writeFile(path,Buffer.alloc(bytes.length,3));
    try{await H.expect(C.post('DUAL',receipts,request(tinySource,1000)),503);assert.deepEqual(await snapshot(db,BOTH),before);}
    finally{await writeFile(path,bytes);}
    const result=H.ok(await C.post('DUAL',receipts,request(tinySource,1000)));await checkPosting(db,result,{qty_e3:1000,gross_cents:1,net_cents:1,cost_cents:1});
  });
  await t.test('[示例] R2 causal floor of actual sealed same-PO allocations: same-day and cross-day, DB seal and final lock-out',async()=>{
    const batchNo='[示例]GR-causal-R2',order=await po(C,p,10000,20000),arr=await D.arrival(C,p,order,'10000','10000','0',{batchNo}),report=await D.evidence(C,ep,p,'BATCH_INSPECTION_REPORT',{extra:{batchNo}});
    const a=await approve(C,arr,5000,'READY_OWNED_QUALIFIED',[...refs,report.ref],title,'2');
    const b=await approve(C,arr,5000,'READY_OWNED_QUALIFIED',[...refs,report.ref],title,'2');
    // A legitimate synthetic next-day trusted clock, still inside the actual
    // approved policy and material periods. Never modify OS/client clocks.
    const midnight=Date.parse(D.day(1)+'T00:00:00+08:00'),upper=midnight+2;
    let now=upper;const service=new GoodsReceiptPosting(svc,store,()=>now);
    const mini=r=>({channel:'MINI',token:tokens[r+':MINI']});
    const post=(r,body,key=u())=>service.post(mini(r),p.project.p1,p.warehouse.w1,body,key,u());
    const k=u(),firstBody=request(a,2000),first=await post('DUAL',firstBody,k);
    await checkPosting(db,first,{qty_e3:2000,gross_cents:400});assert.equal(first.actualPostedAt,new Date(upper).toISOString());
    const after=await snapshot(db,BOTH);
    for(const earlier of [upper-1,midnight-1]){
      now=earlier;
      for(const [role,body] of [['DUAL',request(a,1000,2000)],['BUYER2',request(b,1000)]]){
        await assert.rejects(post(role,body),e=>e.statusCode===422);assert.deepEqual(await snapshot(db,BOTH),after);
      }
      const replay=await post('DUAL',firstBody,k);assert.equal(replay.postingId,first.postingId);assert.equal(replay.replayed,true);
      assert.deepEqual(await snapshot(db,BOTH),after);
    }
    // In this isolated test inject only a synthetic predecessor-time mismatch
    // into an otherwise real authorized write, maintaining timestamp/child
    // consistency; DB's actual cumulative-source seal must reject it.
    now=upper+1;const normal=db.transaction;let wrote=false,quotaRefusal=false;
    function alter(statement,replacements){
      const names=statement.sqlite.slice(statement.sqlite.indexOf('(')+1,statement.sqlite.indexOf(')')).split(','),values=[...statement.values],parts=statement.sqlite.slice(statement.sqlite.indexOf('VALUES(')+7,statement.sqlite.lastIndexOf(')')).split(',').map(x=>x.trim());
      for(const [key,value] of Object.entries(replacements)){const i=names.indexOf(key);assert(i>=0&&parts[i]==='?');const offset=parts.slice(0,i).filter(x=>x==='?').length;values[offset]=value;}
      return {...statement,values};
    }
    const forgedTime=upper-1,forgedIso=new Date(forgedTime).toISOString();
    try{
      db.transaction=function(work){return normal.call(this,tx=>{
        const execute=tx.execute;tx.execute=statement=>{
          if(statement.sqlite.startsWith('INSERT INTO goods_receipt(')){wrote=true;return execute.call(tx,alter(statement,{posted_ms:BigInt(forgedTime),posted_at:forgedIso}));}
          if(statement.sqlite.startsWith('INSERT INTO posting_event('))return execute.call(tx,alter(statement,{posted_at:forgedIso})).catch(e=>{quotaRefusal=String(e.message).includes('Invalid goods receipt allowance or exact allocation');throw e;});
          return execute.call(tx,statement);
        };
        return work(tx);
      });};
      await assert.rejects(post('DUAL',request(a,1000,2000)));assert(wrote&&quotaRefusal);assert.deepEqual(await snapshot(db,BOTH),after);
    }finally{db.transaction=normal;}
    // Equality is valid. No default global clock floor or hidden cost reallocation.
    now=upper;const equal=await post('DUAL',request(a,1000,2000));assert.equal(equal.actualPostedAt,first.actualPostedAt);
    await checkPosting(db,equal,{qty_e3:1000,gross_cents:200});
    // During the outer lock-free verification, another real same-line
    // disposition posts at a later trusted moment on a separate DB handle.
    // Distinct disposition CAS alone cannot detect this chronological dependency.
    const nextSvc=new GoodsReceiptPosting(AuthSessions.fixture(fixture.fork(),CONFIRM,rate,()=>clock),store,()=>upper+1);
    const proto=Object.getPrototypeOf(store),real=proto.readVerified;let hit=false,inner=null;
    try{
      proto.readVerified=async function(...args){const bytes=await real.apply(this,args);if(this===store&&!hit){hit=true;inner=await nextSvc.post(mini('BUYER2'),p.project.p1,p.warehouse.w1,request(a,2000,3000),u(),u());}return bytes;};
      await assert.rejects(post('DUAL',request(b,2500)),e=>e.statusCode===422);
      assert(hit&&inner);
      const rows=await db.read(sql`SELECT qty_e3 FROM goods_receipt WHERE disposition_id=${b.id}`);assert.deepEqual(rows,[]);
      await checkPosting(db,inner,{qty_e3:2000,gross_cents:400});
    }finally{proto.readVerified=real;}
    now=upper+1;const resumed=await post('BUYER2',request(b,5000));assert.equal(resumed.actualPostedAt,new Date(upper+1).toISOString());
    await checkPosting(db,resumed,{qty_e3:5000,gross_cents:1000});
    const posted=await db.read(sql`SELECT qty_e3,gross_cents FROM goods_receipt WHERE po_id=${order.id}`);
    assert.equal(posted.reduce((z,x)=>z+n(x,'qty_e3'),0n),10000n);assert.equal(posted.reduce((z,x)=>z+n(x,'gross_cents'),0n),2000n);
  });
  await t.test('[示例] current four-party authorization, trusted time, two-handle CAS and DB seal fault containment',async()=>{
    const batchNo='[示例]GR-fault',order=await po(C,p,10000,20000),arr=await D.arrival(C,p,order,'10000','10000','0',{batchNo}),report=await D.evidence(C,ep,p,'BATCH_INSPECTION_REPORT',{extra:{batchNo}});
    const d=await approve(C,arr,10000,'READY_OWNED_QUALIFIED',[...refs,report.ref],title,'2'),body=request(d,5000);
    const before=await snapshot(db,BOTH);
    // Independently changing each actual original reviewer disables a new post.
    for(const role of ['WAREHOUSE','ADMIN','FINANCE','OWNER']){
      await db.transaction(tx=>tx.execute(sql`UPDATE app_user SET enabled=0 WHERE org_id=${p.org} AND id=${p.user[role]}`));
      try{await H.expect(C.post('DUAL',receipts,body,u(),'MINI'),422);assert.deepEqual(await snapshot(db,BOTH),before);}
      finally{await db.transaction(tx=>tx.execute(sql`UPDATE app_user SET enabled=1 WHERE org_id=${p.org} AND id=${p.user[role]}`));}
    }
    const proto=Object.getPrototypeOf(store),real=proto.readVerified;
    let changed=false;
    try{
      proto.readVerified=async function(...args){const bytes=await real.apply(this,args);if(this===store&&!changed){changed=true;await db.transaction(tx=>tx.execute(sql`UPDATE app_user SET enabled=0 WHERE org_id=${p.org} AND id=${p.user.FINANCE}`));}return bytes;};
      await H.expect(C.post('DUAL',receipts,body,u(),'MINI'),422);assert(changed);assert.deepEqual(await snapshot(db,BOTH),before);
    }finally{proto.readVerified=real;await db.transaction(tx=>tx.execute(sql`UPDATE app_user SET enabled=1 WHERE org_id=${p.org} AND id=${p.user.FINANCE}`));}
    let now=Date.now()+100,hit=false;
    const clocked=new GoodsReceiptPosting(svc,store,()=>now);
    try{
      proto.readVerified=async function(...args){const bytes=await real.apply(this,args);if(this===store&&!hit){hit=true;now-=1;}return bytes;};
      await assert.rejects(clocked.post({channel:'MINI',token:tokens['DUAL:MINI']},p.project.p1,p.warehouse.w1,body,u(),u()),e=>e.statusCode===409);
      assert(hit);assert.deepEqual(await snapshot(db,BOTH),before);
    }finally{proto.readVerified=real;}
    const earlier=new GoodsReceiptPosting(svc,store,()=>Date.now()-86400000);
    await assert.rejects(earlier.post({channel:'MINI',token:tokens['DUAL:MINI']},p.project.p1,p.warehouse.w1,body,u(),u()),e=>e.statusCode===422);
    assert.deepEqual(await snapshot(db,BOTH),before);
    // Fault injection is confined to this isolated synthetic database. The real
    // application still supplies all legitimate source/child records; perturb a
    // cumulative snapshot without altering its differences and require DB refusal.
    const normal=db.transaction;let saw=false,quotaRefusal=false;
    try{
      db.transaction=function(work){return normal.call(this,tx=>{
        const original=tx.execute;tx.execute=statement=>{
          if(statement.sqlite.startsWith('INSERT INTO goods_receipt(')){
            const names=statement.sqlite.slice(statement.sqlite.indexOf('(')+1,statement.sqlite.indexOf(')')).split(','),values=[...statement.values],parts=statement.sqlite.slice(statement.sqlite.indexOf('VALUES(')+7,statement.sqlite.lastIndexOf(')')).split(',').map(x=>x.trim());
            for(const key of ['gross_before','gross_after','net_before','net_after']){
              const i=names.indexOf(key);assert(i>=0&&parts[i]==='?');
              const offset=parts.slice(0,i).filter(x=>x==='?').length;values[offset]=BigInt(values[offset])+1n;
            }
            saw=true;return original.call(tx,{...statement,values});
          }
          if(statement.sqlite.startsWith('INSERT INTO posting_event('))return original.call(tx,statement).catch(e=>{quotaRefusal=String(e.message).includes('Invalid goods receipt allowance or exact allocation');throw e;});
          return original.call(tx,statement);
        };
        return work(tx);
      });};
      await H.expect(C.post('DUAL',receipts,body,u(),'MINI'),500);
      assert(saw&&quotaRefusal,'DB exact-allocation seal must be the rejecting boundary');assert.deepEqual(await snapshot(db,BOTH),before);
    }finally{db.transaction=normal;}
    if(db.dialect==='postgres')await db.transaction(tx=>tx.execute(raw("CREATE FUNCTION ex_gr_fail_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'example rollback'; END; $$")));
    await db.transaction(tx=>tx.execute(raw(db.dialect==='postgres'?'CREATE TRIGGER ex_gr_fail BEFORE INSERT ON outbox FOR EACH ROW EXECUTE FUNCTION ex_gr_fail_fn()':"CREATE TRIGGER ex_gr_fail BEFORE INSERT ON outbox BEGIN SELECT RAISE(ABORT,'example rollback'); END")));
    try{await H.expect(C.post('DUAL',receipts,body,u(),'MINI'),500);assert.deepEqual(await snapshot(db,BOTH),before);}
    finally{await db.transaction(async tx=>{await tx.execute(raw(db.dialect==='postgres'?'DROP TRIGGER ex_gr_fail ON outbox':'DROP TRIGGER ex_gr_fail'));if(db.dialect==='postgres')await tx.execute(raw('DROP FUNCTION ex_gr_fail_fn()'));});}
    // Both independent actors read the same D2 quantity. Only one may post.
    const one=u(),two=u(),r=await Promise.all([C.post('DUAL',receipts,body,one,'MINI'),C.post('BUYER2',receipts,body,two,'MINI',other)]);
    assert.deepEqual(r.map(x=>x.status).sort(),[200,409]);
    const ok=r.find(x=>x.status===200).data;await checkPosting(db,ok,{qty_e3:5000,gross_cents:1000});
    const old=(await db.read(sql`SELECT * FROM goods_receipt WHERE id=${ok.receiptId}`))[0],books=await snapshot(db,BOTH);
    await assert.rejects(recordFoundationPosting(db,{orgId:p.org,projectId:p.project.p1,sourceLineId:old.source_line_id,actorId:p.user.DUAL,eventKind:'FOUNDATION_TEST',occurrence:u(),expectedVersion:1,idempotencyKey:u(),businessDay:D.day(),lines:[{accountCode:'INVENTORY_ASSET',debitCents:'1',creditCents:'0'},{accountCode:'ACCOUNTS_PAYABLE',debitCents:'0',creditCents:'1'}]}));
    assert.deepEqual(await snapshot(db,BOTH),books);
    // Make the previously approved material no longer current. Existing posted
    // facts/replay remain true; the other half cannot be newly posted.
    tokens['ADMIN:WEB']=await H.login(ep,p,'ADMIN','WEB');
    H.ok(await C.post('ADMIN',report.version+'/revoke',{expectedRevision:'3',reason:'INVALIDATED'}));
    await H.expect(C.post('DUAL',receipts,request(d,5000,5000)),422);
    const winner=r[0].status===200?['DUAL',one]:['BUYER2',two];
    const replay=H.ok(await C.post(winner[0],receipts,body,winner[1],'MINI'));assert.equal(replay.postingId,ok.postingId);assert.equal(replay.replayed,true);
    assert.deepEqual(await snapshot(db,BOTH),books);
  });
  await t.test('[示例] immutable histories and actual shared-book maintenance protection: no partial removal',async()=>{
    const before=await snapshot(db,BOTH);
    for(const tr of NEW){
      await assert.rejects(db.transaction(tx=>tx.execute(raw('DELETE FROM '+tr))));
      if(tr!=='goods_receipt_source_guard')await assert.rejects(db.transaction(tx=>tx.execute(raw('UPDATE '+tr+' SET id=id'))));
    }
    if(db.dialect==='postgres')for(const tr of [...NEW,'doc_header','doc_line',...OLD])await assert.rejects(db.transaction(tx=>tx.execute(raw('TRUNCATE TABLE '+tr+' CASCADE'))));
    assert.deepEqual(await snapshot(db,BOTH),before);
  });
  await t.test('[示例] exact 15 V3 title+report references retained; cross-schema mismatch fail closed',async()=>{
    const m=await buildEvidenceManifest(db,store,CONFIRM);assert.equal(m.format,'XPH_EVIDENCE_V4');assert.equal(m.schema.length,29);assert.equal(m.schema[28].name,'20261230002900_delivery_picking_internal_trips');assert.equal(m.schema[27].name,'20261230002800_intake_source_and_confirmed_drafts');assert.equal(m.schema[26].name,'20261230002700_core_inventory_count');assert.equal(m.schema[25].name,'20261230002600_core_quarantine_recheck');assert.equal(m.schema[24].name,'20261230002500_smart_text_intake');assert.equal(m.schema[23].name,'20261230002400_delivery_price_and_order_draft');assert.equal(m.schema[22].name,'20261230002300_core_invoice_matching_project_ledger');assert.equal(m.schema[21].name,'20261230002200_core_cash_registration_allocation');assert.equal(m.schema[20].name,'20261230002100_core_signed_return_and_red_correction');assert.equal(m.schema[19].name,'20261230002000_core_delivery_reject_return_quarantine');assert.equal(m.schema[18].name,'20261230001900_core_delivery_signature_receivable');assert.equal(m.schema[16].name,'20261230001700_core_stock_reservation');assert.equal(m.schema[17].name,'20261230001800_core_stock_dispatch_transit');assert.equal(m.schema[15].name,'20261230001600_core_manual_sales_order');assert(m.titleProofBindings.some(x=>x.dispositionId===A.id&&x.attachmentId===title.id));assert(m.bindings.length>=5);
    const dst=await createFixture({throughReceiptDisposition:true});peers.push(dst);await H.seed(dst.db,p);
    await assert.rejects(restoreEvidenceFixture(db,store,dst.db,dst.evidenceStore,m,CONFIRM));
    assert.deepEqual(await buildEvidenceManifest(db,store,CONFIRM),m);
  });
}
export async function runGoodsUpgrade(t,fixture,createFixture){
  const {db,evidenceStore:store}=fixture,p=H.plan(),rate=randomBytes(32),tokens={},svc=AuthSessions.fixture(db,CONFIRM,rate);
  const base=root(p.project.p1,p.warehouse.w1),receipts=base+'/goods-receipts';let ep,C,d,title,target,te,posted,postKey,revokedOwner;
  t.after(async()=>{try{if(te)await te.app.close();if(target)await target.close();if(ep)await ep.app.close();}finally{await fixture.close();}});
  await t.test('[示例] actual nonempty 13, real four independent reviewers, title and evidence V3 same-schema restore',async()=>{
    await H.seed(db,p);await addPoster(db,p,'DUAL');await H.credentials(db,p);await H.seedPosting(db,p);
    ep=await H.endpoint(svc,store);await D.login(ep,p,tokens,['OWNER','DUAL','FINANCE','ADMIN','WAREHOUSE','PURCHASER','SALESPERSON']);C=D.clients(ep,tokens);
    // Real 011 independent preconfiguration remains disabled through upgrade.
    const f=H.ok(await C.post('OWNER','/api/v1/core/features/delivery.prices/requests',{expectedVersion:'0',state:'DISABLED',allowedRoles:[]}));
    H.ok(await C.post('DUAL','/api/v1/core/features/delivery.prices/requests/'+f.id+'/approve',{expectedVersion:'0'},u(),'MINI'));
    const disabled=H.ok(await C.get('OWNER','/api/v1/core/features/delivery.prices'));assert.equal(disabled.state,'DISABLED');assert.equal(disabled.configVersion,'1');
    revokedOwner=await H.login(ep,p,'OWNER','MINI');
    H.ok(await H.http(ep,'POST','/api/v1/auth/mini/logout',{authorization:'Bearer '+revokedOwner},{}));
    await H.expect(H.http(ep,'GET','/api/v1/auth/mini/me',{authorization:'Bearer '+revokedOwner}),401);
    await D.approvePolicy(C,p);
    const subject=await D.evidence(C,ep,p,'SUPPLIER_BUSINESS_LICENSE'),maker=await D.evidence(C,ep,p,'MANUFACTURER_SC_LICENSE'),report=await D.evidence(C,ep,p,'BATCH_INSPECTION_REPORT');
    title=await D.upload(C,ep,p);const order=await po(C,p,10000,20000),arr=await D.arrival(C,p,order,'10000','10000','0'),refs=[subject.ref,maker.ref,report.ref];
    d=await approve(C,arr,10000,'READY_OWNED_QUALIFIED',refs,title);
    await H.expect(C.post('DUAL',receipts,request(d,10000)),404);
    const m=await buildEvidenceManifest(db,store,CONFIRM);assert.equal(m.schema.length,13);assert.equal(m.format,'XPH_EVIDENCE_V3');
    assert.equal(m.titleProofBindings.length,1);
    target=await createFixture({throughReceiptDisposition:true});await H.seed(target.db,p);await H.credentials(target.db,p);
    await D.cloneEvidenceReferences(db,target.db);
    te=await H.endpoint(AuthSessions.fixture(target.db,CONFIRM,randomBytes(32)),target.evidenceStore);const tt={};await D.login(te,p,tt,['OWNER','DUAL','PURCHASER','WAREHOUSE']);
    const T=D.clients(te,tt);await D.approvePolicy(T,p);const targetPo=await po(T,p,10000,20000),targetArrival=await D.arrival(T,p,targetPo,'10000','10000','0');
    await D.cloneTitleReference(db,target.db,m.titleProofBindings[0],targetArrival);
    assert.deepEqual(await restoreEvidenceFixture(db,store,target.db,target.evidenceStore,m,CONFIRM),{missingIds:[],corruptIds:[],orphanKeys:[]});
    assert.deepEqual(await buildEvidenceManifest(target.db,target.evidenceStore,CONFIRM),m);
  });
  await t.test('[示例] actual 13→14 retains rows, all original auth versions, exact checksums and V3 reference identity',async()=>{
    // Retain actual prior data and compare every row, including identities/roles,
    // immutable PO/D1/D2 decisions, prior foundation journal and references.
    const history=await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`);
    const retained=['app_user','user_role','project_member','warehouse_member','permission','role_permission','feature_catalog','feature_flag','feature_flag_request','feature_flag_request_role','feature_flag_decision','feature_flag_revision','feature_config_event','feature_config_command','purchase_order','purchase_order_revision','purchase_order_revision_line','purchase_order_event','purchase_order_command','receipt_arrival','receipt_arrival_revision','receipt_arrival_revision_line','receipt_arrival_event','production_lot','receipt_arrival_fact','receipt_arrival_report_ref','compliance_rule_request','compliance_rule_revision','compliance_rule_decision','receipt_disposition','receipt_disposition_event','receipt_disposition_report_ref','receipt_disposition_title_proof','receipt_disposition_evidence_check','attachment','evidence_record','evidence_version','evidence_event',...OLD];
    const before=await snapshot(db,retained),m13=await buildEvidenceManifest(db,store,CONFIRM);
    await fixture.migrate();const next=await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`);
    assert.equal(next.length,14);assert.deepEqual(next.slice(0,13),history);assert.equal(next[13].migration_name,'20261230001400_core_goods_receipt_posting');
    assert.deepEqual(await snapshot(db,retained),before);await fixture.migrate();assert.deepEqual(await snapshot(db,retained),before);
    await ep.app.close();ep=await H.endpoint(svc,store);C=D.clients(ep,tokens);
    for(const r of ['OWNER','DUAL','FINANCE','ADMIN','WAREHOUSE','PURCHASER','SALESPERSON'])for(const ch of ['WEB','MINI'])assert.equal(H.ok(await C.get(r,'/api/v1/auth/'+ch.toLowerCase()+'/me',ch)).userId,p.user[r]);
    await H.expect(H.http(ep,'GET','/api/v1/auth/mini/me',{authorization:'Bearer '+revokedOwner}),401);
    const disabled=H.ok(await C.get('OWNER','/api/v1/core/features/delivery.prices'));assert.equal(disabled.state,'DISABLED');assert.equal(disabled.configVersion,'1');
    const now=await buildEvidenceManifest(db,store,CONFIRM);
    assert.equal(now.schema.length,14);assert.deepEqual(now.schema.slice(0,13),m13.schema);assert.deepEqual(now.objects,m13.objects);assert.deepEqual(now.bindings,m13.bindings);assert.deepEqual(now.titleProofBindings,m13.titleProofBindings);
    await assert.rejects(restoreEvidenceFixture(db,store,target.db,target.evidenceStore,now,CONFIRM));
    postKey=u();posted=H.ok(await C.post('DUAL',receipts,request(d,10000),postKey,'MINI'));await checkPosting(db,posted,{qty_e3:10000,gross_cents:2000,cost_cents:2000});
    // A reference restore requires a pristine target store, not copying onto
    // the already-restored 13 store. Reconstruct only actual approved reference
    // metadata in a new isolated 14 database, not a real business backup.
    await te.app.close();te=null;await target.close();target=null;
    target=await createFixture({throughGoodsReceiptPosting:true});await H.seed(target.db,p);await H.credentials(target.db,p);await D.cloneEvidenceReferences(db,target.db);
    te=await H.endpoint(AuthSessions.fixture(target.db,CONFIRM,randomBytes(32)),target.evidenceStore);const tt={};await D.login(te,p,tt,['OWNER','DUAL','PURCHASER','WAREHOUSE']);
    const T=D.clients(te,tt);await D.approvePolicy(T,p);const targetPo=await po(T,p,10000,20000),targetArrival=await D.arrival(T,p,targetPo,'10000','10000','0');
    await D.cloneTitleReference(db,target.db,now.titleProofBindings[0],targetArrival);
    assert.deepEqual(await buildEvidenceManifest(db,store,CONFIRM),now);
    assert.deepEqual(await restoreEvidenceFixture(db,store,target.db,target.evidenceStore,now,CONFIRM),{missingIds:[],corruptIds:[],orphanKeys:[]});
    assert.deepEqual(await buildEvidenceManifest(target.db,target.evidenceStore,CONFIRM),now);
    const bad=JSON.parse(JSON.stringify(now));bad.titleProofBindings[0].attachmentId=u();await assert.rejects(restoreEvidenceFixture(db,store,target.db,target.evidenceStore,bad,CONFIRM));
    assert.deepEqual(await buildEvidenceManifest(db,store,CONFIRM),now);
  });
  await t.test('[示例] historical replay reauthorizes current poster but does not fabricate renewed title/quality',async()=>{
    // Trusted internal clock is not injectable through the HTTP API. Verify temporal
    // refusal without changing the machine clock, against the real database.
    const service=new GoodsReceiptPosting(svc,store,()=>Date.now()-86400000);
    const before=await snapshot(db,BOTH),body=request(d,10000);
    const replay=await service.post({channel:'MINI',token:tokens['DUAL:MINI']},p.project.p1,p.warehouse.w1,body,postKey,u());
    assert.equal(replay.replayed,true);assert.equal(replay.postingId,posted.postingId);
    assert.deepEqual(await snapshot(db,BOTH),before);
  });
}
