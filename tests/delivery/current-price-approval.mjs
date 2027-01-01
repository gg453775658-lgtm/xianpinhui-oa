// [示例] Real ordinary source price change before submit/independent approval.
import assert from 'node:assert/strict';
import {randomUUID as u} from 'node:crypto';
import {fieldBigInt,sql} from '../../packages/db/dist/index.js';
import {d2moment} from '../../packages/db/dist/core/compliance-rule.js';
/** Shared 024/025 fixture; does not seed or post a second financial source. */
export async function currentPriceApproval({db,app,login,seller,owner,reviewer,project,target,picks,ds,terms,proposal,staleSmart=null}){
 const base='/api/v1/core/projects/'+project+'/sales-orders',approver=await login('DUAL','MINI');
 const headers=(s,key=u())=>({authorization:'Bearer '+s.token,'idempotency-key':key});
 const create=async()=>{const q=await ds.preview(seller,target,picks,u());return ds.confirm(seller,project,q.intentId,q.fingerprint,u());};
 const cmd=(s,id,action,version,key=u())=>app.inject({method:'POST',url:base+'/'+id+'/'+action,headers:headers(s,key),payload:{expectedVersion:version}});
 const detail=async id=>{const r=await app.inject({method:'GET',url:base+'/'+id,headers:headers(seller)});assert.equal(r.statusCode,200,r.body);return r.json();};
 const normal=await create(),oldBefore=await detail(normal.id);
 const sub=await cmd(seller,normal.id,'submit','1');assert.equal(sub.statusCode,200,sub.body);
 const ok=await cmd(approver,normal.id,'approve',sub.json().headerVersion);assert.equal(ok.statusCode,200,ok.body);assert.equal(ok.json().status,'APPROVED');
 const waiting=await create(),submitted=await create(),old=await cmd(seller,submitted.id,'submit','1');assert.equal(old.statusCode,200,old.body);
 // A legitimately approved higher-priority current customer contract replaces the
 // selected rule for new documents, without changing the immutable old snapshot.
 const fresh=await terms.propose(owner,project,null,{...proposal,tier:'CONTRACT',customerId:target.customerId,validFrom:d2moment(Date.now).day,basis:{kind:'FIXED',priceE4:'60000'}},u());
 await terms.decide(reviewer,project,fresh.ruleId,'1','APPROVED',u());
 const [countBefore]=await db.read(sql`SELECT COUNT(*) AS n FROM sales_order WHERE project_id=${project}`),[journalBefore]=await db.read(sql`SELECT COUNT(*) AS n FROM posting_event`);
 const pending=await cmd(seller,waiting.id,'submit','1');assert.equal(pending.statusCode,409,pending.body);
 const outdated=await cmd(approver,submitted.id,'approve',old.json().headerVersion);assert.equal(outdated.statusCode,409,outdated.body);
 if(staleSmart){const noSmart=await cmd(seller,staleSmart.id,'submit','1');assert.equal(noSmart.statusCode,409,noSmart.body);assert.equal((await detail(staleSmart.id)).status,'DRAFT');}
 const [countAfter]=await db.read(sql`SELECT COUNT(*) AS n FROM sales_order WHERE project_id=${project}`),[journalAfter]=await db.read(sql`SELECT COUNT(*) AS n FROM posting_event`);
 assert.equal(fieldBigInt(countAfter.n),fieldBigInt(countBefore.n));assert.equal(fieldBigInt(journalAfter.n),fieldBigInt(journalBefore.n));
 assert.equal((await detail(waiting.id)).status,'DRAFT');assert.equal((await detail(submitted.id)).status,'SUBMITTED');
 const history=await detail(normal.id);assert.equal(history.status,'APPROVED');assert.equal(history.grossCents,oldBefore.grossCents);
 const replacement=await create(),now=await detail(replacement.id);assert.equal(now.grossCents,'1200');assert.equal(oldBefore.grossCents,'800');
 const [rule]=await db.read(sql`SELECT rule_id,rule_version FROM delivery_order_line_price WHERE project_id=${project} AND header_id=${replacement.id}`);assert.equal(rule.rule_id,fresh.ruleId);assert.equal(fieldBigInt(rule.rule_version),1n);
 const submittedNew=await cmd(seller,replacement.id,'submit','1');assert.equal(submittedNew.statusCode,200,submittedNew.body);
 const approvedNew=await cmd(approver,replacement.id,'approve',submittedNew.json().headerVersion);assert.equal(approvedNew.statusCode,200,approvedNew.body);
 assert.equal(approvedNew.json().status,'APPROVED');
 assert.equal(fieldBigInt((await db.read(sql`SELECT COUNT(*) AS n FROM posting_event`))[0].n),fieldBigInt(journalBefore.n));
}
