import test from 'node:test';
import assert from 'node:assert/strict';
import {parseScopedText,prepareTextReview,confirmTextPlan} from '../../packages/domain/dist/smart/intake-confirm/prepare.js';
import {id,scope,rule,line,fails} from '../delivery/ordinary-draft-fixtures.mjs';
const a={id:id(61),version:'1',kind:'SKU_UNIT',alias:'土豆',orgId:scope.orgId,projectId:scope.projectId,customerId:scope.customerId,skuId:id(6),unitId:id(7),unitText:'kg'};
const cust={...a,id:id(62),kind:'CUSTOMER',alias:'示例甲',skuId:null,unitId:null,unitText:null};
const source='客户：示例甲\n土豆2.500kg 单价8.0000元 小计20.00元\n总计20.00元';
const d=(line,action,aliasId,aliasVersion,lineRef)=>({line,action,aliasId,aliasVersion,lineRef,reason:'[示例] 人工逐行确认'});
const input={taskId:id(18),taskVersion:'1',source,scope,approvedAliases:[cust,a],decisions:[d(1,'NOTE',cust.id,'1',null),d(2,'KEEP',a.id,'1',line.input.lineRef),d(3,'NOTE',null,null,null)],currentLines:[line]};
const confirm=(p)=>({reviewFingerprint:p.reviewFingerprint,taskVersion:'1',totalsChecked:true,reviewedLineRefs:[line.input.lineRef]});
test('025 [示例] human confirms exact aliases, recalculates prices, shows discrepancies, no commercial post',()=>{
 const p=prepareTextReview(input);assert.equal(p.deltas[0].differenceCents,'1000');assert.equal(p.totalDifferenceCents,'1000');assert.equal(p.plan.source,'SMART_TEXT');assert.equal(p.plan.sourceRef,input.taskId);assert.equal(p.plan.grossCents,'1000');assert.equal(confirmTextPlan(input,confirm(p)).plan.persisted,false);
});
test('025 [示例] no silent alias fallback to different tenant/customer, no duplicate-line approval',()=>{
 const parsed=parseScopedText(source,scope,[{...a,orgId:id(23)},{...a,customerId:id(23)}]);assert.deepEqual(parsed.rows[1].choices,[]);
 const duplicate=parseScopedText(source,scope,[a,{...a,id:id(64)}]);assert.equal(duplicate.rows[1].match,'AMBIGUOUS');
 assert.throws(()=>prepareTextReview({...input,decisions:input.decisions.slice(1)}),fails('ALL_ROWS_REQUIRED'));
 assert.throws(()=>prepareTextReview({...input,decisions:[input.decisions[0],input.decisions[0],input.decisions[2]]}),fails('DUPLICATE_LINE'));
 assert.throws(()=>prepareTextReview({...input,approvedAliases:[cust,{...a,version:'2'}]}),fails('STALE_ALIAS'));
});
test('025 [示例] changed authoritative price, source revision or missing confirmation refuses submission',()=>{
 const p=prepareTextReview(input),c=confirm(p);
 assert.throws(()=>confirmTextPlan({...input,currentLines:[{...line,rules:[{...rule,basis:{kind:'FIXED',priceE4:'90000'}}]}]},c),fails('REVIEW_CHANGED'));
 assert.throws(()=>confirmTextPlan({...input,taskVersion:'2'},c),fails('REVIEW_CHANGED'));
 assert.throws(()=>confirmTextPlan(input,{...c,reviewedLineRefs:[]}),fails('CONFIRM_ALL_LINES'));
 assert.throws(()=>confirmTextPlan(input,{...c,totalsChecked:false}),fails('REVIEW_CHANGED'));
 assert.notEqual(prepareTextReview({...input,taskId:id(19)}).reviewFingerprint,p.reviewFingerprint);
});

test('025 [示例] missing customer alias requires explicit human selection of the same authorised customer, never silent cross-customer',()=>{
 const changed={...input,approvedAliases:[a],decisions:[{...input.decisions[0],aliasId:null,aliasVersion:null,manualCustomerId:scope.customerId},...input.decisions.slice(1)]};
 assert.equal(prepareTextReview(changed).plan.scope.customerId,scope.customerId);
 assert.throws(()=>prepareTextReview({...changed,decisions:[{...changed.decisions[0],manualCustomerId:id(77)},...changed.decisions.slice(1)]}),fails('CUSTOMER_REVIEW'));
});
