import { parseNonNegativeInt64, formatInt64 } from '@xph/contracts';

export interface JournalLineInput {
  readonly accountCode: string;
  readonly debitCents: string;
  readonly creditCents: string;
}

export interface ValidatedJournalLine {
  readonly accountCode: string;
  readonly debitCents: bigint;
  readonly creditCents: bigint;
}

export function validateBalancedJournal(input: readonly JournalLineInput[]): {
  readonly lines: readonly ValidatedJournalLine[];
  readonly totalCents: bigint;
} {
  if (!Array.isArray(input) || input.length < 2 || input.length > 1000) throw new TypeError('Journal requires 2 to 1000 lines');
  let debit = 0n, credit = 0n;
  const lines: ValidatedJournalLine[] = [];
  for (const line of input) {
    if (!line || typeof line.accountCode !== 'string' ||
        line.accountCode.trim() !== line.accountCode ||
        !/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,31}$/.test(line.accountCode)) {
      throw new TypeError('Invalid account code');
    }
    const debitCents = parseNonNegativeInt64(line.debitCents);
    const creditCents = parseNonNegativeInt64(line.creditCents);
    if ((debitCents > 0n) === (creditCents > 0n)) throw new RangeError('Exactly one positive side required per line');
    debit += debitCents;
    credit += creditCents;
    formatInt64(debit);
    formatInt64(credit);
    lines.push({ accountCode: line.accountCode, debitCents, creditCents });
  }
  if (debit !== credit || debit === 0n) throw new RangeError('Journal debit and credit must balance');
  return { lines, totalCents: debit };
}

// Fixed catalogue and pure input normalization, not actual business access.
export {FEATURE_PLANNING_CATALOG,FEATURE_RUNTIME_CATALOG,type FeaturePlanningEntry,type FeaturePlanningKey} from './core/feature-planning.js';
export {FEATURE_CONFIGURATION_ROLE_ORDER,normalizeFeatureRoles,exactFeatureObject,normalizeFeatureConfiguration,type FeatureConfigurationRole,type FeatureConfigurationProposal,type FeatureConfigurationNormalization} from './core/feature-configuration-core.js';

export {ArrivalPlanningError,ARRIVAL_REJECTION_REASONS,ARRIVAL_REVIEW_RETURN_REASONS,normalizeReviewReturnReason,normalizeArrivalObservation,normalizeArrivalReportIdentity,shanghaiCaptureDay,evaluateReceiptSplitCandidate,evaluateSourceQuotaCandidate,evaluateArrivalRevisionCandidate,type NormalizedArrivalObservation,type LotIdentityCandidate,type ExpiryAtArrival} from './core/receipt-arrival-planning.js';

export {allocateGoodsReceipt,GoodsAllocationError,type GoodsAllocationInput,type GoodsCostBasis} from './core/goods-receipt-allocation.js';

export {planFefoCandidate,FefoCandidateError,FEFO_MAX_LAYERS,type FefoCandidateScope,type FefoCandidateLayer,type FefoCandidateResult} from './core/fefo-candidate.js';

export {dispatchLayerCost,dispatchPrefix,type ReservedPick,type DispatchPick} from './core/stock-dispatch.js';

export {signatureSaleAmount,signatureTransitAmount,signatureJournal,SignatureAmountError} from './core/delivery-signature.js';

export {rejectedReturnCost,transitQuantities,outcomeStatus} from "./core/rejected-return.js";

export * from './core/signed-return/index.js';
export {cashBalance,checkedCashSum,checkCashAllocation,cashJournal,CASH_MAX,CashAmountError,type CashDirection,type CashOperation} from './core/cash-allocation.js';

export {InvoiceAmountError,ZERO_INVOICE_AMOUNT,invoiceAmount,addInvoiceAmount,subtractInvoiceAmount,sumInvoiceAmount,matchInvoiceAmount,sameInvoiceAmount,type InvoiceAmount} from './core/invoice-reconcile/index.js';

// Delivery and Smart public domain helpers. No IO, grants, or automatic commercial command.
export {planOrdinaryDraft, isDraftId, isDay, isVersion, DraftRuleError, type DraftScope, type CurrentLine, type DraftPlan} from './delivery/order-draft/plan.js';
export {reviewPriceRule,validatePriceTerms} from './delivery/order-draft/rule-review.js';
export {type PriceRule, type QuoteContext} from './delivery/price-preview.js';

export {parseTextCandidates} from './smart/text-intake.js';
export {parseScopedText,prepareTextReview,confirmTextPlan,type ScopedAlias,type ReviewDecision} from './smart/intake-confirm/prepare.js';

export {readExampleCsv} from './delivery/import-preview/csv.js';
