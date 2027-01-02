import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {sql,fieldBigInt} from '../../packages/db/dist/index.js';
// Runs inside the original real SQLite / PostgreSQL service fixture; not mock HTTP, not a parallel sales store.
export async function mediaIntake028({app,db,project,customer,wh,request,accept,owner,reviewer,seller,p,login}){
 const paths={file:'/api/v1/delivery/projects/'+project+'/file-intake',image:'/api/v1/smart/projects/'+project+'/image-intake'};
 const call=(method,url,payload,key=uuid(),who=seller)=>app.inject({method,url,headers:{authorization:'Bearer '+who.token,'idempotency-key':key},...(payload?{payload}:{})});
 const ok=async x=>{const v=await x;assert.equal(v.statusCode,200,v.body);return v.json();};
 const ledger=async()=>{const [r]=await db.read(sql`SELECT (SELECT COUNT(*) FROM posting_event) AS entries,(SELECT COUNT(*) FROM sales_order) AS orders`);return [fieldBigInt(r.entries),fieldBigInt(r.orders)];};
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
 async function make(base,source,doc,rows){
  const prev=await ok(call('POST',base+'/'+doc.id+'/review',plan(rows,doc.version)));assert.equal(prev.orderCreated,false);assert.equal(prev.plan.source,source);
  assert.notEqual(prev.plan.grossCents,'9999');assert.equal(prev.plan.lines.length,1);
  const c={version:doc.version,fingerprint:prev.fingerprint,totalsChecked:true,reviewedLineRefs:rows.map(r=>r.ref)};
  assert.equal((await call('POST',base+'/'+doc.id+'/confirm',{...c,totalsChecked:false})).statusCode,400);
  const result=await ok(call('POST',base+'/'+doc.id+'/confirm',c));assert.equal(result.status,'DRAFT');assert.equal((await ok(call('POST',base+'/'+doc.id+'/confirm',c))).id,result.id);
  const so='/api/v1/core/projects/'+project+'/sales-orders/'+result.id,actual=await ok(call('GET',so));assert.equal(actual.source,source);assert.equal(actual.basisType,'APPROVED_PRICE_RULES');
  const sent=await ok(call('POST',so+'/submit',{expectedVersion:'1'})),approver=await login('DUAL','MINI');
  assert.equal((await ok(call('POST',so+'/approve',{expectedVersion:sent.headerVersion},uuid(),approver))).status,'APPROVED');
 }
 await make(paths.file,'DELIVERY_FILE',v2,pre.candidate.rows);
 assert.equal((await call('POST',paths.file,{...file,supersedes:{id:one.id,version:'2'}})).statusCode,409);
 await flag('smart.imageIntake');
 const vision=await ok(call('POST',paths.image,imageBody)),v=await ok(call('GET',paths.image+'/'+vision.id+'/1'));
 assert.equal(v.originalBase64,imageBody.originalBase64);
 // Sign-off of actual local OCR is explicit, not inferred from the manual fallback.
 if(process.env.OA_FINAL_REQUIRE_PADDLE==='1'){assert.equal(v.candidate.provider,'LOCAL_PADDLEOCR_PP_OCRV5_MOBILE');assert.ok(v.candidate.rows.length>0);assert.ok(v.candidate.rows.some(r=>/[\u3400-\u9fff]/u.test(r.raw)));}
 const edited=await ok(call('POST',paths.image,{...imageBody,supersedes:{id:vision.id,version:'1'},manualRows:[{text:'[示例] 土豆两千克',region:[0,0,...v.candidate.size]}]}));
 const manual=await ok(call('GET',paths.image+'/'+edited.id+'/'+edited.version));assert.equal(manual.candidate.provider,'HUMAN_TRANSCRIPTION');
 await make(paths.image,'SMART_IMAGE',edited,manual.candidate.rows);
 const after=await ledger();assert.equal(after[0],before[0]);assert.equal(after[1]-before[1],2n);
}
