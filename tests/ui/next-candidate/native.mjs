// Real shipped Page modules, ordinary loopback fixture HTTP, and only local
// platform/file/storage shims. This is NOT native visual rendering or WeChat real-device evidence.
import assert from 'node:assert/strict';
import {URL} from 'node:url';
import {randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {setTimeout as wait} from 'node:timers/promises';
import {featureFixtureHelpers as H} from '../../core/purchase-order-suite.mjs';

const src=name=>readFile(new URL('../../../apps/miniapp/'+name,import.meta.url),'utf8');
const allowedPages=new Set(['recheck','inventory-count','media-intake','fulfillment','sign']);
const safeReceipt=data=>Object.fromEntries(['id','signatureId','dispatchId','auditEventId','requestId','status','version','orderCreated'].filter(k=>['string','boolean'].includes(typeof data[k])).map(k=>[k,data[k]]));
const dataset=value=>({currentTarget:{dataset:value}});
const input=value=>({detail:{value}});
const find=(items,f)=>{const i=items.findIndex(f);assert(i>=0,'actual selection absent');return i;};
async function harness(x,role,mode,image){
 assert(allowedPages.has(mode));
 const token=x.tokens[role+':MINI'];
 const me=H.ok(await H.http(x.ep,'GET','/api/v1/auth/mini/me',{authorization:'Bearer '+token}));
 assert(Array.isArray(me.roles)&&typeof me.userId==='string');
 const store=new Map(),app={globalData:{token,epoch:1,identity:me},endSession(){this.globalData.epoch++;this.globalData.token='';}};
 const modules={},receipts=[],providers=[],navigations=[];
 const fileLabel='[example-local-image].png';
 let page,transportFailure;
 const wx={
  reLaunch(){transportFailure=Error('unexpected native reauthentication');},
  navigateTo(o){assert(/^\/pages\/sign\/index\?/.test(o.url));navigations.push(o.url);},
  setNavigationBarTitle(){},
  getRandomValues(o){o.success({randomValues:Uint8Array.from(randomBytes(o.length)).buffer});},
  getStorageSync:k=>store.get(k)||'',setStorageSync:(k,v)=>store.set(k,v),removeStorageSync:k=>store.delete(k),
  chooseMedia(o){assert(image&&o.count===1);o.success({tempFiles:[{tempFilePath:fileLabel,size:image.length}]});},
  getFileSystemManager(){return {readFile(o){assert(image&&o.filePath===fileLabel&&o.encoding==='base64');o.success({data:image.toString('base64')});}};},
  async request(o){
   try{
    const url=new URL(o.url);assert.equal(url.origin,'http://127.0.0.1:4175');assert(url.pathname.startsWith('/api/v1/'));
    const r=await H.http(x.ep,o.method,url.pathname+url.search,o.header,o.data);
    if(o.method==='POST')receipts.push({path:url.pathname,httpStatus:r.status,...safeReceipt(r.data)});
    if(r.data?.candidate?.provider)providers.push(r.data.candidate.provider);
    o.success({statusCode:r.status,data:r.data});
   }catch(error){transportFailure=error;o.fail({errMsg:'fixture request did not complete'});}
  },
 };
 const ctx={wx,getApp:()=>app,Uint8Array,require:n=>modules[n],Page:value=>{
  page=value;page.setData=patch=>{
   for(const [key,v] of Object.entries(patch)){
    const m=/^(rows|lines|refusalRows)\[(\d+)\]\.([a-zA-Z]+)$/.exec(key);
    if(m){assert(page.data[m[1]][Number(m[2])]);page.data[m[1]][Number(m[2])][m[3]]=v;}
    else{assert(!key.includes('[')&&!key.includes('.'));page.data[key]=v;}
   }
  };
 }};
 for(const name of ['api','sign-tools']){
  const module={exports:{}};runInNewContext('(function(){'+await src('lib/'+name+'.js')+'\n})()', {...ctx,module});modules['../../lib/'+name]=module.exports;
 }
 runInNewContext(await src('pages/'+mode+'/index.js'),ctx);
 async function perform(method,...args){
  assert(typeof page[method]==='function','actual Page callback required');
  await page[method](...args);
  const deadline=Date.now()+175000;
  while(page.data.busy&&Date.now()<deadline)await wait(25);
  assert(!page.data.busy,'native callback did not finish');
  if(transportFailure)throw transportFailure;
  assert(!(page.data.error||page.data.err),page.data.error||page.data.err||'');
  return page.data;
 }
 return {page,perform,receipts,providers,navigations,close:()=>page.onUnload?.()};
}
function exactScope(items,x){return find(items,v=>v.projectId===x.pid&&v.warehouseId===x.w);}
export async function nativeQuarantineAndSecondaryCount(x,layerId,countId,day){
 const a=await harness(x,'WAREHOUSE','recheck');
 let recheckId;try{
  await a.perform('onLoad');await a.perform('choose',dataset({i:exactScope(a.page.data.scopes,x)}));
  const ix=find(a.page.data.sources,v=>v.sourceLayerId===layerId);await a.perform('selectLayer',dataset({i:ix}));
  await a.perform('inputQty',input('5'));await a.perform('inputDay',input(day));await a.perform('setPhysical',input(2));
  await a.perform('submit');assert.match(a.page.data.ack,/仍隔离不可售/);
  assert.equal(a.page.data.item.status,'SUBMITTED');recheckId=a.page.data.item.id;
 }finally{a.close();}
 const b=await harness(x,'ADMIN','recheck');
 try{
  await b.perform('onLoad');await b.perform('choose',dataset({i:exactScope(b.page.data.scopes,x)}));
  await b.perform('open',dataset({id:recheckId}));assert(b.page.data.mayReview);await b.perform('setReason',input(3));
  await b.perform('decide',dataset({op:'CONTINUE_QUARANTINE'}));assert.equal(b.page.data.item.status,'REVIEWED_CONTINUE_QUARANTINE');assert.equal(b.page.data.item.isSellable,false);
 }finally{b.close();}
 const c=await harness(x,'BUYER2','inventory-count');
 try{
  await c.perform('onLoad');await c.perform('choose',dataset({index:exactScope(c.page.data.scopes,x)}));await c.perform('open',dataset({id:countId}));
  assert.equal(c.page.data.item.status,'WAIT_SECONDARY');assert(c.page.data.mayRecord);assert.equal(c.page.data.item.reporting,false);
  assert.equal(c.page.data.lines.length,1);assert(!Object.hasOwn(c.page.data.item.lines[0],'expectedQtyE3'));
  await c.perform('pickDay',input(day));await c.perform('edit',{...dataset({index:0}),...input('4')});
  await c.perform('saveDraft');assert.match(c.page.data.ack,/尚未提交/);
  await c.perform('submit');assert.match(c.page.data.ack,/未调整库存或记账/);assert.equal(c.page.data.item.status,'WAIT_REVIEW');
 }finally{c.close();}
 return {recheckId,countId,receipts:[...a.receipts,...b.receipts,...c.receipts],environment:'real Page callbacks + actual fixture HTTP; not native screenshots'};
}
export async function nativeImageDraft(x,image,day){
 const a=await harness(x,'SALESPERSON','media-intake',image);
 try{
  await a.perform('onLoad',{projectId:x.pid});
  await a.perform('wh',input(find(a.page.data.whs,w=>(w.warehouseId||w.id)===x.w)));
  assert(a.page.data.enabled);await a.perform('cust',input(find(a.page.data.customers,r=>r.id===x.customer)));
  await a.perform('choose');await a.perform('capture');assert.equal(a.page.data.phase,'CAPTURED');
  const provider=a.providers.at(-1)||'NOT_REPORTED';if(process.env.OA_FINAL_REQUIRE_PADDLE==='1'){assert.equal(provider,'LOCAL_PADDLEOCR_PP_OCRV5_MOBILE');assert(a.page.data.rows.some(r=>/[\u3400-\u9fff]/u.test(r.raw)));}
  const lines=[{label:'[示例] 合成采购录单',action:2},{label:'米粉12箱',action:0,sku:x.p.sku.k1,unit:x.p.unit.case1,qty:'12'},{label:'胡萝卜8公斤',action:0,sku:x.p.sku.k2,unit:x.p.unit.kg2,qty:'8'}];
  await a.perform('manual',input(lines.map(r=>r.label).join('\n')));await a.perform('capture');assert.equal(a.providers.at(-1),'HUMAN_TRANSCRIPTION');
  assert.equal(a.page.data.rows.length,lines.length);const editor=(i,k,v)=>({...dataset({i,k}),...input(v)});
  for(const [i,line] of lines.entries()){
   await a.perform('action',{...dataset({i}),...input(line.action)});
   if(line.action===0){
    await a.perform('sku',{...dataset({i}),...input(find(a.page.data.skus,s=>s.id===line.sku))});
    await a.perform('unit',{...dataset({i}),...input(find(a.page.data.rows[i].units,v=>v.id===line.unit))});
    await a.perform('edit',editor(i,'qty',line.qty));
   }
   await a.perform('edit',editor(i,'reason','[示例] 人工核对原图'));
  }
  await a.perform('date',input(day));await a.perform('review');assert.equal(a.page.data.gross,'600.00');
  await a.perform('check',input(['yes']));await a.perform('confirm');
  assert.match(a.page.data.done,/^[0-9a-f-]{36}$/);
  return {draftId:a.page.data.done,initialProvider:provider,confirmedProvider:a.providers.at(-1),receipts:a.receipts,environment:'local image selection shim; actual capture and manual review HTTP'};
 }finally{a.close();}
}

// 029: actual current Page workflow, not a replacement for core fulfillment.
// The original core dispatch is created separately by ordinary approved HTTP.
export async function nativeFulfillmentPick(x,pickId){
 const a=await harness(x,'WAREHOUSE','fulfillment');
 try{
  await a.perform('onLoad',{mode:'pick'});await a.perform('choose',dataset({index:exactScope(a.page.data.scopes,x)}));await a.perform('open',dataset({id:pickId}));
  assert(a.page.data.item.mayRecord&&a.page.data.lines.length===1);assert.equal(a.page.data.lines[0].expectedQtyE3,'10000');
  await a.perform('input',{...dataset({index:0}),...input('10')});await a.perform('save');assert.match(a.page.data.ack,/未提交/);
  await a.perform('record');assert.match(a.page.data.ack,/尚未实际发运/);assert.equal(a.page.data.item.state,'PICK_RECORDED');
  await a.perform('preview',dataset({index:0}));assert.equal(a.page.data.label.observedQtyE3,'10000');await a.perform('closeLabel');
  return {pickId,receipts:a.receipts,labelSoftwarePreviewOnly:true};
 }finally{a.close();}
}
export async function nativeTripCoreOutcomes(x,tripId,dispatchId){
 const t=await harness(x,'WAREHOUSE','fulfillment'),normalCoreReceipts=[];
 const src0=await x.src(dispatchId);let signer;
 try{
  await t.perform('onLoad',{mode:'dispatch'});await t.perform('choose',dataset({index:exactScope(t.page.data.scopes,x)}));await t.perform('open',dataset({id:tripId}));
  assert.equal(t.page.data.stops.length,1);assert.equal(t.page.data.stops[0].id,dispatchId);
  // Follow the actual emitted native original-signature navigation, not a guessed route.
  await t.perform('sign',dataset({id:dispatchId}));assert.equal(t.navigations.length,1);
  const nav=new URL(t.navigations[0],'http://127.0.0.1:4175');assert.equal(nav.pathname,'/pages/sign/index');
  const params=Object.fromEntries(nav.searchParams);assert.deepEqual(params,{projectId:x.pid,mode:'signature',warehouseId:x.w,dispatchId});
  signer=await harness(x,'WAREHOUSE','sign');
  await signer.perform('onLoad',params);await signer.perform('onShow');
  assert.equal(signer.page.data.detail.id,dispatchId);assert.equal(signer.page.data.lines.length,1);
  await signer.perform('quantity',{...dataset({idx:0}),...input('6')});
  await signer.perform('date',input(src0.dispatchBusinessDay));await signer.perform('proof',input('POD-MAN-2027-031201'));await signer.perform('acknowledge',input(['checked']));
  await signer.perform('submit');assert.match(signer.page.data.ack,/尚待老板审核、财务过账/);
  const sign=signer.receipts.find(r=>r.path.endsWith('/signatures')&&r.httpStatus===200);assert.match(sign.signatureId,/^[0-9a-f-]{36}$/);
  // Independent core approvals remain explicit real existing HTTP commands,
  // not implied by a trip or a Page success toast.
  normalCoreReceipts.push(safeReceipt(await x.approveSign({id:sign.signatureId})));
  const posted=await x.signPost({id:sign.signatureId},src0);assert(posted.receivableId);normalCoreReceipts.push({...safeReceipt(posted),receivableId:posted.receivableId});
  await t.perform('onShow');assert.equal(t.page.data.stops[0].signedQtyE3,'6000');
  await t.perform('refusalForm',dataset({id:dispatchId}));assert.equal(t.page.data.refusal.dispatchId,dispatchId);
  await t.perform('refusalQty',{...dataset({index:0}),...input('4')});await t.perform('reason',{...dataset({index:0}),...input(1)});
  await t.perform('day',input(src0.dispatchBusinessDay));await t.perform('proof',input('POD-MAN-2027-031202'));
  await t.perform('submitRefusal');assert.match(t.page.data.ack,/待独立核实；未视为实际返仓/);
  const refuse=t.receipts.find(r=>r.path.endsWith('/refusals')&&r.httpStatus===200);assert.match(refuse.id,/^[0-9a-f-]{36}$/);
  normalCoreReceipts.push(safeReceipt(await x.confirm({id:refuse.id})));
  await t.perform('refresh');let stop=t.page.data.stops[0];
  assert.equal(stop.signedQtyE3,'6000');assert.equal(stop.refusedQtyE3,'4000');assert.equal(stop.returnedQtyE3,'0');assert.equal(stop.returnStatus,'REJECTED_PENDING_RETURN');
  const src=await x.src(dispatchId),rsource=await x.rsource({id:refuse.id});
  const ret=await x.recordReturn({id:refuse.id},x.returnBody(src,rsource,[[rsource.allocations[0],4000]]));
  normalCoreReceipts.push(safeReceipt(ret),safeReceipt(await x.approveReturn(ret)),safeReceipt(await x.returnPost(ret,src)));
  await t.perform('refresh');stop=t.page.data.stops[0];
  assert.equal(stop.dispatchedQtyE3,'10000');assert.equal(stop.signedQtyE3,'6000');assert.equal(stop.refusedQtyE3,'4000');assert.equal(stop.returnedQtyE3,'4000');
  assert.equal(t.page.data.item.coreOutcome,'ALL_CORE_RESOLVED');
  return {tripId,dispatchId,receipts:[...signer.receipts,...t.receipts],normalCoreReceipts,originalSignatureNavigation:nav.pathname+nav.search,
   actualStop:{signedQtyE3:stop.signedQtyE3,refusedQtyE3:stop.refusedQtyE3,returnedQtyE3:stop.returnedQtyE3,coreOutcome:t.page.data.item.coreOutcome},environment:'native Page callback HTTP and normal independent core approval receipts'};
 }finally{if(signer)signer.close();t.close();}
}
