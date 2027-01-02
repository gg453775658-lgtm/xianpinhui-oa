import assert from 'node:assert/strict';
import {URL} from 'node:url';
import {Buffer} from 'node:buffer';
import {randomUUID as uuid,createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {sql,fieldBigInt} from '../../packages/db/dist/index.js';
// Runs inside the original real SQLite / PostgreSQL service fixture; not mock HTTP, not a parallel sales store.
export async function mediaIntake028({app,db,project,customer,wh,request,accept,owner,reviewer,seller,p,login,terms}){
 const paths={file:'/api/v1/delivery/projects/'+project+'/file-intake',image:'/api/v1/smart/projects/'+project+'/image-intake'};
 const call=(method,url,payload,key=uuid(),who=seller)=>app.inject({method,url,headers:{authorization:'Bearer '+who.token,'idempotency-key':key},...(payload?{payload}:{})});
 const ok=async x=>{const v=await x;assert.equal(v.statusCode,200,v.body);return v.json();};
 const ledger=async()=>{const [r]=await db.read(sql`SELECT (SELECT COUNT(*) FROM posting_event) AS entries,(SELECT COUNT(*) FROM sales_order) AS orders,
  (SELECT COUNT(*) FROM stock_reservation_request) AS reservations,(SELECT COUNT(*) FROM stock_out_move) AS outs,(SELECT COUNT(*) FROM receivable_open_item) AS receivables`);
  return [r.entries,r.orders,r.reservations,r.outs,r.receivables].map(fieldBigInt);};
 const file={warehouseId:wh,customerId:customer,mediaType:'text/csv',originalBase64:Buffer.from('商品,数量,源估金额（元）\n[示例]土豆,2,99.99').toString('base64'),namespace:null,externalRef:null,supersedes:null};
 assert.equal((await call('POST',paths.file,file)).statusCode,404);
 const flag=async k=>{const r=await request(k,0,'ENABLED',['OWNER','SALESPERSON']);await assert.rejects(()=>accept(owner,k,r.id,0));await accept(reviewer,k,r.id,0);};
 await flag('delivery.fileImport');
 const image=readFileSync(new URL('../../apps/web/src/smart/sb2-example.png',import.meta.url));
 const imageBody={...file,mediaType:'image/png',originalBase64:image.toString('base64')};
 assert.equal((await call('POST',paths.image,imageBody)).statusCode,404);
 const before=await ledger();
 const req=uuid(),one=await ok(call('POST',paths.file,file,req)),replay=await ok(call('POST',paths.file,file,req));
 assert.equal(one.id,replay.id);assert.equal(replay.replayed,true);
 const other=await ok(call('POST',paths.file,file));assert.notEqual(one.id,other.id); // Identical bytes may be two actual orders.
 const stable={...file,namespace:'example-source',externalRef:'sample-A'};await ok(call('POST',paths.file,stable));
 assert.equal((await call('POST',paths.file,stable)).statusCode,409);
 const v2=await ok(call('POST',paths.file,{...file,supersedes:{id:one.id,version:'1'}}));assert.equal(v2.id,one.id);assert.equal(v2.version,'2');
 const pre=await ok(call('GET',paths.file+'/'+one.id+'/2'));assert.equal(pre.originalBase64,file.originalBase64);assert.equal(pre.candidate.rows[0].physical,2);
 const plan=(rows,version)=>({version,deliveryDate:'2099-01-01',decisions:rows.map((r,i)=>({ref:r.ref,action:i===0?'KEEP':'NOTE',corrected:'[示例] 手工确认',reason:'[示例] 逐行同原件比对',skuId:i?null:p.sku.k1,unitId:i?null:p.unit.kg1,unitVersion:i?null:'1',qtyE3:i?null:'2000'}))});
 const missing=plan(pre.candidate.rows,'2');missing.decisions=[];assert.equal((await call('POST',paths.file+'/'+one.id+'/review',missing)).statusCode,400);
 const old=await ok(call('GET',paths.file+'/'+one.id+'/1'));assert.equal((await call('POST',paths.file+'/'+one.id+'/review',plan(old.candidate.rows,'1'))).statusCode,409);
 let approver;
 async function make(base,source,doc,rows,input=plan(rows,doc.version),expected=null){
  const prev=await ok(call('POST',base+'/'+doc.id+'/review',input));assert.equal(prev.orderCreated,false);assert.equal(prev.plan.source,source);
  assert.notEqual(prev.plan.grossCents,'9999');assert.equal(prev.plan.lines.length,expected?.lines.length??1);
  if(expected){
   assert.equal(prev.plan.grossCents,expected.total);
   assert.deepEqual(prev.plan.lines.map(x=>[x.skuId,x.unitId,x.unitVersion,x.qtyE3,x.quote.baseQtyE3,x.quote.priceE4,x.quote.grossCents]),expected.lines);
  }
  const c={version:doc.version,fingerprint:prev.fingerprint,totalsChecked:true,reviewedLineRefs:rows.map(r=>r.ref)};
  assert.equal((await call('POST',base+'/'+doc.id+'/confirm',{...c,totalsChecked:false})).statusCode,400);
  const result=await ok(call('POST',base+'/'+doc.id+'/confirm',c));assert.equal(result.status,'DRAFT');assert.equal((await ok(call('POST',base+'/'+doc.id+'/confirm',c))).id,result.id);
  const so='/api/v1/core/projects/'+project+'/sales-orders/'+result.id,actual=await ok(call('GET',so));assert.equal(actual.source,source);assert.equal(actual.basisType,'APPROVED_PRICE_RULES');
  if(expected){
   assert.equal(actual.status,'DRAFT');assert.equal(actual.grossCents,expected.total);
   assert.deepEqual(actual.lines.map(x=>[x.skuId,x.unitId,x.unitVersion,x.qtyE3,x.baseQtyE3,x.salesPriceE4,x.grossCents]),expected.lines);
  }
  const sent=await ok(call('POST',so+'/submit',{expectedVersion:'1'}));approver??=await login('DUAL','MINI');
  assert.equal((await ok(call('POST',so+'/approve',{expectedVersion:sent.headerVersion},uuid(),approver))).status,'APPROVED');
 }
 await make(paths.file,'DELIVERY_FILE',v2,pre.candidate.rows);
 assert.equal((await call('POST',paths.file,{...file,supersedes:{id:one.id,version:'2'}})).statusCode,409);
 await flag('smart.imageIntake');
 const vision=await ok(call('POST',paths.image,imageBody)),v=await ok(call('GET',paths.image+'/'+vision.id+'/1'));
 assert.equal(v.originalBase64,imageBody.originalBase64);
 // The original image is English: [EXAMPLE / SYNTHETIC], RICE 12 BOX.
 // Preserve the explicit manual revision and original generic idempotency/approval assertions.
 const strict=process.env.OA_FINAL_REQUIRE_PADDLE==='1',model='LOCAL_PADDLEOCR_PP_OCRV5_MOBILE';
 const compact=s=>String(s).normalize('NFKC').replace(/[\s|]/gu,'').toUpperCase();
 if(strict){assert.equal(v.candidate.provider,model);assert.equal(v.candidate.status,'CHINESE_CANDIDATES_REQUIRE_REVIEW');assert.ok(v.candidate.rows.some(r=>compact(r.raw)==='RICE12BOX'),'actual English item, not any unrelated OCR text');}
 const edited=await ok(call('POST',paths.image,{...imageBody,supersedes:{id:vision.id,version:'1'},manualRows:[{text:'RICE 12 BOX',region:[10,55,315,51]}]}));
 const manual=await ok(call('GET',paths.image+'/'+edited.id+'/'+edited.version));assert.equal(manual.candidate.provider,'HUMAN_TRANSCRIPTION');
 // For the manually transcribed English order, select the legitimate example case unit and 12 cases.
 const englishInput=plan(manual.candidate.rows,edited.version);
 Object.assign(englishInput.decisions[0],{corrected:'[示例] 米粉12箱',unitId:p.unit.case1,qtyE3:'12000',reason:'[示例] 原图英文RICE 12 BOX；人工对应示例K1/箱'});
 const rice=[p.sku.k1,p.unit.case1,'1','12000','144000','60000','86400'];
 await make(paths.image,'SMART_IMAGE',edited,manual.candidate.rows,englishInput,{lines:[rice],total:'86400'});

 // The two extra fixtures have demonstrable source images and actual prior engine evidence.
 // That evidence establishes expected text/locations only; it is not injected as OCR output.
 // K1 uses the same real approved customer contract created by currentPriceApproval (6.00元/kg).
 // K2 is an independent synthetic SKU; register and independently approve its missing actual price.
 const second=await terms.propose(owner,project,null,{skuId:p.sku.k2,baseUnitId:p.unit.kg2,baseUnitVersion:'1',
  tier:'PROJECT_BASE',version:'1',customerId:null,gradeId:null,validFrom:'2026-01-01',validUntilExclusive:null,taxRateBps:'0',
  basis:{kind:'FIXED',priceE4:'25000'}},uuid());
 await terms.decide(reviewer,project,second.ruleId,'1','APPROVED',uuid());
 const carrot=[p.sku.k2,p.unit.kg2,'1','8000','8000','25000','2000'],expected={lines:[rice,carrot],total:'88400'};
 const root='../../docs/smart/evidence/sb2-local/';

 const fixtures=[
  {name:'synthetic-zh-order.png',sha256:'80df5b7a219c4db57a75e07f461876645bc774e3e237f6049703ba6be27d3197',size:[1024,300],rows:[
   {raw:'[示例]合成采购录单',bounds:[0,0,500,105],region:[23,27,433,62]},
   {raw:'米粉12箱',bounds:[0,95,300,195],region:[21,120,226,58],item:rice},
   {raw:'胡萝卜8公斤',bounds:[0,190,380,290],region:[22,200,295,57],item:carrot}]},
  {name:'table-example.png',sha256:'76d87504ae53faa81599ac5ba22028ee21c5b959cac1c4d56d9e8eee95677322',size:[1050,420],rows:[
   {raw:'[示例]合成采购表',bounds:[0,0,400,90],region:[30,16,324,64]},
   {raw:'货品 | 数量 | 单位',cells:['货品','数量','单位'],bounds:[0,90,1050,180],region:[40,103,788,76]},
   {raw:'米粉 | 12 | 箱',cells:['米粉','12','箱'],bounds:[0,180,1050,280],region:[41,198,746,76],item:rice},
   {raw:'胡萝卜 | 8 | 公斤',cells:['胡萝卜','8','公斤'],bounds:[0,280,1050,380],region:[42,298,785,75],item:carrot}]}];

 // Do not substitute an arbitrary row, a heading with Chinese characters, or a manual transcription
 // for successful OCR. Match the exact item + amount + unit, and the position in the correct row band.
 const rowMatch=(rows,spec,dimensions,manualOnly=false)=>{
  const hit=rows.filter(row=>compact(row.raw)===compact(spec.raw));
  assert.equal(hit.length,1,'distinct exact row: '+spec.raw);
  const row=hit[0],box=row.region;
  assert.equal(box?.length,4);assert.ok(box.every(Number.isInteger));
  const [x,y,w,h]=box,[left,top,right,bottom]=spec.bounds;
  assert.ok(w>0&&h>0&&x>=0&&y>=0&&x+w<=dimensions[0]&&y+h<=dimensions[1]);
  assert.ok(x+w/2>=left&&x+w/2<=right&&y+h/2>=top&&y+h/2<=bottom,'row center belongs to actual source region: '+spec.raw);
  if(spec.cells&&!manualOnly){
   assert.deepEqual(row.cells?.map(compact),spec.cells.map(compact),'actual grouped columns, not a synthetic string');
   assert.ok(x<150&&x+w>700,'source row spans actual first and third printed columns');
  }
  return row;
 };
 for(const fixture of fixtures){
  const bytes=readFileSync(new URL(root+fixture.name,import.meta.url));assert.equal(createHash('sha256').update(bytes).digest('hex'),fixture.sha256);
  const original=bytes.toString('base64');
  const capture={...imageBody,originalBase64:original};
  let doc=await ok(call('POST',paths.image,capture));
  let view=await ok(call('GET',paths.image+'/'+doc.id+'/1'));
  assert.equal(view.originalBase64,original);assert.deepEqual(view.candidate.size,fixture.size);
  const manualOnly=!strict&&view.candidate.provider!==model;
  if(!manualOnly){
   assert.equal(view.candidate.provider,model);assert.equal(view.candidate.status,'CHINESE_CANDIDATES_REQUIRE_REVIEW');
   assert.equal(view.candidate.rows.length,fixture.rows.length,'every printed fixture row must be located');
  }else{
   // Ordinary regression can exercise a legitimate explicit manual fallback, but cannot certify OCR.
   console.info('[示例] '+fixture.name+' OCR NOT CERTIFIED; OA_FINAL_REQUIRE_PADDLE=1 required for final OCR acceptance');
   doc=await ok(call('POST',paths.image,{...capture,supersedes:{id:doc.id,version:'1'},
    manualRows:fixture.rows.map(row=>({text:row.raw,region:row.region}))}));
   view=await ok(call('GET',paths.image+'/'+doc.id+'/'+doc.version));
   assert.equal(view.originalBase64,original);assert.equal(view.candidate.provider,'HUMAN_TRANSCRIPTION');
  }
  const confirmed=fixture.rows.map(spec=>({spec,candidate:rowMatch(view.candidate.rows,spec,fixture.size,manualOnly)}));
  const byRef=new Map(confirmed.map(x=>[x.candidate.ref,x.spec]));
  assert.equal(byRef.size,fixture.rows.length);
  const decisions=view.candidate.rows.map(row=>{
   const known=byRef.get(row.ref);assert.ok(known,'unreviewed location');const item=known.item;
   return {ref:row.ref,action:item?'KEEP':'NOTE',corrected:known.raw,reason:item?'[示例] 对照原图实际数量/单位，人工对应示例SKU及有效版本':'[示例] 实际标题/列标题非商品',
    skuId:item?.[0]??null,unitId:item?.[1]??null,unitVersion:item?.[2]??null,qtyE3:item?.[3]??null};
  });
  // Both source items must be retained, in candidate order. Source OCR has no authority to set the price.
  const ordered=decisions.filter(x=>x.action==='KEEP').map(x=>x.skuId===p.sku.k1?rice:carrot);
  assert.equal(ordered.length,2);
  assert.deepEqual(new Set(ordered.map(x=>x[0])),new Set(expected.lines.map(x=>x[0])));
  await make(paths.image,'SMART_IMAGE',doc,view.candidate.rows,{version:doc.version,deliveryDate:'2099-01-01',decisions},{lines:ordered,total:expected.total});
 }
 const after=await ledger();assert.equal(after[0],before[0]);assert.equal(after[1]-before[1],4n);assert.deepEqual(after.slice(2),before.slice(2),'no reservation, outflow or receivable added');
}
