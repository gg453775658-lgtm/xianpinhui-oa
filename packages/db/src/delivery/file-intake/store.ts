import { randomUUID } from 'node:crypto';
import { isDraftId,isVersion,isDay } from '@xph/domain';
import { sql } from '../../sql.js';
import { AuthSessions } from '../../session.js';
import { type Transaction,fieldBigInt,isUniqueViolation } from '../../connection.js';
import { type AuthenticatedSubject } from '../../authorization.js';
import { d2moment } from '../../core/compliance-rule.js';
import { createLinkedDraft } from '../../core/sales-order.js';
import { activeScope } from '../../smart/intake-confirm/text-store.js';
import { requireDraftCapability,type IntakeSession } from '../order-draft/capability.js';
import { canonicalSelection,boundReceipt,digest } from '../order-draft/proxy-store.js';
import { scopeDraft,type Target,type Selection } from '../order-draft/scoped-plan.js';
import { bytesFor,sha,derive,invalid,type CaptureBody,type Kind,type Candidate } from './candidate.js';

type Session=IntakeSession;
export type Decision={ref:string;action:'KEEP'|'DROP'|'NOTE';reason:string;corrected:string;skuId:string|null;unitId:string|null;unitVersion:string|null;qtyE3:string|null};
export type ReviewBody={version:string;deliveryDate:string;decisions:Decision[]};
export type Confirmation={fingerprint:string;version:string;totalsChecked:boolean;reviewedLineRefs:string[]};
const tag=(k:Kind)=>k==='DELIVERY_FILE'?'delivery.fileImport':'smart.imageIntake';
const tuple=(k:Kind)=>k==='DELIVERY_FILE'?'csv-physical-v1':'image-visual-region-v1';
function validScope(p:string,b:CaptureBody,k:Kind,req:string){
 if(![p,b.warehouseId,b.customerId,req].every(isDraftId)||b.supersedes&&(!isDraftId(b.supersedes.id)||!isVersion(b.supersedes.version)))return invalid(400);
 const pair=b.namespace!==null||b.externalRef!==null;
 if(pair&&(k!=='DELIVERY_FILE'||typeof b.namespace!=='string'||typeof b.externalRef!=='string'||!b.namespace.trim()||b.namespace!==b.namespace.trim()||!b.externalRef.trim()||b.externalRef!==b.externalRef.trim()||b.namespace.length>80||b.externalRef.length>120))return invalid();
}
async function gate(tx:Transaction,s:AuthenticatedSubject,p:string,k:Kind,w:string,c:string){
 await requireDraftCapability(tx,s,tag(k),'SALESPERSON',p,w);
 await activeScope(tx,s,p,c,w,d2moment(Date.now).day);
}
type Owned={warehouse:string;customer:string;candidate:Candidate;original:string;media:string;current:string};
async function owned(tx:Transaction,s:AuthenticatedSubject,p:string,k:Kind,id:string,v:string):Promise<Owned>{
 if(!isDraftId(p)||!isDraftId(id)||!isVersion(v))return invalid(400);
 const [r]=await tx.query(sql`SELECT i.warehouse_id,i.customer_id,c.candidate_json,c.original_b64,c.media_type,
 (SELECT MAX(a.version) FROM intake_capture a WHERE a.org_id=i.org_id AND a.project_id=i.project_id AND a.kind=i.kind AND a.id=i.id) AS latest
 FROM intake_origin i JOIN intake_capture c USING(org_id,project_id,kind,id) WHERE i.org_id=${s.orgId} AND i.project_id=${p} AND i.kind=${k} AND i.id=${id} AND i.actor_id=${s.userId} AND c.version=${BigInt(v)}`);
 if(!r||!isDraftId(r.warehouse_id)||!isDraftId(r.customer_id))return invalid(404);
 await gate(tx,s,p,k,r.warehouse_id,r.customer_id);
 return {warehouse:r.warehouse_id,customer:r.customer_id,candidate:JSON.parse(String(r.candidate_json)) as Candidate,original:String(r.original_b64),media:String(r.media_type),current:fieldBigInt(r.latest).toString()};
}
function selected(body:ReviewBody,c:Candidate){
 const rows=c.rows,dec=body.decisions;
 if(!isDay(body.deliveryDate)||!Array.isArray(dec)||!rows.length||dec.length!==rows.length||dec.length>500)return invalid();
 const byRef=new Map(dec.map(d=>[d.ref,d]));if(byRef.size!==rows.length)return invalid();
 const picks:Selection[]=[],ordered:Decision[]=[];
 for(const row of rows){
  const d=byRef.get(row.ref);if(!d||!['KEEP','DROP','NOTE'].includes(d.action)||typeof d.reason!=='string'||!d.reason.trim()||d.reason.length>256||typeof d.corrected!=='string'||d.corrected.length>2048)return invalid();
  ordered.push({ref:row.ref,action:d.action,reason:d.reason.trim(),corrected:d.corrected,skuId:d.skuId,unitId:d.unitId,qtyE3:d.qtyE3,unitVersion:d.unitVersion});
  if(d.action==='KEEP'){if(!isDraftId(d.skuId)||!isDraftId(d.unitId)||!isVersion(d.unitVersion)||!isVersion(d.qtyE3))return invalid();picks.push({lineRef:row.ref,skuId:d.skuId,unitId:d.unitId,qtyE3:d.qtyE3});}
  else if([d.skuId,d.unitId,d.qtyE3,d.unitVersion].some(v=>v!==null))return invalid();
 }
 if(!picks.length||picks.length>200)return invalid();return {picks,ordered};
}
export class MediaDraftIntake{
 constructor(private readonly sessions:AuthSessions){}
 async capture(a:Session,p:string,k:Kind,b:CaptureBody,req:string){
  validScope(p,b,k,req);const bytes=bytesFor(k,b),content=sha(bytes);
  const sig=digest([b.customerId,b.warehouseId,b.mediaType,b.namespace,b.externalRef,b.supersedes?.id??null,b.supersedes?.version??null,content,b.manualRows?.map(r=>[r.text,...r.region])??null]);
  const check=async(tx:Transaction,s:AuthenticatedSubject)=>{
   await gate(tx,s,p,k,b.warehouseId,b.customerId);
   const [r]=await tx.query(sql`SELECT c.id,c.version,c.command_digest,i.actor_id FROM intake_capture c JOIN intake_origin i USING(org_id,project_id,kind,id)
   WHERE c.org_id=${s.orgId} AND c.project_id=${p} AND c.kind=${k} AND c.request_id=${req}`);
   if(!r)return null;if(r.actor_id!==s.userId)return invalid(404);if(r.command_digest!==sig)return invalid(409);
   return {id:String(r.id),version:fieldBigInt(r.version).toString(),orderCreated:false,replayed:true};
  };
  // Validate session & CSRF before expensive recognition; never hold a DB transaction while running OCR.
  const old=await this.sessions.withWriteSession(a.channel,a.token,a.csrfToken,check);if(old)return old;
  const candidate=await derive(k,b,bytes),ms=d2moment(Date.now).ms;
  const write=()=>this.sessions.withWriteSession(a.channel,a.token,a.csrfToken,async(tx,s)=>{
   const replay=await check(tx,s);if(replay)return replay;
   let id=randomUUID() as string,v=1n;
   if(b.supersedes){
    id=b.supersedes.id;const prior=await owned(tx,s,p,k,id,b.supersedes.version);
    if(prior.current!==b.supersedes.version||prior.warehouse!==b.warehouseId||prior.customer!==b.customerId)return invalid(409);
    const [ident]=await tx.query(sql`SELECT namespace,external_ref FROM intake_origin WHERE org_id=${s.orgId} AND project_id=${p} AND kind=${k} AND id=${id}`);
    if(ident?.namespace!==b.namespace||ident.external_ref!==b.externalRef||!isVersion((BigInt(prior.current)+1n).toString()))return invalid(409);
    const linked=await tx.query(sql`SELECT 1 AS ok FROM delivery_order_source WHERE org_id=${s.orgId} AND project_id=${p} AND source_kind=${k} AND source_object_id=${id}`);
    if(linked.length)return invalid(409);v=BigInt(prior.current)+1n;
   }else await tx.execute(sql`INSERT INTO intake_origin(org_id,project_id,kind,id,warehouse_id,customer_id,actor_id,namespace,external_ref)
   VALUES(${s.orgId},${p},${k},${id},${b.warehouseId},${b.customerId},${s.userId},${b.namespace},${b.externalRef})`);
   await tx.execute(sql`INSERT INTO intake_capture(org_id,project_id,kind,id,version,request_id,command_digest,content_digest,original_b64,media_type,candidate_json,mapping_version,created_ms)
    VALUES(${s.orgId},${p},${k},${id},${v},${req},${sig},${content},${b.originalBase64},${b.mediaType},${JSON.stringify(candidate)},${tuple(k)},${ms})`);
   return {id,version:v.toString(),orderCreated:false,replayed:false};
  });
  try{return await write();}catch(e){if(!isUniqueViolation(e))throw e;return await this.sessions.withWriteSession(a.channel,a.token,a.csrfToken,check)??invalid(409);}
 }
 async read(a:Session,p:string,k:Kind,id:string,v:string){
  return this.sessions.withReadSession(a.channel,a.token,async(tx,s)=>{const r=await owned(tx,s,p,k,id,v);
   return {id,version:v,current:r.current,customerId:r.customer,warehouseId:r.warehouse,mediaType:r.media,originalBase64:r.original,candidate:r.candidate};});
 }
 async review(a:Session,p:string,k:Kind,id:string,body:ReviewBody){
  return this.sessions.withWriteSession(a.channel,a.token,a.csrfToken,async(tx,s)=>{
   const r=await owned(tx,s,p,k,id,body.version);if(r.current!==body.version)return invalid(409);
   const {picks,ordered}=selected(body,r.candidate),target={projectId:p,warehouseId:r.warehouse,customerId:r.customer,deliveryDate:body.deliveryDate};
   const at=d2moment(Date.now),{plan}=await scopeDraft(tx,s,k,id,body.version,target,picks,at);
   const units=new Map(plan.lines.map(l=>[l.lineRef,l.unitVersion]));if(ordered.some(d=>d.action==='KEEP'&&units.get(d.ref)!==d.unitVersion))return invalid(409);
   const record={target,picks,decisions:ordered},fp=digest([k,id,body.version,s.userId,record,plan]);
   await tx.execute(sql`INSERT INTO intake_review(org_id,project_id,kind,id,version,fingerprint,plan_digest,decision_json,actor_id,created_ms)
   VALUES(${s.orgId},${p},${k},${id},${BigInt(body.version)},${fp},${digest(plan)},${JSON.stringify(record)},${s.userId},${at.ms}) ON CONFLICT(org_id,project_id,kind,id,version,fingerprint) DO NOTHING`);
   return {fingerprint:fp,version:body.version,plan,orderCreated:false};
  });
 }
 async confirm(a:Session,p:string,k:Kind,id:string,b:Confirmation,req:string){
  if(!isDraftId(req)||!isVersion(b.version)||!/^[a-f0-9]{64}$/.test(b.fingerprint)||b.totalsChecked!==true)return invalid();
  return this.sessions.withWriteSession(a.channel,a.token,a.csrfToken,async(tx,s)=>{
   const r=await owned(tx,s,p,k,id,b.version);if(r.current!==b.version)return invalid(409);
   const refs=new Set(b.reviewedLineRefs);if(refs.size!==b.reviewedLineRefs.length||refs.size!==r.candidate.rows.length||r.candidate.rows.some(row=>!refs.has(row.ref)))return invalid();
   const [e]=await tx.query(sql`SELECT decision_json,plan_digest FROM intake_review WHERE org_id=${s.orgId} AND project_id=${p} AND kind=${k} AND id=${id} AND version=${BigInt(b.version)} AND fingerprint=${b.fingerprint} AND actor_id=${s.userId}`);
   if(!e)return invalid(409);const prev=await boundReceipt(tx,s,p,k,id,b.version,b.fingerprint);if(prev)return prev;
   const data=JSON.parse(String(e.decision_json)) as {target:Target;picks:Selection[]};
   const {target,picks}=canonicalSelection(data.target,data.picks);return createLinkedDraft(tx,s,a.channel,d2moment(Date.now),req,k,id,b.version,target,picks,b.fingerprint,String(e.plan_digest));
  });
 }
}
