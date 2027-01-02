// 029 final-only UI segment, separate from the earlier supplemental fixture.
// Run against current built Web and actual 029, never production.
import assert from 'node:assert/strict';
import {Buffer} from 'node:buffer';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {mkdir,mkdtemp,realpath,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath,URL} from 'node:url';
import {createSQLiteFixture} from '../../packages/db/dist/fixture.js';
import {sql} from '../../packages/db/dist/index.js';
import {outcomeFixture} from '../core/rejected-return-suite.mjs';
import {reservationStockFixture} from '../core/reservation-suite.mjs';
import {featureFixtureHelpers as H} from '../core/purchase-order-suite.mjs';
import {goodsReceiptFixtureHelpers as D} from '../core/receipt-disposition-suite.mjs';
import {nativeFulfillmentPick,nativeTripCoreOutcomes} from './next-candidate/native.mjs';
assert.equal(process.env.XPH_UI_FIXTURE,'ISOLATED_TEST_ONLY');assert(process.env.XPH_UI_SCREEN_DIR);
await mkdir(process.env.XPH_UI_SCREEN_DIR,{recursive:true});
const dir=await mkdtemp(join(await realpath(process.env.XPH_UI_SCREEN_DIR),'fulfillment-029-'));
const f=await createSQLiteFixture();let x,stage='setup';
const report={label:'[示例] 029 supplemental UI acceptance',status:'INCOMPLETE',environment:'actual Chromium + native Page/HTTP only; no device, physical print, real GPS or driver'};
const hash=b=>createHash('sha256').update(b).digest('hex');
async function state(){
 const tables=['stock_reservation_guard','stock_reservation_request','stock_reservation_event','stock_reservation_allocation','stock_dispatch','stock_out_move','stock_move','transit_line','cost_layer','goods_receipt','delivery_signature_posting','delivery_signature_post_line','delivery_refusal_event','rejected_return_posting','rejected_return_post_line','posting_event','journal_event','journal_line','open_item','receivable_open_item','outbox'],rows={},counts={};
 for(const name of tables){const q='SELECT * FROM '+name,r=await f.db.read({sqlite:q,postgres:q,values:[]});counts[name]=r.length;rows[name]=r.map(a=>JSON.stringify(a,(_k,v)=>typeof v==='bigint'?v.toString():v)).sort();}
 return {counts,sha256:hash(JSON.stringify(rows))};
}
async function write(name,v){await writeFile(join(dir,name),JSON.stringify(v,null,2)+'\n',{mode:0o600,flag:'wx'});}
async function web(cfg){
 const child=spawn('python',[fileURLToPath(new URL('./next-candidate/fulfillment-browser.py',import.meta.url))],{stdio:['pipe','inherit','inherit'],env:{...process.env,XPH_UI_ORIGIN:x.ep.origin,XPH_UI_DIST:fileURLToPath(new URL('../../apps/web/dist/',import.meta.url)),XPH_UI_SCREEN_DIR:dir}});
 const completion=new Promise((ok,no)=>{child.once('exit',code=>ok(code));child.once('error',no);});child.stdin.end(JSON.stringify(cfg));assert.equal(await completion,0);
 const r=JSON.parse(await readFile(join(dir,'web-029-'+cfg.phase+'.json'),'utf8'));assert(r.complete===true);
 const images=[];for(const name of r.screenshots){const b=await readFile(join(dir,name));assert(b.length>8&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])));images.push({name,bytes:b.length,sha256:hash(b)});}
 return {...r,actualScreenshots:images};
}
try{
 const [migration]=await f.db.read(sql`SELECT migration_name FROM _prisma_migrations WHERE migration_name='20261230002900_delivery_picking_internal_trips' AND finished_at IS NOT NULL AND rolled_back_at IS NULL`);
 assert(migration,'actual 029 migration required');x=await outcomeFixture(f);
 const {C,p,m,ep,pid,w}=x;
 await reservationStockFixture(C,ep,p,m,'追加拣配送货',10000,30,'20000');
 const reservation=await x.hold(await x.sale(10000),10000);
 for(const [key,roles] of [['delivery.pick',['OWNER','WAREHOUSE']],['delivery.dispatch',['OWNER','WAREHOUSE','SALESPERSON']]]){
  const path='/api/v1/core/features/'+key+'/requests',r=H.ok(await C.post('OWNER',path,{expectedVersion:'0',state:'ENABLED',allowedRoles:roles}));
  H.ok(await C.post('DUAL',path+'/'+r.id+'/approve',{expectedVersion:'0'}));
 }
 const beforePick=await state(),api='/api/v1/delivery/projects/'+pid+'/warehouses/'+w;
 const cfg={pid,wid:w,reservation,worker:p.user.WAREHOUSE,day:D.day(),tokens:Object.fromEntries(['OWNER','BUYER2'].map(r=>[r,x.tokens[r+':WEB'].cookie]))};
 stage='Web assignment';report.assign=await web({...cfg,phase:'assign'});const pickId=report.assign.pickId;
 stage='native actual picking and software label';report.nativePick=await nativeFulfillmentPick(x,pickId);await write('native-pick-receipts.json',report.nativePick);
 stage='Web independent pick review';report.review=await web({...cfg,phase:'review',pickId});
 assert.deepEqual(await state(),beforePick,'internal picking/review must not dispatch or alter original book');
 // Prior-approved core remains the authority creating actual dispatch. Here
 // that one ordinary HTTP operation is a prerequisite, not a repeated UI test.
 stage='actual core dispatch';const dispatch=await x.send(reservation,10000);assert(dispatch);
 const dispatched=await state();
 stage='Web link and internal trip';report.linkTrip=await web({...cfg,phase:'link-trip',pickId,dispatch});
 const tripId=report.linkTrip.tripId;assert.deepEqual(await state(),dispatched,'link/trip must not write additional core books');
 const pick=H.ok(await C.get('OWNER',api+'/pick-tasks/'+pickId)).item;assert.deepEqual(pick.linkedDispatchIds,[dispatch]);assert.equal(pick.state,'DISPATCH_LINKED');
 stage='native open original signature, actual refusal pending and actual core return';report.core=await nativeTripCoreOutcomes(x,tripId,dispatch);await write('native-original-sign-refusal-receipts.json',report.core);
 const afterCore=await state();
 stage='Web original actual outcome summary';report.summary=await web({...cfg,phase:'summary',tripId});
 assert.deepEqual(await state(),afterCore,'read-only trip summary must not change books');
 const item=H.ok(await C.get('OWNER',api+'/trips/'+tripId)).item;assert.equal(item.coreOutcome,'ALL_CORE_RESOLVED');assert.equal(item.stops.length,1);
 const stop=item.stops[0];assert.deepEqual([stop.id,stop.dispatchedQtyE3,stop.signedQtyE3,stop.refusedQtyE3,stop.returnedQtyE3],[dispatch,'10000','6000','4000','4000']);
 report.facts={pickId,tripId,dispatch,coreOutcome:item.coreOutcome,dispatchedQtyE3:stop.dispatchedQtyE3,signedQtyE3:stop.signedQtyE3,refusedQtyE3:stop.refusedQtyE3,returnedQtyE3:stop.returnedQtyE3,prePick:beforePick,afterActualDispatch:dispatched,afterActualCoreOutcome:afterCore,pickReviewAndTripIndependentOfCorePosting:true};
 report.status='VERIFIED_UI_SUPPLEMENT_ONLY';await write('acceptance-summary.json',report);console.log('029 actual evidence: '+dir);
}catch(e){report.failedStage=stage;await write('acceptance-summary-incomplete.json',report);throw e;}
finally{try{if(x)await x.ep.app.close();}finally{await f.close();}}
