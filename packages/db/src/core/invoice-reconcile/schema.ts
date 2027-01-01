import {isDeliveryEra,requireDeliveryEra} from '../delivery-stack-schema.js';
import type {Transaction} from '../../connection.js';
import {d2fail,d2n} from '../compliance-rule.js';
export const INVOICE_MIGRATION='20261230002300_core_invoice_matching_project_ledger';
const tables="'invoice_record_request','invoice_record_line','invoice_record_event','invoice_record_command','invoice_record','invoice_match_request','invoice_match_line','invoice_match_event','invoice_match_command','invoice_match_posting','invoice_match_post_line','invoice_match_reversal'";
const seen=new WeakMap<Transaction,boolean>();
export async function hasInvoiceSchema(tx:Transaction){
 const old=seen.get(tx);if(old!==undefined)return old;
 const base="SELECT (SELECT MAX(migration_name) FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL) AS latest, COUNT(*) AS present FROM ";
 const [row]=await tx.query({sqlite:base+"sqlite_master WHERE type='table' AND name IN ("+tables+")",postgres:base+"information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' AND table_name IN ("+tables+")",values:[]});
 if(!row||typeof row.latest!=='string')d2fail(503);const present=d2n(row,'present');
 if(row.latest<INVOICE_MIGRATION&&present===0n){seen.set(tx,false);return false;}
 if((row.latest!==INVOICE_MIGRATION&&!isDeliveryEra(row.latest))||present!==12n||isDeliveryEra(row.latest)&&!await requireDeliveryEra(tx,row.latest))d2fail(503);
 seen.set(tx,true);return true;
}
export async function requireInvoiceSchema(tx:Transaction){if(!await hasInvoiceSchema(tx))d2fail(404);}
