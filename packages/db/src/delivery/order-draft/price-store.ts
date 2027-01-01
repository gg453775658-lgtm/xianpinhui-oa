import {randomUUID} from 'node:crypto';
import {isDraftId,isVersion,validatePriceTerms,reviewPriceRule,type PriceRule} from '@xph/domain';
import {type Transaction,fieldBigInt} from '../../connection.js';
import {sql} from '../../sql.js';
import {AuthSessions} from '../../session.js';
import {DraftAccessError,requireDraftCapability} from './capability.js';
import type {IntakeSession} from './capability.js';

const fail=(code:400|404|409|422|503):never=>{throw new DraftAccessError(code);};
type Row=Readonly<Record<string,unknown>>;
function str(r:Row,k:string){const v=r[k];return typeof v==='string'?v:fail(503);}
function integer(r:Row,k:string){return fieldBigInt(r[k]).toString();}
function nullable(r:Row,k:string){return r[k]===null?null:str(r,k);}
export function terms(r:Row):PriceRule{
 const tier=r.tier;if(tier!=='CONTRACT'&&tier!=='CUSTOMER_GUIDANCE'&&tier!=='CUSTOMER_GRADE'&&tier!=='PROJECT_BASE')return fail(503);
 const basis=r.basis==='FIXED'?{kind:'FIXED' as const,priceE4:integer(r,'base_price_e4')}:r.basis==='RATIO'
  ?{kind:'RATIO' as const,basePriceE4:integer(r,'base_price_e4'),numerator:integer(r,'numerator'),denominator:integer(r,'denominator')}:fail(503);
 return {id:str(r,'rule_id'),orgId:str(r,'org_id'),projectId:str(r,'project_id'),skuId:str(r,'sku_id'),version:integer(r,'version'),
  tier,gradeId:nullable(r,'grade_id'),customerId:nullable(r,'customer_id'),baseUnitId:str(r,'base_unit_id'),baseUnitVersion:integer(r,'base_unit_version'),
  makerId:str(r,'maker_id'),status:r.decision==='APPROVED'?'APPROVED':'DRAFT',approverId:nullable(r,'reviewer_id'),validFrom:str(r,'valid_from'),
  validUntilExclusive:typeof r.closed_until==='string'?r.closed_until:nullable(r,'valid_until_exclusive'),taxBasis:'INCLUDED',taxRateBps:integer(r,'tax_rate_bps'),basis};
}
export async function loadScopedTerms(tx:Transaction,org:string,project:string,sku:string):Promise<PriceRule[]>{
 const rows=await tx.query(sql`SELECT t.*,d.decision,d.reviewer_id,(SELECT MIN(e.until_exclusive) FROM delivery_price_end_request e
  JOIN delivery_price_end_decision ed ON ed.org_id=e.org_id AND ed.project_id=e.project_id AND ed.request_id=e.id AND ed.decision='APPROVED'
  WHERE e.org_id=t.org_id AND e.project_id=t.project_id AND e.rule_id=t.rule_id AND e.rule_version=t.version) AS closed_until FROM delivery_price_terms t LEFT JOIN delivery_price_decision d
  ON d.org_id=t.org_id AND d.project_id=t.project_id AND d.rule_id=t.rule_id AND d.version=t.version
  WHERE t.org_id=${org} AND t.project_id=${project} AND t.sku_id=${sku} AND (d.decision IS NULL OR d.decision='APPROVED') ORDER BY t.rule_id,t.version`);
 return rows.map(terms);
}
export type ProposedTerms=Pick<PriceRule,'skuId'|'version'|'tier'|'customerId'|'gradeId'|'baseUnitId'|'baseUnitVersion'|'validFrom'|'validUntilExclusive'|'taxRateBps'|'basis'>;
async function currentMaster(tx:Transaction,p:PriceRule,day:string){
 const r=await tx.query(sql`SELECT 1 AS live FROM project_sku ps JOIN project_profile pp ON pp.org_id=ps.org_id AND pp.project_id=ps.project_id
  JOIN sku sk ON sk.org_id=ps.org_id AND sk.id=ps.sku_id JOIN sku_unit u ON u.org_id=sk.org_id AND u.sku_id=sk.id AND u.id=sk.base_unit_id
  JOIN sku_unit_version uv ON uv.org_id=sk.org_id AND uv.sku_id=sk.id AND uv.unit_id=u.id AND uv.version=sk.base_version
  WHERE ps.org_id=${p.orgId} AND ps.project_id=${p.projectId} AND ps.sku_id=${p.skuId} AND pp.kind='BUSINESS' AND pp.status='ACTIVE' AND ps.status='ACTIVE' AND sk.status='ACTIVE' AND u.status='ACTIVE'
  AND u.id=${p.baseUnitId} AND uv.version=${BigInt(p.baseUnitVersion)} AND uv.effective_from<=${day}
  AND pp.valid_from<=${day} AND (pp.valid_until_exclusive IS NULL OR pp.valid_until_exclusive>${day})
  AND ps.valid_from<=${day} AND (ps.valid_until_exclusive IS NULL OR ps.valid_until_exclusive>${day})`);
 if(r.length!==1)return fail(404);
 if(p.customerId!==null){const a=await tx.query(sql`SELECT 1 AS live FROM project_customer pc JOIN customer c ON c.org_id=pc.org_id AND c.id=pc.customer_id
 WHERE pc.org_id=${p.orgId} AND pc.project_id=${p.projectId} AND pc.customer_id=${p.customerId} AND c.status='ACTIVE' AND pc.status='ACTIVE'
 AND pc.valid_from<=${day} AND (pc.valid_until_exclusive IS NULL OR pc.valid_until_exclusive>${day})`);if(a.length!==1)return fail(404);}
 if(p.gradeId!==null){const a=await tx.query(sql`SELECT 1 AS live FROM customer_grade g JOIN customer_grade_version v
 ON v.org_id=g.org_id AND v.grade_id=g.id AND v.version=g.current_version WHERE g.org_id=${p.orgId} AND g.id=${p.gradeId} AND v.status='ACTIVE' AND v.approved_day<=${day}`);if(a.length!==1)return fail(404);}
}
const dayOf=(d:Date)=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(d);
export class DeliveryTerms{
 constructor(private readonly sessions:AuthSessions,private readonly now:()=>Date=()=>new Date()){
  if(!(sessions instanceof AuthSessions))throw new Error('Authenticated sessions required');
 }
 async propose(a:IntakeSession,projectId:string,ruleId:string|null,p:ProposedTerms,requestId:string){
  if(!isDraftId(projectId)||ruleId!==null&&!isDraftId(ruleId)||!isDraftId(requestId)||!isVersion(p.version))return fail(400);
  return this.sessions.withWriteSession(a.channel,a.token,a.csrfToken,async(tx,s)=>{
   await requireDraftCapability(tx,s,'delivery.prices','OWNER',projectId,null);
   const prev=(await tx.query(sql`SELECT t.*,NULL AS decision,NULL AS reviewer_id FROM delivery_price_terms t WHERE org_id=${s.orgId} AND maker_id=${s.userId} AND request_id=${requestId}`))[0];
   const id=ruleId??(prev?str(prev,'rule_id'):randomUUID()),now=this.now();
   const proposal:PriceRule={id,orgId:s.orgId,projectId,skuId:p.skuId,version:p.version,tier:p.tier,customerId:p.customerId,gradeId:p.gradeId,
    baseUnitId:p.baseUnitId,baseUnitVersion:p.baseUnitVersion,status:'DRAFT',makerId:s.userId,approverId:null,validFrom:p.validFrom,
    validUntilExclusive:p.validUntilExclusive,taxBasis:'INCLUDED',taxRateBps:p.taxRateBps,basis:p.basis};
   validatePriceTerms(proposal);await currentMaster(tx,proposal,dayOf(now));
   if(prev){const got=terms(prev);if(!sameTerms(proposal,got))return fail(409);return {ruleId:id,version:p.version,event:'REQUESTED',replayed:true};}
   await tx.execute(sql`INSERT INTO delivery_price_terms(org_id,project_id,rule_id,version,sku_id,base_unit_id,base_unit_version,tier,customer_id,grade_id,valid_from,valid_until_exclusive,basis,base_price_e4,numerator,denominator,tax_rate_bps,maker_id,request_id,created_ms)
   VALUES(${s.orgId},${projectId},${id},${BigInt(p.version)},${p.skuId},${p.baseUnitId},${BigInt(p.baseUnitVersion)},${p.tier},${p.customerId},${p.gradeId},${p.validFrom},${p.validUntilExclusive},
   ${p.basis.kind},${BigInt(p.basis.kind==='FIXED'?p.basis.priceE4:p.basis.basePriceE4)},${p.basis.kind==='FIXED'?1n:BigInt(p.basis.numerator)},${p.basis.kind==='FIXED'?1n:BigInt(p.basis.denominator)},${BigInt(p.taxRateBps)},${s.userId},${requestId},${BigInt(now.getTime())})`);
   return {ruleId:id,version:p.version,event:'REQUESTED',replayed:false};
  });
 }
 async decide(a:IntakeSession,projectId:string,ruleId:string,version:string,decision:'APPROVED'|'REJECTED',requestId:string){
  if(![projectId,ruleId,requestId].every(isDraftId)||!isVersion(version)||!['APPROVED','REJECTED'].includes(decision))return fail(400);
  return this.sessions.withWriteSession(a.channel,a.token,a.csrfToken,async(tx,s)=>{
   await requireDraftCapability(tx,s,'delivery.prices','OWNER',projectId,null);
   const r=(await tx.query(sql`SELECT t.*,d.decision,d.reviewer_id,d.request_id AS decision_request_id FROM delivery_price_terms t LEFT JOIN delivery_price_decision d ON d.org_id=t.org_id AND d.project_id=t.project_id AND d.rule_id=t.rule_id AND d.version=t.version
    WHERE t.org_id=${s.orgId} AND t.project_id=${projectId} AND t.rule_id=${ruleId} AND t.version=${BigInt(version)}`))[0];if(!r||r.maker_id===s.userId)return fail(404);
   if(r.decision!==null){if(r.decision===decision&&r.reviewer_id===s.userId&&r.decision_request_id===requestId)return {ruleId,version,event:decision,replayed:true};return fail(409);}
   const p=terms(r),now=this.now();if(BigInt(now.getTime())<fieldBigInt(r.created_ms))return fail(409);
   if(decision==='APPROVED'){
    const mk=await tx.query(sql`SELECT u.id FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='OWNER'
      JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='sales.read'
      WHERE u.org_id=${s.orgId} AND u.id=${p.makerId} AND u.enabled=1`);
    if(mk.length!==1)return fail(422);await currentMaster(tx,p,dayOf(now));
    // Lock the actual project/SKU row, not just a rule id: competing offers in a tier share the same serialisation point.
    if(tx.dialect==='postgres')await tx.query(sql`SELECT sku_id FROM project_sku WHERE org_id=${s.orgId} AND project_id=${projectId} AND sku_id=${p.skuId} FOR UPDATE`);
    reviewPriceRule(p,s.userId,await loadScopedTerms(tx,s.orgId,projectId,p.skuId));
   }
   await tx.execute(sql`INSERT INTO delivery_price_decision(org_id,project_id,rule_id,version,maker_id,reviewer_id,decision,request_id,decided_ms)
    VALUES(${s.orgId},${projectId},${ruleId},${BigInt(version)},${p.makerId},${s.userId},${decision},${requestId},${BigInt(now.getTime())})`);
   return {ruleId,version,event:decision,replayed:false};
  });
 }
}
function sameTerms(a:PriceRule,b:PriceRule){
 const canonical=(p:PriceRule)=>[p.id,p.orgId,p.projectId,p.skuId,p.version,p.tier,p.customerId,p.gradeId,p.baseUnitId,p.baseUnitVersion,p.validFrom,p.validUntilExclusive,p.taxRateBps,p.makerId,
  p.basis.kind,p.basis.kind==='FIXED'?[p.basis.priceE4]:[p.basis.basePriceE4,p.basis.numerator,p.basis.denominator]];
 return JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
}
