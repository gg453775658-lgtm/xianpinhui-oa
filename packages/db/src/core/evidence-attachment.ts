import {randomUUID,createHash} from 'node:crypto';
import {hasSignatureSchema} from './signature-facts.js';
import {verifiedProof,type DispatchProofBinding} from './dispatch-proof.js';
import {readFileSync} from 'node:fs';
import {authorize,projectAuthorizedRecord,type AuthenticatedSubject,type AccessGrant} from '../authorization.js';
import {fieldBigInt,isUniqueViolation,type Transaction,type Database} from '../connection.js';
import {sql} from '../sql.js';
import type {AuthSessions,SessionChannel} from '../session.js';
import {EvidenceError,isEvidenceMime,validateEvidenceBytes,sha256,isBoundEvidenceFixture,type EvidenceObject,type EvidenceMime,type EvidenceFixtureStore} from './evidence-storage.js';

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const HEX=/^[0-9a-f]{64}$/;
const KEY=/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;
const daily=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'});
function day():string{
  const parts=daily.formatToParts(new Date()),part=(type:string)=>parts.find(p=>p.type===type)?.value??'';
  return part('year')+'-'+part('month')+'-'+part('day');
}
function id(value:unknown):string{if(typeof value!=='string'||value.length!==36||!UUID.test(value))throw new EvidenceError(400);return value;}
function idem(value:unknown):string{if(typeof value!=='string'||value.length>128||!KEY.test(value)||/[\r\n]/.test(value))throw new EvidenceError(400);return value;}
function text(v:unknown):string{if(typeof v!=='string')throw new EvidenceError(503);return v;}
export interface Attachment extends EvidenceObject {
  readonly id:string;readonly orgId:string;readonly projectId:string;readonly uploaderId:string;readonly createdMs:string;readonly status:'UNVERIFIED';
}
export function fromRow(row:Readonly<Record<string,unknown>>):Attachment {
  const d={id:id(row.id),orgId:id(row.org_id),projectId:id(row.project_id),uploaderId:id(row.uploader_id),objectKey:text(row.object_key),sha256:text(row.sha256),byteLength:Number(fieldBigInt(row.byte_length)),mime:row.mime,createdMs:fieldBigInt(row.created_ms).toString(),status:row.status};
  if(d.objectKey.length!==64||!HEX.test(d.objectKey)||d.sha256.length!==64||!HEX.test(d.sha256)||!isEvidenceMime(d.mime)||!Number.isSafeInteger(d.byteLength)||d.byteLength<1||d.byteLength>8*1024*1024||d.status!=='UNVERIFIED'||BigInt(d.createdMs)<0n||BigInt(d.createdMs)>8640000000000000n)throw new EvidenceError(503);
  return Object.freeze({...d,mime:d.mime,status:d.status});
}
function same(a:Attachment,b:Attachment):boolean{return JSON.stringify(a)===JSON.stringify(b);}
function dto(tx:Transaction,g:AccessGrant,a:Attachment){
  return projectAuthorizedRecord(tx,g,{profile:'EVIDENCE_ATTACHMENT',orgId:a.orgId,projectId:a.projectId,id:a.id,mime:a.mime,byteLength:String(a.byteLength),sha256:a.sha256,storedAt:new Date(Number(a.createdMs)).toISOString(),status:a.status});
}
function receipt(a:Attachment,replayed:boolean){
  return {id:a.id,projectId:a.projectId,mime:a.mime,byteLength:String(a.byteLength),sha256:a.sha256,storedAt:new Date(Number(a.createdMs)).toISOString(),status:a.status,replayed};
}
async function projectGrant(tx:Transaction,s:AuthenticatedSubject,projectId:string,action:'evidence.write'|'evidence.attachment.read'):Promise<AccessGrant>{
  id(projectId);const today=day();
  const rows=await tx.query(sql`SELECT project_id FROM project_profile WHERE org_id=${s.orgId} AND project_id=${projectId} AND kind IN ('BUSINESS','COMMON_POOL') AND status='ACTIVE' AND valid_from<=${today} AND (valid_until_exclusive IS NULL OR valid_until_exclusive>${today})`);
  if(rows.length!==1)throw new EvidenceError(404);
  const g=await authorize(tx,s,{action,orgId:s.orgId,projectIds:[projectId]});
  if(!g)throw new EvidenceError(404);
  return g;
}
async function scopedAttachment(tx:Transaction,s:AuthenticatedSubject,projectId:string,attachmentId:string){
  id(attachmentId);
  const g=await projectGrant(tx,s,projectId,'evidence.attachment.read');
  const rows=await tx.query(sql`SELECT * FROM attachment WHERE org_id=${s.orgId} AND project_id=${projectId} AND id=${attachmentId}`);
  if(rows.length!==1||!rows[0])throw new EvidenceError(404);
  const a=fromRow(rows[0]);
  if(!g.roles.includes('OWNER')&&a.uploaderId!==s.userId)throw new EvidenceError(404);
  return {g,a};
}
async function previous(tx:Transaction,s:AuthenticatedSubject,projectId:string,key:string,hash:string):Promise<Attachment|null>{
  await projectGrant(tx,s,projectId,'evidence.write');
  const rows=await tx.query(sql`SELECT a.*,c.request_hash FROM attachment_command c
    JOIN attachment_audit_event e ON e.id=c.audit_id AND e.org_id=c.org_id AND e.project_id=c.project_id AND e.actor_id=c.actor_id AND e.operation=c.operation
    JOIN attachment a ON a.id=e.attachment_id AND a.org_id=e.org_id AND a.project_id=e.project_id
    WHERE c.org_id=${s.orgId} AND c.actor_id=${s.userId} AND c.operation='UPLOAD' AND c.idem_key=${key}`);
  if(rows.length===0)return null;
  if(rows.length!==1||!rows[0])throw new EvidenceError(503);
  if(rows[0].request_hash!==hash)throw new EvidenceError(409);
  const a=fromRow(rows[0]);
  if(a.projectId!==projectId||a.uploaderId!==s.userId)throw new EvidenceError(503);
  return a;
}
async function audit(tx:Transaction,s:AuthenticatedSubject,a:Attachment,requestId:string,operation:'UPLOAD'|'DOWNLOAD'):Promise<string>{
  const auditId=randomUUID();
  await tx.execute(sql`INSERT INTO attachment_audit_event(id,org_id,project_id,actor_id,attachment_id,operation,result,mime,byte_length,request_id,occurred_ms)
    VALUES(${auditId},${s.orgId},${a.projectId},${s.userId},${a.id},${operation},${operation==='UPLOAD'?'STORED':'VERIFIED'},${a.mime},${a.byteLength},${id(requestId)},${BigInt(Date.now())})`);
  return auditId;
}
export interface EvidenceSession {
  readonly channel:SessionChannel;readonly token:string;readonly csrfToken:unknown;
}
export class EvidenceAttachments {
  readonly #sessions:AuthSessions;readonly #store:EvidenceFixtureStore;
  constructor(sessions:AuthSessions,store:EvidenceFixtureStore){
    if(!sessions.matchesEvidenceFixture(store))throw new Error('Evidence must use its own isolated fixture database and store');
    this.#sessions=sessions;this.#store=store;
  }
  /** Runs in onRequest before parsing/storing untrusted bytes; actual write repeats this check. */
  async preflight(context:EvidenceSession,projectId:string,key:unknown):Promise<void>{
    idem(key);
    await this.#sessions.withWriteSession(context.channel,context.token,context.csrfToken,async(tx,s)=>{await projectGrant(tx,s,projectId,'evidence.write');});
  }
  async upload(context:EvidenceSession,projectId:string,raw:unknown,mime:EvidenceMime,keyValue:unknown,requestId:string){
    id(requestId);id(projectId);const key=idem(keyValue);
    validateEvidenceBytes(raw,mime);
    // The HTTP context owns these bytes; copy before asynchronous use.
    const bytes=Buffer.from(raw),digest=sha256(bytes);
    const write=<T>(work:(tx:Transaction,s:AuthenticatedSubject)=>Promise<T>)=>this.#sessions.withWriteSession(context.channel,context.token,context.csrfToken,work);
    const hash=(s:AuthenticatedSubject)=>createHash('sha256').update(JSON.stringify([s.orgId,s.userId,'UPLOAD',projectId,digest,mime,String(bytes.length)])).digest('hex');
    const lookup=()=>write((tx,s)=>previous(tx,s,projectId,key,hash(s)));
    const replay=async(a:Attachment)=>{
      await this.#store.readVerified(a);
      return write(async(tx,s)=>{
        const live=await previous(tx,s,projectId,key,hash(s));
        if(!live||!same(live,a))throw new EvidenceError(503);
        return receipt(live,true);
      });
    };
    const existing=await lookup();
    if(existing)return replay(existing);
    // File and directory fsync + actual bounded read-back occur outside database locks.
    const object=await this.#store.writeOriginal(bytes,mime);
    const attachmentId=randomUUID(),createdMs=String(Date.now());
    const commit=()=>write(async(tx,s)=>{
      const h=hash(s),prior=await previous(tx,s,projectId,key,h);
      if(prior)return {a:prior,replayed:true};
      const a:Attachment=Object.freeze({...object,id:attachmentId,orgId:s.orgId,projectId,uploaderId:s.userId,createdMs,status:'UNVERIFIED'});
      await tx.execute(sql`INSERT INTO attachment(id,org_id,project_id,uploader_id,object_key,sha256,byte_length,mime,created_ms,status)
        VALUES(${a.id},${a.orgId},${a.projectId},${a.uploaderId},${a.objectKey},${a.sha256},${a.byteLength},${a.mime},${BigInt(a.createdMs)},'UNVERIFIED')`);
      const auditId=await audit(tx,s,a,requestId,'UPLOAD');
      await tx.execute(sql`INSERT INTO attachment_command(org_id,project_id,actor_id,operation,idem_key,request_hash,audit_id)
        VALUES(${s.orgId},${projectId},${s.userId},'UPLOAD',${key},${h},${auditId})`);
      return {a,replayed:false};
    });
    let result;
    try{result=await commit();}
    catch(error){
      // A concurrent same-key insert can violate a unique constraint in PostgreSQL.
      // Recheck only that exact scoped receipt, never pretend a different I/O/DB failure succeeded.
      if(!isUniqueViolation(error))throw error;
      const prior=await lookup();if(!prior)throw error;
      return replay(prior);
    }
    // Competing writes may leave unreferenced files; never delete ambiguous commits.
    return result.replayed?replay(result.a):receipt(result.a,false);
  }
  async metadata(context:EvidenceSession,projectId:string,attachmentId:string){
    return this.#sessions.withReadSession(context.channel,context.token,async(tx,s)=>{
      const {g,a}=await scopedAttachment(tx,s,projectId,attachmentId);return dto(tx,g,a);
    });
  }
  async download(context:EvidenceSession,projectId:string,attachmentId:string,requestId:string):Promise<{id:string;bytes:Buffer}>{
    const a=await this.#sessions.withReadSession(context.channel,context.token,async(tx,s)=>(await scopedAttachment(tx,s,projectId,attachmentId)).a);
    const bytes=await this.#store.readVerified(a);
    // Re-check session, exact immutable reference and same-role project scope after I/O.
    await this.#sessions.withReadSession(context.channel,context.token,async(tx,s)=>{
      const {a:current}=await scopedAttachment(tx,s,projectId,attachmentId);
      if(!same(current,a))throw new EvidenceError(503);
      await audit(tx,s,current,requestId,'DOWNLOAD');
    });
    return {id:a.id,bytes};
  }
}

// No HTTP, no full DB snapshot or production switch. The caller must stop both isolated fixture apps.
const OFFLINE='ISOLATED_TEST_ONLY';
interface SchemaEntry {readonly name:string;readonly checksum:string}
interface AttachmentManifestBase {
  readonly schema:readonly SchemaEntry[];readonly waterpoint:string;readonly objects:readonly Attachment[];
}
interface EvidenceBinding {readonly orgId:string;readonly projectId:string;readonly recordId:string;readonly version:string;readonly attachmentId:string;readonly makerId:string}
interface TitleProofBinding {readonly orgId:string;readonly projectId:string;readonly dispositionId:string;readonly financeReviewEventVersion:string;readonly attachmentId:string;readonly uploaderId:string}
export type EvidenceManifest=(AttachmentManifestBase&{readonly format:'XPH_EVIDENCE_V1'})|
  (AttachmentManifestBase&{readonly format:'XPH_EVIDENCE_V2';readonly bindings:readonly EvidenceBinding[]})|
  (AttachmentManifestBase&{readonly format:'XPH_EVIDENCE_V3';readonly bindings:readonly EvidenceBinding[];readonly titleProofBindings:readonly TitleProofBinding[]})|
  (AttachmentManifestBase&{readonly format:'XPH_EVIDENCE_V4';readonly bindings:readonly EvidenceBinding[];readonly titleProofBindings:readonly TitleProofBinding[];readonly dispatchProofBindings:readonly DispatchProofBinding[];readonly outcomeWaterpoint?:string;readonly cashWaterpoint?:string;readonly invoiceWaterpoint?:string;readonly draftWaterpoint?:string});
interface EvidenceReconciliation {readonly missingIds:readonly string[];readonly corruptIds:readonly string[];readonly orphanKeys:readonly string[]}
const SUPPORTED_HISTORY=[
  '20261230000100_foundation','20261230000200_rbac','20261230000300_core_session','20261230000400_core_project_customer',
  '20261230000500_core_sku_unit','20261230000600_core_supplier_manufacturer','20261230000700_core_warehouse_master',
  '20261230000800_core_evidence_attachment','20261230000900_core_evidence_register_review','20261230001000_core_purchase_order','20261230001100_core_feature_configuration','20261230001200_core_receipt_arrival','20261230001300_core_receipt_disposition','20261230001400_core_goods_receipt_posting','20261230001500_core_customer_grade','20261230001600_core_manual_sales_order','20261230001700_core_stock_reservation','20261230001800_core_stock_dispatch_transit','20261230001900_core_delivery_signature_receivable','20261230002000_core_delivery_reject_return_quarantine','20261230002100_core_signed_return_and_red_correction','20261230002200_core_cash_registration_allocation','20261230002300_core_invoice_matching_project_ledger','20261230002400_delivery_price_and_order_draft','20261230002500_smart_text_intake','20261230002600_core_quarantine_recheck','20261230002700_core_inventory_count','20261230002800_intake_source_and_confirmed_drafts','20261230002900_delivery_picking_internal_trips',
] as const;
/** 020 fixtures bind the complete new typed history, not just files. Older
 * V4 schema bytes/algorithm remain unchanged; no actual customer papers are copied. */
async function outcomeWaterpoint(tx:Transaction,signed=false){
  const tables=['delivery_refusal_request','delivery_refusal_request_line','delivery_refusal_event','delivery_refusal_command','rejected_return_request','rejected_return_request_line','rejected_return_event','rejected_return_command','rejected_return_posting','rejected_return_post_line','transit_outcome_order','transit_outcome_guard',...(signed?['signed_return_request','signed_return_request_line','signed_return_event','signed_return_command','signed_return_posting','signed_return_post_line','receivable_adjustment','signed_return_guard']:[])] as const;
  const h=createHash('sha256');
  for(const t of tables){const query='SELECT * FROM '+t,rows=await tx.query({sqlite:query,postgres:query,values:[]});
    const sorted=rows.map(r=>JSON.stringify(Object.fromEntries(Object.entries(r).sort(([a],[b])=>a<b?-1:a>b?1:0)),(_k,v:unknown)=>typeof v==='bigint'?v.toString():v)).sort();
    h.update(JSON.stringify([t,sorted]));}
  return h.digest('hex');
}
/** New 022 digest covers the actual cash facts and shared consumption watermarks.
 * The old 8–21 manifest shape/hash calculation is unchanged. */
async function cashWaterpoint(tx:Transaction){
 const tables=['cash_record_request','cash_record_part','cash_record_event','cash_record_command','cash_record_posting','cash_allocation_request','cash_allocation_line','cash_allocation_event','cash_allocation_command','cash_allocation_posting','cash_allocation_post_line','cash_allocation_reversal','finance_item_guard'] as const;
 const h=createHash('sha256');
 for(const table of tables){
  const q='SELECT * FROM '+table,rows=await tx.query({sqlite:q,postgres:q,values:[]});
  h.update(JSON.stringify([table,rows.map(r=>JSON.stringify(Object.fromEntries(Object.entries(r).sort(([a],[b])=>a<b?-1:a>b?1:0)),(_k,v:unknown)=>typeof v==='bigint'?v.toString():v)).sort()]));
 }
 // The existing shared journal is authoritative. Bind actual cash postings
 // and every associated journal line; no new monetary projection is stored.
 for(const q of [sql`SELECT p.* FROM posting_event p WHERE p.event_kind IN ('CASH_REGISTERED','CASH_REGISTRATION_CORRECTED','CASH_ALLOCATED','CASH_ALLOCATION_REVERSED')`,sql`SELECT j.* FROM journal_line j JOIN posting_event p ON p.id=j.posting_id WHERE p.event_kind IN ('CASH_REGISTERED','CASH_REGISTRATION_CORRECTED','CASH_ALLOCATED','CASH_ALLOCATION_REVERSED')`]){
  const rows=await tx.query(q);h.update(JSON.stringify(rows.map(r=>JSON.stringify(Object.fromEntries(Object.entries(r).sort(([a],[b])=>a<b?-1:a>b?1:0)),(_k,v:unknown)=>typeof v==='bigint'?v.toString():v)).sort()));
 }
 return h.digest('hex');
}
async function invoiceWaterpoint(tx:Transaction){
 const tables=['invoice_record_request','invoice_record_line','invoice_record_event','invoice_record_command','invoice_record','invoice_match_request','invoice_match_line','invoice_match_event','invoice_match_command','invoice_match_posting','invoice_match_post_line','invoice_match_reversal'] as const;
 const h=createHash('sha256');
 for(const table of tables){
  const q='SELECT * FROM '+table,rows=await tx.query({sqlite:q,postgres:q,values:[]});
  h.update(JSON.stringify([table,rows.map(r=>JSON.stringify(Object.fromEntries(Object.entries(r).sort(([a],[b])=>a<b?-1:a>b?1:0)),(_k,v:unknown)=>typeof v==='bigint'?v.toString():v)).sort()]));
 }
 return h.digest('hex');
}
/** Digest only, not raw customer intake or additional personal information. */
async function draftWaterpoint(tx:Transaction,smart:boolean,recheck=false,count=false,media=false,fulfillment=false){
 const tables=['delivery_price_terms','delivery_price_decision','delivery_order_source','delivery_proxy_intent','delivery_order_line_price','delivery_price_end_request','delivery_price_end_decision',...(fulfillment?['delivery_pick_task','delivery_pick_task_line','delivery_pick_event','delivery_pick_observation','delivery_pick_dispatch_link','delivery_trip','delivery_trip_stop','delivery_trip_event']:[]),...(count?['inventory_count_task','inventory_count_task_line','inventory_count_observation','inventory_count_event']:[]),...(recheck?['quarantine_recheck_case','quarantine_recheck_event','quarantine_recheck_evidence']:[]),...(smart?['ai_intake_job','ai_intake_line','smart_alias_request','smart_alias_decision','customer_alias','sku_alias','ai_intake_review_line','ai_intake_confirmation']:[])] as const,h=createHash('sha256');
 const sorted=(rows:readonly Record<string,unknown>[])=>rows.map(r=>JSON.stringify(Object.fromEntries(Object.entries(r).sort(([a],[b])=>a<b?-1:a>b?1:0)),(_k,v:unknown)=>typeof v==='bigint'?v.toString():v)).sort();
 for(const table of tables){const q='SELECT * FROM '+table;h.update(JSON.stringify([table,sorted(await tx.query({sqlite:q,postgres:q,values:[]}))]));}
 if(media){
  for(const table of ['intake_origin','intake_review','intake_capture'] as const){
   h.update(table);
   const order=table==='intake_origin'?'org_id,project_id,kind,id':table==='intake_capture'?'org_id,project_id,kind,id,version':'org_id,project_id,kind,id,version,fingerprint';
   const limit=table==='intake_capture'?1:64;
   for(let offset=0;;offset+=limit){const q='SELECT * FROM '+table+' ORDER BY '+order+' LIMIT '+limit+' OFFSET '+offset;
    const rows=await tx.query({sqlite:q,postgres:q,values:[]});
    for(const r of rows){const row={...r};if(table==='intake_capture'){
     if(createHash('sha256').update(Buffer.from(String(row.original_b64),'base64')).digest('hex')!==row.content_digest)throw new EvidenceError(503);
     delete row.original_b64;
    }h.update(JSON.stringify(sorted([row])));}
    if(rows.length<limit)break;
   }
  }
 }
 for(const table of ['sales_order','sales_order_revision','sales_order_revision_line','sales_order_event'] as const){
  const key=table==='sales_order'?'id':'header_id',q='SELECT x.* FROM '+table+' x JOIN delivery_order_source d ON d.header_id=x.'+key+' AND d.org_id=x.org_id AND d.project_id=x.project_id';
  h.update(JSON.stringify([table,sorted(await tx.query({sqlite:q,postgres:q,values:[]}))]));
 }
 return h.digest('hex');
}
async function referenceSnapshot(db:Database):Promise<EvidenceManifest>{
  // Read known local immutable migration SQL outside the DB transaction; no manifest-supplied paths.
  const supported=SUPPORTED_HISTORY.map(name=>({name,checksum:createHash('sha256').update(readFileSync(new URL('../../prisma/'+db.dialect+'/migrations/'+name+'/migration.sql',import.meta.url))).digest('hex')}));
  return db.transaction(async tx=>{
    const history=await tx.query(sql`SELECT migration_name,checksum,finished_at,rolled_back_at FROM _prisma_migrations ORDER BY migration_name`);
    const schema=history.map(r=>{
      const name=text(r.migration_name),checksum=text(r.checksum);
      if(checksum.length!==64||!HEX.test(checksum)||r.finished_at==null||r.rolled_back_at!==null)throw new EvidenceError(503);
      return {name,checksum};
    });
    if(![8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29].includes(schema.length)||schema.some((m,i)=>m.name!==supported[i]?.name||m.checksum!==supported[i]?.checksum))throw new EvidenceError(503);
    const rows=await tx.query(sql`SELECT * FROM attachment ORDER BY id LIMIT 129`);
    if(rows.length>128)throw new EvidenceError(503);
    const objects=rows.map(fromRow);
    if(objects.reduce((sum,a)=>sum+a.byteLength,0)>64*1024*1024)throw new EvidenceError(503);
    if(schema.length===8)return {format:'XPH_EVIDENCE_V1',schema,waterpoint:createHash('sha256').update(JSON.stringify({schema,objects})).digest('hex'),objects};
    const versions=await tx.query(sql`SELECT v.org_id,v.project_id,v.record_id,v.version,v.attachment_id,v.maker_id,
      a.id AS actual_attachment_id,r.id AS actual_record_id
      FROM evidence_version v
      LEFT JOIN evidence_record r ON r.org_id=v.org_id AND r.project_id=v.project_id AND r.id=v.record_id
      LEFT JOIN attachment a ON a.org_id=v.org_id AND a.project_id=v.project_id AND a.id=v.attachment_id AND a.uploader_id=v.maker_id
      ORDER BY v.org_id,v.project_id,v.record_id,v.version LIMIT 2049`);
    if(versions.length>2048)throw new EvidenceError(503);
    const stored=new Map(objects.map(a=>[a.id,a]));
    const bindings=versions.map(r=>{
      const b={orgId:id(r.org_id),projectId:id(r.project_id),recordId:id(r.record_id),version:fieldBigInt(r.version).toString(),attachmentId:id(r.attachment_id),makerId:id(r.maker_id)};
      const a=stored.get(b.attachmentId);
      if(BigInt(b.version)<1n||r.actual_record_id!==b.recordId||r.actual_attachment_id!==b.attachmentId||!a||a.orgId!==b.orgId||a.projectId!==b.projectId||a.uploaderId!==b.makerId)throw new EvidenceError(503);
      return b;
    });
    if(schema.length>=13){
      const proofs=await tx.query(sql`SELECT p.org_id,p.project_id,p.disposition_id,p.event_version,p.attachment_id,p.uploader_id,
        a.id AS actual_attachment_id,e.event_version AS actual_event_version,d.id AS actual_disposition_id
        FROM receipt_disposition_title_proof p
        LEFT JOIN receipt_disposition d ON d.org_id=p.org_id AND d.project_id=p.project_id AND d.id=p.disposition_id
        LEFT JOIN receipt_disposition_event e ON e.org_id=p.org_id AND e.project_id=p.project_id AND e.disposition_id=p.disposition_id AND e.event_version=p.event_version AND e.actor_id=p.actor_id AND e.operation='FINANCE_REVIEWED'
        LEFT JOIN attachment a ON a.org_id=p.org_id AND a.project_id=p.project_id AND a.id=p.attachment_id AND a.uploader_id=p.uploader_id
        ORDER BY p.org_id,p.project_id,p.disposition_id,p.event_version LIMIT 2049`);
      if(proofs.length>2048)throw new EvidenceError(503);
      const titleProofBindings=proofs.map(r=>{
        const b={orgId:id(r.org_id),projectId:id(r.project_id),dispositionId:id(r.disposition_id),financeReviewEventVersion:fieldBigInt(r.event_version).toString(),attachmentId:id(r.attachment_id),uploaderId:id(r.uploader_id)};
        const a=stored.get(b.attachmentId);
        if(BigInt(b.financeReviewEventVersion)<1n||r.actual_event_version===null||fieldBigInt(r.actual_event_version).toString()!==b.financeReviewEventVersion||r.actual_disposition_id!==b.dispositionId||r.actual_attachment_id!==b.attachmentId||!a||a.orgId!==b.orgId||a.projectId!==b.projectId||a.uploaderId!==b.uploaderId)throw new EvidenceError(503);
        return b;
      });
      if(schema.length>=18){
        if(schema.length>=19){try{if(!await hasSignatureSchema(tx))throw new EvidenceError(503);}catch{throw new EvidenceError(503);}}
        const dispatchProofBindings:DispatchProofBinding[]=[];let move='',slot='';
        // One database snapshot for every page. References can grow while the
        // original objects remain constant. Never silently truncate that history.
        for(;;){const page=await tx.query(sql`SELECT * FROM s18_proof_manifest WHERE (move_id,slot)>(${move},${slot}) ORDER BY move_id,slot LIMIT 512`);
          if(!page.length)break;for(const row of page){const proof=verifiedProof(row);dispatchProofBindings.push(proof);move=proof.moveId;slot=proof.slot;}
          if(page.length<512)break;}
        const data={schema,objects,bindings,titleProofBindings,dispatchProofBindings,...(schema.length>=20?{outcomeWaterpoint:await outcomeWaterpoint(tx,schema.length>=21)}:{}),...(schema.length>=22?{cashWaterpoint:await cashWaterpoint(tx)}:{}),...(schema.length>=23?{invoiceWaterpoint:await invoiceWaterpoint(tx)}:{}),...(schema.length>=24?{draftWaterpoint:await draftWaterpoint(tx,schema.length>=25,schema.length>=26,schema.length>=27,schema.length>=28,schema.length>=29)}:{})};
        return {format:'XPH_EVIDENCE_V4',...data,waterpoint:createHash('sha256').update(JSON.stringify(data)).digest('hex')};
      }
      return {format:'XPH_EVIDENCE_V3',schema,objects,bindings,titleProofBindings,waterpoint:createHash('sha256').update(JSON.stringify({schema,objects,bindings,titleProofBindings})).digest('hex')};
    }
    return {format:'XPH_EVIDENCE_V2',schema,waterpoint:createHash('sha256').update(JSON.stringify({schema,objects,bindings})).digest('hex'),objects,bindings};
  });
}
function fixtureOnly(db:Database,store:EvidenceFixtureStore,confirm:string):void{
  if(confirm!==OFFLINE||process.env.NODE_ENV?.toLowerCase()==='production'||!isBoundEvidenceFixture(db,store))throw new Error('Offline isolated fixture binding required');
}
async function reconcileOffline(store:EvidenceFixtureStore,manifest:EvidenceManifest):Promise<EvidenceReconciliation>{
  const keys=new Set(store.offlineKeys()),used=new Set(manifest.objects.map(a=>a.objectKey));
  const missingIds:string[]=[],corruptIds:string[]=[];
  for(const a of manifest.objects){
    if(!keys.has(a.objectKey)){missingIds.push(a.id);continue;}
    try{await store.offlineRead(a);}catch{corruptIds.push(a.id);}
  }
  return {missingIds,corruptIds,orphanKeys:[...keys].filter(k=>!used.has(k)).sort()};
}
function verified(r:EvidenceReconciliation):void{if(r.missingIds.length||r.corruptIds.length)throw new EvidenceError(503);}
function match(a:EvidenceManifest,b:EvidenceManifest):void{if(JSON.stringify(a)!==JSON.stringify(b))throw new EvidenceError(503);}
export async function reconcileEvidenceFixture(db:Database,store:EvidenceFixtureStore,confirm:string):Promise<EvidenceReconciliation>{
  fixtureOnly(db,store,confirm);
  return store.withOffline(async()=>{
    const before=await referenceSnapshot(db),result=await reconcileOffline(store,before);
    match(before,await referenceSnapshot(db));return result;
  });
}
export async function buildEvidenceManifest(db:Database,store:EvidenceFixtureStore,confirm:string):Promise<EvidenceManifest>{
  fixtureOnly(db,store,confirm);
  return store.withOffline(async()=>{
    const before=await referenceSnapshot(db);verified(await reconcileOffline(store,before));
    match(before,await referenceSnapshot(db));return before;
  });
}
export async function restoreEvidenceFixture(sourceDb:Database,source:EvidenceFixtureStore,targetDb:Database,target:EvidenceFixtureStore,manifest:EvidenceManifest,confirm:string):Promise<EvidenceReconciliation>{
  fixtureOnly(sourceDb,source,confirm);fixtureOnly(targetDb,target,confirm);
  if(source===target||sourceDb===targetDb)throw new EvidenceError(409);
  return source.withOffline(()=>target.withOffline(async()=>{
    const before=await referenceSnapshot(sourceDb),copy=await referenceSnapshot(targetDb);
    match(before,manifest);match(before,copy);
    verified(await reconcileOffline(source,before));
    if(target.offlineKeys().length)throw new EvidenceError(409);
    for(const a of before.objects)await target.offlineWrite(a,await source.offlineRead(a));
    const result=await reconcileOffline(target,copy);verified(result);
    if(result.orphanKeys.length)throw new EvidenceError(503);
    match(before,await referenceSnapshot(sourceDb));match(copy,await referenceSnapshot(targetDb));
    return result;
  }));
}
