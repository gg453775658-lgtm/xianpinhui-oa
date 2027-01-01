import {isDeliveryEra} from '../delivery-stack-schema.js';
import {INVOICE_MIGRATION,hasInvoiceSchema} from '../invoice-reconcile/schema.js';
import {CASH_SCHEMA,hasCashSchema} from '../cash-allocation/balances.js';
import type {Transaction} from '../../connection.js';
import {d2fail,d2n} from '../compliance-rule.js';
export const SIGNED_RETURN_SCHEMA='20261230002100_core_signed_return_and_red_correction';
const tableNames="'signed_return_request','signed_return_request_line','signed_return_event','signed_return_command','signed_return_posting','signed_return_post_line','receivable_adjustment','signed_return_guard'";
const seen=new WeakMap<Transaction,boolean>();
export async function hasSignedReturns(tx:Transaction){
 const hit=seen.get(tx);if(hit!==undefined)return hit;
 const head='SELECT (SELECT MAX(migration_name) FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL) AS latest, (SELECT COUNT(*) FROM INFORMATION_MARK) AS unexpected, COUNT(*) AS n FROM ';
 const [r]=await tx.query({sqlite:head.replace('INFORMATION_MARK', "sqlite_master WHERE name IN ('cash_allocation_post_line','invoice_match_post_line','cash_record_posting','invoice_match_posting')")+"sqlite_master WHERE type='table' AND name IN ("+tableNames+")",postgres:head.replace('INFORMATION_MARK', "information_schema.tables WHERE table_schema='public' AND table_name IN ('cash_allocation_post_line','invoice_match_post_line','cash_record_posting','invoice_match_posting')")+"information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' AND table_name IN ("+tableNames+")",values:[]});
 if(!r||typeof r.latest!=='string')d2fail(503);
 if(r.latest===INVOICE_MIGRATION||isDeliveryEra(r.latest)){if(d2n(r,'unexpected')!==4n||d2n(r,'n')!==8n||!await hasCashSchema(tx)||!await hasInvoiceSchema(tx))d2fail(503);seen.set(tx,true);return true;}
 if(r.latest===CASH_SCHEMA){if(d2n(r,'unexpected')!==2n||d2n(r,'n')!==8n||!await hasCashSchema(tx))d2fail(503);seen.set(tx,true);return true;}
 if(d2n(r,'unexpected')!==0n)d2fail(503);
 if(r.latest<SIGNED_RETURN_SCHEMA&&d2n(r,'n')===0n){seen.set(tx,false);return false;}
 if(r.latest!==SIGNED_RETURN_SCHEMA||d2n(r,'n')!==8n)d2fail(503);seen.set(tx,true);return true;
}
