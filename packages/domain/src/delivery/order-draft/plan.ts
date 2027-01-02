import { formatInt64, parseNonNegativeInt64 } from '@xph/contracts';
import { previewPriceCandidate, type PriceRule, type QuoteContext, type QuoteResult } from '../price-preview.js';

/** Internal values supplied by the adapter from the same transaction, not API bodies or grants. */
export type DraftOrigin = 'INTERNAL_PROXY' | 'SMART_TEXT' | 'DELIVERY_FILE' | 'SMART_IMAGE';
export interface DraftScope {
  readonly orgId: string; readonly projectId: string; readonly customerId: string; readonly warehouseId: string;
  readonly projectVersion: string; readonly customerVersion: string; readonly linkVersion: string;
  readonly warehouseVersion: string; readonly warehouseLinkVersion: string; readonly businessDate: string;
  readonly deliveryDate: string; readonly gradeId: string | null; readonly gradeVersion: string | null;
}
export type FrozenQuote = Extract<QuoteResult, {status:'CANDIDATE_ONLY'}>['candidate'];
export interface DraftSelection {
  readonly lineRef: string; readonly skuId: string; readonly skuVersion: string; readonly unitId: string;
  readonly unitVersion: string; readonly qtyE3: string;
}
export interface CurrentLine {readonly input: DraftSelection; readonly context: QuoteContext; readonly rules: readonly PriceRule[]}
export interface DraftLine extends DraftSelection {
  readonly quote: FrozenQuote; readonly unitNumerator: string; readonly unitDenominator: string;
}
export interface DraftPlan {
  readonly kind: 'ORDINARY_DRAFT_PLAN'; readonly persisted: false;
  readonly source: DraftOrigin; readonly sourceRef: string; readonly sourceVersion: string; readonly scope: DraftScope;
  readonly lines: readonly DraftLine[]; readonly grossCents: string; readonly netCents: string; readonly taxCents: string;
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const isDraftId = (value: unknown): value is string => typeof value === 'string' && value.length === 36 && UUID.test(value);
export const isVersion = (v: unknown): v is string => typeof v === 'string' && /^[1-9][0-9]{0,18}$/.test(v) && BigInt(v)<=9223372036854775807n;
export function isDay(v: unknown): v is string {
  if (typeof v!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || v.startsWith('0000')) return false;
  const date=new Date(v+'T00:00:00Z'); return !Number.isNaN(date.getTime()) && date.toISOString().slice(0,10)===v;
}
export class DraftRuleError extends Error {
  constructor(readonly reason: string) { super('Ordinary draft needs review'); }
}
const reject = (reason: string): never => {throw new DraftRuleError(reason);};

/** No DB writes or accounting effects. Never accepts buyer-supplied prices or totals. */
export function planOrdinaryDraft(scope: DraftScope, source: DraftOrigin, sourceRef: string, sourceVersion: string, lines: readonly CurrentLine[]): DraftPlan {
  if (source !== 'INTERNAL_PROXY' && source !== 'SMART_TEXT' && source !== 'DELIVERY_FILE' && source !== 'SMART_IMAGE') reject('SOURCE_KIND');
  if (![scope.orgId,scope.projectId,scope.customerId,scope.warehouseId,sourceRef].every(isDraftId)
    || ![sourceVersion,scope.projectVersion,scope.customerVersion,scope.linkVersion,scope.warehouseVersion,scope.warehouseLinkVersion].every(isVersion)
    || !(scope.gradeId===null && scope.gradeVersion===null || isDraftId(scope.gradeId)&&isVersion(scope.gradeVersion))
    || !isDay(scope.businessDate) || !isDay(scope.deliveryDate) || scope.deliveryDate<scope.businessDate) reject('SCOPE');
  if (!Array.isArray(lines)||lines.length<1||lines.length>200) reject('LINES');
  const seen=new Set<string>(), result: DraftLine[]=[]; let gross=0n,net=0n,tax=0n;
  for (const {input, context, rules} of lines) {
    if (!isDraftId(input.lineRef)||seen.has(input.lineRef)) reject('LINE_REFERENCE');
    if (!isVersion(input.skuVersion)||!isVersion(input.unitVersion)||!isVersion(input.qtyE3)
      || scope.orgId!==context.orgId||scope.projectId!==context.projectId||scope.customerId!==context.customerId
      ||scope.gradeId!==context.gradeId||scope.businessDate!==context.businessDate||input.skuId!==context.skuId
      ||input.unitId!==context.unit.unitId||input.unitVersion!==context.unit.version||input.qtyE3!==context.qtyE3) reject('SCOPE_OR_VERSION');
    seen.add(input.lineRef);
    const found=previewPriceCandidate(context,rules);
    if (found.status==='REVIEW_REQUIRED')throw new DraftRuleError(found.reason);
    const q=found.candidate;
    gross+=parseNonNegativeInt64(q.grossCents);net+=parseNonNegativeInt64(q.netCents);tax+=parseNonNegativeInt64(q.taxCents);
    result.push({lineRef:input.lineRef,skuId:input.skuId,skuVersion:input.skuVersion,unitId:input.unitId,unitVersion:input.unitVersion,
      qtyE3:input.qtyE3,unitNumerator:context.unit.numerator,unitDenominator:context.unit.denominator,quote:q});
  }
  const {orgId,projectId,customerId,warehouseId,projectVersion,customerVersion,linkVersion,warehouseVersion,warehouseLinkVersion,
    businessDate,deliveryDate,gradeId,gradeVersion}=scope;
  try { return {kind:'ORDINARY_DRAFT_PLAN',persisted:false,source,sourceRef,sourceVersion,scope:{orgId,projectId,customerId,warehouseId,projectVersion,
    customerVersion,linkVersion,warehouseVersion,warehouseLinkVersion,businessDate,deliveryDate,gradeId,gradeVersion},lines:result,
    grossCents:formatInt64(gross),netCents:formatInt64(net),taxCents:formatInt64(tax)}; }
  catch { throw new DraftRuleError('AMOUNT_OVERFLOW'); }
}
