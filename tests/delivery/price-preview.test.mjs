import test from 'node:test';
import assert from 'node:assert/strict';
import { previewPriceCandidate } from '../../packages/domain/dist/delivery/price-preview.js';

// [示例] Synthetic IDs, quantities and prices only.
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const org = id(1), project = id(2), customer = id(3), sku = id(4), grade = id(5);
const baseUnit = id(6), pack = id(7), maker = id(8), reviewer = id(9);
function context(overrides = {}) {
  return {
    orgId: org, projectId: project, customerId: customer, skuId: sku,
    gradeId: grade, businessDate: '2026-12-30', qtyE3: '2500',
    unit: { orgId: org, skuId: sku, unitId: baseUnit, version: '3',
      baseUnitId: baseUnit, baseUnitVersion: '3', numerator: '1', denominator: '1' },
    ...overrides,
  };
}
function rule(tier = 'PROJECT_BASE', price = '40000', overrides = {}) {
  return {
    id: id({ CONTRACT: 10, CUSTOMER_GUIDANCE: 11, CUSTOMER_GRADE: 12, PROJECT_BASE: 13 }[tier] ?? 14),
    version: '1', orgId: org, projectId: project, skuId: sku, tier,
    customerId: ['CONTRACT', 'CUSTOMER_GUIDANCE'].includes(tier) ? customer : null,
    gradeId: tier === 'CUSTOMER_GRADE' ? grade : null,
    baseUnitId: baseUnit, baseUnitVersion: '3',
    status: 'APPROVED', makerId: maker, approverId: reviewer,
    validFrom: '2026-01-01', validUntilExclusive: '2027-01-01',
    taxBasis: 'INCLUDED', taxRateBps: '1300', basis: { kind: 'FIXED', priceE4: price },
    ...overrides,
  };
}
function quote(c, rules) {
  const result = previewPriceCandidate(c, rules);
  assert.equal(result.status, 'CANDIDATE_ONLY', JSON.stringify(result));
  return result.candidate;
}
function review(c, rules, reason) {
  assert.deepEqual(previewPriceCandidate(c, rules), { status: 'REVIEW_REQUIRED', reason });
}

test('[示例] delivery price tiers: contract > guidance > scoped grade > project base, input order independent', () => {
  const tiers = ['CONTRACT', 'CUSTOMER_GUIDANCE', 'CUSTOMER_GRADE', 'PROJECT_BASE'];
  const rules = tiers.map((tier, i) => rule(tier, String(50000 + i * 10000)));
  for (let i = 0; i < tiers.length; i += 1) {
    assert.equal(quote(context(), rules.slice(i)).tier, tiers[i]);
    assert.equal(quote(context(), rules.slice(i).reverse()).tier, tiers[i]);
  }
});

test('[示例] delivery price excludes other org/project/SKU/customer/grade and cannot quote an unnamed grade', () => {
  const unrelated = [
    rule('CONTRACT', '1', { orgId: id(70) }),
    rule('CONTRACT', '1', { projectId: id(71) }),
    rule('CONTRACT', '1', { skuId: id(72) }),
    rule('CUSTOMER_GUIDANCE', '1', { customerId: id(73) }),
    rule('CUSTOMER_GRADE', '1', { gradeId: id(74) }),
  ];
  review(context(), unrelated, 'MISSING_RULE');
  assert.equal(quote(context(), [...unrelated, rule()]).ruleId, rule().id);
  assert.equal(quote(context({ gradeId: null }), [rule('CUSTOMER_GRADE'), rule()]).tier, 'PROJECT_BASE');
});

test('[示例] delivery price conflicts retain no candidate even for equal quotes or exact duplicate versions', () => {
  const contract = rule('CONTRACT');
  const sameTier = rule('CONTRACT', '40000', { id: id(15), version: '2' });
  review(context(), [rule(), contract, sameTier], 'CONFLICT');
  review(context(), [rule(), contract, contract], 'CONFLICT');
});

test('[示例] delivery price uses only effective approved dates; expired/revoked higher tiers require review', () => {
  const contract = rule('CONTRACT');
  const base = rule();
  const expired = { ...contract, validUntilExclusive: '2026-12-30' };
  const revoked = { ...contract, status: 'REVOKED' };
  const future = { ...contract, validFrom: '2026-12-31' };
  const draft = { ...contract, status: 'DRAFT', approverId: null };
  review(context(), [expired, base], 'INACTIVE_RULE');
  review(context(), [revoked, base], 'INACTIVE_RULE');
  assert.equal(quote(context(), [future, draft, base]).tier, 'PROJECT_BASE');
  assert.equal(quote(context(), [expired, { ...contract, version: '2', validFrom: '2026-12-30' }]).ruleVersion, '2');
  assert.equal(quote(context({ businessDate: '2026-01-01' }), [base]).tier, 'PROJECT_BASE');
  review(context({ businessDate: '2027-01-01' }), [base], 'INACTIVE_RULE');
});

test('[示例] delivery price dates are real Gregorian ISO dates, not machine clock or malformed dates', () => {
  const year2028 = rule('PROJECT_BASE', '40000', { validFrom: '2028-02-29', validUntilExclusive: '2028-03-01' });
  assert.equal(quote(context({ businessDate: '2028-02-29' }), [year2028]).businessDate, '2028-02-29');
  for (const businessDate of ['2026-02-29', '2026-04-31', '2026-12-30\n', '2026-1-01', '0000-01-01', '2026-13-01']) {
    review(context({ businessDate }), [rule()], 'INVALID_CONTEXT');
  }
  review(context(), [rule('CONTRACT', '40000', { validFrom: '2026-02-29' }), rule()], 'INVALID_RULE');
});

test('[示例] delivery price base quantity conversion is exact and retains selected unit and version', () => {
  const c = context({ qtyE3: '1000', unit: { ...context().unit, unitId: pack,
    version: '9', numerator: '5', denominator: '2' } });
  const result = quote(c, [rule()]);
  assert.equal(result.baseQtyE3, '2500');
  assert.equal(result.unitId, pack);
  assert.equal(result.unitVersion, '9');
  assert.equal(result.baseUnitVersion, '3');
  assert.equal(result.grossCents, '1000');
  assert.equal(result.netCents, '885');
  assert.equal(result.taxCents, '115');
  review({ ...c, qtyE3: '1' }, [rule()], 'UNIT_PRECISION');
});

test('[示例] delivery price rejects unexpected unit relation, stale rule version, malformed conversion and noncanonical quantities', () => {
  for (const unit of [
    { ...context().unit, orgId: id(70) },
    { ...context().unit, skuId: id(70) },
    { ...context().unit, numerator: '0' },
    { ...context().unit, denominator: '0' },
    { ...context().unit, numerator: '2' },
    { ...context().unit, version: '4' },
    { ...context().unit, unitId: pack, version: '9', numerator: '9223372036854775807' },
  ]) review(context({ unit }), [rule()], 'INVALID_CONTEXT');
  for (const qtyE3 of ['0', '-1', '0.1', '1e5', '010', 100, '9223372036854775808']) {
    review(context({ qtyE3 }), [rule()], 'INVALID_CONTEXT');
  }
  review(context({ projectId: project + '\n' }), [rule()], 'INVALID_CONTEXT');
  review(context(), [rule('CONTRACT', '40000', { baseUnitVersion: '2' }), rule()], 'UNIT_RULE_MISMATCH');
});

test('[示例] delivery price unit and tax rounding uses integer half-up at each specified operation', () => {
  const halfCent = quote(context({ qtyE3: '1' }), [rule('PROJECT_BASE', '50000', { taxRateBps: '10000' })]);
  assert.equal(halfCent.grossCents, '1');
  assert.equal(halfCent.netCents, '1'); // half cent in tax split: net rounds up
  assert.equal(halfCent.taxCents, '0');
  const zeroTax = quote(context(), [rule('PROJECT_BASE', '40000', { taxRateBps: '0' })]);
  assert.equal(zeroTax.grossCents, '1000');
  assert.equal(zeroTax.netCents, '1000');
  assert.equal(zeroTax.taxCents, '0');
  review(context({ qtyE3: '1' }), [rule('PROJECT_BASE', '49999')], 'ZERO_QUOTE');
});

test('[示例] delivery price approved bounded integer ratio rounds price_e4 once; arbitrary expressions and divide-by-zero are rejected', () => {
  const basis = { kind: 'RATIO', basePriceE4: '80001', numerator: '1', denominator: '2' };
  const result = quote(context(), [rule('CUSTOMER_GUIDANCE', '0', { basis })]);
  assert.equal(result.priceE4, '40001');
  assert.equal(result.grossCents, '1000');
  assert.equal(Object.hasOwn(result, 'basis'), false);
  for (const invalidBasis of [
    { kind: 'RATIO', basePriceE4: '5', numerator: '1', denominator: '0' },
    { kind: 'RATIO', basePriceE4: '5', numerator: '1', denominator: '-1' },
    { kind: 'RATIO', basePriceE4: '9223372036854775807', numerator: '2', denominator: '1' },
    { kind: 'RATIO', basePriceE4: '1', numerator: '1', denominator: '100' },
    { kind: 'EXPRESSION', expression: 'arbitrary text' },
    { kind: 'FIXED', priceE4: '40000', expression: 'arbitrary text' },
    { kind: 'FIXED', priceE4: '0' },
    { kind: 'FIXED', priceE4: '4.0000' },
  ]) {
    review(context(), [rule('CUSTOMER_GUIDANCE', '0', { basis: invalidBasis }), rule()], 'INVALID_PRICE');
  }
  review(context(), [rule('CONTRACT', '0', { basis }), rule()], 'INVALID_PRICE');
});

test('[示例] delivery price keeps huge valid int64 quote strings exact, detects computed amount overflow', () => {
  const price = '9223372036854775807';
  const maximum = quote(context({ qtyE3: '100000' }), [rule('PROJECT_BASE', price, { taxRateBps: '0' })]);
  assert.equal(maximum.grossCents, price);
  assert.equal(maximum.netCents, price);
  assert.equal(maximum.taxCents, '0');
  review(context({ qtyE3: '100001' }), [rule('PROJECT_BASE', price)], 'AMOUNT_OVERFLOW');
  review(context(), [rule('PROJECT_BASE', '9223372036854775808')], 'INVALID_PRICE');
});

test('[示例] delivery price malformed approval, scope and tax settings wait for review rather than lower fallback', () => {
  for (const overrides of [
    { approverId: maker }, { approverId: null }, { version: '0' },
    { gradeId: grade }, { id: 'invalid' }, { status: 'UNKNOWN' },
  ]) review(context(), [rule('CONTRACT', '40000', overrides), rule()], 'INVALID_RULE');
  review(context(), [rule('CONTRACT', '40000', { taxBasis: 'EXCLUDED' }), rule()], 'UNSUPPORTED_TAX_BASIS');
  for (const taxRateBps of ['-1', '10001', '0.13', 1300]) {
    review(context(), [rule('CONTRACT', '40000', { taxRateBps }), rule()], 'INVALID_PRICE');
  }
  review(context(), [], 'MISSING_RULE');
});

test('[示例] delivery price is deterministic, does not mutate terms, does not disclose cost or formula source', () => {
  const c = context();
  const selected = rule('PROJECT_BASE', '40000', { internalCostE4: '12345' });
  Object.freeze(c.unit);
  Object.freeze(c);
  Object.freeze(selected.basis);
  Object.freeze(selected);
  const rules = Object.freeze([selected]);
  const first = quote(c, rules);
  const second = quote(c, rules);
  assert.deepEqual(first, second);
  assert.deepEqual(Object.keys(first).sort(), [
    'ruleId', 'ruleVersion', 'tier', 'businessDate', 'baseUnitId', 'baseUnitVersion',
    'unitId', 'unitVersion', 'qtyE3', 'baseQtyE3', 'priceE4', 'taxBasis', 'taxRateBps',
    'grossCents', 'netCents', 'taxCents',
  ].sort());
  assert.equal(JSON.stringify(first).includes('12345'), false);
  const edited = rule('PROJECT_BASE', '90000', { version: '2' });
  assert.equal(quote(c, [edited]).grossCents, '2250');
  assert.equal(first.grossCents, '1000');
  assert.equal(first.ruleVersion, '1');
});
