import {prepareTextReview,confirmTextPlan,parseScopedText,isDraftId,isVersion,type ReviewDecision,type ScopedAlias} from '@xph/domain';
import {type Transaction,fieldBigInt} from '../../connection.js';
import {AuthSessions} from '../../session.js';
import {type AuthenticatedSubject} from '../../authorization.js';
import {sql} from '../../sql.js';
import {d2moment} from '../../core/compliance-rule.js';
import {createLinkedDraft} from '../../core/sales-order.js';
import {DraftAccessError,requireDraftCapability} from '../../delivery/order-draft/capability.js';
import {digest,boundReceipt,canonicalSelection} from '../../delivery/order-draft/proxy-store.js';
import {scopeDraft,type Selection} from '../../delivery/order-draft/scoped-plan.js';
import {activeScope,validateDay,type IntakeSession} from './text-store.js';

function confirmedCommand(q:TextReviewInput,c:{reviewFingerprint:string;taskVersion:string;reviewedLineRefs:readonly string[];totalsChecked:boolean}){
 return digest([q.taskId,q.version,q.projectId,q.deliveryDate,q.decisions.map(d=>[d.line,d.action,d.aliasId,d.aliasVersion,d.lineRef,d.reason,d.manualCustomerId??null]),
 q.picks.map(p=>[p.lineRef,p.skuId,p.unitId,p.qtyE3]),c.reviewFingerprint,c.taskVersion,c.reviewedLineRefs,c.totalsChecked]);
}
const fail=(code:400|404|409|422|503):never=>{throw new DraftAccessError(code);};
export interface TextReviewInput{readonly taskId:string;readonly version:string;readonly projectId:string;readonly deliveryDate:string;readonly decisions:readonly ReviewDecision[];readonly picks:readonly Selection[]}
async function loadJob(tx:Transaction,s:AuthenticatedSubject,id:string,version:string,project:string,now:number){
 if(![project,id].every(isDraftId)||!isVersion(version))return fail(400);
 const r=(await tx.query(sql`SELECT j.* FROM ai_intake_job j WHERE j.org_id=${s.orgId} AND j.project_id=${project} AND j.id=${id} AND j.version=${BigInt(version)}
 AND NOT EXISTS(SELECT 1 FROM ai_intake_job newer WHERE newer.org_id=j.org_id AND newer.project_id=j.project_id AND newer.id=j.id AND newer.version>j.version)`))[0];
 if(!r||r.maker_id!==s.userId||!isDraftId(r.warehouse_id)||!isDraftId(r.customer_id)||typeof r.source_text!=='string')return fail(404);
 await requireDraftCapability(tx,s,'smart.aiIntake','SALESPERSON',project,r.warehouse_id);
 await activeScope(tx,s,project,r.customer_id,r.warehouse_id,validateDay(new Date(now)));
 return {warehouse:r.warehouse_id,customer:r.customer_id,text:r.source_text};
}
async function aliasesFor(tx:Transaction,org:string,project:string,customer:string,day:string):Promise<ScopedAlias[]>{
 const rows=await tx.query(sql`SELECT 'CUSTOMER' AS kind,a.id,a.version,a.normalized_label,NULL AS sku_id,NULL AS unit_id,NULL AS unit_label FROM customer_alias a
 WHERE a.org_id=${org} AND a.project_id=${project} AND a.customer_id=${customer} AND a.status='ACTIVE' AND a.version=(SELECT MAX(b.version) FROM customer_alias b WHERE b.org_id=a.org_id AND b.project_id=a.project_id AND b.id=a.id)
 UNION ALL SELECT 'SKU_UNIT',a.id,a.version,a.normalized_label,a.sku_id,a.unit_id,a.unit_label FROM sku_alias a
 WHERE a.org_id=${org} AND a.project_id=${project} AND a.customer_id=${customer} AND a.status='ACTIVE' AND a.version=(SELECT MAX(b.version) FROM sku_alias b WHERE b.org_id=a.org_id AND b.project_id=a.project_id AND b.id=a.id)
 AND EXISTS(SELECT 1 FROM project_sku ps JOIN sku sk ON sk.org_id=ps.org_id AND sk.id=ps.sku_id
 JOIN sku_unit u ON u.org_id=sk.org_id AND u.sku_id=sk.id AND u.id=a.unit_id
 WHERE ps.org_id=a.org_id AND ps.project_id=a.project_id AND ps.sku_id=a.sku_id AND ps.status='ACTIVE' AND sk.status='ACTIVE' AND u.status='ACTIVE'
 AND ps.valid_from<=${day} AND (ps.valid_until_exclusive IS NULL OR ps.valid_until_exclusive>${day})
 AND a.unit_version=(SELECT MAX(v.version) FROM sku_unit_version v WHERE v.org_id=a.org_id AND v.sku_id=a.sku_id AND v.unit_id=a.unit_id AND v.effective_from<=${day}))`);
 return rows.map(r=>{
  if(!isDraftId(r.id)||typeof r.normalized_label!=='string'||r.kind!=='CUSTOMER'&&r.kind!=='SKU_UNIT')return fail(503);
  if(r.sku_id!==null&&!isDraftId(r.sku_id)||r.unit_id!==null&&!isDraftId(r.unit_id)||r.unit_label!==null&&typeof r.unit_label!=='string')return fail(503);
  return {id:r.id,version:fieldBigInt(r.version).toString(),kind:r.kind,alias:r.normalized_label,orgId:org,projectId:project,customerId:customer,skuId:r.sku_id,unitId:r.unit_id,unitText:r.unit_label};
 });
}
async function fresh(tx:Transaction,s:AuthenticatedSubject,q:TextReviewInput,now:number){
 const job=await loadJob(tx,s,q.taskId,q.version,q.projectId,now);
 const cmd=canonicalSelection({projectId:q.projectId,customerId:job.customer,warehouseId:job.warehouse,deliveryDate:q.deliveryDate},q.picks);
 const moment=d2moment(()=>now);
 const state=await scopeDraft(tx,s,'SMART_TEXT',q.taskId,q.version,cmd.target,cmd.picks,moment);
 const approvedAliases=await aliasesFor(tx,s.orgId,q.projectId,job.customer,moment.day);
 const input={taskId:q.taskId,taskVersion:q.version,source:job.text,scope:state.scope,approvedAliases,decisions:q.decisions,currentLines:state.currentLines};
 return {input,cmd,moment};
}
export class TextOrderConfirmation{
 constructor(private readonly sessions:AuthSessions,private readonly now:()=>number=Date.now){if(!(sessions instanceof AuthSessions))throw new Error('Authenticated sessions required');}
 async read(a:IntakeSession,projectId:string,taskId:string,version:string):Promise<{taskId:string;version:string;rawText:string;customerId:string;warehouseId:string;parse:ReturnType<typeof parseScopedText>}>{
  return this.sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
   const j=await loadJob(tx,s,taskId,version,projectId,this.now()),aliases=await aliasesFor(tx,s.orgId,projectId,j.customer,validateDay(new Date(this.now())));
   // Only the owning seller with current feature and scope gets private source text for side-by-side review.
   return {taskId,version,rawText:j.text,customerId:j.customer,warehouseId:j.warehouse,parse:parseScopedText(j.text,{orgId:s.orgId,projectId,customerId:j.customer},aliases)};
  });
 }
 async review(a:IntakeSession,q:TextReviewInput){
  return this.sessions.withReadSession(a.channel,a.token,async(tx,s)=>prepareTextReview((await fresh(tx,s,q,this.now())).input));
 }
 async submit(a:IntakeSession,q:TextReviewInput,c:{reviewFingerprint:string;taskVersion:string;reviewedLineRefs:readonly string[];totalsChecked:boolean},requestId:string){
  if(!isDraftId(requestId)||typeof c.reviewFingerprint!=='string'||!/^[0-9a-f]{64}$/.test(c.reviewFingerprint))return fail(400);
  return this.sessions.withWriteSession(a.channel,a.token,a.csrfToken,async(tx,s)=>{
   await loadJob(tx,s,q.taskId,q.version,q.projectId,this.now());
   const prior=await boundReceipt(tx,s,q.projectId,'SMART_TEXT',q.taskId,q.version,c.reviewFingerprint);
   if(prior){
    const stored=(await tx.query(sql`SELECT command_digest FROM ai_intake_confirmation WHERE org_id=${s.orgId} AND project_id=${q.projectId} AND job_id=${q.taskId} AND job_version=${BigInt(q.version)}`))[0];
    if(!stored||stored.command_digest!==confirmedCommand(q,c))return fail(409);return prior;
   }
   const {input,cmd,moment}=await fresh(tx,s,q,this.now()),result=confirmTextPlan(input,c),deltas=new Map(result.deltas.map(d=>[d.line,d]));
   for(const row of q.decisions){
    const d=deltas.get(row.line);
    await tx.execute(sql`INSERT INTO ai_intake_review_line(org_id,project_id,job_id,job_version,position,decision,line_ref,reason,alias_id,alias_version,confirmed_customer_id,system_gross_cents,observed_gross_cents)
     VALUES(${s.orgId},${q.projectId},${q.taskId},${BigInt(q.version)},${row.line},${row.action},${row.lineRef},${row.reason},${row.aliasId},
      ${row.aliasVersion===null?null:BigInt(row.aliasVersion)},${row.manualCustomerId??null},${d?BigInt(d.systemGrossCents):null},${d?.observedGrossCents?BigInt(d.observedGrossCents):null})`);
   }
   await tx.execute(sql`INSERT INTO ai_intake_confirmation(org_id,project_id,job_id,job_version,source_kind,reviewer_id,fingerprint,command_digest,confirmed_ms)
    VALUES(${s.orgId},${q.projectId},${q.taskId},${BigInt(q.version)},'SMART_TEXT',${s.userId},${result.reviewFingerprint},${confirmedCommand(q,c)},${moment.ms})`);
   // Canonical human-reviewed row order is authoritative; unordered input picks never reorder the commercial document.
   const picks=result.plan.lines.map(l=>({lineRef:l.lineRef,skuId:l.skuId,unitId:l.unitId,qtyE3:l.qtyE3}));
   return createLinkedDraft(tx,s,a.channel,moment,requestId,'SMART_TEXT',q.taskId,q.version,cmd.target,picks,result.reviewFingerprint,digest(result.plan));
  });
 }
}
