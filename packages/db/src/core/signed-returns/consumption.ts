import {hasInvoiceSchema} from '../invoice-reconcile/schema.js';
import {activeInvoiceMatched} from '../invoice-reconcile/facts.js';
import {hasCashSchema,netCashAllocated} from '../cash-allocation/balances.js';
import type {Transaction} from '../../connection.js';
import type {ReceivableUse} from '@xph/domain';
import type {WarehouseScope} from '../reservation-ledger.js';
import {sql} from '../../sql.js';
import {hasSignedReturns} from './schema.js';
/** 02100 has neither cash allocations nor invoice matches. An unrecognized
 * schema, missing scoped typed receivable or downstream provider is not zero.
 * A 022/023 integration must replace the conditional with real net link reads
 * and serialize both writers on the same origin before admitting that schema. */
export async function readConsumption(tx:Transaction,w:WarehouseScope,arId:string|null):Promise<ReceivableUse>{
 if(!await hasSignedReturns(tx))return {state:'UNKNOWN'};
 if(arId!==null&&!(await tx.query(sql`SELECT a.id FROM receivable_open_item a JOIN delivery_signature_request r ON r.org_id=a.org_id AND r.id=a.signature_id AND r.customer_id=a.customer_id AND r.project_id=a.project_id WHERE a.id=${arId} AND a.org_id=${w.orgId} AND a.project_id=${w.projectId} AND r.warehouse_id=${w.warehouseId}`)).length)return {state:'UNKNOWN'};
 return {state:'KNOWN',cash:arId!==null&&await hasCashSchema(tx)?await netCashAllocated(tx,w,'AR',arId):0n,invoice:arId!==null&&await hasInvoiceSchema(tx)?await activeInvoiceMatched(tx,w,'AR',arId):0n};
}
