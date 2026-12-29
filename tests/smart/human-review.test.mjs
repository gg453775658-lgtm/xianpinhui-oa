import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { prepareLocalHumanReview, prepareLocalConfirmationIntent } from '../../packages/domain/dist/smart/human-review.js';

// All synthetic [示例] data. This is not a real scoped record or credential.
const clone = (value) => JSON.parse(JSON.stringify(value));
const scope = () => ({
  orgRef: 'ex-org', projectRef: 'ex-project', projectVersion: '1',
  customerRef: 'ex-customer', customerVersion: '2', reviewerRef: 'ex-operator'
});
const quote = (extra = {}) => ({
  quoteRef: 'ex-quote-potato', quoteVersion: '1', orgRef: 'ex-org', projectRef: 'ex-project',
  customerRef: 'ex-customer', businessDate: '2026-12-30',
  skuRef: 'ex-potato', skuVersion: '4', unitRef: 'ex-kg', unitVersion: '3',
  baseUnitRef: 'ex-kg', baseUnitVersion: '3', ruleRef: 'ex-price-rule', ruleVersion: '7',
  enteredQtyE3: '2500', baseQtyE3: '2500', priceE4: '40000', taxBasis: 'INCLUDED',
  taxRateBps: '1300', grossCents: '1000', netCents: '885', taxCents: '115', ...extra
});
const selected = (q, sourceLine, action = 'ITEM') => ({
  action, sourceLine, reason: '人工选择合成样例中的条目及数量',
  skuRef: q.skuRef, skuVersion: q.skuVersion, unitRef: q.unitRef, unitVersion: q.unitVersion,
  quoteRef: q.quoteRef, quoteVersion: q.quoteVersion, ruleRef: q.ruleRef, ruleVersion: q.ruleVersion,
  enteredQtyE3: q.enteredQtyE3
});
const note = (line, action = 'NOTE') => ({ action, sourceLine: line, reason: '人工核对来源说明' });
function fixture() {
  const q = quote();
  return {
    task: { taskRef: 'ex-task', version: '1', sourceText: '客户：示例甲\r\n项目：示例项目\n土豆2.500kg 单价8.00元 小计20.00元\n送达：明早\n总计20.00元' },
    snapshot: { mode: 'EXAMPLE_ONLY', snapshotRef: 'ex-snapshot', version: '1',
      scope: scope(), businessDate: '2026-12-30', quotes: [q] },
    review: { taskVersion: '1', snapshotRef: 'ex-snapshot', snapshotVersion: '1',
      scope: scope(), deliveryDate: '2026-12-31', rows: [note(1), note(2), selected(q, 3), note(4), note(5)] }
  };
}

function preview(input) {
  const result = prepareLocalHumanReview(input);
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.mode, 'EXAMPLE_ONLY');
  assert.equal(result.kind, 'LOCAL_REVIEW_PREVIEW');
  assert.equal(result.dispatchable, false);
  assert.equal(result.requiresUpstreamValidation, true);
  return result;
}

function acknowledgements(result) {
  return {
    mode: 'EXAMPLE_ONLY', previewFingerprint: result.previewFingerprint, localAttemptRef: 'ex-attempt',
    scopeReviewed: true, deliveryDateReviewed: true, totalReviewed: true, totalReason: '人工核对合成单据合计差异',
    rows: result.rows.map(row => row.action === 'ITEM' || row.action === 'ADD_ITEM'
      ? { rowRef: row.rowRef, evidenceReviewed: true, decisionReviewed: true, skuReviewed: true,
        unitReviewed: true, quantityReviewed: true, priceReviewed: true, amountsReviewed: true, amountReason: '旧票金额只供核对' }
      : { rowRef: row.rowRef, evidenceReviewed: true, decisionReviewed: true })
  };
}

function pending(result, code) {
  assert.deepEqual(result, { ok: false, kind: 'NEEDS_REVIEW', code, dispatchable: false });
}

test('OA-015C-B [示例] explicit human choices use fixed example quote, never observed price or total', () => {
  const input = fixture(), raw = input.task.sourceText;
  const review = preview(input);
  const row = review.rows[2];
  assert.equal(row.action, 'ITEM');
  assert.equal(row.evidence.raw, '土豆2.500kg 单价8.00元 小计20.00元');
  assert.equal(raw.slice(row.evidence.start, row.evidence.end), row.evidence.raw);
  assert.equal(row.evidence.confidence, 'UNKNOWN');
  assert.equal(row.observedPriceE4, '80000');
  assert.equal(row.observedSubtotalCents, '2000');
  assert.equal(row.quote.priceE4, '40000');
  assert.equal(row.subtotalDifferenceCents, '1000');
  assert.deepEqual(review.totals, { grossCents: '1000', netCents: '885', taxCents: '115',
    observedTotalCents: '2000', differenceCents: '1000' });
  assert.equal(review.sourceText, raw);
  assert.equal(review.sourceFingerprint, createHash('sha256').update(raw, 'utf8').digest('hex'));
  assert.equal(review.sourceLines[3].dateIso, null);
  assert.equal(review.deliveryDate, '2026-12-31');
  const ack = acknowledgements(review);
  const result = prepareLocalConfirmationIntent(input, ack);
  assert.equal(result.ok, true);
  assert.equal(result.kind, 'DRAFT_CONFIRMATION_INTENT_PENDING_UPSTREAM');
  assert.equal(result.dispatchable, false);
  assert.equal(result.requiresUpstreamValidation, true);
  assert.deepEqual(result.review, review);
  for (const key of ['draftId', 'orderId', 'approved', 'posted', 'journal', 'payment', 'inventory', 'submit']) {
    assert.equal(Object.hasOwn(result, key), false);
  }
  assert.deepEqual(prepareLocalConfirmationIntent(input, ack), result);
});

test('OA-015C-B [示例] user explicitly selects an example gram-unit quote; no inferred conversion', () => {
  const input = fixture();
  const q = quote({ quoteRef: 'ex-gram-quote', unitRef: 'ex-g', unitVersion: '2', enteredQtyE3: '500000',
    baseQtyE3: '500', priceE4: '40000', taxRateBps: '0', grossCents: '200', netCents: '200', taxCents: '0' });
  input.task.sourceText = '土豆500g';
  input.snapshot.quotes = [q];
  input.review.rows = [selected(q, 1)];
  const review = preview(input);
  assert.equal(review.rows[0].evidence.enteredQtyE3, '500000');
  assert.equal(review.rows[0].quote.enteredQtyE3, '500000');
  assert.equal(review.rows[0].quote.baseQtyE3, '500');
  assert.equal(review.rows[0].quote.unitRef, 'ex-g');
  assert.equal(review.rows[0].quote.baseUnitRef, 'ex-kg');
  assert.equal(review.totals.grossCents, '200');
  input.review.rows[0].enteredQtyE3 = '500';
  pending(prepareLocalHumanReview(input), 'QUOTE_NOT_MATCHED');
});

test('OA-015C-B [示例] manual correction, explicit deletion and added item retain before/after evidence', () => {
  const input = fixture(), q = input.snapshot.quotes[0];
  const added = quote({ quoteRef: 'ex-added-quote', skuRef: 'ex-ginger', ruleRef: 'ex-ginger-rule',
    enteredQtyE3: '1000', baseQtyE3: '1000', priceE4: '50000', taxRateBps: '0',
    grossCents: '500', netCents: '500', taxCents: '0' });
  input.task.sourceText = '土豆\n青菜1斤\n备注：示例\n合计20.00元';
  input.snapshot.quotes.push(added);
  input.review.rows = [selected(q, 1), note(2, 'DROP'), note(3, 'DROP'), note(4), selected(added, null, 'ADD_ITEM')];
  const review = preview(input);
  assert.equal(review.rows[0].evidence.kind, 'MANUAL');
  assert.equal(review.rows[0].evidence.raw, '土豆');
  assert.equal(review.rows[0].quote.enteredQtyE3, '2500');
  assert.equal(review.rows[1].action, 'DROP');
  assert.equal(review.rows[1].evidence.raw, '青菜1斤');
  assert.equal(review.rows[2].reason, '人工核对来源说明');
  assert.equal(review.rows[4].evidence, null);
  assert.equal(review.rows[4].rowRef, 'added-1');
  assert.equal(review.totals.grossCents, '1500');
  assert.equal(review.totals.differenceCents, '500');
  const ack = acknowledgements(review);
  const result = prepareLocalConfirmationIntent(input, ack);
  assert.equal(result.ok, true);
  assert.equal(result.dispatchable, false);
});

test('OA-015C-B [示例] no upstream example snapshot means review pending, not an artificial success', () => {
  const input = fixture();
  input.snapshot = null;
  pending(prepareLocalHumanReview(input), 'UPSTREAM_SNAPSHOT_REQUIRED');
  pending(prepareLocalConfirmationIntent(input, {}), 'UPSTREAM_SNAPSHOT_REQUIRED');
  const wrongMode = fixture();
  wrongMode.snapshot.mode = 'REAL_AUTHORIZED';
  pending(prepareLocalHumanReview(wrongMode), 'INVALID_EXAMPLE_SNAPSHOT');
  const noQuote = fixture();
  noQuote.snapshot.quotes = [];
  pending(prepareLocalHumanReview(noQuote), 'QUOTE_NOT_MATCHED');
});

test('OA-015C-B [示例] task, snapshot and selected scope versions mismatch fail closed', () => {
  for (const change of [
    i => { i.task.version = '2'; }, i => { i.snapshot.version = '2'; },
    i => { i.review.scope.projectVersion = '2'; }, i => { i.review.scope.customerVersion = '3'; },
    i => { i.review.scope.orgRef = 'ex-other'; }, i => { i.review.scope.projectRef = 'ex-other'; },
    i => { i.review.scope.customerRef = 'ex-other'; }, i => { i.review.scope.reviewerRef = 'ex-other'; },
    i => { i.review.snapshotRef = 'ex-other'; }
  ]) {
    const input = fixture(); change(input);
    pending(prepareLocalHumanReview(input), 'VERSION_OR_SCOPE_CONFLICT');
  }
});

test('OA-015C-B [示例] missing or changed product, unit, quantity, price-rule and quote versions cannot pass', () => {
  for (const [k, value] of [['skuRef', 'ex-other'], ['skuVersion', '5'], ['unitRef', 'ex-other'],
    ['unitVersion', '4'], ['quoteRef', 'ex-other'], ['quoteVersion', '2'], ['ruleRef', 'ex-other'],
    ['ruleVersion', '8'], ['enteredQtyE3', '2501']]) {
    const input = fixture();
    input.review.rows[2][k] = value;
    pending(prepareLocalHumanReview(input), 'QUOTE_NOT_MATCHED');
  }
  const absent = fixture();
  delete absent.review.rows[2].skuVersion;
  pending(prepareLocalHumanReview(absent), 'INVALID_REVIEW');
});

test('OA-015C-B [示例] mismatched quote scope, date, duplicate references and unsupported tax are not scoped snapshots', () => {
  for (const change of [
    q => { q.orgRef = 'ex-other'; }, q => { q.projectRef = 'ex-other'; }, q => { q.customerRef = 'ex-other'; },
    q => { q.businessDate = '2026-12-29'; }, q => { q.taxBasis = 'EXCLUDED'; },
    q => { q.baseUnitVersion = '999'; }, q => { q.baseQtyE3 = '2501'; },
    q => { q.grossCents = '1001'; }, q => { q.netCents = '884'; q.taxCents = '116'; },
    q => { q.taxRateBps = '10001'; }, q => { q.priceE4 = '0'; }, q => { q.grossCents = '0'; }
  ]) {
    const input = fixture(); change(input.snapshot.quotes[0]);
    pending(prepareLocalHumanReview(input), 'INVALID_EXAMPLE_SNAPSHOT');
  }
  const duplicate = fixture();
  duplicate.snapshot.quotes.push(clone(duplicate.snapshot.quotes[0]));
  pending(prepareLocalHumanReview(duplicate), 'INVALID_EXAMPLE_SNAPSHOT');
});

test('OA-015C-B [示例] no floating, negative, zero, noncanonical or overflowing quantity and no implicit free quote', () => {
  for (const value of [2500, '2.5', '0', '-1', '02500', '9223372036854775808']) {
    const input = fixture();
    input.review.rows[2].enteredQtyE3 = value;
    pending(prepareLocalHumanReview(input), 'INVALID_REVIEW');
  }
  const q = quote({ enteredQtyE3: '9223372036854775807', baseQtyE3: '9223372036854775807',
    priceE4: '100000', taxRateBps: '0', grossCents: '9223372036854775807',
    netCents: '9223372036854775807', taxCents: '0' });
  const huge = fixture();
  huge.task.sourceText = '土豆1kg\n土豆1kg';
  huge.snapshot.quotes = [q];
  huge.review.rows = [selected(q, 1), selected(q, 2)];
  pending(prepareLocalHumanReview(huge), 'AMOUNT_REVIEW_REQUIRED');
});

test('OA-015C-B [示例] every nonblank source row must receive exactly one explicit decision', () => {
  const missing = fixture(); missing.review.rows.pop();
  pending(prepareLocalHumanReview(missing), 'SOURCE_LINE_NOT_REVIEWED');
  const duplicate = fixture(); duplicate.review.rows.push(note(1));
  pending(prepareLocalHumanReview(duplicate), 'INVALID_REVIEW');
  const nonexistent = fixture(); nonexistent.review.rows.push(note(6));
  pending(prepareLocalHumanReview(nonexistent), 'INVALID_REVIEW');
  const emptyReason = fixture(); emptyReason.review.rows[2].reason = '';
  pending(prepareLocalHumanReview(emptyReason), 'INVALID_REVIEW');
  const metadataDrop = fixture(); metadataDrop.review.rows[4] = note(5, 'DROP');
  pending(prepareLocalHumanReview(metadataDrop), 'INVALID_REVIEW');
  const metadataItem = fixture(); metadataItem.review.rows[0] = selected(metadataItem.snapshot.quotes[0], 1);
  pending(prepareLocalHumanReview(metadataItem), 'INVALID_REVIEW');
  const silentDrop = fixture(); silentDrop.review.rows[2] = note(3);
  pending(prepareLocalHumanReview(silentDrop), 'INVALID_REVIEW');
  const zeroItems = fixture(); zeroItems.review.rows[2] = note(3, 'DROP');
  pending(prepareLocalHumanReview(zeroItems), 'NO_REVIEWED_ITEMS');
});

test('OA-015C-B [示例] recognized complex source scopes/orders/items require explicit upstream split, not guessed order', () => {
  for (const source of ['客户：示例甲\n客户：示例乙\n土豆2斤', '项目：示例甲 项目：示例乙\n土豆2斤',
    '客户：示例甲 合计20.00元\n土豆2斤', '土豆2斤\n合计1.00\n总计2.00',
    '豆角和白菜各2斤', '豆角和白菜2斤', '送达：明早\n送达：后天\n土豆2斤']) {
    const input = fixture();
    input.task.sourceText = source;
    pending(prepareLocalHumanReview(input), 'SOURCE_SPLIT_REQUIRED');
    pending(prepareLocalConfirmationIntent(input, {}), 'SOURCE_SPLIT_REQUIRED');
  }
});

test('OA-015C-B [示例] confirmed absolute delivery date is required; relative text is never converted using the machine clock', () => {
  for (const bad of ['明早', '2026-02-29', '2026-04-31', '2026-12-00', '0000-01-01']) {
    const input = fixture();
    input.review.deliveryDate = bad;
    pending(prepareLocalHumanReview(input), 'INVALID_REVIEW');
  }
  const good = fixture();
  good.review.deliveryDate = '2028-02-29';
  assert.equal(preview(good).deliveryDate, '2028-02-29');
});

test('OA-015C-B [示例] full preview fingerprint binds original evidence, human revision and fixed quotes against stale confirmation', () => {
  const original = fixture(), ack = acknowledgements(preview(original));
  for (const change of [
    i => { i.task.sourceText = i.task.sourceText.replace('20.00元', '21.00元'); },
    i => { i.review.rows[2].reason = '人工重新核对示例'; },
    i => { i.review.deliveryDate = '2027-01-01'; },
    i => { i.snapshot.quotes[0].priceE4 = '50000'; i.snapshot.quotes[0].grossCents = '1250';
      i.snapshot.quotes[0].netCents = '1106'; i.snapshot.quotes[0].taxCents = '144'; },
    i => { i.snapshot.quotes[0].skuVersion = '5'; i.review.rows[2].skuVersion = '5'; },
    i => { i.snapshot.version = '2'; i.review.snapshotVersion = '2'; }
  ]) {
    const input = clone(original); change(input);
    assert.notEqual(preview(input).previewFingerprint, ack.previewFingerprint);
    pending(prepareLocalConfirmationIntent(input, ack), 'PREVIEW_CHANGED');
  }
});

test('OA-015C-B [示例] a caller cannot skip individual SKU/unit/quantity/price/amount, scope/date or total acknowledgements', () => {
  const input = fixture(), review = preview(input), ack = acknowledgements(review);
  for (const key of ['skuReviewed', 'unitReviewed', 'quantityReviewed', 'priceReviewed', 'amountsReviewed',
    'evidenceReviewed', 'decisionReviewed']) {
    const bad = clone(ack);
    bad.rows[2][key] = false;
    pending(prepareLocalConfirmationIntent(input, bad), 'INCOMPLETE_CONFIRMATION');
  }
  for (const key of ['scopeReviewed', 'deliveryDateReviewed', 'totalReviewed']) {
    const bad = clone(ack); delete bad[key];
    pending(prepareLocalConfirmationIntent(input, bad), 'INCOMPLETE_CONFIRMATION');
  }
  const noAmountReason = clone(ack); noAmountReason.rows[2].amountReason = ' ';
  pending(prepareLocalConfirmationIntent(input, noAmountReason), 'INCOMPLETE_CONFIRMATION');
  const noTotalReason = clone(ack); noTotalReason.totalReason = '';
  pending(prepareLocalConfirmationIntent(input, noTotalReason), 'INCOMPLETE_CONFIRMATION');
  const absent = clone(ack); absent.rows.pop();
  pending(prepareLocalConfirmationIntent(input, absent), 'INCOMPLETE_CONFIRMATION');
  const duplicate = clone(ack); duplicate.rows[1] = clone(duplicate.rows[0]);
  pending(prepareLocalConfirmationIntent(input, duplicate), 'INCOMPLETE_CONFIRMATION');
  const wrongRow = clone(ack); wrongRow.rows[2].rowRef = 'source-999';
  pending(prepareLocalConfirmationIntent(input, wrongRow), 'INCOMPLETE_CONFIRMATION');
});

test('OA-015C-B [示例] unexpected fields cannot smuggle price, account or workflow commands and an accessor is not invoked', () => {
  const dirty = fixture(); dirty.review.rows[2].priceE4 = '80000';
  pending(prepareLocalHumanReview(dirty), 'INVALID_REVIEW');
  const secret = fixture(); secret.snapshot.quotes[0].purchaseCost = '1';
  pending(prepareLocalHumanReview(secret), 'INVALID_EXAMPLE_SNAPSHOT');
  const bad = fixture(); bad.post = true;
  pending(prepareLocalHumanReview(bad), 'INVALID_INPUT');
  const input = fixture(), ack = acknowledgements(preview(input)); ack.createOrder = true;
  pending(prepareLocalConfirmationIntent(input, ack), 'INCOMPLETE_CONFIRMATION');
  let reads = 0;
  const accessor = fixture();
  Object.defineProperty(accessor.task, 'sourceText', { get() { reads++; return '土豆2斤'; } });
  pending(prepareLocalHumanReview(accessor), 'INVALID_TEXT_TASK');
  assert.equal(reads, 0);
});

test('OA-015C-B [示例] output copies never mutate input; returned preview cannot become a trusted editable quote', () => {
  const input = fixture(), before = clone(input), review = preview(input), ack = acknowledgements(review);
  review.rows[2].quote.priceE4 = '999999';
  review.sourceLines[2].raw = '改写';
  assert.deepEqual(input, before);
  const intent = prepareLocalConfirmationIntent(input, ack);
  assert.equal(intent.ok, true);
  assert.equal(intent.review.rows[2].quote.priceE4, '40000');
  assert.equal(intent.review.sourceLines[2].raw, '土豆2.500kg 单价8.00元 小计20.00元');
  assert.equal(intent.dispatchable, false);
});

test('OA-015C-B [示例] delimiter allocation evidence cannot enter intent through plausible single-item or DROP plus ADD choices', () => {
  const originalItem = fixture();
  originalItem.task.sourceText = '土豆2.500kg';
  originalItem.review.rows = [selected(originalItem.snapshot.quotes[0], 1)];
  const itemAck = acknowledgements(preview(originalItem));
  assert.equal(prepareLocalConfirmationIntent(originalItem, itemAck).ok, true);

  const originalDropAdd = fixture();
  originalDropAdd.task.sourceText = '土豆';
  originalDropAdd.review.rows = [note(1, 'DROP'), selected(originalDropAdd.snapshot.quotes[0], null, 'ADD_ITEM')];
  const dropAddAck = acknowledgements(preview(originalDropAdd));
  assert.equal(prepareLocalConfirmationIntent(originalDropAdd, dropAddAck).ok, true);

  for (const text of ['豆角、白菜各2斤', '豆角/白菜共2斤', '豆角+白菜分别2斤']) {
    const itemInput = clone(originalItem);
    itemInput.task.sourceText = text;
    pending(prepareLocalHumanReview(itemInput), 'SOURCE_SPLIT_REQUIRED');
    pending(prepareLocalConfirmationIntent(itemInput, itemAck), 'SOURCE_SPLIT_REQUIRED');
    const dropAddInput = clone(originalDropAdd);
    dropAddInput.task.sourceText = text;
    pending(prepareLocalHumanReview(dropAddInput), 'SOURCE_SPLIT_REQUIRED');
    pending(prepareLocalConfirmationIntent(dropAddInput, dropAddAck), 'SOURCE_SPLIT_REQUIRED');
  }
});

test('OA-015C-B [示例] ordinary missing fields and delimiter without allocation still use explicit manual choice only', () => {
  for (const text of ['土豆', '示例配方A+B2件', '示例商品A/B2件', '和田大枣2斤', '和牛2斤']) {
    const input = fixture();
    input.task.sourceText = text;
    input.review.rows = [selected(input.snapshot.quotes[0], 1)];
    const review = preview(input);
    assert.equal(review.rows[0].evidence.raw, text);
    assert.equal(review.rows[0].evidence.confidence, 'UNKNOWN');
    const result = prepareLocalConfirmationIntent(input, acknowledgements(review));
    assert.equal(result.ok, true);
    assert.equal(result.kind, 'DRAFT_CONFIRMATION_INTENT_PENDING_UPSTREAM');
    assert.equal(result.dispatchable, false);
  }
});
