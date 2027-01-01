import {isDeliveryEra} from './delivery-stack-schema.js';
import {INVOICE_MIGRATION} from './invoice-reconcile/schema.js';
import {CASH_SCHEMA} from './cash-allocation/balances.js';
import type {Transaction} from '../connection.js';
import {sql} from '../sql.js';
import {d2fail,d2n} from './compliance-rule.js';
import {SIGNED_RETURN_SCHEMA,hasSignedReturns} from './signed-returns/schema.js';
export const OUTCOME_SCHEMA='20261230002000_core_delivery_reject_return_quarantine';
const tables="'delivery_refusal_request','delivery_refusal_request_line','delivery_refusal_event','delivery_refusal_command','rejected_return_request','rejected_return_request_line','rejected_return_event','rejected_return_command','rejected_return_posting','rejected_return_post_line','transit_outcome_order','transit_outcome_guard'";
const views="'s20_source_versions','s20_confirmed_refusal','s20_transit_state'";
const base='SELECT (SELECT MAX(migration_name) FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL) AS latest,';
// Every Database transaction creates its own connection object. Re-use a
// schema fact only in this exact snapshot, never across requests/migrations.
const schemaFacts=new WeakMap<Transaction,boolean>();
/** A normal effective write coordinates the real dispatch before the old sale
 * recognition fence. SQLite already owns its write transaction. PostgreSQL
 * reuses its existing SERIALIZABLE retry if another actual outcome won. */
export async function lockOutcome(tx:Transaction,dispatchId:string,generation:bigint){
 const q=sql`SELECT generation FROM transit_outcome_guard WHERE dispatch_id=${dispatchId}`;
 const [r]=await tx.query(tx.dialect==='postgres'?{...q,postgres:q.postgres+' FOR UPDATE'}:q);
 if(!r||d2n(r,'generation')!==generation)d2fail(409);
}
export async function hasOutcomeSchema(tx:Transaction){
 const cached=schemaFacts.get(tx);if(cached!==undefined)return cached;
 const [r]=await tx.query({sqlite:base+" (SELECT COUNT(*) FROM sqlite_master WHERE (type='table' AND name IN ("+tables+")) OR (type='view' AND name IN ("+views+"))) AS present,(SELECT COUNT(*) FROM pragma_table_info('delivery_signature_request') WHERE name='expected_resolution_version' AND type='BIGINT') AS signature_column",
 postgres:base+" (SELECT COUNT(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND ((c.relkind='r' AND c.relname IN ("+tables+")) OR (c.relkind='v' AND c.relname IN ("+views+")))) AS present,(SELECT COUNT(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='delivery_signature_request' AND column_name='expected_resolution_version' AND data_type='bigint') AS signature_column",values:[]});
 if(!r||typeof r.latest!=='string')d2fail(503);
 const count=d2n(r,'present'),column=d2n(r,'signature_column');
 if(r.latest<OUTCOME_SCHEMA&&count===0n&&column===0n){schemaFacts.set(tx,false);return false;}
 if((r.latest!==OUTCOME_SCHEMA&&r.latest!==SIGNED_RETURN_SCHEMA&&r.latest!==CASH_SCHEMA&&r.latest!==INVOICE_MIGRATION&&!isDeliveryEra(r.latest))||(r.latest===SIGNED_RETURN_SCHEMA||r.latest===CASH_SCHEMA||r.latest===INVOICE_MIGRATION||isDeliveryEra(r.latest))&&!await hasSignedReturns(tx)||count!==15n||column!==1n)d2fail(503);schemaFacts.set(tx,true);return true;
}
