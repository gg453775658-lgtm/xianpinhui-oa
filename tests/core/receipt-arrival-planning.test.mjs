import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ArrivalPlanningError, ARRIVAL_REJECTION_REASONS, ARRIVAL_REVIEW_RETURN_REASONS,
  normalizeReviewReturnReason, normalizeArrivalObservation, shanghaiCaptureDay,
  evaluateReceiptSplitCandidate, evaluateSourceQuotaCandidate, evaluateArrivalRevisionCandidate,
} from '../../packages/domain/dist/core/receipt-arrival-planning.js';

// All facts and IDs in this isolated pure suite are synthetic [示例]. No DB,
// auth, HTTP, real time, filesystem write, network request or persisted fact.
const uid = n => `a0000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const MAX = '9223372036854775807';
const src = Object.freeze({
  orgId: uid(1), projectId: uid(2), warehouseId: uid(3), poId: uid(4),
  approvedContentVersion: '2', sourceLineId: uid(5), supplierId: uid(6), skuId: uid(7),
  baseUnitId: uid(8), baseUnitVersion: '1', expectedManufacturerId: uid(9),
});
const observed = (overrides = {}) => ({
  splitId: uid(10), sourceLineId: src.sourceLineId,
  actualSupplierId: src.supplierId, actualSkuId: src.skuId,
  expectedBaseUnitId: src.baseUnitId, expectedBaseUnitVersion: src.baseUnitVersion,
  arrivedBaseQtyE3: '8000', immediateRejectedBaseQtyE3: '2000', temporaryCustodyBaseQtyE3: '6000',
  rejectionReason: 'DAMAGED_PACKAGING', actualManufacturerId: src.expectedManufacturerId,
  batchNo: '批次-007', productionDate: '2026-12-25',
  labelEndDate: '2027-01-01', labelEndBoundary: 'INCLUSIVE_DATE', ...overrides,
});
const context = (overrides = {}) => ({
  captureDay: '2026-12-30', channelCheck: 'VERIFIED_IN_SUPPLIED_FACTS',
  lotSnapshot: { kind: 'ABSENT', fact: null }, ...overrides,
});
const canonical = (overrides = {}) => ({
  orgId: src.orgId, manufacturerId: src.expectedManufacturerId, skuId: src.skuId,
  batchNo: '批次-007', productionDate: '2026-12-25', exclusiveExpiry: '2027-01-02', ...overrides,
});
const present = (fact = canonical()) => context({ lotSnapshot: { kind: 'PRESENT', fact } });
function fails(fn, code = 'INVALID_INPUT') {
  assert.throws(fn, e => e instanceof ArrivalPlanningError && e.code === code);
}
function evaluate(obs = observed(), ctx = context(), source = src) {
  const r = evaluateReceiptSplitCandidate(source, obs, ctx);
  assert.equal(r.purpose, 'PURE_CANDIDATE_ONLY');
  for (const key of ['actualAccessGranted', 'actualLotAssigned', 'actualReceiptCommitted',
    'foodSafetyApproved', 'ownershipConfirmed']) assert.equal(r[key], false);
  assert(Object.isFrozen(r));
  assert(Object.isFrozen(r.observation));
  assert(!Object.hasOwn(r, 'lotId'));
  assert(!Object.hasOwn(r, 'canonicalLotId'));
  assert(!Object.hasOwn(r, 'approved'));
  return r;
}
test('[示例] quantity conservation counts both rejection and temporary custody, immutable and no float', () => {
  const n = normalizeArrivalObservation(observed());
  assert.equal(n.arrivedBaseQtyE3, '8000');
  assert.equal(n.immediateRejectedBaseQtyE3, '2000');
  assert.equal(n.temporaryCustodyBaseQtyE3, '6000');
  assert(Object.isFrozen(n));
  assert.throws(() => { n.arrivedBaseQtyE3 = '1'; }, TypeError);
  assert.equal(normalizeArrivalObservation(observed({
    arrivedBaseQtyE3: MAX, immediateRejectedBaseQtyE3: MAX, temporaryCustodyBaseQtyE3: '0',
  })).arrivedBaseQtyE3, MAX);
  assert.equal(normalizeArrivalObservation(observed({
    arrivedBaseQtyE3: MAX, immediateRejectedBaseQtyE3: '0', temporaryCustodyBaseQtyE3: MAX, rejectionReason: null,
  })).temporaryCustodyBaseQtyE3, MAX);
  for (const overrides of [
    { arrivedBaseQtyE3: '8001' }, { immediateRejectedBaseQtyE3: '8001' },
    { temporaryCustodyBaseQtyE3: '5999' }, { temporaryCustodyBaseQtyE3: MAX },
  ]) fails(() => normalizeArrivalObservation(observed(overrides)), 'QUANTITY_NOT_CONSERVED');
});
test('[示例] canonical uint-like quantities bounded to signed int64, no numeric coercions or whitespace', () => {
  const bad = [0, 8000, 8000n, '', '0', '-1', '-0', '+1', '01', '1.0', '1e3', '8000 ',
    '８０００', '8000\n', '8000\r', '9223372036854775808', '9'.repeat(200), NaN, Infinity, null];
  for (const v of bad) fails(() => normalizeArrivalObservation(observed({ arrivedBaseQtyE3: v })));
  for (const v of ['-1', '00', ' 0', 0, null]) {
    fails(() => normalizeArrivalObservation(observed({ immediateRejectedBaseQtyE3: v })));
    fails(() => normalizeArrivalObservation(observed({ temporaryCustodyBaseQtyE3: v })));
  }
  for (const v of ['0', '01', '1.0', 1, null, '9223372036854775808']) {
    fails(() => normalizeArrivalObservation(observed({ expectedBaseUnitVersion: v })));
  }
});
test('[示例] fixed physical reject and review-return reasons are distinct and free text fails closed', () => {
  assert(Object.isFrozen(ARRIVAL_REJECTION_REASONS));
  assert(Object.isFrozen(ARRIVAL_REVIEW_RETURN_REASONS));
  assert.equal(ARRIVAL_REJECTION_REASONS.length, 6);
  assert.equal(ARRIVAL_REVIEW_RETURN_REASONS.length, 4);
  for (const reason of ARRIVAL_REJECTION_REASONS) {
    assert.equal(normalizeArrivalObservation(observed({ rejectionReason: reason })).rejectionReason, reason);
    fails(() => normalizeReviewReturnReason(reason));
    fails(() => normalizeArrivalObservation(observed({
      immediateRejectedBaseQtyE3: '0', temporaryCustodyBaseQtyE3: '8000', rejectionReason: reason,
    })));
  }
  for (const reason of ARRIVAL_REVIEW_RETURN_REASONS) {
    assert.equal(normalizeReviewReturnReason(reason), reason);
    fails(() => normalizeArrivalObservation(observed({ rejectionReason: reason })));
  }
  for (const bad of [null, '', 'other_rejection', 'OTHER_REJECTION ', '自由文字']) {
    fails(() => normalizeArrivalObservation(observed({ rejectionReason: bad })));
    fails(() => normalizeReviewReturnReason(bad));
  }
  assert.equal(normalizeArrivalObservation(observed({
    immediateRejectedBaseQtyE3: '0', temporaryCustodyBaseQtyE3: '8000', rejectionReason: null,
  })).rejectionReason, null);
});
test('[示例] strict Gregorian civil dates and explicit inclusive/exclusive label cutoff', () => {
  const cases = [
    ['2028-02-29', '2028-03-01'], ['2000-02-29', '2000-03-01'], ['2100-02-28', '2100-03-01'],
    ['2027-12-31', '2028-01-01'], ['2027-04-30', '2027-05-01'], ['0001-01-01', '0001-01-02'],
  ];
  for (const [date, end] of cases) {
    const inclusive = normalizeArrivalObservation(observed({ labelEndDate: date }));
    assert.equal(inclusive.labelEndDate, date);
    assert.equal(inclusive.normalizedExclusiveExpiry, end);
    assert.equal(normalizeArrivalObservation(observed({
      labelEndDate: end, labelEndBoundary: 'EXCLUSIVE_DATE',
    })).normalizedExclusiveExpiry, end);
  }
  for (const bad of ['2027-02-29', '1900-02-29', '2026-04-31', '2026-13-01', '0000-01-01',
    '2026-01-00', '2026-1-01', '2026-01-01 ', '2026-01-01\n', '2026-01-01T00:00Z', '10000-01-01', 20260101]) {
    fails(() => normalizeArrivalObservation(observed({ labelEndDate: bad })));
    fails(() => normalizeArrivalObservation(observed({ productionDate: bad })));
  }
  fails(() => normalizeArrivalObservation(observed({ labelEndDate: '9999-12-31' })), 'DATE_OVERFLOW');
  assert.equal(normalizeArrivalObservation(observed({
    labelEndDate: '9999-12-31', labelEndBoundary: 'EXCLUSIVE_DATE',
  })).normalizedExclusiveExpiry, '9999-12-31');
  fails(() => normalizeArrivalObservation(observed({ labelEndBoundary: 'PERPETUAL' })));
  for (const x of [{ labelEndDate: null }, { labelEndBoundary: null }, { labelEndDate: null, labelEndBoundary: null }]) {
    assert.equal(normalizeArrivalObservation(observed(x)).normalizedExclusiveExpiry, null);
  }
});
test('[示例] explicit captured instant derives Shanghai midnight without reading current time', () => {
  assert.equal(shanghaiCaptureDay('2026-12-30T15:59:59.999Z'), '2026-12-30');
  assert.equal(shanghaiCaptureDay('2026-12-30T16:00:00.000Z'), '2026-12-31');
  assert.equal(shanghaiCaptureDay('2026-12-31T16:00:00.000Z'), '2027-01-01');
  assert.equal(shanghaiCaptureDay('2028-02-29T16:00:00.000Z'), '2028-03-01');
  for (const bad of ['2026-02-29T00:00:00.000Z', '2026-12-30T24:00:00.000Z',
    '2026-12-30T16:00:00+08:00', '2026-12-30T16:00:00Z', '2026-12-30T16:00:00.000Z\n', '2026-12-30', 0, null]) {
    fails(() => shanghaiCaptureDay(bad));
  }
  fails(() => shanghaiCaptureDay('9999-12-31T16:00:00.000Z'), 'DATE_OVERFLOW');
});
test('[示例] actual batch numbers keep case and exact NFC identity, no guess or unsafe control trimming', () => {
  assert.equal(normalizeArrivalObservation(observed({ batchNo: '  Cafe\u0301-批1  ' })).batchNo, 'Café-批1');
  assert.equal(normalizeArrivalObservation(observed({ batchNo: 'Ｂatch-01' })).batchNo, 'Ｂatch-01');
  assert.equal(normalizeArrivalObservation(observed({ batchNo: 'Batch-01' })).batchNo, 'Batch-01');
  assert.equal(normalizeArrivalObservation(observed({ batchNo: 'batch-01' })).batchNo, 'batch-01');
  assert.equal(normalizeArrivalObservation(observed({ batchNo: null })).batchNo, null);
  assert.equal(normalizeArrivalObservation(observed({ batchNo: '𠮷'.repeat(128) })).batchNo, '𠮷'.repeat(128));
  for (const bad of ['', ' ', '\tA', 'A\n', 'A\u0000B', 'A\u007fB', 'A\u0085', '\ud800', '批'.repeat(129), 12]) {
    fails(() => normalizeArrivalObservation(observed({ batchNo: bad })));
  }
});
test('[示例] strict observation/source/context fields reject prices, role overrides, implicit missing fields, accessors', () => {
  for (const bad of [null, [], { ...observed(), purchasePriceE4: '1000' }, { ...observed(), captureDay: '2026-12-30' }]) {
    fails(() => normalizeArrivalObservation(bad));
  }
  const missing = observed(); delete missing.actualSupplierId;
  fails(() => normalizeArrivalObservation(missing));
  const accessor = observed();
  let evaluated = false;
  Object.defineProperty(accessor, 'actualSupplierId', { get() { evaluated = true; return src.supplierId; } });
  fails(() => normalizeArrivalObservation(accessor)); assert.equal(evaluated, false);
  fails(() => normalizeArrivalObservation(observed({ sourceLineId: src.sourceLineId + '\n' })));
  fails(() => evaluateReceiptSplitCandidate({ ...src, role: 'OWNER' }, observed(), context()));
  fails(() => evaluateReceiptSplitCandidate(src, observed(), { ...context(), actualAccessGranted: true }));
  fails(() => evaluateReceiptSplitCandidate(src, observed(), { ...context(), lotSnapshot: { kind: 'ABSENT', fact: canonical() } }));
});
test('[示例] unconfirmed supplier or wrong source/SKU/frozen unit/version cannot consume this PO', () => {
  for (const override of [
    { actualSupplierId: null }, { actualSupplierId: uid(21) }, { actualSkuId: uid(22) },
    { sourceLineId: uid(23) }, { expectedBaseUnitId: uid(24) }, { expectedBaseUnitVersion: '2' },
  ]) fails(() => evaluate(observed(override)), 'SOURCE_MISMATCH');
  fails(() => evaluate(observed({ actualSupplierId: null, actualManufacturerId: null, batchNo: null }), context()),
    'SOURCE_MISMATCH');
});
test('[示例] deterministic lot identity blocking order; actual manufacturer differs from plan or current channel not proven', () => {
  const blocked = [
    [observed({ actualManufacturerId: null, batchNo: null }), context({ channelCheck: 'UNVERIFIED' }), 'MANUFACTURER_UNKNOWN'],
    [observed({ actualManufacturerId: uid(25), batchNo: null }), context({ channelCheck: 'UNVERIFIED' }), 'VARIATION_REQUIRED'],
    [observed({ batchNo: null, productionDate: null }), context({ channelCheck: 'UNVERIFIED' }), 'CHANNEL_UNVERIFIED'],
    [observed({ batchNo: null, productionDate: null }), context(), 'BATCH_UNKNOWN'],
    [observed({ productionDate: null }), context(), 'DATE_UNKNOWN'],
    [observed({ labelEndBoundary: null }), context(), 'DATE_UNKNOWN'],
    [observed({ productionDate: '2026-12-31' }), context(), 'DATE_INCONSISTENT'],
    [observed({ labelEndDate: '2026-12-24' }), context(), 'DATE_INCONSISTENT'],
  ];
  for (const [obs, ctx, expected] of blocked) {
    const r = evaluate(obs, ctx);
    assert.equal(r.lotIdentityCandidate, expected);
    assert.equal(r.lotActionCandidate, 'NONE');
  }
  // A plan may honestly leave manufacturer unspecified; only the actual explicit
  // observed manufacturer and separately supplied channel facts then qualify a candidate.
  const r = evaluate(observed({ actualManufacturerId: uid(25) }), context(), { ...src, expectedManufacturerId: null });
  assert.equal(r.lotIdentityCandidate, 'IDENTIFIED');
  assert.equal(r.lotActionCandidate, 'NEW_IF_STILL_ABSENT');
});
test('[示例] expiry-at-arrival independent: known expired physical identity never qualifies; unknown stays unknown', () => {
  const at = evaluate(observed({ labelEndDate: '2026-12-30', labelEndBoundary: 'EXCLUSIVE_DATE' }));
  assert.equal(at.expiryAtArrival, 'EXPIRED_AT_ARRIVAL');
  assert.equal(at.lotIdentityCandidate, 'IDENTIFIED');
  assert.equal(at.foodSafetyApproved, false);
  assert.equal(evaluate(observed({ labelEndDate: '2026-12-30' })).expiryAtArrival, 'CURRENT_AT_ARRIVAL');
  assert.equal(evaluate(observed({ labelEndDate: null })).expiryAtArrival, 'UNKNOWN');
  assert.equal(evaluate(observed({ productionDate: '2026-12-31' })).expiryAtArrival, 'INVALID');
  assert.equal(evaluate(observed({
    productionDate: '2026-12-25', labelEndDate: '2026-12-25', labelEndBoundary: 'EXCLUSIVE_DATE',
  })).expiryAtArrival, 'INVALID');
  const unknownManufacturer = evaluate(observed({
    actualManufacturerId: null, labelEndDate: '2026-12-29', labelEndBoundary: 'EXCLUSIVE_DATE',
  }));
  assert.equal(unknownManufacturer.expiryAtArrival, 'EXPIRED_AT_ARRIVAL');
  assert.equal(unknownManufacturer.lotIdentityCandidate, 'MANUFACTURER_UNKNOWN');
});
test('[示例] unchecked company lot is never presumed absent; only hypothetical new or exact reuse', () => {
  const unchecked = evaluate(observed(), context({ lotSnapshot: { kind: 'NOT_CHECKED', fact: null } }));
  assert.equal(unchecked.lotActionCandidate, 'LOOKUP_REQUIRED');
  assert.equal(unchecked.lotIdentityCandidate, null);
  assert.equal(evaluate().lotActionCandidate, 'NEW_IF_STILL_ABSENT');
  assert.equal(evaluate(observed(), present()).lotActionCandidate, 'REUSE_IF_STILL_EQUAL');
  const otherProject = { ...src, projectId: uid(26), supplierId: uid(27), warehouseId: uid(28) };
  const actual = observed({
    actualSupplierId: otherProject.supplierId, labelEndDate: '2027-01-02', labelEndBoundary: 'EXCLUSIVE_DATE',
  });
  const sameCompany = evaluate(actual, present(), otherProject);
  assert.equal(sameCompany.lotActionCandidate, 'REUSE_IF_STILL_EQUAL');
  assert.equal(sameCompany.observation.labelEndBoundary, 'EXCLUSIVE_DATE');
  assert.equal(sameCompany.observation.labelEndDate, '2027-01-02');
});
test('[示例] company same key differing dates generic LOT_CONFLICT; never output another lot fact or hidden dates', () => {
  for (const f of [
    canonical({ productionDate: '2026-12-24' }), canonical({ exclusiveExpiry: '2027-01-03' }),
  ]) {
    const result = evaluate(observed(), present(f));
    assert.equal(result.lotIdentityCandidate, 'LOT_CONFLICT');
    assert.equal(result.lotActionCandidate, 'NONE');
    assert.equal(result.actualLotAssigned, false);
    assert(!JSON.stringify(result).includes(f.productionDate === '2026-12-24' ? '2026-12-24' : '2027-01-03'));
  }
  for (const wrong of [
    canonical({ orgId: uid(29) }), canonical({ manufacturerId: uid(30) }),
    canonical({ skuId: uid(31) }), canonical({ batchNo: '批次-008' }),
  ]) fails(() => evaluate(observed(), present(wrong)), 'LOT_SNAPSHOT_MISMATCH');
  const exactCase = observed({ batchNo: 'Batch-007' });
  fails(() => evaluate(exactCase, present(canonical({ batchNo: 'batch-007' }))), 'LOT_SNAPSHOT_MISMATCH');
  fails(() => evaluate(observed(), present(canonical({ batchNo: ' 批次-007 ' }))));
  fails(() => evaluate(observed(), present(canonical({ exclusiveExpiry: '2026-12-25' }))));
});
test('[示例] approved 10 kg hypothetical quota: first 8 kg includes 2 kg rejection, second 2 kg, excess refused', () => {
  const scope = sum => ({ source: src, approvedBaseQtyE3: '10000', confirmedOfferedBaseQtyE3: sum });
  const second = observed({
    splitId: uid(32), arrivedBaseQtyE3: '2000', immediateRejectedBaseQtyE3: '0', temporaryCustodyBaseQtyE3: '2000', rejectionReason: null,
  });
  const first = evaluateSourceQuotaCandidate(scope('0'), [observed()]);
  assert.equal(first.proposedOfferedBaseQtyE3, '8000');
  assert.equal(first.hypotheticalRemainingIfAcceptedE3, '2000');
  assert.equal(first.actualReceiptCommitted, false);
  assert.equal(evaluateSourceQuotaCandidate(scope('8000'), [second]).hypotheticalRemainingIfAcceptedE3, '0');
  assert.equal(evaluateSourceQuotaCandidate(scope('0'), [observed(), second]).hypotheticalRemainingIfAcceptedE3, '0');
  fails(() => evaluateSourceQuotaCandidate(scope('10000'), [second]), 'QUOTA_EXCEEDED');
  fails(() => evaluateSourceQuotaCandidate(scope('9000'), [second]), 'QUOTA_EXCEEDED');
  fails(() => evaluateSourceQuotaCandidate(scope('10001'), [second]), 'INCONSISTENT_SUPPLIED_TOTAL');
  fails(() => evaluateSourceQuotaCandidate({ source: src, approvedBaseQtyE3: '10000' }, [second]));
  fails(() => evaluateSourceQuotaCandidate(scope('0'), [observed(), observed()]));
  fails(() => evaluateSourceQuotaCandidate(scope('0'), [observed({ sourceLineId: uid(33) })]), 'SOURCE_MISMATCH');
  for (const bad of [
    { actualSupplierId: null }, { actualSupplierId: uid(50) }, { actualSkuId: uid(51) },
    { expectedBaseUnitId: uid(52) }, { expectedBaseUnitVersion: '2' },
  ]) fails(() => evaluateSourceQuotaCandidate(scope('0'), [observed(bad)]), 'SOURCE_MISMATCH');
  fails(() => evaluateSourceQuotaCandidate(scope('0'), []));
});
test('[示例] quota subtraction safe at int64 extreme, no mixed source totals; split bound 200', () => {
  const one = n => observed({
    splitId: uid(100 + n), arrivedBaseQtyE3: '1', immediateRejectedBaseQtyE3: '1', temporaryCustodyBaseQtyE3: '0',
  });
  const s = { source: src, approvedBaseQtyE3: MAX, confirmedOfferedBaseQtyE3: '9223372036854775806' };
  assert.equal(evaluateSourceQuotaCandidate(s, [one(1)]).hypotheticalRemainingIfAcceptedE3, '0');
  fails(() => evaluateSourceQuotaCandidate(s, [one(1), one(2)]), 'QUOTA_EXCEEDED');
  const large = evaluateSourceQuotaCandidate({ ...s, confirmedOfferedBaseQtyE3: '0' },
    [observed({ arrivedBaseQtyE3: MAX, immediateRejectedBaseQtyE3: MAX, temporaryCustodyBaseQtyE3: '0' })]);
  assert.equal(large.proposedOfferedBaseQtyE3, MAX);
  const rows = Array.from({ length: 200 }, (_, i) => one(i));
  assert.equal(evaluateSourceQuotaCandidate({ ...s, confirmedOfferedBaseQtyE3: '0' }, rows).proposedOfferedBaseQtyE3, '200');
  fails(() => evaluateSourceQuotaCandidate({ ...s, confirmedOfferedBaseQtyE3: '0' }, [...rows, one(200)]));
  fails(() => evaluateSourceQuotaCandidate(s, Array(1)));
});
const snapshot = (splits = [observed()], contextOverrides = {}) => ({
  orgId: src.orgId, projectId: src.projectId, warehouseId: src.warehouseId,
  poId: src.poId, approvedContentVersion: src.approvedContentVersion, supplierId: src.supplierId,
  captureDay: '2026-12-30', captureAtUtc: '2026-12-30T15:59:59.999Z', splits, ...contextOverrides,
});
test('[示例] same-day actual draft correction only prospective; cross-day requires explicit CORRECTION stable split identity', () => {
  const old = snapshot();
  const fixed = snapshot([observed({
    arrivedBaseQtyE3: '7999', temporaryCustodyBaseQtyE3: '5999', batchNo: '真实更正-1',
  })]);
  const same = evaluateArrivalRevisionCandidate(old, fixed, { revisionDay: '2026-12-30', reason: null });
  assert.equal(same.mode, 'SAME_DAY_REVISION');
  assert.equal(same.requiresRealCurrentDraftAndHistoryCheck, true);
  assert.equal(same.actualAccessGranted, false);
  assert.equal(same.actualRevisionCommitted, false);
  fails(() => evaluateArrivalRevisionCandidate(old, fixed, { revisionDay: '2026-12-31', reason: null }),
    'CROSS_DAY_CORRECTION_REQUIRED');
  const correction = evaluateArrivalRevisionCandidate(old, fixed, { revisionDay: '2026-12-31', reason: 'OBSERVATION_CORRECTION' });
  assert.equal(correction.mode, 'CROSS_DAY_EXISTING_SPLITS_CORRECTION');
  fails(() => evaluateArrivalRevisionCandidate(old, fixed, { revisionDay: '2026-12-29', reason: 'OBSERVATION_CORRECTION' }), 'REVISION_MISMATCH');
  fails(() => evaluateArrivalRevisionCandidate(old, fixed, { revisionDay: '2026-12-31', reason: '自由文本' }));
  const second = observed({ splitId: uid(34) });
  assert.equal(evaluateArrivalRevisionCandidate(old, snapshot([observed(), second]), {
    revisionDay: '2026-12-30', reason: null,
  }).mode, 'SAME_DAY_REVISION');
  for (const next of [snapshot([observed(), second]), snapshot([second])]) {
    fails(() => evaluateArrivalRevisionCandidate(old, next, { revisionDay: '2026-12-31', reason: 'OBSERVATION_CORRECTION' }),
      'CROSS_DAY_CORRECTION_REQUIRED');
  }
  fails(() => evaluateArrivalRevisionCandidate(snapshot([observed(), second]), old,
    { revisionDay: '2026-12-31', reason: 'OBSERVATION_CORRECTION' }), 'CROSS_DAY_CORRECTION_REQUIRED');
});
test('[示例] revision freezes full capture and origin, retained split source/unit/SKU, duplicate or wrong supplier rejected', () => {
  const old = snapshot(), correction = { revisionDay: '2026-12-31', reason: 'OBSERVATION_CORRECTION' };
  for (const contextOverrides of [
    { poId: uid(41) }, { orgId: uid(42) }, { projectId: uid(43) }, { warehouseId: uid(44) },
    { approvedContentVersion: '3' }, { captureAtUtc: '2026-12-30T15:00:00.000Z' },
    { captureAtUtc: '2026-12-30T16:00:00.000Z', captureDay: '2026-12-31' },
  ]) fails(() => evaluateArrivalRevisionCandidate(old, snapshot([observed()], contextOverrides), correction), 'REVISION_MISMATCH');
  fails(() => evaluateArrivalRevisionCandidate(old, snapshot([observed()], {
    captureAtUtc: '2026-12-30T16:00:00.000Z',
  }), correction));
  for (const changed of [
    { sourceLineId: uid(45) }, { expectedBaseUnitId: uid(46) }, { expectedBaseUnitVersion: '2' }, { actualSkuId: uid(47) },
  ]) fails(() => evaluateArrivalRevisionCandidate(old, snapshot([observed(changed)]), correction), 'REVISION_MISMATCH');
  fails(() => evaluateArrivalRevisionCandidate(old, snapshot([observed({ actualSupplierId: uid(48) })]), correction),
    'SOURCE_MISMATCH');
  fails(() => evaluateArrivalRevisionCandidate(old, snapshot([observed(), observed()]), correction));
});
