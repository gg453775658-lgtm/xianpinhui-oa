import assert from 'node:assert/strict';
import {Buffer} from 'node:buffer';
import {randomUUID as u} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {sql} from '../../packages/db/dist/index.js';
import {featureFixtureHelpers as H} from './purchase-order-suite.mjs';
import {goodsReceiptFixtureHelpers as D} from './receipt-disposition-suite.mjs';
const stable=v=>JSON.stringify(v,(_k,x)=>typeof x==='bigint'?String(x):x);
const finance=['goods_receipt','cost_layer','stock_move','open_item','journal_event','journal_line','sales_order','sales_order_event','sales_order_revision','sales_order_revision_line'];
async function rows(db,names){const v={};for(const t of names)v[t]=(await db.read({sqlite:'SELECT * FROM '+t,postgres:'SELECT * FROM '+t,values:[]})).map(stable).sort();return v;}
async function customer(db,p){
 const id=u();await db.transaction(async tx=>{await tx.execute(sql`INSERT INTO customer(id,org_id,code,name,status,version) VALUES(${id},${p.org},${'EX'+id.slice(0,8)},'[示例] 预占独立客户','ACTIVE',1)`);await tx.execute(sql`INSERT INTO project_customer(org_id,project_id,customer_id,status,valid_from,valid_until_exclusive,version) VALUES(${p.org},${p.project.p1},${id},'ACTIVE','2000-01-01',NULL,1)`);});return id;
}
async function policy(C,p,c,sku){
 const url='/api/v1/core/projects/'+p.project.p1+'/customers/'+c+'/skus/'+sku+'/reservation-policy';
 const r=H.ok(await C.post('OWNER',url+'/requests',{expectedVersion:'0',state:'ACTIVE',minimumRemainingDays:0,maxHoldMinutes:60,validUntilExclusive:D.day(30),basisReference:'RSV-POL-2026-000021'}));H.ok(await C.post('DUAL',url+'/requests/'+r.id+'/approve',{expectedVersion:'0'}));return url;
}
async function sale(C,p,c,n,sku,unit,quantity,ref,warehouse=p.warehouse.w1){
 const url='/api/v1/core/projects/'+p.project.p1+'/sales-orders',r=H.ok(await C.post('SALESPERSON',url,{customerId:c,basisReference:ref,plannedWarehouseId:warehouse,plannedDeliveryDate:D.day(3),lines:Array.from({length:n},()=>({skuId:sku,unitId:unit,expectedUnitVersion:'1',qtyE3:quantity,salesPriceE4:'10000',taxRateBps:'0'}))}));H.ok(await C.post('SALESPERSON',url+'/'+r.id+'/submit',{expectedVersion:'1'}));H.ok(await C.post('OWNER',url+'/'+r.id+'/approve',{expectedVersion:'2'}));return H.ok(await C.get('OWNER',url+'/'+r.id));
}
const base=(p,warehouse=p.warehouse.w1)=>'/api/v1/core/projects/'+p.project.p1+'/warehouses/'+warehouse;
const body=(r,i,qty)=>({saleId:r.id,saleApprovalVersion:'3',saleContentVersion:'1',saleLineId:r.lines[i].lineId,requestedBaseQtyE3:qty,expectedPolicyVersion:'1'});
export async function lockAt200(db,C,p,normal,h){
 const c=await customer(db,p),sku=p.sku.k2;await policy(C,p,c,sku);const so=await sale(C,p,c,1,sku,p.unit.kg2,'200000','SO-MAN-2026-000031'),url=base(p)+'/reservations',b=body(so,0,'200000'),unchanged=await rows(db,finance);
 const first=H.ok(await C.post('SALESPERSON',url,b));H.ok(await C.post('WAREHOUSE',url+'/'+first.id+'/confirm',{expectedVersion:'1'},u(),'MINI'));const item=H.ok(await C.get('WAREHOUSE',url+'/'+first.id)).item;
 assert.equal(item.status,'HELD');assert.equal(item.allocations.length,200);assert.deepEqual(item.allocations.map(a=>a.layerId),normal.allocations.map(a=>a.layerId));assert.equal(item.allocations.at(-1).layerId,h.layerId);
 const lots=new Map((await db.read(sql`SELECT id,lot_id FROM cost_layer WHERE org_id=${p.org} AND sku_id=${sku}`)).map(r=>[r.id,r.lot_id]));
 assert.deepEqual(item.allocations.map(a=>[a.position,a.lotId,a.baseQtyE3]),item.allocations.map((a,i)=>[i+1,lots.get(a.layerId),'1000']));assert.equal(item.allocations.reduce((s,a)=>s+BigInt(a.baseQtyE3),0n),200000n);
 H.ok(await C.post('WAREHOUSE',url+'/'+first.id+'/release',{expectedVersion:'2',reason:'REPLAN'}));assert.deepEqual(await rows(db,finance),unchanged);
 const separate=await sale(C,p,c,1,sku,p.unit.kg2,'200000','SO-MAN-2026-000039');const saved=H.ok(await C.post('SALESPERSON',url,body(separate,0,'200000')));H.ok(await C.post('WAREHOUSE',url+'/'+saved.id+'/confirm',{expectedVersion:'1'}));const picked=H.ok(await C.get('WAREHOUSE',base(p)+'/dispatch-sources/'+saved.id)).item.allocations;assert.equal(picked.length,200);
 return {url,b,saved,picked};
}
export async function lockAt201(db,C,p,x){
 const keep=await rows(db,[...finance,'stock_reservation_guard','stock_reservation_allocation']),r=H.ok(await C.post('SALESPERSON',x.url,x.b));await H.expect(C.post('WAREHOUSE',x.url+'/'+r.id+'/confirm',{expectedVersion:'1'},u(),'MINI'),409);
 const item=H.ok(await C.get('WAREHOUSE',x.url+'/'+r.id)).item;assert.equal(item.status,'PENDING');assert.deepEqual(item.allocations,[]);assert.equal((await db.read(sql`SELECT version FROM stock_reservation_event WHERE reservation_id=${r.id} AND operation='CONFIRMED'`)).length,0);
 assert.deepEqual(await rows(db,[...finance,'stock_reservation_guard','stock_reservation_allocation']),keep);assert.equal(H.ok(await C.post('SALESPERSON',x.url+'/'+r.id+'/cancel',{expectedVersion:'1',reason:'REPLAN'})).status,'CANCELLED');
 const picks=x.picked.map(({position,layerId,lotId,confirmedBaseQtyE3:baseQtyE3})=>({position,layerId,lotId,baseQtyE3}));const cmd={expectedReservationVersion:'2',expectedDispatchVersion:'0',requestedBaseQtyE3:'200000',pickedAllocations:picks};
 assert(Buffer.byteLength(JSON.stringify(cmd))>16*1024&&Buffer.byteLength(JSON.stringify(cmd))<64*1024);
 const dispatched=H.ok(await C.post('DUAL',x.url+'/'+x.saved.id+'/dispatch',cmd));
 const sent=H.ok(await C.get('WAREHOUSE',base(p)+'/dispatches/'+dispatched.dispatchId)).item;
 assert.equal(sent.dispatchedBaseQtyE3,'200000');assert.deepEqual(sent.allocations.map(({position,layerId,lotId,baseQtyE3})=>({position,layerId,lotId,baseQtyE3})),picks);assert.equal(new Set(sent.allocations.map(a=>a.transitLineId)).size,200);
 // Fresh schema19 accepts the complete authorized physical delivery without
 // narrowing the original 200-layer constraint or changing the 201st layer.
 const current=H.ok(await C.get('WAREHOUSE',base(p)+'/signature-sources/'+dispatched.dispatchId)).item;
 const body={expectedSettlementVersion:'0',actualReceiptDate:current.dispatchBusinessDay,proofKind:'MANUAL_CUSTOMER_ACK',proofReference:'POD-MAN-2026-000099',acceptedAllocations:current.allocations.map(a=>({transitLineId:a.transitLineId,acceptedBaseQtyE3:a.dispatchedBaseQtyE3})).reverse()};
 assert(Buffer.byteLength(JSON.stringify(body))>16*1024&&Buffer.byteLength(JSON.stringify(body))<64*1024);
 const q=H.ok(await C.post('WAREHOUSE',base(p)+'/dispatches/'+dispatched.dispatchId+'/signatures',body)),url=base(p)+'/signatures/'+q.id;
 H.ok(await C.post('OWNER',url+'/approve',{expectedVersion:'1',manualProofReviewed:true}));const finished=H.ok(await C.post('FINANCE',url+'/post',{expectedVersion:'2',expectedSettlementVersion:'0',expectedSaleRecognitionVersion:'0',manualProofReviewed:true}));
 assert.equal(finished.acceptedBaseQtyE3,'200000');assert(finished.receivableCreated);const detail=H.ok(await C.get('WAREHOUSE',url)).item;assert.deepEqual(detail.allocations.map(a=>a.transitLineId),sent.allocations.map(a=>a.transitLineId));assert.equal(H.ok(await C.get('WAREHOUSE',base(p)+'/dispatches/'+dispatched.dispatchId)).item.status,'FULLY_SIGNED');
}
/** Real HTTP calls and real same-transaction SQL; instrumentation delegates to
 * the actual driver and counts calls/result records, never supplies synthetic rows. */
export async function measure(db,work,{store,mayWrite=false}={}){
 const orig=db.transaction,proto=store&&Object.getPrototypeOf(store),read=proto?.readVerified,start=performance.now();
 const m={transactions:0,queries:0,writes:0,returned:0,frozenHeads:0,policySeals:0,ledgerBuilds:0,originals:0,originalsInTx:0};let depth=0;
 try{
  db.transaction=function(fn){m.transactions++;return orig.call(this,async tx=>{
   const query=tx.query,execute=tx.execute;depth++;
   tx.query=async function(st){m.queries++;if(st.sqlite.includes('SELECT r.id,r.sku_id,r.sale_id,r.sale_approval_version'))m.ledgerBuilds++;if(st.sqlite.includes('SELECT id,request_id,customer_id,sku_id,result_version,operation'))m.frozenHeads++;if(st.sqlite.includes('FROM stock_reservation_policy_request p LEFT JOIN stock_reservation_policy_decision d'))m.policySeals++;const data=await query.call(this,st);m.returned+=data.length;return data;};
   tx.execute=async function(st){m.writes++;return execute.call(this,st);};
   try{return await fn(tx);}finally{depth--;}
  });};
  if(proto)proto.readVerified=function(...args){if(this===store){m.originals++;if(depth)m.originalsInTx++;}return read.apply(this,args);};
  const response=await work();if(!mayWrite)assert.equal(m.writes,0);return {response,metrics:{...m,ms:Math.round(performance.now()-start)}};
 }finally{db.transaction=orig;if(proto)proto.readVerified=read;}
}
export function assertReplay(probe,receipt){
 const result=H.ok(probe.response),m=probe.metrics;assert.equal(m.transactions,1);assert.equal(m.frozenHeads,1);assert.equal(m.policySeals,1);assert.equal(m.writes,0);assert.equal(m.originals,0);
 assert.equal(result.replayed,true);const fields=o=>Object.fromEntries(Object.entries(o).filter(([k])=>k!=='requestId'&&k!=='replayed'));assert.deepEqual(fields(result),fields(receipt));return result;
}
export async function realReadBudgets(t,db,C,p,oldCustomer){
 const w=p.warehouse.w2,c=await customer(db,p),sku=p.sku.k2,url=base(p,w)+'/reservations',src=base(p,w)+'/reservation-sources',policyPath=await policy(C,p,c,sku),orders=await sale(C,p,c,200,sku,p.unit.kg2,'1000','SO-MAN-2026-000041',w);
 // 200 real, span multiple role-scoped business records; pagination includes
 // earlier different customers/SKU and true terminals; no additional fake stock.
 const term={state:'ACTIVE',minimumRemainingDays:0,maxHoldMinutes:60,validUntilExclusive:D.day(30),basisReference:'RSV-POL-2026-000022'};
 const requestIds=[];for(let i=0;i<200;i++){const expectedVersion=String(i+1),r=H.ok(await C.post('SALESPERSON',url,{...body(orders,i,'1000'),expectedPolicyVersion:expectedVersion}));requestIds.push(r.id);if(i%2===0)H.ok(await C.post('SALESPERSON',url+'/'+r.id+'/cancel',{expectedVersion:'1',reason:'REPLAN'}));if(i<199){const h=H.ok(await C.post('OWNER',policyPath+'/requests',{...term,expectedVersion}));H.ok(await C.post('DUAL',policyPath+'/requests/'+h.id+'/approve',{expectedVersion},u(),'MINI'));}}
 const refCounts=await db.read(sql`SELECT COUNT(DISTINCT policy_decision_id) AS n FROM stock_reservation_request WHERE org_id=${p.org} AND project_id=${p.project.p1} AND warehouse_id=${w}`);assert.equal(Number(refCounts[0].n),200);
 const scopedRows=await db.read(sql`SELECT (SELECT COUNT(*) FROM stock_reservation_request r WHERE r.org_id=${p.org} AND r.project_id=${p.project.p1} AND r.warehouse_id=${w}) AS requests,(SELECT COUNT(*) FROM stock_reservation_event e JOIN stock_reservation_request r ON r.id=e.reservation_id WHERE r.org_id=${p.org} AND r.project_id=${p.project.p1} AND r.warehouse_id=${w}) AS events,(SELECT COUNT(*) FROM stock_reservation_policy_request r WHERE r.org_id=${p.org} AND r.project_id=${p.project.p1} AND r.customer_id=${c} AND r.sku_id=${sku}) AS policy_requests,(SELECT COUNT(*) FROM stock_reservation_policy_decision d JOIN stock_reservation_policy_request r ON r.id=d.request_id WHERE r.org_id=${p.org} AND r.project_id=${p.project.p1} AND r.customer_id=${c} AND r.sku_id=${sku}) AS decisions`);assert.deepEqual(Object.fromEntries(Object.entries(scopedRows[0]).map(([k,v])=>[k,Number(v)])),{requests:200,events:300,policy_requests:200,decisions:200});t.diagnostic('[示例] '+db.dialect+' exact persisted rows in measured scope '+stable(scopedRows[0]));
 const names=[...finance,'stock_reservation_event','stock_reservation_command','stock_reservation_guard','stock_reservation_policy_command','auth_audit_event','attachment_audit_event'],frozen=await rows(db,names);
 for(const [kind,path,role] of [['source',src,'WAREHOUSE'],['reservation',url,'WAREHOUSE'],['policy',policyPath+'/requests','OWNER'],['versions',policyPath+'/versions','OWNER']]){
  const metrics={};for(const limit of [1,50,200]){
   const a=await measure(db,()=>C.get(role,path+'?limit='+limit,'MINI'));const page=H.ok(a.response);assert.equal(page.items.length,limit);assert(a.metrics.queries<=40);metrics[limit]=a.metrics;
   if(limit===200){const k=kind==='source'?'saleLineId':kind==='versions'?'policyVersion':'id';assert.equal(new Set(page.items.map(v=>v[k])).size,200);const first=page.items[0],one=H.ok(await C.get(role,path+'/'+first[k]));assert.deepEqual(kind==='versions'?one.policy:one.item,first);const after=H.ok(await C.get(role,path+'?limit=200&'+(kind==='versions'?'afterVersion':'after')+'='+page.items.at(-1)[k]));assert(!after.items.some(x=>page.items.some(y=>y[k]===x[k])));if(kind==='source')assert(page.items.some(x=>x.skuId===sku));}
  }assert(metrics[200].queries<=metrics[1].queries+8,stable(metrics));t.diagnostic('[示例] '+db.dialect+' '+kind+' actual forwarded SQL / result rows / read ms '+stable(metrics));
 }
 assert.notEqual(c,oldCustomer);assert.equal(requestIds.length,200);assert.deepEqual(await rows(db,names),frozen);
 const c3=await customer(db,p);await policy(C,p,c3,p.sku.k1);const mixedSales=await sale(C,p,c3,3,p.sku.k1,p.unit.kg1,'1000','SO-MAN-2026-000042',w);
 for(let i=0;i<3;i++)H.ok(await C.post('SALESPERSON',url,body(mixedSales,i,'1000')));
 const afterMix=await rows(db,names);
 for(const [kind,path,k] of [['source',src,'saleLineId'],['reservation',url,'id']]){
  const m=await measure(db,()=>C.get('WAREHOUSE',path+'?limit=200','MINI')),first=H.ok(m.response),second=H.ok(await C.get('WAREHOUSE',path+'?limit=200&after='+first.items.at(-1)[k]));assert.equal(first.total,'203');const both=[...first.items,...second.items];assert.equal(both.length,203);assert.deepEqual(new Set(both.map(r=>r.skuId)),new Set([p.sku.k1,p.sku.k2]));assert.equal(new Set(both.map(r=>r[k])).size,203);
  const offset=[0,1,2,3].find(i=>new Set(both.slice(i,i+200).map(r=>r.skuId)).size===2);assert.notEqual(offset,undefined);const actual=offset===0?m:await measure(db,()=>C.get('WAREHOUSE',path+'?limit=200&after='+both[offset-1][k],'MINI'));const items=H.ok(actual.response).items;assert.equal(items.length,200);assert.deepEqual(new Set(items.map(r=>r.skuId)),new Set([p.sku.k1,p.sku.k2]));assert(actual.metrics.queries<=40);t.diagnostic('[示例] '+db.dialect+' mixed '+kind+' full 200 rows, two SKUs/two customers, 201 distinct frozen decisions '+stable(actual.metrics));}
 assert.deepEqual(await rows(db,names),afterMix);
}
/** DB-invariant regression only, in fresh synthetic fixtures with fixed bound
 * identifiers. Losing a source, seal, scope or quantity must abort atomically. */
export async function storageRejections(t,db,C,p,{req,otherSale,otherLine,id,A}){
 const url=base(p)+'/reservations',request=(x={})=>C.post('SALESPERSON',url,{...req,requestedBaseQtyE3:'1000',...x}).then(H.ok);
 const other=await request({saleId:otherSale,saleLineId:otherLine}),same=await request(),rows0=(await db.read(sql`SELECT * FROM stock_reservation_request WHERE id=${other.id}`))[0],[la]=await db.read(sql`SELECT id,lot_id FROM cost_layer WHERE id=${A.layerId}`);
 const keys=Object.keys(rows0);assert(keys.every(k=>/^[a-z_0-9]+$/.test(k)));
 const tables=['stock_reservation_request','stock_reservation_event','stock_reservation_command','stock_reservation_allocation','stock_reservation_guard',...finance],pre=await rows(db,tables);
 async function rejects(where,fn){
  let bodyDone=false;await assert.rejects(db.transaction(async tx=>{await fn(tx);bodyDone=true;}));assert.equal(bodyDone,where==='commit','expected rejection: '+where);
 }
 const insert=(tx,edits)=>{const copy={...rows0,id:u(),request_trace:u(),...edits},prefix='INSERT INTO stock_reservation_request('+keys.join(',')+') VALUES(';return tx.execute({sqlite:prefix+keys.map(()=>'?').join(',')+')',postgres:prefix+keys.map((_,i)=>'$'+(i+1)).join(',')+')',values:keys.map(k=>copy[k])});};
 await rejects('commit',tx=>insert(tx,{})); // real approved source, but request lacks mandatory event
 for(const patch of [{base_unit_id:p.unit.kg2},{warehouse_id:p.warehouse.w2},{sale_approval_version:1},{sale_line_id:u()},{policy_decision_id:u()}])await rejects('statement',tx=>insert(tx,patch));
 const alloc=(tx,r,pos=1,qty=1000n,layer=la.id,lot=la.lot_id)=>tx.execute(sql`INSERT INTO stock_reservation_allocation(reservation_id,position,layer_id,lot_id,qty_e3,event_version,event_operation) VALUES(${r},${pos},${layer},${lot},${qty},2,'CONFIRMED')`);
 const confirm=(tx,r,actor=p.user.WAREHOUSE)=>{const at=BigInt(Date.now());return tx.execute(sql`INSERT INTO stock_reservation_event(reservation_id,version,actor_id,operation,occurred_ms,expires_ms,reason,trace) VALUES(${r},2,${actor},'CONFIRMED',${at},${at+60000n},NULL,${u()})`);};
 await rejects('commit',tx=>alloc(tx,other.id));await rejects('statement',tx=>alloc(tx,other.id,1,1000n,la.id,u()));
 await rejects('statement',async tx=>{await alloc(tx,other.id);await alloc(tx,other.id,2);});await rejects('statement',tx=>confirm(tx,other.id));
 await rejects('statement',async tx=>{await alloc(tx,other.id,1,999n);await confirm(tx,other.id);});
 await rejects('statement',async tx=>{await alloc(tx,other.id);await confirm(tx,other.id);}); // other sale, actual A fully held
 const [b]=await db.read(sql`SELECT a.layer_id,a.lot_id FROM stock_reservation_allocation a WHERE a.reservation_id=${id} AND a.position=2`);
 await rejects('statement',async tx=>{await alloc(tx,same.id,1,1000n,b.layer_id,b.lot_id);await confirm(tx,same.id);}); // physical B available but actual sale line fully held
 await rejects('statement',async tx=>{await alloc(tx,other.id,1,1000n,b.layer_id,b.lot_id);await confirm(tx,other.id,p.user.SALESPERSON);});
 const [e]=await db.read(sql`SELECT expires_ms FROM stock_reservation_event WHERE reservation_id=${id} AND operation='CONFIRMED'`);
 await rejects('statement',tx=>tx.execute(sql`INSERT INTO stock_reservation_event(reservation_id,version,actor_id,operation,occurred_ms,reason,trace) VALUES(${id},3,${p.user.WAREHOUSE},'EXPIRED',${BigInt(e.expires_ms)-1n},NULL,${u()})`));
 if(db.dialect==='postgres'){const all=tables.slice(0,5).concat(['stock_reservation_policy_request','stock_reservation_policy_decision','stock_reservation_policy_command']);await rejects('statement',tx=>tx.execute({sqlite:'',postgres:'TRUNCATE '+all.join(','),values:[]}));}
 assert.deepEqual(await rows(db,tables),pre);t.diagnostic('[示例] '+db.dialect+' transactional constraint checks: no orphan commits, no partial allocation, no double-held layer or over-ordered sale; actual controlled failures, pre/post unchanged');
}
/** Simulate unavailable/corrupt read-adapter results only, after actual SQL.
 * The original immutable business database is never damaged or reconstructed. */
export async function failClosedReads(t,db,C,p,{policyPath,url,record,line,confirmKey}){
 const scoped=base(p)+'/reservation-sources';
 const bookTables=[...finance,'stock_reservation_request','stock_reservation_event','stock_reservation_command','stock_reservation_allocation','stock_reservation_guard','stock_reservation_policy_request','stock_reservation_policy_decision','stock_reservation_policy_command','auth_audit_event'],before=await rows(db,bookTables);
 const orig=db.transaction;
 async function damaged(probe,alter,work){
  let hits=0,writes=0;
  try{db.transaction=function(fn){return orig.call(this,tx=>{const qr=tx.query,ex=tx.execute;tx.execute=async function(st){writes++;return ex.call(this,st);};tx.query=async function(q){const data=await qr.call(this,q);if(!q.sqlite.includes(probe))return data;hits++;return alter(data);};return fn(tx);});};
   const failure=await H.expect(work(),503);assert(!Object.hasOwn(failure.data,'items')&&!Object.hasOwn(failure.data,'item')&&!Object.hasOwn(failure.data,'policy'));assert(!JSON.stringify(failure.data).includes('PRIVATE_TEST_REDACT'));assert(hits>0);assert.equal(writes,0);
  }finally{db.transaction=orig;}
 }
 const anchor='rq.actor_id AS rq_actor',current=()=>C.get('OWNER',policyPath);
 await damaged(anchor,rs=>rs.filter(r=>r.state!=='DISABLED'),current);
 await damaged(anchor,rs=>rs.map(r=>({...r,dc_trace:null})),current);
 await damaged(anchor,rs=>rs.map(r=>({...r,basis_reference:'PRIVATE_TEST_REDACT'})),()=>C.get('OWNER',policyPath+'/versions/1'));
 await damaged(anchor,rs=>rs.map(r=>({...r,rq_hash:'bad'})),()=>C.get('OWNER',policyPath+'/requests?limit=1'));
 await damaged(anchor,rs=>rs.filter(r=>r.state!=='DISABLED'),()=>C.get('WAREHOUSE',scoped+'/'+line,'MINI'));
 await damaged('c.id AS customer, s.id AS sku',()=>[],()=>C.get('WAREHOUSE',scoped+'/'+line,'MINI'));
 await damaged('SELECT id,request_id,customer_id,sku_id,result_version,operation',rs=>rs.map(r=>({...r,request_id:'PRIVATE_TEST_REDACT'})),()=>C.get('WAREHOUSE',url+'/'+record));
 const events='c.trace AS cmd_trace',miss=rs=>rs.map(r=>String(r.id)===record&&r.operation==='CONFIRMED'?{...r,cmd_trace:null}:r);
 const page0=H.ok(await C.get('WAREHOUSE',url+'?limit=1','MINI')),offPageUrl=url+'?limit=1'+(page0.items[0].id===record?'&after='+record:'');const sample=H.ok(await C.get('WAREHOUSE',offPageUrl));assert.equal(sample.items.length,1);assert.notEqual(sample.items[0].id,record);
 const wrong=u(),frozenProjection='r.sale_line_id,r.policy_decision_id,r.customer_id,r.policy_version',badFrozen=rs=>{assert(rs.some(r=>r.id===record));return rs.map(r=>r.id===record?{...r,policy_decision_id:wrong}:r);};
 // Only the off-page reservation's true frozen reference is missing. Its
 // request/event/seal and all page DTOs would otherwise look intact.
 await damaged(frozenProjection,badFrozen,()=>C.get('WAREHOUSE',offPageUrl,'MINI'));
 await damaged(frozenProjection,badFrozen,()=>C.get('WAREHOUSE',scoped+'?limit=1'));
 await damaged(frozenProjection,badFrozen,()=>C.get('WAREHOUSE',scoped+'/'+line,'MINI'));
 await damaged(frozenProjection,badFrozen,()=>C.get('WAREHOUSE',base(p)+'/fefo-candidates/'+p.sku.k1+'?qtyE3=1000'));
 const replay=()=>C.post('WAREHOUSE',url+'/'+record+'/confirm',{expectedVersion:'1'},confirmKey,'MINI'),docQuery='SELECT r.*,e.version,e.operation',priorQuery='SELECT c.request_hash,c.reservation_id,c.version,c.actor_id,c.idem_key';
 // The visible receipt must equal its independently verified source/journal, not just its latest status.
 for(const wrongFields of [{sale_line_id:wrong},{policy_decision_id:wrong},{request_trace:wrong},{created_ms:1n},{approved_qty:1n}]){
  const wrongDoc=rs=>rs.map(r=>r.id===record?{...r,...wrongFields}:r);await damaged(docQuery,wrongDoc,()=>C.get('WAREHOUSE',url+'/'+record));await damaged(docQuery,wrongDoc,replay);
 }
 for(const wrongFields of [{trace:wrong},{expires_ms:1n},{version:'invalid'},{reservation_id:wrong}])await damaged(priorQuery,rs=>rs.map(r=>({...r,...wrongFields})),replay);
 const neighbour=sample.items[0].id;await damaged(frozenProjection,rs=>{assert(rs.some(r=>r.id===neighbour));return rs.map(r=>r.id===neighbour?{...r,policy_decision_id:wrong}:r);},replay);
 const layer=(await db.read(sql`SELECT layer_id FROM stock_reservation_allocation WHERE reservation_id=${record} AND position=1`))[0];assert(layer);
 await damaged(frozenProjection,badFrozen,()=>C.get('WAREHOUSE',base(p)+'/inventory-layers/'+layer.layer_id+'/eligibility','MINI'));
 await damaged(events,miss,()=>C.get('WAREHOUSE',offPageUrl,'MINI')); // the corrupt same-scope event is outside this page but cannot be skipped
 await damaged(events,miss,()=>C.get('WAREHOUSE',url+'/'+record));await damaged(events,miss,()=>C.get('WAREHOUSE',url+'?limit=200','MINI'));
 await damaged('l.id AS actual_layer',rs=>rs.filter(r=>r.reservation_id!==record),()=>C.get('WAREHOUSE',url+'/'+record));
 assert.deepEqual(await rows(db,bookTables),before);
 t.diagnostic('[示例] historical frozen policy on a real off-page record: source/list/detail/FEFO all private 503, zero tx.execute, row-for-row unchanged');
 t.diagnostic('[示例] actual scoped SQL was read first; damaged decision/request/command projections returned private 503; no partial DTO or stale fallback');
}
