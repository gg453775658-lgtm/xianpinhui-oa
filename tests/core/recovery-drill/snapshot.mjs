// C-B6a: read-only checks of a newly generated, ordinary isolated fixture.
// The report contains digests and counts, never row values, credentials or file contents.
import {createHash} from 'node:crypto';
import {isFixturePrimary,fieldBigInt} from '../../../packages/db/dist/connection.js';
import {assertNotProduction} from '../../../packages/db/dist/fixture-guard.js';
import {sql} from '../../../packages/db/dist/index.js';
import {openItemFacts,cashPartFacts} from '../../../packages/db/dist/core/cash-allocation/balances.js';
import {matchedForItem} from '../../../packages/db/dist/core/invoice-reconcile/facts.js';

const ident=value=>{if(typeof value!=='string'||!/^[_a-z][_a-z0-9]*$/.test(value))throw Error('Unexpected fixture schema identifier');return '"'+value+'"';};
const query=(sqlite,postgres=sqlite)=>({sqlite,postgres,values:[]});
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const n=value=>fieldBigInt(value);
const canonical=value=>{
 if(value===null)return ['null'];
 if(typeof value==='bigint')return ['integer',value.toString()];
 if(typeof value==='number'){if(!Number.isFinite(value))throw Error('Invalid fixture number');return ['number',String(value)];}
 if(typeof value==='string'||typeof value==='boolean')return [typeof value,value];
 if(value instanceof Date)return ['date',value.toISOString()];
 if(value instanceof Uint8Array)return ['bytes',createHash('sha256').update(value).digest('hex'),value.byteLength];
 if(Array.isArray(value))return ['array',value.map(canonical)];
 if(value&&typeof value==='object')return ['object',Object.keys(value).sort().map(k=>[k,canonical(value[k])])];
 throw Error('Unsupported fixture value');
};
const rowHash=row=>hash(canonical(row));
const fromRows=rows=>({rows:rows.length,sha256:hash(rows.map(rowHash).sort())});
const check=(b,label)=>{if(!b)throw Error('Isolated recovery: '+label);};
const sum=(rows,field)=>rows.reduce((a,row)=>a+n(row[field]),0n);

// For PostgreSQL verify each actual FK relation in the known isolated schema;
// for SQLite use the engine's complete FK and integrity checks.
async function integrity(tx){
 if(tx.dialect==='sqlite'){
  const info=await tx.query(query('PRAGMA integrity_check'));
  check(info.length===1&&Object.values(info[0])[0]==='ok','SQLite integrity');
  check((await tx.query(query('PRAGMA foreign_key_check'))).length===0,'SQLite foreign keys');
  return {kind:'SQLITE_ENGINE',foreignKeysVerified:true,integrityVerified:true};
 }
 const constraints=await tx.query(query('',`SELECT c.oid::text AS constraint_id,c.convalidated,c.confmatchtype::text AS match_type,
 child.relname AS child_table,parent.relname AS parent_table,pn.nspname AS parent_schema,p.pos,
 ca.attname AS child_column,pa.attname AS parent_column
 FROM pg_constraint c JOIN pg_class child ON child.oid=c.conrelid
 JOIN pg_namespace cn ON cn.oid=child.relnamespace JOIN pg_class parent ON parent.oid=c.confrelid
 JOIN pg_namespace pn ON pn.oid=parent.relnamespace
 CROSS JOIN LATERAL unnest(c.conkey,c.confkey) WITH ORDINALITY AS p(child_key,parent_key,pos)
 JOIN pg_attribute ca ON ca.attrelid=child.oid AND ca.attnum=p.child_key
 JOIN pg_attribute pa ON pa.attrelid=parent.oid AND pa.attnum=p.parent_key
 WHERE c.contype='f' AND cn.nspname='public' ORDER BY c.oid,p.pos`));
 const groups=new Map();
 for(const r of constraints){
  check(r.convalidated===true&&r.parent_schema==='public'&&(r.match_type==='s'||r.match_type==='f'),'PostgreSQL FK catalog');
  const key=String(r.constraint_id),g=groups.get(key)??{child:r.child_table,parent:r.parent_table,match:r.match_type,pairs:[]};
  g.pairs.push([ident(r.child_column),ident(r.parent_column)]);groups.set(key,g);
 }
 check(groups.size>0,'PostgreSQL FK catalog empty');
 for(const g of groups.values()){
  const child=ident(g.child),parent=ident(g.parent);
  const allNull=g.pairs.map(([a])=>'c.'+a+' IS NULL').join(' AND ');
  const anyNull=g.pairs.map(([a])=>'c.'+a+' IS NULL').join(' OR ');
  const equality=g.pairs.map(([a,b])=>'p.'+b+'=c.'+a).join(' AND ');
  const noParent='NOT EXISTS (SELECT 1 FROM public.'+parent+' p WHERE '+equality+')';
  const violation=g.match==='f'?'NOT ('+allNull+') AND (('+anyNull+') OR '+noParent+')':'NOT ('+anyNull+') AND '+noParent;
  const rows=await tx.query(query('', 'SELECT 1 AS invalid FROM public.'+child+' c WHERE '+violation+' LIMIT 1'));
  check(rows.length===0,'PostgreSQL foreign key relation');
 }
 return {kind:'POSTGRES_RELATIONAL',foreignKeysVerified:true,constraintCount:groups.size};
}

async function business(tx){
 const journals=await tx.query(sql`SELECT j.org_id,j.project_id,j.posting_id,j.line_count,j.total_cents,
  COUNT(l.id) AS actual_lines,COALESCE(SUM(l.debit_cents),0) AS debits,COALESCE(SUM(l.credit_cents),0) AS credits
  FROM journal_event j LEFT JOIN journal_line l ON l.org_id=j.org_id AND l.project_id=j.project_id AND l.posting_id=j.posting_id
  GROUP BY j.org_id,j.project_id,j.posting_id,j.line_count,j.total_cents`);
 check(journals.every(r=>n(r.line_count)===n(r.actual_lines)&&n(r.total_cents)===n(r.debits)&&n(r.debits)===n(r.credits)),'per-posting balanced journal');
 const accounts=await tx.query(sql`SELECT org_id,project_id,account_code,SUM(debit_cents) AS debit,SUM(credit_cents) AS credit
  FROM journal_line GROUP BY org_id,project_id,account_code`);
 const owned=await tx.query(sql`SELECT id,org_id,project_id,warehouse_id,sku_id,base_unit_id,base_unit_version,qty_e3,cost_cents,bucket FROM cost_layer`);
 // The built-in scenario deliberately uses one actual SKU/unit. Never add unlike units silently.
 check(new Set(owned.map(r=>JSON.stringify([r.sku_id,r.base_unit_id,String(r.base_unit_version)]))).size===1,'single fixture stock measurement unit');
 const stockIns=await tx.query(sql`SELECT qty_e3 FROM stock_move`);
 const dispatches=await tx.query(sql`SELECT qty_e3 FROM stock_out_move`);
 const signatures=await tx.query(sql`SELECT qty_e3 FROM delivery_signature_post_line`);
 const refused=await tx.query(sql`SELECT qty_e3 FROM rejected_return_post_line`);
 const signedReturns=await tx.query(sql`SELECT qty_e3 FROM signed_return_post_line`);
 const inbound=sum(stockIns,'qty_e3'),outbound=sum(dispatches,'qty_e3'),accepted=sum(signatures,'qty_e3'),returned=sum(refused,'qty_e3'),afterSigned=sum(signedReturns,'qty_e3');
 check(inbound>=outbound&&outbound>=accepted+returned&&accepted>=afterSigned,'physical quantity conservation');
 const transit=await tx.query(sql`SELECT * FROM s20_transit_state`);
 const ar=await tx.query(sql`SELECT id,org_id,project_id FROM receivable_open_item`);
 const ap=await tx.query(sql`SELECT id,org_id,project_id FROM open_item WHERE direction='AP'`);
 const open=[];
 for(const [kind,rows] of [['AR',ar],['AP',ap]])for(const r of rows){
  const w={orgId:r.org_id,projectId:r.project_id},f=await openItemFacts(tx,w,kind,r.id);
  const inv=await matchedForItem(tx,w,{kind,id:r.id});
  check(f.outstandingCents>=0n&&f.validNetCashAllocationCents>=0n&&f.netRecognizedGrossCents===f.outstandingCents+f.validNetCashAllocationCents&&inv.grossCents>=0n&&inv.grossCents<=f.netRecognizedGrossCents,'open item reconciliation and invoice allowance');
  open.push({kind,org:r.org_id,project:r.project_id,id:r.id,recognized:f.netRecognizedGrossCents,allocated:f.validNetCashAllocationCents,outstanding:f.outstandingCents,invoice:inv});
 }
 const postedParts=await tx.query(sql`SELECT p.id,p.org_id,p.project_id FROM cash_record_part p
 JOIN cash_record_request r ON r.id=p.request_id AND r.org_id=p.org_id AND r.kind='REGISTER'
 JOIN cash_record_posting h ON h.part_id=p.id AND h.org_id=p.org_id AND h.project_id=p.project_id`);
 const cash=[];for(const r of postedParts)cash.push(await cashPartFacts(tx,{orgId:r.org_id,projectId:r.project_id},r.id));
 const financeFor=(kind,subset=open)=>{const items=subset.filter(r=>r.kind===kind);return {items:items.length,
  recognizedCents:sum(items,'recognized').toString(),allocatedCents:sum(items,'allocated').toString(),outstandingCents:sum(items,'outstanding').toString(),
  invoiceMatchedCents:items.reduce((v,r)=>v+r.invoice.grossCents,0n).toString()};};
 const scopeOf=r=>JSON.stringify([r.org_id??r.org,r.project_id??r.project]);
 const scopeKeys=[...new Set([...journals,...open].map(scopeOf))].sort();
 const projects=scopeKeys.map((key,index)=>{const js=journals.filter(r=>scopeOf(r)===key),items=open.filter(r=>scopeOf(r)===key);return {
  label:'[示例] 项目 '+String(index+1),journalEvents:js.length,debitCents:sum(js,'debits').toString(),creditCents:sum(js,'credits').toString(),receivables:financeFor('AR',items),payables:financeFor('AP',items)};});
 const [day]=await tx.query(sql`SELECT MAX(business_day) AS business_day FROM posting_event`);
 return {businessDay:day?.business_day??null,postings:journals.length,balanced:true,
  debitCents:sum(journals,'debits').toString(),creditCents:sum(journals,'credits').toString(),
  inventory:{measurement:'one fixture SKU/base-unit version',layers:owned.length,originalCostCents:sum(owned,'cost_cents').toString(),inboundQtyE3:inbound.toString(),outboundQtyE3:outbound.toString(),
   acceptedQtyE3:accepted.toString(),refusedReturnedQtyE3:returned.toString(),signedReturnedQtyE3:afterSigned.toString(),
   warehouseQtyE3:(inbound-outbound+returned+afterSigned).toString(),transitQtyE3:(outbound-accepted-returned).toString(),transitFacts:fromRows(transit)},
  receivables:financeFor('AR'),payables:financeFor('AP'),cashParts:fromRows(cash),
  reconciledItems:fromRows(open),projects,projectAccountFacts:fromRows(accounts)};
}

// Trusted catalog, only a fresh isolated primary whose applications have already stopped.
// No externally supplied identifiers and no arbitrary database paths.
export async function captureFixtureState(db){
 assertNotProduction(process.env);check(isFixturePrimary(db),'isolated primary required');
 return db.transaction(async tx=>{
  const names=(await tx.query(query(
   "SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
   "SELECT table_name AS name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' ORDER BY table_name"))).map(r=>String(r.name));
  check(names.length>0&&new Set(names).size===names.length&&names.includes('_prisma_migrations'),'actual table inventory');
  const tables={};for(const name of names){const quoted=ident(name);tables[name]=fromRows(await tx.query(query('SELECT * FROM '+quoted,'SELECT * FROM public.'+quoted)));}
  const details={tables,integrity:await integrity(tx),business:await business(tx)};
  return {sha256:hash(details),...details};
 });
}
export const equalState=(a,b)=>a.sha256===b.sha256&&JSON.stringify(a)===JSON.stringify(b);
