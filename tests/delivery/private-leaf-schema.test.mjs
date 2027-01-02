import {test} from 'node:test';
import assert from 'node:assert/strict';
import {id} from './ordinary-draft-fixtures.mjs';
import {privateLeafDb} from './private-leaf-db.mjs';
test('024 [示例] SQLite on actual continuous 001–026 schema: scoped terms, true second-person approval, immutable rows and no foreign-key errors',()=>{
 const {db,add}=privateLeafDb();try{
 assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
 const terms=[id(1),id(2),id(8),1,id(6),id(7),1,'PROJECT_BASE',null,null,'2026-12-28',null,'FIXED',40000,1,1,1300,id(9),id(21),100];
 add('delivery_price_terms',...terms);
 assert.throws(()=>add('delivery_price_decision',id(1),id(2),id(8),1,id(9),id(9),'APPROVED',id(22),101));
 add('delivery_price_decision',id(1),id(2),id(8),1,id(9),id(10),'APPROVED',id(22),101);
 assert.throws(()=>add('delivery_price_decision',id(1),id(2),id(8),1,id(9),id(10),'REJECTED',id(23),102));
 assert.throws(()=>db.exec("UPDATE delivery_price_terms SET base_price_e4=1"));
 assert.throws(()=>db.exec("DELETE FROM delivery_price_decision"));
 assert.throws(()=>add('delivery_order_source',id(1),id(2),'INTERNAL_PROXY',id(30),1,id(31),id(9),id(4),id(3),'a'.repeat(64),104));
 assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);assert.equal(db.prepare('SELECT count(*) n FROM sales_order').get().n,0);
 }finally{db.close()}
});
test('025 [示例] SQLite real task and source lines with scoped aliases; cannot confirm non-existent commercial order or mutate originals',()=>{
 const {db,add}=privateLeafDb();try{
 assert.throws(()=>add('customer_alias',id(1),id(2),id(60),1,id(3),'示例甲',id(9),id(10),'ACTIVE'));
 add('smart_alias_request',id(1),id(2),id(70),id(60),0,'CUSTOMER',id(3),'示例甲',null,null,null,null,'ACTIVE',id(9),id(72),90);
 add('smart_alias_decision',id(1),id(2),id(70),id(9),id(10),id(73),'APPROVED',91);
 add('smart_alias_request',id(1),id(2),id(75),id(61),0,'SKU_UNIT',id(3),'土豆',id(6),id(7),1,'kg','ACTIVE',id(9),id(76),92);
 add('smart_alias_decision',id(1),id(2),id(75),id(9),id(10),id(77),'APPROVED',93);
 add('customer_alias',id(1),id(2),id(60),1,id(3),'示例甲',id(9),id(10),'ACTIVE');
 add('sku_alias',id(1),id(2),id(61),1,id(3),'土豆',id(6),id(7),1,'kg',id(9),id(10),'ACTIVE');
 assert.throws(()=>add('sku_alias',id(1),id(2),id(62),1,id(3),'土豆',id(66),id(7),1,'kg',id(9),id(10),'ACTIVE'));
 add('ai_intake_job',id(1),id(2),id(18),1,id(4),id(3),id(9),'[示例] 土豆2kg','f'.repeat(64),id(68),120);
 add('ai_intake_line',id(1),id(2),id(18),1,1,'ITEM_HINT');
 assert.throws(()=>add('ai_intake_line',id(1),id(2),id(18),2,1,'ITEM_HINT'));
 assert.throws(()=>db.exec("UPDATE ai_intake_job SET source_text='rewrite'"));
 assert.throws(()=>add('ai_intake_confirmation',id(1),id(2),id(18),1,'SMART_TEXT',id(10),'a'.repeat(64),'b'.repeat(64),100));
 assert.equal(db.prepare('SELECT count(*) n FROM sales_order').get().n,0);assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
 }finally{db.close()}
});
