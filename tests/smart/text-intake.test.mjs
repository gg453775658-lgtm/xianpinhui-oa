import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_TEXT_BYTES, MAX_TEXT_LINES, parseTextCandidates, previewLineReconciliation } from '../../packages/domain/dist/smart/text-intake.js';

const parse = (text) => {
  const result = parseTextCandidates(text);
  assert.equal(result.ok, true);
  return result;
};
const item = (text) => parse(text).lines[0];

test('OA-015C [示例] source offsets and original evidence survive CRLF/blank lines', () => {
  const raw = '客户：示例甲\r\n\r\n土豆2.500kg 单价8.0000元 小计20.00元\n送达：明早\r总计20.00元';
  const result = parse(raw);
  assert.equal(result.source, raw);
  assert.equal(result.disposition, 'NEEDS_REVIEW');
  assert.deepEqual(result.lines.map(line => line.kind), ['CUSTOMER_HINT', 'BLANK', 'ITEM_HINT', 'DELIVERY_HINT', 'TOTAL_HINT']);
  for (const [i, line] of result.lines.entries()) {
    assert.equal(line.lineNumber, i + 1);
    assert.equal(raw.slice(line.start, line.end), line.raw);
    assert.equal(line.requiresHumanReview, true);
    assert.equal(line.confidence, 'UNKNOWN');
  }
  const recognized = result.lines[2];
  assert.equal(recognized.productText, '土豆');
  assert.equal(recognized.enteredQtyE3, '2500');
  assert.equal(recognized.unitText, 'kg');
  assert.equal(recognized.observedPriceE4, '80000');
  assert.equal(recognized.observedSubtotalCents, '2000');
  assert.equal(result.lines[3].dateIso, null);
  assert.equal(result.lines[4].observedCents, '2000');
  assert.deepEqual(parseTextCandidates(raw), result);
});

test('OA-015C [示例] named quantity does not imply base conversion or entity identity', () => {
  for (const [text, product, qty, unit] of [
    ['土豆500g', '土豆', '500000', 'g'],
    ['青菜 1.25斤', '青菜', '1250', '斤'],
    ['鸡蛋 2箱', '鸡蛋', '2000', '箱'],
    ['商品：青瓜 0.001kg', '青瓜', '1', 'kg'],
  ]) {
    const line = item(text);
    assert.equal(line.kind, 'ITEM_HINT');
    assert.equal(line.productText, product);
    assert.equal(line.enteredQtyE3, qty);
    assert.equal(line.unitText, unit);
    assert.equal(line.observedPriceE4, null);
    assert.equal(line.observedSubtotalCents, null);
    assert.ok(line.reasons.includes('UNVERIFIED_UNIT'));
    for (const forbidden of ['skuId', 'customerId', 'baseQtyE3', 'approved', 'draftId']) {
      assert.equal(Object.hasOwn(line, forbidden), false);
    }
  }
});

test('OA-015C [示例] unsupported syntax and missing fields stay visible for manual entry', () => {
  for (const text of ['土豆', '土豆 2.5', '大米10kg 2袋', '土豆2.5kg 合计20.00', '客户甲土豆2.500kg 合计20.00', '土豆2包半', '土豆、青菜各2斤', '土豆2-3kg', '土豆２kg']) {
    const result = parse(text);
    assert.equal(result.disposition, 'NEEDS_MANUAL');
    assert.equal(result.lines[0].kind, 'MANUAL');
    assert.equal(result.lines[0].raw, text);
  }
});

test('OA-015C [示例] invalid precision, negative, exponent, zero and overflows never round into quantity hints', () => {
  for (const text of ['土豆 0kg', '土豆 -2kg', '土豆-2kg', '土豆−2kg', '土豆 1e3kg', '土豆 1.0001kg', '土豆 9223372036854775807kg',
    '土豆01kg', '土豆1kg 单价1.00001元', '土豆1kg 小计1.001元', '合计 9223372036854775807元']) {
    assert.equal(item(text).kind, 'MANUAL', text);
  }
  assert.equal(item('土豆9223372036854775.807kg').enteredQtyE3, '9223372036854775807');
  assert.equal(item('土豆9223372036854775.808kg').kind, 'MANUAL');
});

test('OA-015C [示例] date requires confirmation and no machine clock interpretation', () => {
  for (const text of ['明早', '下周一', '2026-02-29', '2026-04-31', '2026-01-00', '0000-01-01']) {
    assert.equal(item('送达：' + text).dateIso, null, text);
  }
  assert.equal(item('送达：2028-02-29').dateIso, '2028-02-29');
  assert.equal(item('送达：2026-12-31').requiresHumanReview, true);
});

test('OA-015C [示例] multiple customer/project hints never pick or merge a customer', () => {
  const result = parse('客户：示例甲\n土豆2kg\n客户：示例乙\n土豆2kg\n项目：示例A\n项目：示例B');
  assert.equal(result.disposition, 'NEEDS_MANUAL');
  assert.ok(result.reasons.includes('MULTIPLE_SCOPE_HINTS'));
  assert.equal(result.lines.filter(line => line.kind === 'ITEM_HINT').length, 2);
  assert.equal(Object.hasOwn(result, 'selectedCustomerId'), false);
});

test('OA-015C [示例] exact evidence retained even with Unicode and non-order text', () => {
  const text = '备注：示例🥬\r土豆2kg\nhttps://example.invalid/\n请人工确认\n<示例>\n=1+1\n土\u0000豆2kg';
  const result = parse(text);
  assert.equal(result.disposition, 'NEEDS_MANUAL');
  assert.equal(result.lines.filter(line => line.kind === 'ITEM_HINT').length, 1);
  for (const line of result.lines) {
    assert.equal(text.slice(line.start, line.end), line.raw);
    assert.equal(line.requiresHumanReview, true);
  }
  assert.deepEqual(result.lines.at(-1).reasons, ['UNSAFE_TEXT_FORMAT']);
  assert.deepEqual(parseTextCandidates('\ud800'), { ok: false, code: 'INVALID_TEXT' });
});

test('OA-015C [示例] size and physical line cap fail whole input, not silent truncation', () => {
  const exactly = 'x'.repeat(MAX_TEXT_BYTES);
  assert.equal(parse(exactly).source, exactly);
  assert.deepEqual(parseTextCandidates(exactly + 'x'), { ok: false, code: 'TEXT_TOO_LARGE' });
  assert.deepEqual(parseTextCandidates('菜'.repeat(Math.floor(MAX_TEXT_BYTES / 3) + 1)), { ok: false, code: 'TEXT_TOO_LARGE' });
  const lines = Array(MAX_TEXT_LINES).fill('菜1斤').join('\n');
  assert.equal(parse(lines).lines.length, MAX_TEXT_LINES);
  assert.deepEqual(parseTextCandidates(lines + '\n'), { ok: false, code: 'TOO_MANY_LINES' });
  assert.deepEqual(parseTextCandidates(' \r\n\t'), { ok: false, code: 'EMPTY_TEXT' });
  assert.deepEqual(parseTextCandidates({ text: '菜1斤' }), { ok: false, code: 'INVALID_TEXT' });
});

test('OA-015C AI-T02 [示例] 2.500kg × approved example price ¥4.00 is ¥10.00; source ¥20.00 is a cue', () => {
  const line = item('土豆2.500kg 单价8.00元 小计20.00元');
  assert.equal(line.observedPriceE4, '80000');
  const preview = previewLineReconciliation({ baseQtyE3: '2500', systemPriceE4: '40000', observedCents: line.observedSubtotalCents });
  assert.deepEqual(preview, { ok: true, kind: 'AMOUNT_REVIEW_ONLY', calculatedCents: '1000',
    observedCents: '2000', differenceCents: '1000', requiresHumanReview: true });
});

test('OA-015C [示例] exact half-up boundary and signed/absent discrepancies', () => {
  assert.deepEqual(previewLineReconciliation({ baseQtyE3: '1', systemPriceE4: '50000', observedCents: '0' }),
    { ok: true, kind: 'AMOUNT_REVIEW_ONLY', calculatedCents: '1', observedCents: '0', differenceCents: '-1', requiresHumanReview: true });
  assert.equal(previewLineReconciliation({ baseQtyE3: '1', systemPriceE4: '49999', observedCents: null }).calculatedCents, '0');
  assert.equal(previewLineReconciliation({ baseQtyE3: '1', systemPriceE4: '49999', observedCents: null }).differenceCents, null);
  assert.equal(previewLineReconciliation({ baseQtyE3: '9223372036854775807', systemPriceE4: '100000', observedCents: '0' }).calculatedCents, '9223372036854775807');
});

test('OA-015C [示例] strict preview schema forbids unexpected commands or noncanonical amounts', () => {
  const expected = { ok: false, code: 'INVALID_RECONCILIATION_INPUT' };
  const valid = { baseQtyE3: '2500', systemPriceE4: '40000', observedCents: null };
  for (const bad of [null, [], {},
    { ...valid, post: true }, { ...valid, observedCents: undefined },
    { ...valid, baseQtyE3: '0' }, { ...valid, baseQtyE3: 2500 },
    { ...valid, baseQtyE3: '02500' }, { ...valid, systemPriceE4: '-1' },
    { ...valid, observedCents: 'NaN' }, { ...valid, systemPriceE4: '1.5' },
    { ...valid, baseQtyE3: '9223372036854775807', systemPriceE4: '100001' },
    { ...valid, [Symbol('unused')]: 1 }]) {
    assert.deepEqual(previewLineReconciliation(bad), expected);
  }
});

test('OA-015C [示例] accessors are not read as numeric data', () => {
  let reads = 0;
  const input = { get baseQtyE3() { reads++; return '1'; }, systemPriceE4: '1', observedCents: null };
  assert.deepEqual(previewLineReconciliation(input), { ok: false, code: 'INVALID_RECONCILIATION_INPUT' });
  assert.equal(reads, 0);
});

test('OA-015C [示例] repeated totals and conflicting dates require manual split, no auto grouping', () => {
  const result = parse('土豆2kg\n合计20.00\n青菜3kg\n总计20.00\n送达：明早\n送达：后天');
  assert.equal(result.disposition, 'NEEDS_MANUAL');
  assert.ok(result.reasons.includes('MULTIPLE_ORDER_HINTS'));
  assert.equal(result.lines.length, 6);
});

test('OA-015C [示例] explicit allocation grammar must remain one manual row, never inferred product or quantity', () => {
  const phrases = ['豆角和白菜各2斤', '豆角白菜分别2斤', '豆角和白菜分别要2斤', '豆角白菜各自2斤',
    '豆角白菜共2斤', '豆角白菜一共2斤', '豆角白菜合计2斤', '豆角白菜每样2斤', '豆角白菜各 要 2斤'];
  for (const text of phrases) {
    const result = parse(text);
    assert.equal(result.disposition, 'NEEDS_MANUAL', text);
    assert.equal(result.lines.length, 1, text);
    const line = result.lines[0];
    assert.equal(line.kind, 'MANUAL', text);
    assert.deepEqual(line.reasons, ['AMBIGUOUS_ITEM_TEXT'], text);
    assert.equal(line.raw, text);
    assert.equal(line.start, 0);
    assert.equal(line.end, text.length);
    assert.equal(line.confidence, 'UNKNOWN');
    assert.equal(line.requiresHumanReview, true);
    for (const k of ['productText', 'quantityText', 'enteredQtyE3', 'unitText']) assert.equal(Object.hasOwn(line, k), false, text);
  }
});

test('OA-015C [示例] clear mixed products without allocation also wait for manual interpretation', () => {
  const phrases = ['豆角和白菜2斤', '豆角与白菜2斤', '豆角以及白菜2斤', '豆角加上白菜2斤',
    '豆角 和 白菜2斤', '豆角和 白菜2斤', '豆角 和白菜2斤'];
  for (const text of phrases) {
    const result = parse(text);
    assert.equal(result.disposition, 'NEEDS_MANUAL', text);
    assert.equal(result.lines[0].kind, 'MANUAL', text);
    assert.deepEqual(result.lines[0].reasons, ['AMBIGUOUS_ITEM_TEXT']);
    assert.equal(result.lines[0].raw, text);
  }
  for (const text of ['豆角、白菜各2斤', '豆角/白菜共2斤', '豆角+白菜分别2斤']) {
    assert.equal(parse(text).disposition, 'NEEDS_MANUAL');
    assert.equal(item(text).kind, 'MANUAL');
    assert.equal(item(text).raw, text);
  }
});

test('OA-015C [示例] ordinary products containing 和 do not trigger a blanket conjunction ban', () => {
  for (const product of ['和田大枣', '和牛', '太和板面', '和味酱', '白菜']) {
    const line = item(product + ' 2斤');
    assert.equal(line.kind, 'ITEM_HINT', product);
    assert.equal(line.productText, product);
    assert.equal(line.enteredQtyE3, '2000');
    assert.equal(line.unitText, '斤');
    assert.equal(line.confidence, 'UNKNOWN');
    assert.equal(line.requiresHumanReview, true);
  }
});

test('OA-015C [示例] repeated and mixed inline headings become manual before wide customer/date captures', () => {
  for (const text of ['客户：示例甲 客户：示例乙', '客户:示例甲项目:示例乙', '项目：示例甲　项目：示例乙',
    '客户：示例甲；送达：明早', '送达：明早 客户：示例甲', '配送日期：2026-12-31 交付日期：2027-01-01',
    '客户：示例甲 总计:20.00', '送达：明早 商品：土豆2斤']) {
    const result = parse('土豆2斤\r\n' + text + '\n青菜2斤');
    assert.equal(result.disposition, 'NEEDS_MANUAL', text);
    assert.equal(result.lines.length, 3);
    const line = result.lines[1];
    assert.equal(line.kind, 'MANUAL', text);
    assert.deepEqual(line.reasons, ['MULTIPLE_INLINE_HEADINGS'], text);
    assert.equal(line.raw, text);
    assert.equal(result.source.slice(line.start, line.end), text);
    assert.equal(line.lineNumber, 2);
    assert.equal(line.confidence, 'UNKNOWN');
    assert.equal(line.requiresHumanReview, true);
    for (const k of ['label', 'dateText', 'dateIso', 'productText', 'enteredQtyE3', 'observedCents']) assert.equal(Object.hasOwn(line, k), false, text);
  }
});

test('OA-015C [示例] single headings and supported one-line price/subtotal labels still parse only hints', () => {
  const result = parse('客户：示例甲\n项目:示例项目\n送达：明早\n商品：和田大枣2斤 单价:4.00元 小计:8.00元\n合计：8.00元');
  assert.equal(result.disposition, 'NEEDS_REVIEW');
  assert.deepEqual(result.lines.map(line => line.kind), ['CUSTOMER_HINT', 'PROJECT_HINT', 'DELIVERY_HINT', 'ITEM_HINT', 'TOTAL_HINT']);
  assert.equal(result.lines[0].label, '示例甲');
  assert.equal(result.lines[1].label, '示例项目');
  assert.equal(result.lines[2].dateIso, null);
  assert.equal(result.lines[3].productText, '和田大枣');
  assert.equal(result.lines[3].observedPriceE4, '40000');
  assert.equal(result.lines[3].observedSubtotalCents, '800');
  for (const line of result.lines) {
    assert.equal(line.requiresHumanReview, true);
    assert.equal(line.confidence, 'UNKNOWN');
  }
});

test('OA-015C [示例] inline totals with optional colon cannot be swallowed by customer or date labels', () => {
  for (const text of ['客户：示例甲 合计20.00元', '客户：示例甲总计20.00元',
    '送达：明早 总计 20.00 元', '项目：示例甲 合计 20.00',
    '客户：示例甲 合计20.00元 总计:30.00元', '合计20.00元 总计30.00元']) {
    const result = parse('土豆2斤\r\n' + text);
    assert.equal(result.disposition, 'NEEDS_MANUAL', text);
    const line = result.lines[1];
    assert.equal(line.kind, 'MANUAL', text);
    assert.deepEqual(line.reasons, ['MULTIPLE_INLINE_HEADINGS']);
    assert.equal(line.raw, text);
    assert.equal(result.source.slice(line.start, line.end), text);
    assert.equal(line.requiresHumanReview, true);
    assert.equal(line.confidence, 'UNKNOWN');
    for (const key of ['label', 'dateIso', 'observedCents']) assert.equal(Object.hasOwn(line, key), false);
  }
});

test('OA-015C [示例] one standalone total with or without colon remains a review-only amount hint', () => {
  for (const text of ['合计20.00元', '总计 20.00元', '合计:20.00', '总计：20.00']) {
    const result = parse('土豆2kg 单价:4.00元 小计:8.00元\n' + text);
    assert.equal(result.disposition, 'NEEDS_REVIEW', text);
    assert.equal(result.lines[0].kind, 'ITEM_HINT');
    assert.equal(result.lines[0].observedSubtotalCents, '800');
    assert.equal(result.lines[1].kind, 'TOTAL_HINT');
    assert.equal(result.lines[1].observedCents, '2000');
    assert.equal(result.lines[1].requiresHumanReview, true);
    assert.equal(result.lines[1].confidence, 'UNKNOWN');
    assert.equal(result.lines[1].raw, text);
  }
});

test('OA-015C [示例] explicit delimiter plus allocation keeps exact source with shared ambiguous-item reason', () => {
  for (const text of ['豆角、白菜各2斤', '豆角/白菜共2斤', '豆角+白菜分别2斤']) {
    const rawLine = '  ' + text + '  ';
    const source = '客户：示例甲\r\n' + rawLine + '\n土豆2斤';
    const result = parse(source);
    assert.equal(result.disposition, 'NEEDS_MANUAL');
    assert.equal(result.source, source);
    assert.equal(result.lines.length, 3);
    const line = result.lines[1];
    assert.equal(line.kind, 'MANUAL', text);
    assert.deepEqual(line.reasons, ['AMBIGUOUS_ITEM_TEXT'], text);
    assert.ok(result.reasons.includes('AMBIGUOUS_ITEM_TEXT'));
    assert.equal(line.raw, rawLine);
    assert.equal(line.lineNumber, 2);
    assert.equal(source.slice(line.start, line.end), rawLine);
    assert.equal(line.start, '客户：示例甲\r\n'.length);
    assert.equal(line.end, line.start + rawLine.length);
    assert.equal(line.confidence, 'UNKNOWN');
    assert.equal(line.requiresHumanReview, true);
    for (const key of ['productText', 'quantityText', 'enteredQtyE3', 'unitText', 'observedPriceE4']) {
      assert.equal(Object.hasOwn(line, key), false, text);
    }
    assert.equal(result.lines[2].kind, 'ITEM_HINT');
  }
});

test('OA-015C [示例] delimiter without allocation and missing fields do not gain split marker or automatic candidates', () => {
  for (const text of ['示例调味料A/B2件', '示例配方A+B2件', '示例配方A、B2件', '土豆', '土豆2.5', '土豆各2/斤']) {
    const line = item(text);
    assert.equal(line.kind, 'MANUAL', text);
    assert.deepEqual(line.reasons, ['UNPARSED_TEXT'], text);
    assert.equal(line.raw, text);
  }
  assert.equal(item('和田大枣2斤').kind, 'ITEM_HINT');
  assert.equal(item('和牛2斤').kind, 'ITEM_HINT');
  assert.equal(item('客户：示例甲/乙').kind, 'CUSTOMER_HINT');
  assert.equal(item('送达：明早').kind, 'DELIVERY_HINT');
  assert.equal(item('合计20.00元').kind, 'TOTAL_HINT');
});
