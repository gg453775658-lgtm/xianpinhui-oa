import {randomUUID} from 'node:crypto';
import {isDay,isVersion,isDraftId} from '@xph/domain';
import {fieldBigInt,type Transaction} from '../../connection.js';
import {type AuthenticatedSubject} from '../../authorization.js';
import {AuthSessions} from '../../session.js';
import {sql} from '../../sql.js';
import {requireDraftCapability,DraftAccessError} from './capability.js';
import {loadScopedTerms} from './price-store.js';
import {d2moment} from '../../core/compliance-rule.js';
import type {IntakeSession} from './capability.js';
const fail=(code:400|404|409|422|503):never=>{throw new DraftAccessError(code);};
export async function stillAnOwner(tx:Transaction,org:string,who:string,project:string){
 const r=await tx.query(sql`SELECT ur.user_id FROM user_role ur JOIN app_user u ON u.org_id=ur.org_id AND u.id=ur.user_id
 JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='sales.read'
 JOIN project_profile pp ON pp.org_id=u.org_id AND pp.project_id=${project} AND pp.kind='BUSINESS' AND pp.status='ACTIVE'
 WHERE ur.org_id=${org} AND ur.user_id=${who} AND ur.role_code='OWNER' AND u.enabled=1`);
 if(r.length!==1)return fail(422);
}
async function getRule(tx:Transaction,s:AuthenticatedSubject,project:string,rule:string,version:string){
 const r=(await tx.query(sql`SELECT sku_id FROM delivery_price_terms WHERE org_id=${s.orgId} AND project_id=${project} AND rule_id=${rule} AND version=${BigInt(version)}`))[0];
 if(!r||!isDraftId(r.sku_id))return fail(404);
 if(tx.dialect==='postgres')await tx.query(sql`SELECT sku_id FROM project_sku WHERE org_id=${s.orgId} AND project_id=${project} AND sku_id=${r.sku_id} FOR UPDATE`);
 const current=(await loadScopedTerms(tx,s.orgId,project,r.sku_id)).find(p=>p.id===rule&&p.version===version&&p.status==='APPROVED');
 if(!current)return fail(404);return current;
}
export class DeliveryPriceLifecycle{
 constructor(private readonly sessions:AuthSessions,private readonly now:()=>number=Date.now){if(!(sessions instanceof AuthSessions))throw new Error('Authenticated sessions required');}
 async list(a:IntakeSession,project:string,sku:string,afterId:string|null,afterVersion:string|null,limit:number){
  if(![project,sku].every(isDraftId)||(afterId===null)!==(afterVersion===null)||afterId!==null&&!isDraftId(afterId)||afterVersion!==null&&!isVersion(afterVersion)||!Number.isInteger(limit)||limit<1||limit>100)return fail(400);
  return this.sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
   await requireDraftCapability(tx,s,'delivery.prices','OWNER',project,null);const day=d2moment(this.now).day;
   const r=await tx.query(sql`SELECT t.rule_id,t.version,t.sku_id,t.tier,t.customer_id,t.grade_id,t.base_unit_id,t.base_unit_version,t.valid_from,t.valid_until_exclusive,t.basis,t.base_price_e4,t.numerator,t.denominator,t.tax_rate_bps,
    (SELECT MIN(e.until_exclusive) FROM delivery_price_end_request e JOIN delivery_price_end_decision ed ON ed.org_id=e.org_id AND ed.project_id=e.project_id AND ed.request_id=e.id AND ed.decision='APPROVED'
     WHERE e.org_id=t.org_id AND e.project_id=t.project_id AND e.rule_id=t.rule_id AND e.rule_version=t.version) AS closed_until
    FROM delivery_price_terms t JOIN delivery_price_decision d ON d.org_id=t.org_id AND d.project_id=t.project_id AND d.rule_id=t.rule_id AND d.version=t.version AND d.decision='APPROVED'
    WHERE t.org_id=${s.orgId} AND t.project_id=${project} AND t.sku_id=${sku} AND (t.rule_id>${afterId??''} OR (t.rule_id=${afterId??''} AND t.version>${BigInt(afterVersion??'0')}))
    ORDER BY t.rule_id,t.version LIMIT ${limit+1}`);const page=r.slice(0,limit).map(x=>{
    const until=x.closed_until??x.valid_until_exclusive;if(!isDay(x.valid_from)||until!==null&&!isDay(until))return fail(503);
    return {ruleId:x.rule_id,version:fieldBigInt(x.version).toString(),skuId:x.sku_id,tier:x.tier,customerId:x.customer_id,gradeId:x.grade_id,
     baseUnitId:x.base_unit_id,baseUnitVersion:fieldBigInt(x.base_unit_version).toString(),validFrom:x.valid_from,validUntilExclusive:until,originalValidUntilExclusive:x.valid_until_exclusive,
     effectiveState:day<x.valid_from?'SCHEDULED':until!==null&&day>=until?'ENDED':'ACTIVE',basis:x.basis,basePriceE4:fieldBigInt(x.base_price_e4).toString(),numerator:fieldBigInt(x.numerator).toString(),denominator:fieldBigInt(x.denominator).toString(),taxRateBps:fieldBigInt(x.tax_rate_bps).toString()};
   });
   const last=page.at(-1);return {items:page,next:r.length>limit&&last?{afterId:last.ruleId,afterVersion:last.version}:null};
  });
 }
 async requestEnd(a:IntakeSession,project:string,ruleId:string,version:string,until:string,idem:string){
  if(![project,ruleId,idem].every(isDraftId)||!isVersion(version)||!isDay(until))return fail(400);
  return this.sessions.withWriteSession(a.channel,a.token,a.csrfToken,async(tx,s)=>{
   await requireDraftCapability(tx,s,'delivery.prices','OWNER',project,null);const prev=(await tx.query(sql`SELECT * FROM delivery_price_end_request WHERE org_id=${s.orgId} AND project_id=${project} AND maker_id=${s.userId} AND idem_id=${idem}`))[0];
   if(prev){if(prev.rule_id!==ruleId||fieldBigInt(prev.rule_version)!==BigInt(version)||prev.until_exclusive!==until)return fail(409);return {requestId:prev.id,event:'REQUESTED',replayed:true};}
   const rule=await getRule(tx,s,project,ruleId,version),at=d2moment(this.now);
   if(until<at.day||until<=rule.validFrom||rule.validUntilExclusive!==null&&until>=rule.validUntilExclusive)return fail(422);
   const id=randomUUID();await tx.execute(sql`INSERT INTO delivery_price_end_request(org_id,project_id,id,rule_id,rule_version,until_exclusive,maker_id,idem_id,created_ms)
   VALUES(${s.orgId},${project},${id},${ruleId},${BigInt(version)},${until},${s.userId},${idem},${at.ms})`);
   return {requestId:id,event:'REQUESTED',replayed:false};
  });
 }
 async decideEnd(a:IntakeSession,project:string,request:string,decision:'APPROVED'|'REJECTED',idem:string){
  if(![project,request,idem].every(isDraftId)||!['APPROVED','REJECTED'].includes(decision))return fail(400);
  return this.sessions.withWriteSession(a.channel,a.token,a.csrfToken,async(tx,s)=>{
   await requireDraftCapability(tx,s,'delivery.prices','OWNER',project,null);
   const r=(await tx.query(sql`SELECT e.*,d.decision,d.reviewer_id,d.idem_id AS decision_idem FROM delivery_price_end_request e LEFT JOIN delivery_price_end_decision d
    ON d.org_id=e.org_id AND d.project_id=e.project_id AND d.request_id=e.id WHERE e.org_id=${s.orgId} AND e.project_id=${project} AND e.id=${request}`))[0];
   if(!r||!isDraftId(r.maker_id)||r.maker_id===s.userId||!isDraftId(r.rule_id)||!isDay(r.until_exclusive))return fail(404);
   if(r.decision!==null){if(r.decision!==decision||r.reviewer_id!==s.userId||r.decision_idem!==idem)return fail(409);return {requestId:request,event:decision,replayed:true};}
   const at=d2moment(this.now);if(at.ms<fieldBigInt(r.created_ms))return fail(409);
   if(decision==='APPROVED'){await stillAnOwner(tx,s.orgId,r.maker_id,project);const rule=await getRule(tx,s,project,r.rule_id,fieldBigInt(r.rule_version).toString());
    if(r.until_exclusive<at.day||r.until_exclusive<=rule.validFrom||rule.validUntilExclusive!==null&&r.until_exclusive>=rule.validUntilExclusive)return fail(422);}
   await tx.execute(sql`INSERT INTO delivery_price_end_decision(org_id,project_id,request_id,maker_id,reviewer_id,idem_id,decision,decided_ms) VALUES(${s.orgId},${project},${request},${r.maker_id},${s.userId},${idem},${decision},${at.ms})`);
   return {requestId:request,event:decision,replayed:false};
  });
 }
}
