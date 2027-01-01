import { type PriceRule } from '../price-preview.js';
import { DraftRuleError,isDay,isDraftId,isVersion } from './plan.js';

/** Validate an independently proposed immutable revision before an adapter persists its decision.
 * The caller must load maker/reviewer grants and rule history inside the actual transaction. */
export function reviewPriceRule(proposal: PriceRule, reviewer: string, existing: readonly PriceRule[]): PriceRule {
  const p=proposal;
  if(p.status!=='DRAFT'||p.approverId!==null||!isDraftId(reviewer)||!isDraftId(p.makerId)||p.makerId===reviewer)
    throw new DraftRuleError('INDEPENDENT_REVIEW');
  validatePriceTerms(p);
  const previous=existing.filter(r=>r.orgId===p.orgId&&r.id===p.id&&r.status!=='DRAFT');
  const latest=previous.reduce((max,r)=>BigInt(r.version)>max?BigInt(r.version):max,0n);
  if(BigInt(p.version)!==latest+1n)throw new DraftRuleError('VERSION');
  const target=(r:PriceRule)=>r.projectId===p.projectId&&r.skuId===p.skuId&&r.tier===p.tier&&r.customerId===p.customerId&&r.gradeId===p.gradeId;
  if(previous.some(r=>!target(r)))throw new DraftRuleError('IDENTITY');
  if(existing.some(r=>r.orgId===p.orgId&&r.status==='APPROVED'&&target(r)
    &&(p.validUntilExclusive===null||r.validFrom<p.validUntilExclusive)
    &&(r.validUntilExclusive===null||p.validFrom<r.validUntilExclusive)))throw new DraftRuleError('EFFECTIVE_CONFLICT');
  return {...p,basis:{...p.basis},status:'APPROVED',approverId:reviewer};
}

export function validatePriceTerms(p:PriceRule):void {
  if(![p.id,p.orgId,p.projectId,p.skuId,p.baseUnitId].every(isDraftId)||![p.version,p.baseUnitVersion].every(isVersion)
    ||!isDay(p.validFrom)||p.validUntilExclusive!==null&&(!isDay(p.validUntilExclusive)||p.validUntilExclusive<=p.validFrom)
    ||p.taxBasis!=='INCLUDED'||!/^(0|[1-9][0-9]{0,4})$/.test(p.taxRateBps)||BigInt(p.taxRateBps)>10000n)
    throw new DraftRuleError('INVALID_TERMS');
  switch(p.tier){
    case 'CONTRACT': case 'CUSTOMER_GUIDANCE': if(!isDraftId(p.customerId)||p.gradeId!==null)throw new DraftRuleError('INVALID_TARGET');break;
    case 'CUSTOMER_GRADE': if(!isDraftId(p.gradeId)||p.customerId!==null)throw new DraftRuleError('INVALID_TARGET');break;
    case 'PROJECT_BASE': if(p.gradeId!==null||p.customerId!==null)throw new DraftRuleError('INVALID_TARGET');break;
    default: throw new DraftRuleError('INVALID_TARGET');
  }
  if(p.basis.kind==='FIXED'){if(!isVersion(p.basis.priceE4))throw new DraftRuleError('INVALID_PRICE');}
  else if(p.basis.kind==='RATIO'&&p.tier!=='CONTRACT'&&[p.basis.basePriceE4,p.basis.numerator,p.basis.denominator].every(isVersion)){
    const value=(2n*BigInt(p.basis.basePriceE4)*BigInt(p.basis.numerator)+BigInt(p.basis.denominator))/(2n*BigInt(p.basis.denominator));
    if(!isVersion(value.toString()))throw new DraftRuleError('INVALID_PRICE');
  }else throw new DraftRuleError('INVALID_PRICE');
}
