// Final-only supplemental acceptance. A fresh synthetic fixture, one real
// server, real compiled Web, then original native Page callbacks on the same DB.
import assert from 'node:assert/strict';
import {Buffer} from 'node:buffer';
import {createHash,randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {mkdir,mkdtemp,realpath,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath,URL} from 'node:url';
import {createSQLiteFixture} from '../../packages/db/dist/fixture.js';
import {sql} from '../../packages/db/dist/index.js';
import {featureFixtureHelpers as H} from '../core/purchase-order-suite.mjs';
import {goodsReceiptFixtureHelpers as D} from '../core/receipt-disposition-suite.mjs';
import {outcomeFixture} from '../core/rejected-return-suite.mjs';
import {reservationStockFixture as stock} from '../core/reservation-suite.mjs';
import {nativeQuarantineAndSecondaryCount,nativeImageDraft} from './next-candidate/native.mjs';

assert.equal(process.env.XPH_UI_FIXTURE,'ISOLATED_TEST_ONLY');
assert.ok(process.env.XPH_UI_SCREEN_DIR,'use the approved local synthetic screenshot directory');
await mkdir(process.env.XPH_UI_SCREEN_DIR,{recursive:true});
const directory=await mkdtemp(join(await realpath(process.env.XPH_UI_SCREEN_DIR),'next-candidate-'));
const imagePath=fileURLToPath(new URL('../../docs/smart/evidence/sb2-local/synthetic-zh-order.png',import.meta.url));
const dist=fileURLToPath(new URL('../../apps/web/dist/',import.meta.url));
const image=await readFile(imagePath);
assert(image.length>0&&image.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])));
const digest=v=>createHash('sha256').update(v).digest('hex');
const serialize=v=>JSON.stringify(v,(_k,x)=>typeof x==='bigint'?x.toString():x);
const fixture=await createSQLiteFixture();
let x,stage='setup',report={label:'[示例] 026/027/028 additional UI / actual Page callbacks',status:'INCOMPLETE',environment:'Chromium Web screenshots + actual native JS/Page HTTP; not WeChat physical-device acceptance'};
async function save(name,data){await writeFile(join(directory,name),JSON.stringify(data,null,2)+'\n',{mode:0o600,flag:'wx'});}
async function protectedFacts(db){
 const tables=['goods_receipt','cost_layer','stock_move','stock_out_move','stock_reservation_guard','stock_reservation_event','stock_reservation_allocation','transit_line','posting_event','journal_event','journal_line','open_item','receivable_open_item','outbox'];
 const counts={},rows={};for(const t of tables){const q='SELECT * FROM '+t,r=await db.read({sqlite:q,postgres:q,values:[]});counts[t]=r.length;rows[t]=r.map(serialize).sort();}
 return {counts,sha256:digest(serialize(rows))};
}
async function enableIntake(x){
 const {C,p,pid,ep}=x;
 for(const k of ['delivery.prices','delivery.orders','smart.aiIntake','delivery.fileImport','smart.imageIntake']){
  const path='/api/v1/core/features/'+k+'/requests';
  const q=H.ok(await C.post('OWNER',path,{expectedVersion:'0',state:'ENABLED',allowedRoles:['OWNER','SALESPERSON']}));
  H.ok(await C.post('DUAL',path+'/'+q.id+'/approve',{expectedVersion:'0'}));
 }
 const prices='/api/v1/delivery/projects/'+pid+'/prices';
 // Ordinary delivery domain receipts are not Core command envelopes. Keep the
 // actual loopback request, original fixture credentials and strict trace checks.
 const traces=new Set(),uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
 async function deliveryJson(role,method,path,body){
  const headers={...C.head(role,'WEB',method==='POST')};
  if(method==='POST'){headers['content-type']='application/json';headers['idempotency-key']=randomUUID();}
  const res=await fetch(ep.origin+path,{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})});
  assert.equal(res.headers.get('cache-control'),'no-store');
  assert.match(res.headers.get('content-type')??'',/^application\/json(?:;|$)/i);
  const trace=res.headers.get('x-request-id');assert.match(trace??'',uuid);assert(!traces.has(trace));traces.add(trace);
  const data=await res.json();assert(data&&typeof data==='object'&&!Array.isArray(data));
  if(!res.ok||Object.hasOwn(data,'requestId'))assert.equal(data.requestId,trace);
  return H.ok({status:res.status,data,res});
 }
 const approvedRules=[];
 // The actual Chinese synthetic image contains 米粉12箱 and 胡萝卜8公斤.
 // Map them explicitly to the two existing example SKUs and approved base prices.
 for(const [sku,baseUnit,price] of [[p.sku.k1,p.unit.kg1,'40000'],[p.sku.k2,p.unit.kg2,'30000']]){
  const decision=await deliveryJson('OWNER','POST',prices+'/proposals',{ruleId:null,terms:{skuId:sku,baseUnitId:baseUnit,baseUnitVersion:'1',tier:'PROJECT_BASE',version:'1',customerId:null,gradeId:null,validFrom:'2026-01-01',validUntilExclusive:null,taxRateBps:'1300',basis:{kind:'FIXED',priceE4:price}}});
  assert.match(decision.ruleId,uuid);assert.equal(decision.version,'1');assert.equal(decision.event,'REQUESTED');assert.equal(decision.replayed,false);
  const approval=await deliveryJson('DUAL','POST',prices+'/'+decision.ruleId+'/approve',{version:'1'});
  assert.equal(approval.ruleId,decision.ruleId);assert.equal(approval.version,'1');assert.equal(approval.event,'APPROVED');assert.equal(approval.replayed,false);approvedRules.push(decision.ruleId);
 }
 const caps=await deliveryJson('SALESPERSON','GET','/api/v1/delivery/projects/'+pid+'/capabilities?warehouseId='+x.w);
 assert(caps.fileImport===true&&caps.imageIntake===true&&caps.cloudIntake===false);
 return {approvedRules,fileImport:caps.fileImport,imageIntake:caps.imageIntake,cloudIntake:caps.cloudIntake};
}
async function browser(cfg){
 const child=spawn('python',[fileURLToPath(new URL('./next-candidate/browser.py',import.meta.url))],{stdio:['pipe','inherit','inherit'],env:{...process.env,XPH_UI_ORIGIN:x.ep.origin,XPH_UI_DIST:dist,XPH_UI_SCREEN_DIR:directory}});
 const completion=new Promise((ok,no)=>{child.once('exit',(code,signal)=>ok({code,signal}));child.once('error',no);});
 child.stdin.end(JSON.stringify(cfg));
 const processResult=await completion;
 assert.equal(processResult.code,0,'actual browser phase failed');
 const result=JSON.parse(await readFile(join(directory,'web-phase-'+cfg.phase+'.json'),'utf8'));
 assert(result.complete===true);
 const images=[];for(const name of result.screenshots){
  assert(/^[a-zA-Z0-9_.-]+\.png$/.test(name));const bytes=await readFile(join(directory,name));
  assert(bytes.length>8&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])));
  images.push({name,bytes:bytes.length,sha256:digest(bytes)});
 }
 return {...result,actualScreenshots:images};
}
try{
 // Existing approved fixture helpers seed only prerequisites; these are not
 // repeat acceptance of the old six-role end-to-end UI. New UI drives all new writes.
 x=await outcomeFixture(fixture);const {p,C,m,ep,pid,w}=x;
 const normal=await stock(C,ep,p,m,'追加UI合格',12000,25,'20000');
 const isolated=await stock(C,ep,p,m,'追加UI隔离',5000,25,'20000',true);
 assert(normal.layerId&&isolated.layerId);
 const batchNo='[示例]预占-追加UI隔离';
 await D.evidence(C,ep,p,'BATCH_INSPECTION_REPORT',{extra:{batchNo,documentNo:'[示例] UI-隔离补证'}});
 const pendingDoc='[示例] UI-待审核临期';
 const pending=await D.evidence(C,ep,p,'BATCH_CONFORMITY_CERTIFICATE',{approve:false,extra:{batchNo,documentNo:pendingDoc,endDate:D.day(5)}});
 H.ok(await C.post('PURCHASER',pending.version+'/submit',{expectedRevision:'1'}));
 const ev=H.ok(await C.get('ADMIN',x.base+'/evidence-records'));
 const day=ev.businessDay;assert.match(day,/^\d{4}-\d\d-\d\d$/);
 const pendingRow=ev.items.find(r=>r.id===pending.ref.recordId);assert(pendingRow&&pendingRow.reviewState==='SUBMITTED'&&pendingRow.dateState==='CURRENT_PERIOD');
 assert.equal((Date.parse(pendingRow.endExclusive)-Date.parse(day))/86400000,5);
 const statsFrom=D.day(-1),statsThrough=day;
 const stats=H.ok(await C.get('OWNER',x.wh+'/supplier-receipt-performance?fromDay='+statsFrom+'&throughDay='+statsThrough+'&supplierId='+p.supplier.s1));
 assert(stats.dataComplete);const g=stats.items.find(a=>a.supplierId===p.supplier.s1);
 assert(g&&g.confirmedArrivalDocumentsN===2&&g.fullyApprovedQualifiedSplitN===1&&g.withApprovedQuarantineN===1);
 const original=g.documents[0];const detail=H.ok(await C.get('OWNER',x.wh+'/receipts/'+original.receiptId));assert(detail.docNo);
 report.fixtureFeatures=await enableIntake(x);
 const baseline=await protectedFacts(fixture.db);
 const cfg={pid,wid:w,layer:isolated.layerId,primary:p.user.WAREHOUSE,secondary:p.user.BUYER2,taskTitle:'[示例] UI 独立实物盲盘 '+randomUUID().slice(0,8),day,deliveryDay:D.day(3),sku:x.sku,unit:p.unit.kg1,customer:x.customer,imageLines:[{label:'[示例] 合成采购录单',action:'NOTE'},{label:'米粉12箱',action:'KEEP',sku:p.sku.k1,unit:p.unit.case1,qty:'12'},{label:'胡萝卜8公斤',action:'KEEP',sku:p.sku.k2,unit:p.unit.kg2,qty:'8'}],supplier:p.supplier.s1,
  statsFrom,statsThrough,receipt:original.receiptId,receiptNo:detail.docNo,pendingDoc,pendingId:pending.ref.recordId,imagePath,
  tokens:Object.fromEntries(['OWNER','ADMIN','WAREHOUSE','SALESPERSON'].map(role=>[role,x.tokens[role+':WEB'].cookie]))};
 stage='web recheck and primary count';report.webA=await browser({...cfg,phase:'A'});
 stage='native recheck and secondary count';report.nativeCount=await nativeQuarantineAndSecondaryCount(x,isolated.layerId,report.webA.countId,day);
 await save('native-count-receipts.json',report.nativeCount);
 stage='web reviewed count / evidence / supplier / CSV and image';report.webB=await browser({...cfg,phase:'B',countId:report.webA.countId});
 stage='native image manual draft';report.nativeImage=await nativeImageDraft(x,image,cfg.deliveryDay);
 await save('native-image-receipts.json',report.nativeImage);
 stage='actual final backend reconciliation';
 // Actual ordinary read endpoints, not UI-only text. All operations above
 // leave original warehouse and accounting facts unchanged.
 const checked=await protectedFacts(fixture.db);assert.deepEqual(checked,baseline);
 for(const [id,state] of [[report.webA.webRecheckId,'REVIEWED_RELEASE_PENDING'],[report.nativeCount.recheckId,'REVIEWED_CONTINUE_QUARANTINE']]){
  const row=H.ok(await C.get('ADMIN',x.wh+'/quarantine-rechecks/'+id)).item;
  assert.equal(row.status,state);assert.equal(row.isSellable,false);
 }
 const elig=H.ok(await C.get('WAREHOUSE',x.wh+'/inventory-layers/'+isolated.layerId+'/eligibility'));assert.equal(elig.eligibility,'INELIGIBLE');assert.equal(elig.reason,'QUARANTINE');
 const count=H.ok(await C.get('OWNER',x.wh+'/inventory-count-tasks/'+report.webA.countId)).item;
 assert.equal(count.status,'REVIEWED_VARIANCE');assert.equal(count.lines[0].varianceQtyE3,'-1000');assert.equal(count.lines[0].expectedQtyE3,'5000');
 const drafts=[[report.webB.csv.draftId,'DELIVERY_FILE'],[report.webB.image.draftId,'SMART_IMAGE'],[report.nativeImage.draftId,'SMART_IMAGE']];
 assert.equal(new Set(drafts.map(([id])=>id)).size,3);
 for(const [id,source] of drafts){const a=H.ok(await C.get('SALESPERSON',x.base+'/sales-orders/'+id));assert.equal(a.id,id);assert.equal(a.status,'DRAFT');assert.equal(a.source,source);assert.equal(a.lines.length,source==='DELIVERY_FILE'?1:2);}
 const actual=await fixture.db.read(sql`SELECT s.id,s.source,h.status FROM sales_order s JOIN doc_header h ON h.id=s.id AND h.org_id=s.org_id AND h.project_id=s.project_id ORDER BY s.id`);
 assert.equal(actual.length,3);assert.deepEqual(actual.map(v=>[v.id,v.source,v.status]).sort(),drafts.map(([id,source])=>[id,source,'DRAFT']).sort());
 report.finalFacts={protectedBefore:baseline,protectedAfter:checked,isolatedStillNotSellable:true,countVarianceQtyE3:count.lines[0].varianceQtyE3,drafts:drafts.map(([id,source])=>({id,source,status:'DRAFT'})),noNewPostingOrStockChange:true};
 report.status='VERIFIED_UI_SUPPLEMENT_ONLY';await save('acceptance-summary.json',report);
 console.log('Supplemental acceptance completed with actual Web screenshot and native receipt evidence: '+directory);
}catch(error){
 report.status='INCOMPLETE';report.failedStage=stage;await save('acceptance-summary-incomplete.json',report);throw error;
}finally{try{if(x)await x.ep.app.close();}finally{await fixture.close();}}
