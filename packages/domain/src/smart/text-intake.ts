import { formatInt64, parseNonNegativeInt64 } from '@xph/contracts';

/** OA-015C first pure-domain package. No task, authorization, order or provider side effects. */
export const TEXT_CANDIDATE_VERSION = 'smart-text-v1' as const;
export const MAX_TEXT_BYTES = 32 * 1024;
export const MAX_TEXT_LINES = 500;

type ReviewReason =
  | 'UNPARSED_TEXT' | 'INVALID_NUMERIC_HINT' | 'UNSAFE_TEXT_FORMAT'
  | 'UNVERIFIED_PRODUCT' | 'UNVERIFIED_UNIT' | 'UNVERIFIED_SCOPE'
  | 'UNVERIFIED_DATE' | 'AMOUNT_HINT_ONLY' | 'MULTIPLE_SCOPE_HINTS' | 'MULTIPLE_ORDER_HINTS'
  | 'AMBIGUOUS_ITEM_TEXT' | 'MULTIPLE_INLINE_HEADINGS';

interface ReviewLine {
  /** Exact UTF-16 slice of protected input, excluding newline; one-based physical line. */
  readonly lineNumber: number;
  readonly start: number;
  readonly end: number;
  readonly raw: string;
  readonly confidence: 'UNKNOWN';
  readonly requiresHumanReview: true;
  readonly reasons: readonly ReviewReason[];
}

export type TextCandidateLine = ReviewLine & (
  | { readonly kind: 'BLANK' | 'MANUAL' }
  | { readonly kind: 'CUSTOMER_HINT' | 'PROJECT_HINT'; readonly label: string }
  | { readonly kind: 'DELIVERY_HINT'; readonly dateText: string; readonly dateIso: string | null }
  | { readonly kind: 'TOTAL_HINT'; readonly rawAmount: string; readonly observedCents: string }
  | {
    readonly kind: 'ITEM_HINT';
    readonly productText: string;
    readonly quantityText: string;
    /** Quantity in the named input unit, NOT in an authorized SKU base unit. */
    readonly enteredQtyE3: string;
    readonly unitText: string;
    readonly observedPriceText: string | null;
    readonly observedPriceE4: string | null;
    readonly observedSubtotalText: string | null;
    readonly observedSubtotalCents: string | null;
  }
);

export type TextCandidateResult =
  | { readonly ok: false; readonly code: 'INVALID_TEXT' | 'EMPTY_TEXT' | 'TEXT_TOO_LARGE' | 'TOO_MANY_LINES' }
  | {
    readonly ok: true;
    readonly parserVersion: typeof TEXT_CANDIDATE_VERSION;
    /** Protected review evidence; caller must not log this or expose it outside authorized scope. */
    readonly source: string;
    readonly disposition: 'NEEDS_MANUAL' | 'NEEDS_REVIEW';
    readonly requiresHumanReview: true;
    readonly reasons: readonly ReviewReason[];
    readonly lines: readonly TextCandidateLine[];
  };

const DECIMAL = /^(0|[1-9][0-9]{0,18})(?:\.([0-9]+))?$/;

/** Convert source display decimals to a bounded hint; never round a source value silently. */
function sourceScaled(text: string, scale: number, positive = false): string | null {
  const match = DECIMAL.exec(text);
  if (!match || match[1] === undefined || (match[2]?.length ?? 0) > scale) return null;
  try {
    const value = BigInt(match[1]) * 10n ** BigInt(scale) + BigInt((match[2] ?? '').padEnd(scale, '0'));
    if (positive && value === 0n) return null;
    return formatInt64(value);
  } catch {
    return null;
  }
}

// Deliberately small grammar. Unrecognized mixed text must survive for manual entry.
// No implicit product/customer lookup, unit normalization, pricing, order ID, or approval.
const ITEM = /^(?:商品[：:][ \t]*)?([\p{Script=Han}A-Za-z][\p{Script=Han}A-Za-z·（）() ]{0,79}?)[ \t]*((?:0|[1-9][0-9]{0,18})(?:\.[0-9]+)?)[ \t]*(千克|公斤|克|斤|kg|g|件|袋|盒|箱|瓶|包|个|筐|把|支|条|份)(?:[ \t]+单价[：:]?[ \t]*([0-9]+(?:\.[0-9]+)?)[ \t]*元?)?(?:[ \t]+小计[：:]?[ \t]*([0-9]+(?:\.[0-9]+)?)[ \t]*元?)?$/u;
const SCOPE = /^(客户|项目)[：:][ \t]*(.+)$/u;
const DELIVERY = /^(配送日期|送达日期|交付日期|配送|送达|日期)[：:][ \t]*(.+)$/u;
const TOTAL = /^(?:合计|总计)[：:]?[ \t]*(\d+(?:\.\d+)?)[ \t]*元?$/u;

// These are explicit scope/order headings, not the legitimate single-item
// optional unit price and subtotal labels. Check before wide scope/date captures.
// TOTAL also accepts an explicit number without a colon; count that form as
// a heading, otherwise a preceding customer/date label could swallow it.
const INLINE_HEADING = /(?:客户|项目|配送日期|送达日期|交付日期|配送|送达|日期|商品)[ \t\u3000]*[：:]|(?:合计|总计)[ \t\u3000]*(?:[：:]|(?=[0-9]))/gu;
// A trailing allocation word before the numeric quantity does not belong to
// the item name. Keep the whole line manual instead of guessing how to split it.
const ALLOCATION_END = /(?:各(?: *(?:自|要|来|取|买|需要))?|分别(?: *(?:要|来|取|买|需要))?|(?:一|总|合)?共(?: *(?:计|要|来|买|需要))?|每 *(?:样|种|类|款|份|件|个|斤)(?: *(?:要|来|买|需要))?|合计|总计|均|都|一起|一并)$/u;
// Stronger conjunctions, spaced conjunctions, or an internal conjunction
// between two Han groups (at least two characters each) warrant human review.
// Not a blanket ban on item names containing 和: 和田大枣、和牛、太和板面 are
// not split by these checks. We never infer individual products or quantities.
const MIXED_ITEM = /(?:(?:以及|或者|加上|还有|另加|并且|搭配)(?=[\p{Script=Han}A-Za-z])|[ \t]+[和与及或加并][ \t]*[\p{Script=Han}A-Za-z]|[\p{Script=Han}A-Za-z][和与及或加并][ \t]+[\p{Script=Han}A-Za-z]|\p{Script=Han}{2,}[和与及或]\p{Script=Han}{2,})/u;

function ambiguousItemText(productText: string): boolean {
  return ALLOCATION_END.test(productText) || MIXED_ITEM.test(productText);
}

/** A delimiter + allocation marker that otherwise matches the existing item
 * grammar must carry the existing split-required reason. A one-character
 * shadow is used only for recognition, never as a normalized product or raw
 * evidence. Reject changes outside the captured product portion so a malformed
 * quantity/unit/price tail is not silently repaired by the shadow. */
function explicitlyDelimitedAllocation(line: string): boolean {
  const shadow = line.replaceAll('、', ' ').replaceAll('/', ' ').replaceAll('+', ' ');
  if (shadow === line) return false;
  const product = ITEM.exec(shadow)?.[1];
  if (!product || !ALLOCATION_END.test(product.trim())) return false;
  const start = shadow.indexOf(product);
  const end = start + product.length;
  return start >= 0 && line.slice(0, start) === shadow.slice(0, start)
    && line.slice(end) === shadow.slice(end) && line.slice(start, end) !== product;
}



function exactDate(text: string): string | null {
  const match = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(text);
  if (!match) return null;
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  if (year < 1 || month < 1 || month > 12 || day < 1) return null;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const max = month === 2 ? (leap ? 29 : 28) : [4, 6, 9, 11].includes(month) ? 30 : 31;
  return day <= max ? text : null;
}

function classify(raw: string, lineNumber: number, start: number): TextCandidateLine {
  const common = { lineNumber, start, end: start + raw.length, raw,
    confidence: 'UNKNOWN', requiresHumanReview: true } as const;
  const manual = (reason: ReviewReason): TextCandidateLine => ({ ...common, kind: 'MANUAL', reasons: [reason] });
  if (/[\p{Cc}\p{Cf}]/u.test(raw.replace(/\t/g, ''))) return manual('UNSAFE_TEXT_FORMAT');
  const line = raw.trim();
  if (!line) return { ...common, kind: 'BLANK', reasons: [] };
  // No action is ever interpreted. Keep unusually long or complicated lines in manual mode.
  if (line.length > 512) return manual('UNPARSED_TEXT');
  if ([...line.matchAll(INLINE_HEADING)].length > 1) return manual('MULTIPLE_INLINE_HEADINGS');
  const scope = SCOPE.exec(line);
  if (scope && scope[2]?.trim()) {
    return { ...common, kind: scope[1] === '客户' ? 'CUSTOMER_HINT' : 'PROJECT_HINT',
      label: scope[2].trim(), reasons: ['UNVERIFIED_SCOPE'] };
  }
  const delivery = DELIVERY.exec(line);
  if (delivery?.[2]?.trim()) {
    const dateText = delivery[2].trim();
    return { ...common, kind: 'DELIVERY_HINT', dateText, dateIso: exactDate(dateText), reasons: ['UNVERIFIED_DATE'] };
  }
  const total = TOTAL.exec(line);
  if (total?.[1] !== undefined) {
    const observedCents = sourceScaled(total[1], 2);
    if (observedCents === null) return manual('INVALID_NUMERIC_HINT');
    return { ...common, kind: 'TOTAL_HINT', rawAmount: total[1], observedCents, reasons: ['AMOUNT_HINT_ONLY'] };
  }
  if (explicitlyDelimitedAllocation(line)) return manual('AMBIGUOUS_ITEM_TEXT');
  const item = ITEM.exec(line);
  if (item?.[1] !== undefined && item[2] !== undefined && item[3] !== undefined) {
    const productText = item[1].trim();
    if (ambiguousItemText(productText)) return manual('AMBIGUOUS_ITEM_TEXT');
    const enteredQtyE3 = sourceScaled(item[2], 3, true);
    const observedPriceE4 = item[4] === undefined ? null : sourceScaled(item[4], 4);
    const observedSubtotalCents = item[5] === undefined ? null : sourceScaled(item[5], 2);
    if (enteredQtyE3 === null || (item[4] !== undefined && observedPriceE4 === null)
        || (item[5] !== undefined && observedSubtotalCents === null)) return manual('INVALID_NUMERIC_HINT');
    const reasons: ReviewReason[] = ['UNVERIFIED_PRODUCT', 'UNVERIFIED_UNIT'];
    if (item[4] !== undefined || item[5] !== undefined) reasons.push('AMOUNT_HINT_ONLY');
    return { ...common, kind: 'ITEM_HINT', productText,
      quantityText: item[2], enteredQtyE3, unitText: item[3],
      observedPriceText: item[4] ?? null, observedPriceE4,
      observedSubtotalText: item[5] ?? null, observedSubtotalCents, reasons };
  }
  return manual('UNPARSED_TEXT');
}

export function parseTextCandidates(input: unknown): TextCandidateResult {
  if (typeof input !== 'string') return { ok: false, code: 'INVALID_TEXT' };
  if (input.length > MAX_TEXT_BYTES || Buffer.byteLength(input, 'utf8') > MAX_TEXT_BYTES) {
    return { ok: false, code: 'TEXT_TOO_LARGE' };
  }
  // Reject unpaired UTF-16 surrogates so later UTF-8 evidence is not silently changed.
  if (/[\uD800-\uDFFF]/u.test(input)) return { ok: false, code: 'INVALID_TEXT' };
  if (!input.trim()) return { ok: false, code: 'EMPTY_TEXT' };
  const lines: TextCandidateLine[] = [];
  let start = 0;
  for (const separator of input.matchAll(/\r\n|\n|\r/g)) {
    if (lines.length >= MAX_TEXT_LINES) return { ok: false, code: 'TOO_MANY_LINES' };
    lines.push(classify(input.slice(start, separator.index), lines.length + 1, start));
    start = separator.index + separator[0].length;
  }
  if (lines.length >= MAX_TEXT_LINES) return { ok: false, code: 'TOO_MANY_LINES' };
  lines.push(classify(input.slice(start), lines.length + 1, start));
  const reasons = new Set<ReviewReason>(lines.flatMap(line => line.reasons));
  if (lines.filter(line => line.kind === 'CUSTOMER_HINT').length > 1
      || lines.filter(line => line.kind === 'PROJECT_HINT').length > 1) reasons.add('MULTIPLE_SCOPE_HINTS');
  if (lines.filter(line => line.kind === 'TOTAL_HINT').length > 1
      || lines.filter(line => line.kind === 'DELIVERY_HINT').length > 1) reasons.add('MULTIPLE_ORDER_HINTS');
  const manual = reasons.has('MULTIPLE_SCOPE_HINTS') || reasons.has('MULTIPLE_ORDER_HINTS') || lines.some(line => line.kind === 'MANUAL')
      || !lines.some(line => line.kind === 'ITEM_HINT');
  return { ok: true, parserVersion: TEXT_CANDIDATE_VERSION, source: input,
    disposition: manual ? 'NEEDS_MANUAL' : 'NEEDS_REVIEW', requiresHumanReview: true,
    reasons: [...reasons], lines };
}

export type ReconciliationResult =
  | { readonly ok: false; readonly code: 'INVALID_RECONCILIATION_INPUT' }
  | {
    readonly ok: true;
    readonly kind: 'AMOUNT_REVIEW_ONLY';
    readonly calculatedCents: string;
    readonly observedCents: string | null;
    /** Source hint minus recalculated amount, null where no subtotal/total hint was supplied. */
    readonly differenceCents: string | null;
    readonly requiresHumanReview: true;
  };

/**
 * Arithmetic-only preview of one gross line, using already resolved BASE quantity
 * and caller-supplied system price (not parser hints). No authorization here; no
 * assertion that the price is approved. The future scoped service must check
 * unit and price versions, and re-read authoritative prices. This is never a
 * confirmation or approval and cannot produce a business document.
 */
export function previewLineReconciliation(input: unknown): ReconciliationResult {
  const invalid = { ok: false, code: 'INVALID_RECONCILIATION_INPUT' } as const;
  if (!input || typeof input !== 'object' || Array.isArray(input)) return invalid;
  const row = input as Record<string, unknown>;
  try {
    const fields = Reflect.ownKeys(row);
    if (fields.length !== 3 || fields.some(key => key !== 'baseQtyE3' && key !== 'systemPriceE4' && key !== 'observedCents')) return invalid;
    const qtyField = Object.getOwnPropertyDescriptor(row, 'baseQtyE3');
    const priceField = Object.getOwnPropertyDescriptor(row, 'systemPriceE4');
    const observedField = Object.getOwnPropertyDescriptor(row, 'observedCents');
    if (!qtyField || !priceField || !observedField || !('value' in qtyField) || !('value' in priceField) || !('value' in observedField)) return invalid;
    const qty = parseNonNegativeInt64(qtyField.value);
    const price = parseNonNegativeInt64(priceField.value);
    const observed = observedField.value === null ? null : parseNonNegativeInt64(observedField.value);
    if (qty === 0n) return invalid;
    // docs/02-data-model.md: HALF_UP(qty_e3 * price_e4 / 100000), exact BigInt.
    const calculated = (qty * price + 50000n) / 100000n;
    return { ok: true, kind: 'AMOUNT_REVIEW_ONLY', calculatedCents: formatInt64(calculated),
      observedCents: observed === null ? null : formatInt64(observed),
      differenceCents: observed === null ? null : formatInt64(observed - calculated), requiresHumanReview: true };
  } catch {
    return invalid;
  }
}
