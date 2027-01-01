import test from 'node:test';
import assert from 'node:assert/strict';
import {planOrdinaryDraft} from '../../packages/domain/dist/delivery/order-draft/plan.js';
import {reviewPriceRule} from '../../packages/domain/dist/delivery/order-draft/rule-review.js';
import {id,scope,rule,line,fails} from './ordinary-draft-fixtures.mjs';
const plan=(s=scope,ls=[line])=>planOrdinaryDraft(s,'INTERNAL_PROXY',id(11),'1',ls);
const propose=(over={})=>({...rule,status:'DRAFT',approverId:null,...over});
test('024 [示例] draft uses exact server quotation and does not imply persistence or posting',()=>{
 const p=plan();assert.equal(p.kind,'ORDINARY_DRAFT_PLAN');assert.equal(p.persisted,false);assert.equal(p.source,'INTERNAL_PROXY');assert.equal(p.sourceVersion,'1');assert.equal(p.lines[0].quote.ruleId,id(8));assert.deepEqual([p.grossCents,p.netCents,p.taxCents],['1000','885','115']);assert.equal(p.orderId,undefined);
});
test('024 [示例] actual tenant, unit, quantity and compound source identity required',()=>{
 for(const change of [{orgId:id(22)},{projectId:id(22)},{customerId:id(22)},{gradeId:id(22)}])assert.throws(()=>plan({...scope,...change}),fails('SCOPE_OR_VERSION'));
 assert.throws(()=>plan(scope,[{...line,input:{...line.input,qtyE3:'5000'}}]),fails('SCOPE_OR_VERSION'));
 assert.throws(()=>plan(scope,[line,line]),fails('LINE_REFERENCE'));
 assert.throws(()=>planOrdinaryDraft(scope,'MANUAL',id(11),'1',[line]),fails('SOURCE_KIND'));
 assert.throws(()=>planOrdinaryDraft(scope,'INTERNAL_PROXY',id(11),'0',[line]),fails('SCOPE'));
});
test('024 [示例] equal ranking terms conflict; expired higher ranking is not a silent fallback',()=>{
 const contract={...rule,id:id(21),tier:'CONTRACT',customerId:scope.customerId,basis:{kind:'FIXED',priceE4:'80000'}};
 assert.equal(plan(scope,[{...line,rules:[rule,contract]}]).grossCents,'2000');
 assert.throws(()=>plan(scope,[{...line,rules:[rule,contract,{...contract,id:id(22)}]}]),fails('CONFLICT'));
 assert.throws(()=>plan(scope,[{...line,rules:[rule,{...contract,validUntilExclusive:scope.businessDate}]}]),fails('INACTIVE_RULE'));
});
test('024 [示例] review requires different persons; immutable revision sequence, target and overlapping terms',()=>{
 const p=propose();assert.equal(reviewPriceRule(p,id(10),[]).status,'APPROVED');assert.equal(p.status,'DRAFT');
 assert.throws(()=>reviewPriceRule(p,p.makerId,[]),fails('INDEPENDENT_REVIEW'));
 assert.throws(()=>reviewPriceRule(propose({version:'3'}),id(10),[rule]),fails('VERSION'));
 assert.throws(()=>reviewPriceRule(propose({version:'2'}),id(10),[rule]),fails('EFFECTIVE_CONFLICT'));
 assert.throws(()=>reviewPriceRule(propose({taxRateBps:'10001'}),id(10),[]),fails('INVALID_TERMS'));
 assert.throws(()=>reviewPriceRule(propose({tier:'CONTRACT',customerId:null}),id(10),[]),fails('INVALID_TARGET'));
});
