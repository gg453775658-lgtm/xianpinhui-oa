/**
 * OA-012A, delivery-only candidate calculator.
 * No IO, credentials, feature defaults, grants or write paths. The future use
 * case must resolve the scoped inputs from current server-authorized records.
 */
import { formatInt64, parseNonNegativeInt64 } from '@xph/contracts';

export type PriceTier = 'CONTRACT' | 'CUSTOMER_GUIDANCE' | 'CUSTOMER_GRADE' | 'PROJECT_BASE';
export type PriceBasis =
  | { readonly kind: 'FIXED'; readonly priceE4: string }
  | { readonly kind: 'RATIO'; readonly basePriceE4: string; readonly numerator: string; readonly denominator: string };

export interface UnitSnapshot {
  readonly orgId: string;
  readonly skuId: string;
  readonly unitId: string;
  readonly version: string;
  readonly baseUnitId: string;
  readonly baseUnitVersion: string;
  readonly numerator: string;
  readonly denominator: string;
}

/** Core supplies the active customer/project/SKU relation and resolved
 * grade + unit version for the requested business day. Not a client DTO. */
export interface QuoteContext {
  readonly orgId: string;
  readonly projectId: string;
  readonly customerId: string;
  readonly skuId: string;
  readonly gradeId: string | null;
  readonly businessDate: string;
  readonly qtyE3: string;
  readonly unit: UnitSnapshot;
}

/** Approved rules refer to the base selling unit. Terms are versioned;
 * priceE4 and formula basis are sales prices, not confidential cost inputs. */
export interface PriceRule {
  readonly id: string;
  readonly version: string;
  readonly orgId: string;
  readonly projectId: string;
  readonly skuId: string;
  readonly tier: PriceTier;
  readonly customerId: string | null;
  readonly gradeId: string | null;
  readonly baseUnitId: string;
  readonly baseUnitVersion: string;
  readonly status: 'DRAFT' | 'APPROVED' | 'REVOKED';
  readonly makerId: string;
  readonly approverId: string | null;
  readonly validFrom: string;
  readonly validUntilExclusive: string | null;
  readonly taxBasis: 'INCLUDED' | 'EXCLUDED';
  readonly taxRateBps: string;
  readonly basis: PriceBasis;
}

export type ReviewReason =
  | 'INVALID_CONTEXT'
  | 'UNIT_PRECISION'
  | 'MISSING_RULE'
  | 'INACTIVE_RULE'
  | 'INVALID_RULE'
  | 'CONFLICT'
  | 'UNIT_RULE_MISMATCH'
  | 'UNSUPPORTED_TAX_BASIS'
  | 'INVALID_PRICE'
  | 'ZERO_QUOTE'
  | 'AMOUNT_OVERFLOW';

export type QuoteResult =
  | { readonly status: 'REVIEW_REQUIRED'; readonly reason: ReviewReason }
  | {
      readonly status: 'CANDIDATE_ONLY';
      readonly candidate: {
        readonly ruleId: string;
        readonly ruleVersion: string;
        readonly tier: PriceTier;
        readonly businessDate: string;
        readonly baseUnitId: string;
        readonly baseUnitVersion: string;
        readonly unitId: string;
        readonly unitVersion: string;
        readonly qtyE3: string;
        readonly baseQtyE3: string;
        readonly priceE4: string;
        readonly taxBasis: 'INCLUDED';
        readonly taxRateBps: string;
        readonly grossCents: string;
        readonly netCents: string;
        readonly taxCents: string;
      };
    };

const TIERS: readonly PriceTier[] = ['CONTRACT', 'CUSTOMER_GUIDANCE', 'CUSTOMER_GRADE', 'PROJECT_BASE'];
const review = (reason: ReviewReason): QuoteResult => ({ status: 'REVIEW_REQUIRED', reason });
const isId = (value: unknown): value is string => typeof value === 'string' && value.length === 36 &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value);
function positive(value: unknown): bigint {
  const parsed = parseNonNegativeInt64(value);
  if (parsed === 0n) throw new RangeError('Positive integer required');
  return parsed;
}

/** Gregorian business date, comparison independent of the server clock. */
function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || value.length !== 10 || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const y = Number(value.slice(0, 4)), m = Number(value.slice(5, 7)), d = Number(value.slice(8, 10));
  if (y < 1 || m < 1 || m > 12 || d < 1) return false;
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  const max = m === 2 ? (leap ? 29 : 28) : [4, 6, 9, 11].includes(m) ? 30 : 31;
  return d <= max;
}

function roundHalfUp(numerator: bigint, denominator: bigint): bigint {
  // Inputs are nonnegative, denominator positive. No intermediate narrowing.
  return (numerator * 2n + denominator) / (denominator * 2n);
}

/** Scope matching deliberately uses exact IDs, never a wildcard or a name.
 * Non-target rules cannot contribute candidates or error details. */
function targets(rule: PriceRule, context: QuoteContext): boolean {
  if (!rule || rule.orgId !== context.orgId || rule.projectId !== context.projectId || rule.skuId !== context.skuId) return false;
  switch (rule.tier) {
    case 'CONTRACT':
    case 'CUSTOMER_GUIDANCE': return rule.customerId === context.customerId;
    case 'CUSTOMER_GRADE': return context.gradeId !== null && rule.gradeId === context.gradeId;
    case 'PROJECT_BASE': return true;
    default: return true; // invalid tier in the relevant SKU scope must be resolved
  }
}

/** Deliberately no implicit fallback through malformed/stale applicable
 * approved rules; obsolete versions at the same tier do not veto one current
 * valid version. Draft or future rows are not effective prices. */
export function previewPriceCandidate(context: QuoteContext, rules: readonly PriceRule[]): QuoteResult {
  let baseQtyE3: string;
  try {
    if (!context || !context.unit || !Array.isArray(rules) ||
        ![context.orgId, context.projectId, context.customerId, context.skuId,
          context.unit.unitId, context.unit.baseUnitId].every(isId) ||
        (context.gradeId !== null && !isId(context.gradeId)) || !validDate(context.businessDate) ||
        context.unit.orgId !== context.orgId || context.unit.skuId !== context.skuId) return review('INVALID_CONTEXT');
    const version = positive(context.unit.version), baseVersion = positive(context.unit.baseUnitVersion);
    const numerator = positive(context.unit.numerator), denominator = positive(context.unit.denominator);
    if (context.unit.unitId === context.unit.baseUnitId && (version !== baseVersion || numerator !== denominator)) {
      return review('INVALID_CONTEXT');
    }
    const product = positive(context.qtyE3) * numerator;
    if (product % denominator !== 0n) return review('UNIT_PRECISION');
    baseQtyE3 = formatInt64(product / denominator);
  } catch (error) {
    if (!(error instanceof TypeError || error instanceof RangeError)) throw error;
    return review('INVALID_CONTEXT');
  }

  const applicable = rules.filter(rule => targets(rule, context));
  if (applicable.some(rule => !TIERS.includes(rule.tier))) return review('INVALID_RULE');
  for (const tier of TIERS) {
    const current: PriceRule[] = [];
    let inactive = false;
    for (const rule of applicable) {
      if (rule.tier !== tier) continue;
      // A not-yet-approved draft is never a candidate.
      if (rule.status === 'DRAFT') continue;
      if (rule.status !== 'APPROVED' && rule.status !== 'REVOKED') return review('INVALID_RULE');
      if (!validDate(rule.validFrom) ||
          (rule.validUntilExclusive !== null && (!validDate(rule.validUntilExclusive) || rule.validUntilExclusive <= rule.validFrom))) {
        return review('INVALID_RULE');
      }
      if (rule.validFrom > context.businessDate) continue;
      if (rule.status === 'REVOKED' || (rule.validUntilExclusive !== null && rule.validUntilExclusive <= context.businessDate)) {
        inactive = true;
        continue;
      }
      current.push(rule);
    }
    // Even two rows quoting the same amount are ambiguous approval versions.
    if (current.length > 1) return review('CONFLICT');
    const selected = current[0];
    if (!selected) {
      if (inactive) return review('INACTIVE_RULE');
      continue;
    }
    if (!isId(selected.id) || !isId(selected.makerId) || !isId(selected.approverId) ||
        selected.makerId === selected.approverId ||
        ((tier === 'CONTRACT' || tier === 'CUSTOMER_GUIDANCE') && selected.gradeId !== null) ||
        (tier === 'CUSTOMER_GRADE' && selected.customerId !== null) ||
        (tier === 'PROJECT_BASE' && (selected.customerId !== null || selected.gradeId !== null))) {
      return review('INVALID_RULE');
    }
    try {
      positive(selected.version);
      positive(selected.baseUnitVersion);
    } catch (error) {
      if (!(error instanceof TypeError || error instanceof RangeError)) throw error;
      return review('INVALID_RULE');
    }
    if (selected.baseUnitId !== context.unit.baseUnitId || selected.baseUnitVersion !== context.unit.baseUnitVersion) {
      return review('UNIT_RULE_MISMATCH');
    }
    if (selected.taxBasis !== 'INCLUDED') return review('UNSUPPORTED_TAX_BASIS');
    let priceE4: bigint, taxRateBps: bigint;
    try {
      taxRateBps = parseNonNegativeInt64(selected.taxRateBps);
      // First-pack supported range is 0..100%, not an actual enterprise tax policy.
      if (taxRateBps > 10000n || !selected.basis) return review('INVALID_PRICE');
      if (selected.basis.kind === 'FIXED' &&
          Object.keys(selected.basis).every(key => ['kind', 'priceE4'].includes(key))) {
        priceE4 = positive(selected.basis.priceE4);
      } else if (selected.basis.kind === 'RATIO' && tier !== 'CONTRACT' &&
          Object.keys(selected.basis).every(key => ['kind', 'basePriceE4', 'numerator', 'denominator'].includes(key))) {
        priceE4 = roundHalfUp(positive(selected.basis.basePriceE4) * positive(selected.basis.numerator),
          positive(selected.basis.denominator));
        if (priceE4 === 0n) return review('INVALID_PRICE');
      } else {
        return review('INVALID_PRICE');
      }
      formatInt64(priceE4);
    } catch (error) {
      if (!(error instanceof TypeError || error instanceof RangeError)) throw error;
      return review('INVALID_PRICE');
    }
    try {
      // docs/02: qty_e3 in base unit, price_e4 in yuan per base unit.
      const gross = roundHalfUp(parseNonNegativeInt64(baseQtyE3) * priceE4, 100000n);
      if (gross === 0n) return review('ZERO_QUOTE');
      const net = roundHalfUp(gross * 10000n, 10000n + taxRateBps);
      return {
        status: 'CANDIDATE_ONLY',
        candidate: {
          ruleId: selected.id, ruleVersion: selected.version, tier, businessDate: context.businessDate,
          baseUnitId: context.unit.baseUnitId, baseUnitVersion: context.unit.baseUnitVersion,
          unitId: context.unit.unitId, unitVersion: context.unit.version,
          qtyE3: context.qtyE3, baseQtyE3, priceE4: formatInt64(priceE4), taxBasis: 'INCLUDED',
          taxRateBps: formatInt64(taxRateBps), grossCents: formatInt64(gross), netCents: formatInt64(net),
          taxCents: formatInt64(gross - net),
        },
      };
    } catch (error) {
      if (!(error instanceof TypeError || error instanceof RangeError)) throw error;
      return review('AMOUNT_OVERFLOW');
    }
  }
  return review('MISSING_RULE');
}
