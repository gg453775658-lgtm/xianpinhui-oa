export const HEALTH_ROUTE = '/api/v1/health' as const;

export interface HealthResponse {
  readonly status: 'ok';
  readonly service: 'xianpinhui-oa-api';
  readonly readiness: 'not-configured';
  readonly requestId: string;
}

export const healthResponseSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['status', 'service', 'readiness', 'requestId'],
  properties: {
    status: { type: 'string', const: 'ok' },
    service: { type: 'string', const: 'xianpinhui-oa-api' },
    readiness: { type: 'string', const: 'not-configured' },
    requestId: { type: 'string' }
  }
} as const;

export function createHealthResponse(requestId: string): HealthResponse {
  return { status: 'ok', service: 'xianpinhui-oa-api', readiness: 'not-configured', requestId };
}

export { parseInt64, parseNonNegativeInt64, formatInt64 } from './decimal.js';

export type {CashRecordInput,CashAllocationInput,CashReversalInput,CashHistoryReceipt} from './core/cash-allocation.js';

export type {InvoiceDirection,InvoicePaperKind,InvoiceMatchKind,InvoiceItemKind,InvoiceAction,InvoiceAmountDto,InvoicePaperLineInput,PaperInvoiceInput,InvoiceMatchLineInput,InvoiceMatchInput} from './core/invoice-reconcile/index.js';
