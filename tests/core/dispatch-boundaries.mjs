import assert from 'node:assert/strict';
import {randomUUID as u} from 'node:crypto';
import {sql,StockDispatches} from '../../packages/db/dist/index.js';
import {featureFixtureHelpers as H} from './purchase-order-suite.mjs';

const tables=['doc_header','doc_line','cost_layer','stock_move','stock_dispatch','stock_out_move','stock_dispatch_proof','transit_line','stock_reservation_guard','stock_reservation_event','posting_event','idempotency','outbox','journal_event','journal_line','open_item'];
const canon=x=>JSON.stringify(x,(_k,v)=>typeof v==='bigint'?v.toString():v);
async function books(db){const out={};for(const t of tables){const q='SELECT * FROM '+t;out[t]=(await db.read({sqlite:q,postgres:q,values:[]})).map(canon).sort();}return out;}
export async function boundaries(t,{db,C,svc,store,tokens,w,pid,rid,source,path,cmd,clk,peer,release}){
 const before=await books(db),r=H.ok(await C.get('DUAL',source)).item;
 for(const [name,val] of [['deadline',Date.parse(r.expiresAt)],['rollback',Date.parse(r.expiresAt)-86400000]]){
  const service=new StockDispatches(svc,store,()=>val);
  await assert.rejects(service.post({channel:'MINI',token:tokens['DUAL:MINI']},pid,w,rid,cmd,u(),u()),e=>e.statusCode===409,name);
 }
 // Normal driver failure response is still the actual HTTP call. Never replace
 // an unsuccessful call with another implementation or a synthetic success.
 for(const point of ['doc_header','doc_line','stock_dispatch','stock_out_move','transit_line','stock_dispatch_proof','journal_line','journal_event','idempotency','outbox','posting_event']){
  const original=db.transaction;let tripped=false;
  try{db.transaction=function(work){return original.call(this,async tx=>{const exec=tx.execute;tx.execute=async function(st){const result=await exec.call(this,st);if(!tripped&&st.sqlite.startsWith('INSERT INTO '+point+'(')){tripped=true;throw Error('Simulated fixture interruption after durable-step candidate');}return result;};return work(tx);});};
   await H.expect(C.post('DUAL',path,cmd),500);assert(tripped,point);
  }finally{db.transaction=original;}
  assert.deepEqual(await books(db),before,point+': no partial output in any ledger');
 }
 const proto=Object.getPrototypeOf(store),read=proto.readVerified;let interrupted=false;
 try{proto.readVerified=async function(...args){const bytes=await read.apply(this,args);if(this===store&&!interrupted){interrupted=true;await release(peer);}return bytes;};await H.expect(C.post('DUAL',path,cmd),409);assert(interrupted);}
 finally{proto.readVerified=read;}
 const actual=H.ok(await C.get('DUAL',source)).item;assert.equal(actual.status,'RELEASED');assert.equal(actual.dispatchedBaseQtyE3,'0');
 assert.equal((await db.read(sql`SELECT COUNT(*) AS n FROM stock_dispatch WHERE reservation_id=${rid}`))[0].n.toString(),'0');
 t.diagnostic('[示例] '+db.dialect+' eleven transaction interruption points, release versus post, clock '+new Date(clk()).toISOString());
}
