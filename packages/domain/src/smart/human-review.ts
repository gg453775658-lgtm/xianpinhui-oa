/**
 * OA-015C-B: example-only, local human review preview and confirmation intent.
 * No IO, database, permission proofs, public DTO, provider or draft dispatcher.
 * All references and fixed quote snapshots stand in for future scoped services.
 */
import { createHash } from 'node:crypto';
import { formatInt64, parseNonNegativeInt64 } from '@xph/contracts';
import { MAX_TEXT_LINES, parseTextCandidates, previewLineReconciliation } from './text-intake.js';
import type { TextCandidateLine } from './text-intake.js';

const MODE = 'EXAMPLE_ONLY' as const;
const MAX_ROWS = MAX_TEXT_LINES;
const MAX_REASON_BYTES = 512;

type PendingCode =
  | 'INVALID_INPUT' | 'INVALID_TEXT_TASK' | 'UPSTREAM_SNAPSHOT_REQUIRED'
  | 'INVALID_EXAMPLE_SNAPSHOT' | 'SOURCE_SPLIT_REQUIRED' | 'VERSION_OR_SCOPE_CONFLICT'
  | 'INVALID_REVIEW' | 'SOURCE_LINE_NOT_REVIEWED' | 'QUOTE_NOT_MATCHED'
  | 'NO_REVIEWED_ITEMS' | 'AMOUNT_REVIEW_REQUIRED' | 'PREVIEW_CHANGED'
  | 'INCOMPLETE_CONFIRMATION';

interface Pending {
  readonly ok: false;
  readonly kind: 'NEEDS_REVIEW';
  readonly code: PendingCode;
  readonly dispatchable: false;
}

interface ExampleScope {
  readonly orgRef: string;
  readonly projectRef: string;
  readonly projectVersion: string;
  readonly customerRef: string;
  readonly customerVersion: string;
  /** Synthetic actor reference, never a real authorization assertion. */
  readonly reviewerRef: string;
}

interface ExampleQuote {
  readonly quoteRef: string;
  readonly quoteVersion: string;
  readonly orgRef: string;
  readonly projectRef: string;
  readonly customerRef: string;
  readonly businessDate: string;
  readonly skuRef: string;
  readonly skuVersion: string;
  readonly unitRef: string;
  readonly unitVersion: string;
  readonly baseUnitRef: string;
  readonly baseUnitVersion: string;
  readonly ruleRef: string;
  readonly ruleVersion: string;
  readonly enteredQtyE3: string;
  readonly baseQtyE3: string;
  readonly priceE4: string;
  readonly taxBasis: 'INCLUDED';
  readonly taxRateBps: string;
  readonly grossCents: string;
  readonly netCents: string;
  readonly taxCents: string;
}

interface ExampleSnapshot {
  readonly mode: typeof MODE;
  readonly snapshotRef: string;
  readonly version: string;
  readonly scope: ExampleScope;
  readonly businessDate: string;
  readonly quotes: readonly ExampleQuote[];
}

interface ItemChoice {
  readonly action: 'ITEM' | 'ADD_ITEM';
  readonly sourceLine: number | null;
  readonly reason: string;
  readonly skuRef: string;
  readonly skuVersion: string;
  readonly unitRef: string;
  readonly unitVersion: string;
  readonly quoteRef: string;
  readonly quoteVersion: string;
  readonly ruleRef: string;
  readonly ruleVersion: string;
  readonly enteredQtyE3: string;
}
interface NoteChoice {
  readonly action: 'NOTE' | 'DROP';
  readonly sourceLine: number;
  readonly reason: string;
}
type Choice = ItemChoice | NoteChoice;

interface ReviewedItem {
  readonly rowRef: string;
  readonly action: 'ITEM' | 'ADD_ITEM';
  readonly evidence: TextCandidateLine | null;
  readonly reason: string;
  readonly quote: ExampleQuote;
  readonly observedPriceE4: string | null;
  readonly observedSubtotalCents: string | null;
  readonly subtotalDifferenceCents: string | null;
}

interface ReviewedNote {
  readonly rowRef: string;
  readonly action: 'NOTE' | 'DROP';
  readonly evidence: TextCandidateLine;
  readonly reason: string;
}

type ReviewedRow = ReviewedItem | ReviewedNote;

interface LocalReview {
  readonly mode: typeof MODE;
  readonly kind: 'LOCAL_REVIEW_PREVIEW';
  readonly dispatchable: false;
  readonly requiresUpstreamValidation: true;
  readonly taskRef: string;
  readonly taskVersion: string;
  readonly snapshotRef: string;
  readonly snapshotVersion: string;
  readonly snapshotFingerprint: string;
  readonly scope: ExampleScope;
  readonly businessDate: string;
  readonly deliveryDate: string;
  /** Protected evidence only, not an application log or public projection. */
  readonly sourceText: string;
  readonly parserVersion: string;
  readonly sourceFingerprint: string;
  readonly sourceLines: readonly TextCandidateLine[];
  readonly rows: readonly ReviewedRow[];
  readonly totals: {
    readonly grossCents: string;
    readonly netCents: string;
    readonly taxCents: string;
    readonly observedTotalCents: string | null;
    readonly differenceCents: string | null;
  };
}

export type LocalReviewResult = Pending | (LocalReview & {
  readonly ok: true;
  readonly previewFingerprint: string;
});

interface ItemAcknowledgement {
  readonly rowRef: string;
  readonly evidenceReviewed: true;
  readonly decisionReviewed: true;
  readonly skuReviewed: true;
  readonly unitReviewed: true;
  readonly quantityReviewed: true;
  readonly priceReviewed: true;
  readonly amountsReviewed: true;
  readonly amountReason: string;
}
interface NoteAcknowledgement {
  readonly rowRef: string;
  readonly evidenceReviewed: true;
  readonly decisionReviewed: true;
}
type Acknowledgement = ItemAcknowledgement | NoteAcknowledgement;

interface ConfirmationEvidence {
  readonly mode: typeof MODE;
  readonly previewFingerprint: string;
  readonly localAttemptRef: string;
  readonly scopeReviewed: true;
  readonly deliveryDateReviewed: true;
  readonly totalReviewed: true;
  readonly totalReason: string;
  readonly rows: readonly Acknowledgement[];
}

export type ConfirmationIntentResult = Pending | {
  readonly ok: true;
  readonly mode: typeof MODE;
  readonly kind: 'DRAFT_CONFIRMATION_INTENT_PENDING_UPSTREAM';
  readonly dispatchable: false;
  readonly requiresUpstreamValidation: true;
  readonly intentFingerprint: string;
  readonly review: LocalReview & { readonly ok: true; readonly previewFingerprint: string };
  readonly confirmation: ConfirmationEvidence;
};

const pending = (code: PendingCode): Pending => ({ ok: false, kind: 'NEEDS_REVIEW', code, dispatchable: false });
const fingerprint = (value: unknown): string => createHash('sha256').update(JSON.stringify(value), 'utf8').digest('hex');

/** Copy exact known own data fields, never read accessors or accept extra command fields. */
function dataFields(value: unknown, keys: readonly string[]): Record<string, unknown> | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return null;
  const own = Reflect.ownKeys(value);
  if (own.length !== keys.length || own.some(k => typeof k !== 'string' || !keys.includes(k))) return null;
  const result: Record<string, unknown> = {};
  for (const key of keys) {
    const field = Object.getOwnPropertyDescriptor(value, key);
    if (!field || !('value' in field)) return null;
    result[key] = field.value;
  }
  return result;
}

function dataArray(value: unknown): unknown[] | null {
  if (!Array.isArray(value) || value.length > MAX_ROWS || Reflect.ownKeys(value).length !== value.length + 1) return null;
  const result: unknown[] = [];
  for (let i = 0; i < value.length; i++) {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(i));
    if (!descriptor || !('value' in descriptor)) return null;
    result.push(descriptor.value);
  }
  return result;
}

const exampleRef = (value: unknown): value is string =>
  typeof value === 'string' && /^ex-[A-Za-z0-9][A-Za-z0-9_.:-]{0,76}$/.test(value);
const reason = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= MAX_REASON_BYTES
  && value.trim() === value && Buffer.byteLength(value, 'utf8') <= MAX_REASON_BYTES
  && !/[\p{Cc}\p{Cf}\uD800-\uDFFF]/u.test(value);

function integer(value: unknown, positive = false): value is string {
  try {
    const n = parseNonNegativeInt64(value);
    return !positive || n > 0n;
  } catch {
    return false;
  }
}

function isoDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const m = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(value);
  if (!m) return false;
  const year = Number(m[1]), month = Number(m[2]), day = Number(m[3]);
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return day <= (month === 2 ? (leap ? 29 : 28) : [4, 6, 9, 11].includes(month) ? 30 : 31);
}

const SCOPE_REFS = ['orgRef', 'projectRef', 'customerRef', 'reviewerRef'] as const;
const SCOPE_VERSIONS = ['projectVersion', 'customerVersion'] as const;
function readScope(value: unknown): ExampleScope | null {
  const r = dataFields(value, [...SCOPE_REFS, ...SCOPE_VERSIONS]);
  if (!r || !SCOPE_REFS.every(k => exampleRef(r[k])) || !SCOPE_VERSIONS.every(k => integer(r[k], true))) return null;
  return r as unknown as ExampleScope;
}

const QUOTE_REFS = ['quoteRef', 'orgRef', 'projectRef', 'customerRef', 'skuRef', 'unitRef', 'baseUnitRef', 'ruleRef'] as const;
const QUOTE_POSITIVE = ['quoteVersion', 'skuVersion', 'unitVersion', 'baseUnitVersion', 'ruleVersion',
  'enteredQtyE3', 'baseQtyE3', 'priceE4', 'grossCents'] as const;
const QUOTE_NONNEGATIVE = ['taxRateBps', 'netCents', 'taxCents'] as const;

function readQuote(value: unknown, scope: ExampleScope, businessDate: string): ExampleQuote | null {
  const r = dataFields(value, [...QUOTE_REFS, ...QUOTE_POSITIVE, ...QUOTE_NONNEGATIVE, 'businessDate', 'taxBasis']);
  if (!r || !QUOTE_REFS.every(k => exampleRef(r[k])) || !QUOTE_POSITIVE.every(k => integer(r[k], true))
      || !QUOTE_NONNEGATIVE.every(k => integer(r[k])) || r.taxBasis !== 'INCLUDED' || r.businessDate !== businessDate
      || r.orgRef !== scope.orgRef || r.projectRef !== scope.projectRef || r.customerRef !== scope.customerRef) return null;
  const quote = r as unknown as ExampleQuote;
  const gross = parseNonNegativeInt64(quote.grossCents);
  const net = parseNonNegativeInt64(quote.netCents);
  const tax = parseNonNegativeInt64(quote.taxCents);
  const rate = parseNonNegativeInt64(quote.taxRateBps);
  const preview = previewLineReconciliation({ baseQtyE3: quote.baseQtyE3, systemPriceE4: quote.priceE4, observedCents: null });
  // Validate arithmetic consistency of a supplied fixed quote, never select a price rule or infer a unit conversion.
  if (!preview.ok || preview.calculatedCents !== quote.grossCents || rate > 10000n || net + tax !== gross
      || net !== (gross * 10000n + (10000n + rate) / 2n) / (10000n + rate)) return null;
  if (quote.unitRef === quote.baseUnitRef && (quote.unitVersion !== quote.baseUnitVersion
      || quote.enteredQtyE3 !== quote.baseQtyE3)) return null;
  return quote;
}

function readSnapshot(value: unknown): ExampleSnapshot | null {
  const r = dataFields(value, ['mode', 'snapshotRef', 'version', 'scope', 'businessDate', 'quotes']);
  if (!r || r.mode !== MODE || !exampleRef(r.snapshotRef) || !integer(r.version, true) || !isoDate(r.businessDate)) return null;
  const scope = readScope(r.scope), quotes = dataArray(r.quotes);
  if (!scope || !quotes) return null;
  const validated: ExampleQuote[] = [];
  const seen = new Set<string>();
  for (const candidate of quotes) {
    const quote = readQuote(candidate, scope, r.businessDate);
    if (!quote || seen.has(quote.quoteRef)) return null;
    seen.add(quote.quoteRef);
    validated.push(quote);
  }
  return { mode: MODE, snapshotRef: r.snapshotRef, version: r.version, scope, businessDate: r.businessDate, quotes: validated };
}

const ITEM_REFS = ['skuRef', 'unitRef', 'quoteRef', 'ruleRef'] as const;
const ITEM_VERSIONS = ['skuVersion', 'unitVersion', 'quoteVersion', 'ruleVersion'] as const;
function readChoice(value: unknown): Choice | null {
  // Check the action as own data before selecting its exact schema.
  if (value === null || typeof value !== 'object') return null;
  const actionField = Object.getOwnPropertyDescriptor(value, 'action');
  if (!actionField || !('value' in actionField)) return null;
  const action = actionField.value;
  const sourceLine = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= MAX_ROWS;
  if (action === 'NOTE' || action === 'DROP') {
    const r = dataFields(value, ['action', 'sourceLine', 'reason']);
    if (!r || !sourceLine(r.sourceLine) || !reason(r.reason)) return null;
    return { action, sourceLine: r.sourceLine, reason: r.reason };
  }
  if (action !== 'ITEM' && action !== 'ADD_ITEM') return null;
  const r = dataFields(value, ['action', 'sourceLine', 'reason', ...ITEM_REFS, ...ITEM_VERSIONS, 'enteredQtyE3']);
  if (!r || !(action === 'ADD_ITEM' ? r.sourceLine === null : sourceLine(r.sourceLine)) || !reason(r.reason)
      || !ITEM_REFS.every(k => exampleRef(r[k])) || ![...ITEM_VERSIONS, 'enteredQtyE3'].every(k => integer(r[k], true))) return null;
  return r as unknown as ItemChoice;
}

function isItemChoice(choice: Choice): choice is ItemChoice {
  return choice.action === 'ITEM' || choice.action === 'ADD_ITEM';
}

function isItem(row: ReviewedRow): row is ReviewedItem {
  return row.action === 'ITEM' || row.action === 'ADD_ITEM';
}

const mustSplit = new Set(['MULTIPLE_SCOPE_HINTS', 'MULTIPLE_ORDER_HINTS', 'MULTIPLE_INLINE_HEADINGS', 'AMBIGUOUS_ITEM_TEXT']);

function localReview(input: unknown): LocalReviewResult {
  const r = dataFields(input, ['task', 'snapshot', 'review']);
  if (!r) return pending('INVALID_INPUT');
  const task = dataFields(r.task, ['taskRef', 'version', 'sourceText']);
  if (!task || !exampleRef(task.taskRef) || !integer(task.version, true) || typeof task.sourceText !== 'string') return pending('INVALID_TEXT_TASK');
  const parsed = parseTextCandidates(task.sourceText);
  if (!parsed.ok) return pending('INVALID_TEXT_TASK');
  if (parsed.reasons.some(code => mustSplit.has(code))) return pending('SOURCE_SPLIT_REQUIRED');
  if (r.snapshot === null || r.snapshot === undefined) return pending('UPSTREAM_SNAPSHOT_REQUIRED');
  const snapshot = readSnapshot(r.snapshot);
  if (!snapshot) return pending('INVALID_EXAMPLE_SNAPSHOT');
  const review = dataFields(r.review, ['taskVersion', 'snapshotRef', 'snapshotVersion', 'scope', 'deliveryDate', 'rows']);
  if (!review || !isoDate(review.deliveryDate)) return pending('INVALID_REVIEW');
  const scope = readScope(review.scope), choices = dataArray(review.rows);
  if (!scope || !choices) return pending('INVALID_REVIEW');
  if (review.taskVersion !== task.version || review.snapshotRef !== snapshot.snapshotRef || review.snapshotVersion !== snapshot.version
      || fingerprint(scope) !== fingerprint(snapshot.scope)) return pending('VERSION_OR_SCOPE_CONFLICT');

  const evidenceByLine = new Map(parsed.lines.filter(line => line.kind !== 'BLANK').map(line => [line.lineNumber, line]));
  const visited = new Set<number>();
  const quotes = new Map(snapshot.quotes.map(quote => [quote.quoteRef, quote]));
  const rows: ReviewedRow[] = [];
  let additions = 0;
  let gross = 0n, net = 0n, tax = 0n;
  for (const candidate of choices) {
    const choice = readChoice(candidate);
    if (!choice) return pending('INVALID_REVIEW');
    let evidence: TextCandidateLine | null = null;
    if (choice.sourceLine !== null) {
      evidence = evidenceByLine.get(choice.sourceLine) ?? null;
      if (!evidence || visited.has(choice.sourceLine)) return pending('INVALID_REVIEW');
      visited.add(choice.sourceLine);
    }
    // Metadata can be acknowledged, not converted to sales lines or silently discarded.
    const sourceItem = evidence?.kind === 'ITEM_HINT' || evidence?.kind === 'MANUAL';
    if (!isItemChoice(choice)) {
      if (!evidence || (choice.action === 'DROP' ? !sourceItem : sourceItem)) return pending('INVALID_REVIEW');
      rows.push({ rowRef: 'source-' + choice.sourceLine, action: choice.action, evidence, reason: choice.reason });
      continue;
    }
    if (choice.action === 'ITEM' && !sourceItem) return pending('INVALID_REVIEW');
    // Binding explicitly selected identifiers, versions and entered quantity to one supplied scoped quote.
    const quote = quotes.get(choice.quoteRef);
    if (!quote || ![...ITEM_REFS, ...ITEM_VERSIONS, 'enteredQtyE3' as const].every(key => quote[key] === choice[key])) {
      return pending('QUOTE_NOT_MATCHED');
    }
    const observedPriceE4 = evidence?.kind === 'ITEM_HINT' ? evidence.observedPriceE4 : null;
    const observedSubtotalCents = evidence?.kind === 'ITEM_HINT' ? evidence.observedSubtotalCents : null;
    const reconciliation = previewLineReconciliation({ baseQtyE3: quote.baseQtyE3, systemPriceE4: quote.priceE4, observedCents: observedSubtotalCents });
    if (!reconciliation.ok || reconciliation.calculatedCents !== quote.grossCents) return pending('AMOUNT_REVIEW_REQUIRED');
    gross += parseNonNegativeInt64(quote.grossCents);
    net += parseNonNegativeInt64(quote.netCents);
    tax += parseNonNegativeInt64(quote.taxCents);
    rows.push({
      rowRef: choice.sourceLine === null ? 'added-' + (++additions) : 'source-' + choice.sourceLine,
      action: choice.action, evidence, reason: choice.reason, quote,
      observedPriceE4, observedSubtotalCents, subtotalDifferenceCents: reconciliation.differenceCents
    });
  }
  if (visited.size !== evidenceByLine.size) return pending('SOURCE_LINE_NOT_REVIEWED');
  if (!rows.some(isItem)) return pending('NO_REVIEWED_ITEMS');
  const totalHint = parsed.lines.find(line => line.kind === 'TOTAL_HINT');
  const observedTotalCents = totalHint?.kind === 'TOTAL_HINT' ? totalHint.observedCents : null;
  const difference = observedTotalCents === null ? null : parseNonNegativeInt64(observedTotalCents) - gross;
  let totals: LocalReview['totals'];
  try {
    totals = { grossCents: formatInt64(gross), netCents: formatInt64(net), taxCents: formatInt64(tax),
      observedTotalCents, differenceCents: difference === null ? null : formatInt64(difference) };
  } catch {
    return pending('AMOUNT_REVIEW_REQUIRED');
  }
  const preview: LocalReview = {
    mode: MODE, kind: 'LOCAL_REVIEW_PREVIEW', dispatchable: false, requiresUpstreamValidation: true,
    taskRef: task.taskRef, taskVersion: task.version, snapshotRef: snapshot.snapshotRef, snapshotVersion: snapshot.version,
    snapshotFingerprint: fingerprint(snapshot), scope, businessDate: snapshot.businessDate, deliveryDate: review.deliveryDate,
    sourceText: parsed.source, parserVersion: parsed.parserVersion, sourceFingerprint: createHash('sha256').update(parsed.source, 'utf8').digest('hex'), sourceLines: parsed.lines,
    rows, totals
  };
  return { ok: true, ...preview, previewFingerprint: fingerprint(preview) };
}

/** No IO or grants. A local preview is NOT permission to create a real order. */
export function prepareLocalHumanReview(input: unknown): LocalReviewResult {
  try {
    return localReview(input);
  } catch {
    return pending('INVALID_INPUT');
  }
}

const ITEM_ACKS = ['evidenceReviewed', 'decisionReviewed', 'skuReviewed', 'unitReviewed', 'quantityReviewed', 'priceReviewed', 'amountsReviewed'] as const;
const NOTE_ACKS = ['evidenceReviewed', 'decisionReviewed'] as const;

function confirmationIntent(input: unknown, confirmation: unknown): ConfirmationIntentResult {
  // Recreate from current inputs, never trust a caller-returned preview or its editable quote totals.
  const review = prepareLocalHumanReview(input);
  if (!review.ok) return review;
  const r = dataFields(confirmation, ['mode', 'previewFingerprint', 'localAttemptRef', 'scopeReviewed',
    'deliveryDateReviewed', 'totalReviewed', 'totalReason', 'rows']);
  if (!r || r.mode !== MODE || !exampleRef(r.localAttemptRef)) return pending('INCOMPLETE_CONFIRMATION');
  if (r.previewFingerprint !== review.previewFingerprint) return pending('PREVIEW_CHANGED');
  if (r.scopeReviewed !== true || r.deliveryDateReviewed !== true || r.totalReviewed !== true || !reason(r.totalReason)) {
    return pending('INCOMPLETE_CONFIRMATION');
  }
  const supplied = dataArray(r.rows);
  if (!supplied || supplied.length !== review.rows.length) return pending('INCOMPLETE_CONFIRMATION');
  const expected = new Map(review.rows.map(row => [row.rowRef, row]));
  const seen = new Set<string>();
  const acknowledgements: Acknowledgement[] = [];
  for (const candidate of supplied) {
    if (!candidate || typeof candidate !== 'object') return pending('INCOMPLETE_CONFIRMATION');
    const refField = Object.getOwnPropertyDescriptor(candidate, 'rowRef');
    const ref = refField && 'value' in refField ? refField.value : null;
    if (typeof ref !== 'string' || seen.has(ref)) return pending('INCOMPLETE_CONFIRMATION');
    const row = expected.get(ref);
    if (!row) return pending('INCOMPLETE_CONFIRMATION');
    seen.add(ref);
    const flags = isItem(row) ? ITEM_ACKS : NOTE_ACKS;
    const ack = dataFields(candidate, ['rowRef', ...flags, ...(isItem(row) ? ['amountReason'] : [])]);
    if (!ack || !flags.every(flag => ack[flag] === true) || (isItem(row) && !reason(ack.amountReason))) {
      return pending('INCOMPLETE_CONFIRMATION');
    }
    acknowledgements.push(ack as unknown as Acknowledgement);
  }
  const evidence: ConfirmationEvidence = {
    mode: MODE, previewFingerprint: review.previewFingerprint, localAttemptRef: r.localAttemptRef,
    scopeReviewed: true, deliveryDateReviewed: true, totalReviewed: true, totalReason: r.totalReason, rows: acknowledgements
  };
  return {
    ok: true, mode: MODE, kind: 'DRAFT_CONFIRMATION_INTENT_PENDING_UPSTREAM',
    dispatchable: false, requiresUpstreamValidation: true,
    intentFingerprint: fingerprint(evidence), review, confirmation: evidence
  };
}

/**
 * The intent is only a local, undispatched value. It is neither a DRAFT nor an
 * idempotency record. Future approved services must re-authenticate, re-check
 * scope, switches, master data, versions, prices and source uniqueness, then
 * perform the authorized human-confirmation + draft operation atomically.
 */
export function prepareLocalConfirmationIntent(input: unknown, confirmation: unknown): ConfirmationIntentResult {
  try {
    return confirmationIntent(input, confirmation);
  } catch {
    return pending('INVALID_INPUT');
  }
}
