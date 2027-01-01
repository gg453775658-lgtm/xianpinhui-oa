/**
 * OA-013-D1 PRE-ACTIVATION CANDIDATE. Pure arithmetic and observation checks.
 * This module is intentionally not exported by the package or registered in any
 * route. It accepts explicit supplied facts, never obtains authority, creates a
 * receipt/lot, reserves quantity, declares food safety, or posts anything.
 * Production callers still require real scoped transactions, immutable sources,
 * independent review, trusted clock, and DB-enforced uniqueness/quantity.
 */
const MAX_INT64 = 9223372036854775807n;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const POS_OR_ZERO = /^(0|[1-9][0-9]{0,18})$/;
const MAX_SPLITS = 200;
const FIXED_CONTROL = /[\p{Cc}\p{Cs}]/u;
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

export const ARRIVAL_REJECTION_REASONS = Object.freeze([
  'DAMAGED_PACKAGING', 'TEMPERATURE_OR_CONDITION', 'EXPIRED',
  'LABEL_OR_EVIDENCE_MISSING', 'MANUFACTURER_VARIATION', 'OTHER_REJECTION',
] as const);
export const ARRIVAL_REVIEW_RETURN_REASONS = Object.freeze([
  'SOURCE_OR_QUANTITY', 'IDENTITY_OR_DATE', 'DUPLICATE_OR_WRONG_OBSERVATION', 'OTHER_REVIEW',
] as const);
type RejectionReason = typeof ARRIVAL_REJECTION_REASONS[number];
type ReviewReturnReason = typeof ARRIVAL_REVIEW_RETURN_REASONS[number];
type EndBoundary = 'INCLUSIVE_DATE' | 'EXCLUSIVE_DATE';
export type LotIdentityCandidate =
  | 'MANUFACTURER_UNKNOWN' | 'VARIATION_REQUIRED' | 'CHANNEL_UNVERIFIED'
  | 'BATCH_UNKNOWN' | 'DATE_UNKNOWN' | 'DATE_INCONSISTENT' | 'LOT_CONFLICT'
  | 'IDENTIFIED';
export type ExpiryAtArrival =
  | 'UNKNOWN' | 'INVALID' | 'CURRENT_AT_ARRIVAL' | 'EXPIRED_AT_ARRIVAL';
export type ArrivalPlanningErrorCode =
  | 'INVALID_INPUT' | 'DATE_OVERFLOW' | 'QUANTITY_NOT_CONSERVED'
  | 'SOURCE_MISMATCH' | 'LOT_SNAPSHOT_MISMATCH' | 'INCONSISTENT_SUPPLIED_TOTAL'
  | 'QUOTA_EXCEEDED' | 'REVISION_MISMATCH' | 'CROSS_DAY_CORRECTION_REQUIRED';
export class ArrivalPlanningError extends Error {
  constructor(readonly code: ArrivalPlanningErrorCode) {
    super(code);
    this.name = 'ArrivalPlanningError';
  }
}
function fail(code: ArrivalPlanningErrorCode): never {
  throw new ArrivalPlanningError(code);
}
type Plain = Record<string, unknown>;
function exactRecord(input: unknown, keys: readonly string[]): Plain {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) fail('INVALID_INPUT');
  const proto = Object.getPrototypeOf(input);
  const actual = Reflect.ownKeys(input);
  if ((proto !== Object.prototype && proto !== null) || actual.length !== keys.length ||
    !keys.every(key => Object.hasOwn(input, key)) ||
    !actual.every(key => typeof key === 'string' && keys.includes(key) &&
      Object.hasOwn(Object.getOwnPropertyDescriptor(input, key) ?? {}, 'value'))) fail('INVALID_INPUT');
  return input as Plain;
}
function list(input: unknown, minimum: number, maximum: number): unknown[] {
  if (!Array.isArray(input) || Object.getPrototypeOf(input) !== Array.prototype ||
    input.length < minimum || input.length > maximum) fail('INVALID_INPUT');
  // Require contiguous own data entries; do not coerce sparse arrays or inherited items.
  if (Reflect.ownKeys(input).length !== input.length + 1) fail('INVALID_INPUT');
  for (let i = 0; i < input.length; ++i) {
    if (!Object.hasOwn(Object.getOwnPropertyDescriptor(input, String(i)) ?? {}, 'value')) fail('INVALID_INPUT');
  }
  return [...input];
}
function id(value: unknown): string {
  if (typeof value !== 'string' || value.length !== 36 || !UUID.test(value)) fail('INVALID_INPUT');
  return value;
}
function optionalId(value: unknown): string | null {
  return value === null ? null : id(value);
}
function integer(value: unknown, allowZero = false): string {
  if (typeof value !== 'string' || !POS_OR_ZERO.test(value)) fail('INVALID_INPUT');
  const n = BigInt(value);
  if (n > MAX_INT64 || n.toString() !== value || (!allowZero && n === 0n)) fail('INVALID_INPUT');
  return value;
}
function choice<T extends string>(value: unknown, values: readonly T[]): T {
  if (typeof value !== 'string' || !values.includes(value as T)) fail('INVALID_INPUT');
  return value as T;
}
function rejectionReason(value: unknown, rejected: bigint): RejectionReason | null {
  if (rejected === 0n) {
    if (value !== null) fail('INVALID_INPUT');
    return null;
  }
  return choice(value, ARRIVAL_REJECTION_REASONS);
}
export function normalizeReviewReturnReason(value: unknown): ReviewReturnReason {
  return choice(value, ARRIVAL_REVIEW_RETURN_REASONS);
}
function daysInMonth(year: number, month: number): number {
  if (month === 2 && (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0))) return 29;
  const days = MONTH_DAYS[month - 1];
  if (days === undefined) fail('INVALID_INPUT');
  return days;
}
function civilDate(value: unknown): string {
  if (typeof value !== 'string' || value.length !== 10 || !/^\d{4}-\d{2}-\d{2}$/.test(value)) fail('INVALID_INPUT');
  const year = Number(value.slice(0, 4)), month = Number(value.slice(5, 7)), day = Number(value.slice(8));
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) fail('INVALID_INPUT');
  return value;
}
function optionalDate(value: unknown): string | null {
  return value === null ? null : civilDate(value);
}
function followingCivilDate(day: string): string {
  let y = Number(day.slice(0, 4)), m = Number(day.slice(5, 7)), d = Number(day.slice(8));
  if (d < daysInMonth(y, m)) ++d;
  else { d = 1; if (m === 12) { m = 1; ++y; } else ++m; }
  if (y > 9999) fail('DATE_OVERFLOW');
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
function optionalBatch(value: unknown): string | null {
  if (value === null) return null;
  // Never trim away a control character. The bound avoids huge normalization work.
  if (typeof value !== 'string' || value.length > 1024 || FIXED_CONTROL.test(value)) fail('INVALID_INPUT');
  const normalized = value.trim().normalize('NFC');
  if ([...normalized].length === 0 || [...normalized].length > 128 || FIXED_CONTROL.test(normalized)) fail('INVALID_INPUT');
  return normalized;
}
/** Normalizes only the observed batch/date for receipt evidence discovery. */
export function normalizeArrivalReportIdentity(batchNo:unknown, productionDate:unknown):Readonly<{batchNo:string;productionDate:string}> {
  const batch=optionalBatch(batchNo);if(batch===null)fail('INVALID_INPUT');
  return Object.freeze({batchNo:batch,productionDate:civilDate(productionDate)});
}
/** Pure conversion of an explicitly supplied trusted-capture UTC instant; no clock read. */
export function shanghaiCaptureDay(value: unknown): string {
  if (typeof value !== 'string' || value.length !== 24 || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) fail('INVALID_INPUT');
  civilDate(value.slice(0, 10));
  const time = new Date(value);
  if (!Number.isFinite(time.getTime()) || time.toISOString() !== value) fail('INVALID_INPUT');
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Shanghai', calendar: 'gregory', numberingSystem: 'latn',
    year: 'numeric', month: '2-digit', day: '2-digit', era: 'short',
  }).formatToParts(time);
  const part = (type: Intl.DateTimeFormatPartTypes): string => {
    const value = parts.find(item => item.type === type)?.value;
    if (value === undefined) fail('INVALID_INPUT');
    return value;
  };
  const year = part('year');
  if (part('era') !== 'AD' || year.length > 4) fail('DATE_OVERFLOW');
  return civilDate(`${year.padStart(4, '0')}-${part('month')}-${part('day')}`);
}
const SPLIT_KEYS = [
  'splitId', 'sourceLineId', 'actualSupplierId', 'actualSkuId',
  'expectedBaseUnitId', 'expectedBaseUnitVersion', 'arrivedBaseQtyE3',
  'immediateRejectedBaseQtyE3', 'temporaryCustodyBaseQtyE3', 'rejectionReason',
  'actualManufacturerId', 'batchNo', 'productionDate', 'labelEndDate', 'labelEndBoundary',
] as const;
export type NormalizedArrivalObservation = Readonly<{
  splitId: string; sourceLineId: string; actualSupplierId: string | null; actualSkuId: string;
  expectedBaseUnitId: string; expectedBaseUnitVersion: string;
  arrivedBaseQtyE3: string; immediateRejectedBaseQtyE3: string; temporaryCustodyBaseQtyE3: string;
  rejectionReason: RejectionReason | null; actualManufacturerId: string | null; batchNo: string | null;
  productionDate: string | null; labelEndDate: string | null; labelEndBoundary: EndBoundary | null;
  normalizedExclusiveExpiry: string | null;
}>;
export function normalizeArrivalObservation(input: unknown): NormalizedArrivalObservation {
  const x = exactRecord(input, SPLIT_KEYS);
  const arrived = integer(x.arrivedBaseQtyE3), rejected = integer(x.immediateRejectedBaseQtyE3, true);
  const custody = integer(x.temporaryCustodyBaseQtyE3, true);
  if (BigInt(rejected) > BigInt(arrived) || BigInt(custody) !== BigInt(arrived) - BigInt(rejected)) {
    fail('QUANTITY_NOT_CONSERVED');
  }
  const end = optionalDate(x.labelEndDate);
  const boundary = x.labelEndBoundary === null ? null :
    choice(x.labelEndBoundary, ['INCLUSIVE_DATE', 'EXCLUSIVE_DATE'] as const);
  const exclusive = end === null || boundary === null ? null :
    boundary === 'INCLUSIVE_DATE' ? followingCivilDate(end) : end;
  return Object.freeze({
    splitId: id(x.splitId), sourceLineId: id(x.sourceLineId),
    actualSupplierId: optionalId(x.actualSupplierId), actualSkuId: id(x.actualSkuId),
    expectedBaseUnitId: id(x.expectedBaseUnitId), expectedBaseUnitVersion: integer(x.expectedBaseUnitVersion),
    arrivedBaseQtyE3: arrived, immediateRejectedBaseQtyE3: rejected, temporaryCustodyBaseQtyE3: custody,
    rejectionReason: rejectionReason(x.rejectionReason, BigInt(rejected)),
    actualManufacturerId: optionalId(x.actualManufacturerId), batchNo: optionalBatch(x.batchNo),
    productionDate: optionalDate(x.productionDate), labelEndDate: end,
    labelEndBoundary: boundary, normalizedExclusiveExpiry: exclusive,
  });
}
const SOURCE_KEYS = [
  'orgId', 'projectId', 'warehouseId', 'poId', 'approvedContentVersion', 'sourceLineId',
  'supplierId', 'skuId', 'baseUnitId', 'baseUnitVersion', 'expectedManufacturerId',
] as const;
type SuppliedApprovedSource = Readonly<{
  orgId: string; projectId: string; warehouseId: string; poId: string;
  approvedContentVersion: string; sourceLineId: string; supplierId: string; skuId: string;
  baseUnitId: string; baseUnitVersion: string; expectedManufacturerId: string | null;
}>;
function sourceFacts(input: unknown): SuppliedApprovedSource {
  const s = exactRecord(input, SOURCE_KEYS);
  return Object.freeze({
    orgId: id(s.orgId), projectId: id(s.projectId), warehouseId: id(s.warehouseId), poId: id(s.poId),
    approvedContentVersion: integer(s.approvedContentVersion), sourceLineId: id(s.sourceLineId),
    supplierId: id(s.supplierId), skuId: id(s.skuId), baseUnitId: id(s.baseUnitId),
    baseUnitVersion: integer(s.baseUnitVersion), expectedManufacturerId: optionalId(s.expectedManufacturerId),
  });
}
function assertSourceMatches(source: SuppliedApprovedSource, obs: NormalizedArrivalObservation): void {
  if (obs.sourceLineId !== source.sourceLineId || obs.actualSupplierId !== source.supplierId ||
    obs.actualSkuId !== source.skuId || obs.expectedBaseUnitId !== source.baseUnitId ||
    obs.expectedBaseUnitVersion !== source.baseUnitVersion) fail('SOURCE_MISMATCH');
}
function expiryAtArrival(obs: NormalizedArrivalObservation, captureDay: string): ExpiryAtArrival {
  const { productionDate: prod, normalizedExclusiveExpiry: end } = obs;
  if ((prod !== null && prod > captureDay) || (prod !== null && end !== null && end <= prod)) return 'INVALID';
  if (end === null) return 'UNKNOWN';
  return captureDay >= end ? 'EXPIRED_AT_ARRIVAL' : 'CURRENT_AT_ARRIVAL';
}
type SuppliedLot = Readonly<{
  orgId: string; manufacturerId: string; skuId: string; batchNo: string;
  productionDate: string; exclusiveExpiry: string;
}>;
type LotSnapshot = Readonly<{ kind: 'NOT_CHECKED' | 'ABSENT'; fact: null }> |
  Readonly<{ kind: 'PRESENT'; fact: SuppliedLot }>;
function suppliedLot(input: unknown): LotSnapshot {
  const x = exactRecord(input, ['kind', 'fact']);
  const kind = choice(x.kind, ['NOT_CHECKED', 'ABSENT', 'PRESENT'] as const);
  if (kind !== 'PRESENT') {
    if (x.fact !== null) fail('INVALID_INPUT');
    return Object.freeze({ kind, fact: null });
  }
  const f = exactRecord(x.fact, ['orgId', 'manufacturerId', 'skuId', 'batchNo', 'productionDate', 'exclusiveExpiry']);
  const batch = optionalBatch(f.batchNo);
  // A stored canonical fact must already be normalized; never silently fix it.
  if (batch === null || batch !== f.batchNo) fail('INVALID_INPUT');
  const prod = civilDate(f.productionDate), expiry = civilDate(f.exclusiveExpiry);
  if (expiry <= prod) fail('INVALID_INPUT');
  return Object.freeze({ kind, fact: Object.freeze({
    orgId: id(f.orgId), manufacturerId: id(f.manufacturerId), skuId: id(f.skuId), batchNo: batch,
    productionDate: prod, exclusiveExpiry: expiry,
  }) });
}
type LotActionCandidate = 'NONE' | 'LOOKUP_REQUIRED' | 'NEW_IF_STILL_ABSENT' | 'REUSE_IF_STILL_EQUAL';
export type ReceiptSplitCandidate = Readonly<{
  purpose: 'PURE_CANDIDATE_ONLY'; actualAccessGranted: false; actualLotAssigned: false;
  actualReceiptCommitted: false; foodSafetyApproved: false; ownershipConfirmed: false;
  lotIdentityCandidate: LotIdentityCandidate | null; lotActionCandidate: LotActionCandidate;
  expiryAtArrival: ExpiryAtArrival; observation: NormalizedArrivalObservation;
}>;
/**
 * A source and channel check are supplied facts, not a permission assertion.
 * The result is provisional even when IDENTIFIED. NOT_CHECKED is not ABSENT.
 * No other project's lot payload, ID, date, project, or supplier is returned.
 */
export function evaluateReceiptSplitCandidate(
  sourceInput: unknown, observationInput: unknown, suppliedContext: unknown,
): ReceiptSplitCandidate {
  const source = sourceFacts(sourceInput), obs = normalizeArrivalObservation(observationInput);
  const ctx = exactRecord(suppliedContext, ['captureDay', 'channelCheck', 'lotSnapshot']);
  const captureDay = civilDate(ctx.captureDay);
  const channel = choice(ctx.channelCheck, ['VERIFIED_IN_SUPPLIED_FACTS', 'UNVERIFIED'] as const);
  const lot = suppliedLot(ctx.lotSnapshot);
  assertSourceMatches(source, obs);
  const result = (state: LotIdentityCandidate | null, action: LotActionCandidate = 'NONE'): ReceiptSplitCandidate =>
    Object.freeze({
      purpose: 'PURE_CANDIDATE_ONLY', actualAccessGranted: false, actualLotAssigned: false,
      actualReceiptCommitted: false, foodSafetyApproved: false, ownershipConfirmed: false,
      lotIdentityCandidate: state, lotActionCandidate: action, expiryAtArrival: expiryAtArrival(obs, captureDay),
      observation: obs,
    });
  // The priority is deliberate. UNKNOWN never means another observed field is safe.
  if (obs.actualManufacturerId === null) return result('MANUFACTURER_UNKNOWN');
  if (source.expectedManufacturerId !== null && obs.actualManufacturerId !== source.expectedManufacturerId) return result('VARIATION_REQUIRED');
  if (channel !== 'VERIFIED_IN_SUPPLIED_FACTS') return result('CHANNEL_UNVERIFIED');
  if (obs.batchNo === null) return result('BATCH_UNKNOWN');
  if (obs.productionDate === null || obs.normalizedExclusiveExpiry === null) return result('DATE_UNKNOWN');
  if (obs.productionDate > captureDay || obs.normalizedExclusiveExpiry <= obs.productionDate) return result('DATE_INCONSISTENT');
  if (lot.kind === 'NOT_CHECKED') return result(null, 'LOOKUP_REQUIRED');
  if (lot.kind === 'ABSENT') return result('IDENTIFIED', 'NEW_IF_STILL_ABSENT');
  if (lot.fact === null) fail('INVALID_INPUT');
  if (lot.fact.orgId !== source.orgId || lot.fact.manufacturerId !== obs.actualManufacturerId ||
    lot.fact.skuId !== source.skuId || lot.fact.batchNo !== obs.batchNo) fail('LOT_SNAPSHOT_MISMATCH');
  if (lot.fact.productionDate !== obs.productionDate || lot.fact.exclusiveExpiry !== obs.normalizedExclusiveExpiry) {
    return result('LOT_CONFLICT');
  }
  return result('IDENTIFIED', 'REUSE_IF_STILL_EQUAL');
}
/**
 * Mathematical candidate from explicitly supplied aggregate of immutable
 * approved offers for one exact source line. No default for that aggregate,
 * no persistent or authoritative remaining, no aggregation across units.
 */
export function evaluateSourceQuotaCandidate(sourceInput: unknown, proposedSplitInputs: unknown) {
  const s = exactRecord(sourceInput, ['source', 'approvedBaseQtyE3', 'confirmedOfferedBaseQtyE3']);
  const source = sourceFacts(s.source), sourceLineId = source.sourceLineId;
  const allowed = BigInt(integer(s.approvedBaseQtyE3));
  const previous = BigInt(integer(s.confirmedOfferedBaseQtyE3, true));
  if (previous > allowed) fail('INCONSISTENT_SUPPLIED_TOTAL');
  let hypotheticalRemaining = allowed - previous;
  const used = new Set<string>();
  for (const input of list(proposedSplitInputs, 1, MAX_SPLITS)) {
    const obs = normalizeArrivalObservation(input);
    assertSourceMatches(source, obs);
    if (used.has(obs.splitId)) fail('INVALID_INPUT');
    used.add(obs.splitId);
    const offer = BigInt(obs.arrivedBaseQtyE3);
    // Subtract first: even rejected physical quantity consumes this PO allowance.
    if (offer > hypotheticalRemaining) fail('QUOTA_EXCEEDED');
    hypotheticalRemaining -= offer;
  }
  return Object.freeze({
    purpose: 'PURE_QUOTA_EXAMPLE_NOT_RESERVED' as const, actualReceiptCommitted: false as const,
    sourceLineId, proposedOfferedBaseQtyE3: (allowed - previous - hypotheticalRemaining).toString(),
    hypotheticalRemainingIfAcceptedE3: hypotheticalRemaining.toString(),
  });
}

const SNAPSHOT_KEYS = [
  'orgId', 'projectId', 'warehouseId', 'poId', 'approvedContentVersion', 'supplierId',
  'captureDay', 'captureAtUtc', 'splits',
] as const;
function revisionSnapshot(input: unknown) {
  const s = exactRecord(input, SNAPSHOT_KEYS);
  const day = civilDate(s.captureDay);
  if (day !== shanghaiCaptureDay(s.captureAtUtc)) fail('INVALID_INPUT');
  const splits = list(s.splits, 1, MAX_SPLITS).map(normalizeArrivalObservation);
  if (new Set(splits.map(x => x.splitId)).size !== splits.length) fail('INVALID_INPUT');
  const supplier = id(s.supplierId);
  if (splits.some(x => x.actualSupplierId !== supplier)) fail('SOURCE_MISMATCH');
  return {
    orgId: id(s.orgId), projectId: id(s.projectId), warehouseId: id(s.warehouseId), poId: id(s.poId),
    approvedContentVersion: integer(s.approvedContentVersion), supplierId: supplier,
    captureDay: day, captureAtUtc: s.captureAtUtc, splits,
  };
}
/**
 * Pure existing-split/capture invariants. Caller supplies server-minted IDs and
 * trusted revision day from real context. This does not decide maker authority,
 * DRAFT state, historical anchor resurrection, or current source validity.
 * Those must be resolved with real object/history in the future transaction.
 */
export function evaluateArrivalRevisionCandidate(previousInput: unknown, nextInput: unknown, revisionInput: unknown) {
  const a = revisionSnapshot(previousInput), b = revisionSnapshot(nextInput);
  const r = exactRecord(revisionInput, ['revisionDay', 'reason']);
  const day = civilDate(r.revisionDay);
  if (r.reason !== null && r.reason !== 'OBSERVATION_CORRECTION') fail('INVALID_INPUT');
  for (const key of SNAPSHOT_KEYS) {
    if (key !== 'splits' && a[key] !== b[key]) fail('REVISION_MISMATCH');
  }
  if (day < a.captureDay) fail('REVISION_MISMATCH');
  const crossDay = day > a.captureDay;
  if (crossDay && r.reason !== 'OBSERVATION_CORRECTION') fail('CROSS_DAY_CORRECTION_REQUIRED');
  const oldById = new Map(a.splits.map(x => [x.splitId, x]));
  if (crossDay && (a.splits.length !== b.splits.length || b.splits.some(x => !oldById.has(x.splitId)))) {
    fail('CROSS_DAY_CORRECTION_REQUIRED');
  }
  for (const next of b.splits) {
    const old = oldById.get(next.splitId);
    if (old && (old.sourceLineId !== next.sourceLineId || old.expectedBaseUnitId !== next.expectedBaseUnitId ||
      old.expectedBaseUnitVersion !== next.expectedBaseUnitVersion || old.actualSkuId !== next.actualSkuId)) {
      fail('REVISION_MISMATCH');
    }
  }
  return Object.freeze({
    purpose: 'PURE_REVISION_CANDIDATE_ONLY' as const, actualAccessGranted: false as const,
    actualRevisionCommitted: false as const, mode: crossDay ? 'CROSS_DAY_EXISTING_SPLITS_CORRECTION' : 'SAME_DAY_REVISION',
    requiresRealCurrentDraftAndHistoryCheck: true as const,
  });
}
