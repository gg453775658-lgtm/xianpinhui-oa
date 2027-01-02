import type {Transaction} from '../connection.js';
import {sql} from '../sql.js';
import {d2fail,d2n} from './compliance-rule.js';
/** Recognize only explicitly registered complete later schemas, not arbitrary future prefixes. */
export const DELIVERY_DRAFT_SCHEMA='20261230002400_delivery_price_and_order_draft';
export const SMART_TEXT_SCHEMA='20261230002500_smart_text_intake';
export const QUARANTINE_RECHECK_SCHEMA='20261230002600_core_quarantine_recheck';
export const INVENTORY_COUNT_SCHEMA='20261230002700_core_inventory_count';
export const INTAKE_SOURCE_SCHEMA='20261230002800_intake_source_and_confirmed_drafts';
export const DELIVERY_FULFILLMENT_SCHEMA='20261230002900_delivery_picking_internal_trips';
export const isRecheckEra=(latest:unknown):latest is string=>latest===QUARANTINE_RECHECK_SCHEMA||latest===INVENTORY_COUNT_SCHEMA||latest===INTAKE_SOURCE_SCHEMA||latest===DELIVERY_FULFILLMENT_SCHEMA;
export function isDeliveryEra(latest:string){return latest===DELIVERY_DRAFT_SCHEMA||latest===SMART_TEXT_SCHEMA||isRecheckEra(latest);}
const deliveryTables="'delivery_price_terms','delivery_price_decision','delivery_order_source','delivery_proxy_intent','delivery_order_line_price','delivery_price_end_request','delivery_price_end_decision'";
const smartTables="'ai_intake_job','ai_intake_line','smart_alias_request','smart_alias_decision','customer_alias','sku_alias','ai_intake_review_line','ai_intake_confirmation'";
// All six groups use the same snapshot and table-name predicate. Count each
// independently in one catalogue read; never use a combined total.
const tableGroups={
 delivery:deliveryTables,
 smart:smartTables,
 recheck:"'quarantine_recheck_case','quarantine_recheck_event','quarantine_recheck_evidence'",
 inventory:"'inventory_count_task','inventory_count_task_line','inventory_count_observation','inventory_count_event'",
 intake:"'intake_origin','intake_capture','intake_review'",
 fulfillment:"'delivery_pick_task','delivery_pick_task_line','delivery_pick_event','delivery_pick_observation','delivery_pick_dispatch_link','delivery_trip','delivery_trip_stop','delivery_trip_event'",
} as const;
const catalogueCounts=(column:'name'|'table_name')=>'SELECT '+Object.entries(tableGroups).map(([alias,names])=>
 `COUNT(CASE WHEN ${column} IN (${names}) THEN 1 END) AS ${alias}`).join(', ')+' FROM ';
const tableCounts={
 sqlite:catalogueCounts('name')+"sqlite_master WHERE type='table'",
 postgres:catalogueCounts('table_name')+"information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'",
 values:[],
};
const known=new WeakMap<Transaction,boolean>();
export async function requireDeliveryEra(tx:Transaction,latest:string){
 if(!isDeliveryEra(latest))d2fail(503);if(known.get(tx))return true;
 const [m]=await tx.query(sql`SELECT COUNT(*) AS n FROM _prisma_migrations WHERE migration_name=${DELIVERY_DRAFT_SCHEMA} AND finished_at IS NOT NULL AND rolled_back_at IS NULL`);
 const [smart]=await tx.query(sql`SELECT COUNT(*) AS n FROM _prisma_migrations WHERE migration_name=${SMART_TEXT_SCHEMA} AND finished_at IS NOT NULL AND rolled_back_at IS NULL`);
 const expected=latest!==DELIVERY_DRAFT_SCHEMA?1n:0n;
 if(!m||!smart||d2n(m,'n')!==1n||d2n(smart,'n')!==expected)d2fail(503);
 const [counts]=await tx.query(tableCounts);
 if(!counts||d2n(counts,'delivery')!==7n||d2n(counts,'smart')!==8n*expected)d2fail(503);
 if(d2n(counts,'recheck')!==(isRecheckEra(latest)?3n:0n))d2fail(503);
 if(d2n(counts,'inventory')!==((latest===INVENTORY_COUNT_SCHEMA||latest===INTAKE_SOURCE_SCHEMA||latest===DELIVERY_FULFILLMENT_SCHEMA)?4n:0n))d2fail(503);
 if(d2n(counts,'intake')!==((latest===INTAKE_SOURCE_SCHEMA||latest===DELIVERY_FULFILLMENT_SCHEMA)?3n:0n))d2fail(503);
 if(d2n(counts,'fulfillment')!==(latest===DELIVERY_FULFILLMENT_SCHEMA?8n:0n))d2fail(503);
 known.set(tx,true);return true;
}
