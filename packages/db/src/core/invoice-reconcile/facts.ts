import type {Transaction} from '../../connection.js';
import {sql,type SqlStatement} from '../../sql.js';
import {d2fail,d2id,d2n,d2text,d2nullable,d2enum,type Row} from '../compliance-rule.js';
import {invoiceAmount,sumInvoiceAmount,subtractInvoiceAmount,ZERO_INVOICE_AMOUNT,addInvoiceAmount,matchInvoiceAmount,type InvoiceAmount} from '@xph/domain';
import {rowAmount,i23Directions,i23PaperKinds,i23ItemKinds,i23MatchKinds,i23Operations,i23Reasons,checked,type ItemKind,type Operation,type Reason} from './input.js';
import {invoiceItem,type Scope,type ItemRef,type InvoiceFinanceSources,type ItemLock} from './finance.js';

import {requireInvoiceSchema} from './schema.js';
import {boundIds} from '../reservation-ledger.js';
export {hasInvoiceSchema,requireInvoiceSchema,INVOICE_MIGRATION} from './schema.js';
export interface Event {version:bigint;actor:string;op:Operation;ms:bigint;day:string;trace:string;reason:Reason|null}
function event(r:Row):Event{return {version:d2n(r,'version'),actor:d2id(r.actor_id),op:d2enum(r.operation,i23Operations),ms:d2n(r,'occurred_ms'),day:d2text(r.business_day),trace:d2id(r.trace),reason:r.reason===null?null:d2enum(r.reason,i23Reasons)};}
export async function events(tx:Transaction,p:'RECORD'|'MATCH',id:string){
 const rows=p==='RECORD'?await tx.query(sql`SELECT * FROM invoice_record_event WHERE request_id=${id} ORDER BY version`):await tx.query(sql`SELECT * FROM invoice_match_event WHERE request_id=${id} ORDER BY version`);
 if(!rows.length||rows[0]?.version===undefined)d2fail(503);
 const out=rows.map(event);if(out.some((e,i)=>e.version!==BigInt(i+1)))d2fail(503);return out;
}
export const last=(x:{events:readonly Event[]})=>x.events.at(-1)!;
function paperLine(r:Row){
 return {id:d2id(r.id),projectId:d2id(r.project_id),taxRateBps:d2n(r,'tax_rate_bps'),position:Number(d2n(r,'position')),redOfLineId:r.red_of_line_id===null?null:d2id(r.red_of_line_id),...rowAmount(r)};
}
export async function paperRequest(tx:Transaction,org:string,id:string){
 const [r]=await tx.query(sql`SELECT * FROM invoice_record_request WHERE org_id=${org} AND id=${id}`);if(!r)d2fail(404);
 const rows=(await tx.query(sql`SELECT * FROM invoice_record_line WHERE org_id=${org} AND request_id=${id} ORDER BY position`)).map(paperLine);
 const history=await events(tx,'RECORD',id),posted=(await tx.query(sql`SELECT request_id FROM invoice_record WHERE org_id=${org} AND request_id=${id}`)).length===1;
 if(rows.length!==Number(d2n(r,'line_count'))||posted!==(history.at(-1)?.op==='POSTED'))d2fail(503);
 return {id,orgId:org,maker:d2id(r.maker_id),partyId:d2id(r.party_id),direction:d2enum(r.direction,i23Directions),paperKind:d2enum(r.paper_kind,i23PaperKinds),invoiceType:d2text(r.invoice_type),
  invoiceNumber:d2text(r.invoice_number),invoiceCode:d2text(r.invoice_code),issuerId:d2id(r.issuer_id),recipientId:d2id(r.recipient_id),
  issueDate:d2text(r.issue_date),redInvoiceRef:d2nullable(r.red_invoice_ref),rows,events:history,...rowAmount(r)};
}
export type PaperRecord=Awaited<ReturnType<typeof paperRequest>>;
export function projects(q:{rows:readonly {projectId:string}[]}){return [...new Set(q.rows.map(l=>l.projectId))].sort();}
function matchingLine(r:Row){
 const kind=d2enum(r.item_kind,i23ItemKinds);return {id:d2id(r.id),invoiceLineId:d2id(r.invoice_line_id),itemKind:kind,
  itemId:d2id(kind==='AR'?r.ar_id:r.ap_id),expectedSourceVersion:d2n(r,'expected_source_version'),
  reversalOfLineId:r.reversal_of_line_id===null?null:d2id(r.reversal_of_line_id),...rowAmount(r)};
}
export async function matchRequest(tx:Transaction,w:Scope,id:string){
 const [r]=await tx.query(sql`SELECT * FROM invoice_match_request WHERE org_id=${w.orgId} AND project_id=${w.projectId} AND id=${id}`);if(!r)d2fail(404);
 const rows=(await tx.query(sql`SELECT * FROM invoice_match_line WHERE org_id=${w.orgId} AND project_id=${w.projectId} AND request_id=${id} ORDER BY position`)).map(matchingLine);
 const history=await events(tx,'MATCH',id),posted=(await tx.query(sql`SELECT request_id FROM invoice_match_posting WHERE org_id=${w.orgId} AND project_id=${w.projectId} AND request_id=${id}`)).length===1;
 if(rows.length!==Number(d2n(r,'line_count'))||posted!==(history.at(-1)?.op==='POSTED'))d2fail(503);
 return {...w,id,maker:d2id(r.maker_id),kind:d2enum(r.kind,i23MatchKinds),rows,events:history};
}
export type MatchRecord=Awaited<ReturnType<typeof matchRequest>>;
async function netMatching(tx:Transaction,base:SqlStatement){
 // The only variable query fragment is constructed in a fixed typed call site.
 // Accumulate actual sealed original/reversal facts with bigint, never SQL float sums.
 const forward=await tx.query({sqlite:'SELECT l.gross_cents,l.net_cents,l.tax_cents FROM invoice_match_post_line b JOIN invoice_match_posting p ON p.request_id=b.request_id JOIN invoice_match_line l ON l.id=b.line_id WHERE '+base.sqlite,postgres:'SELECT l.gross_cents,l.net_cents,l.tax_cents FROM invoice_match_post_line b JOIN invoice_match_posting p ON p.request_id=b.request_id JOIN invoice_match_line l ON l.id=b.line_id WHERE '+base.postgres,values:base.values});
 const back=await tx.query({sqlite:'SELECT l.gross_cents,l.net_cents,l.tax_cents FROM invoice_match_reversal b JOIN invoice_match_posting p ON p.request_id=b.request_id JOIN invoice_match_line l ON l.id=b.line_id WHERE '+base.sqlite,postgres:'SELECT l.gross_cents,l.net_cents,l.tax_cents FROM invoice_match_reversal b JOIN invoice_match_posting p ON p.request_id=b.request_id JOIN invoice_match_line l ON l.id=b.line_id WHERE '+base.postgres,values:base.values});
 let g=0n,n=0n,t=0n;for(const [rows,sign] of [[forward,1n],[back,-1n]] as const)for(const r of rows){const a=rowAmount(r);g+=sign*a.grossCents;n+=sign*a.netCents;t+=sign*a.taxCents;}
 try{return invoiceAmount(g,n,t,true);}catch{d2fail(503);}
}
export async function matchedForItem(tx:Transaction,w:Scope,ref:ItemRef){
 return netMatching(tx,ref.kind==='AR'?sql`l.org_id=${w.orgId} AND l.project_id=${w.projectId} AND l.ar_id=${ref.id}`:sql`l.org_id=${w.orgId} AND l.project_id=${w.projectId} AND l.ap_id=${ref.id}`);
}
/** Authorized read page only. Same sealed forward/reversal facts; no SQL SUM or intermediate int64 limit. */
export async function matchedForItems(tx:Transaction,w:Scope,kind:ItemKind,ids:readonly string[]):Promise<Map<string,InvoiceAmount>>{
 if(!ids.length)return new Map();
 await requireInvoiceSchema(tx);
 if(ids.length>200||new Set(ids).size!==ids.length)d2fail(503);
 const amounts=new Map(ids.map(id=>[d2id(id),{g:0n,n:0n,t:0n}]));
 const chosen=boundIds(kind==='AR'?sql`SELECT l.id,l.ar_id AS item_id,l.gross_cents,l.net_cents,l.tax_cents FROM invoice_match_line l
  WHERE l.org_id=${w.orgId} AND l.project_id=${w.projectId} AND l.ar_id IN (/*BOUND_IDS*/)`:
  sql`SELECT l.id,l.ap_id AS item_id,l.gross_cents,l.net_cents,l.tax_cents FROM invoice_match_line l
  WHERE l.org_id=${w.orgId} AND l.project_id=${w.projectId} AND l.ap_id IN (/*BOUND_IDS*/)`,ids);
 const tail=") SELECT l.item_id,l.gross_cents,l.net_cents,l.tax_cents,'FORWARD' AS fact_kind FROM invoice_match_post_line b JOIN invoice_match_posting p ON p.request_id=b.request_id JOIN chosen l ON l.id=b.line_id"+
  " UNION ALL SELECT l.item_id,l.gross_cents,l.net_cents,l.tax_cents,'REVERSAL' AS fact_kind FROM invoice_match_reversal b JOIN invoice_match_posting p ON p.request_id=b.request_id JOIN chosen l ON l.id=b.line_id";
 const rows=await tx.query({sqlite:'WITH chosen AS ('+chosen.sqlite+tail,postgres:'WITH chosen AS ('+chosen.postgres+tail,values:chosen.values});
 for(const r of rows){
  const id=d2id(r.item_id),v=amounts.get(id),a=rowAmount(r);
  if(!v||(r.fact_kind!=='FORWARD'&&r.fact_kind!=='REVERSAL'))d2fail(503);
  const sign=r.fact_kind==='FORWARD'?1n:-1n;v.g+=sign*a.grossCents;v.n+=sign*a.netCents;v.t+=sign*a.taxCents;
 }
 return new Map([...amounts].map(([id,v])=>{try{return [id,invoiceAmount(v.g,v.n,v.t,true)] as const;}catch{d2fail(503);}}));
}
export async function activeInvoiceMatched(tx:Transaction,w:Scope,kind:ItemKind,itemId:string):Promise<bigint>{
 await requireInvoiceSchema(tx);return (await matchedForItem(tx,w,{kind,id:itemId})).grossCents;
}
async function redTotal(tx:Transaction,w:Scope,lineId:string){
 const rows=await tx.query(sql`SELECT l.gross_cents,l.net_cents,l.tax_cents FROM invoice_record_line l JOIN invoice_record p ON p.request_id=l.request_id JOIN invoice_record_request r ON r.id=l.request_id WHERE l.org_id=${w.orgId} AND l.project_id=${w.projectId} AND l.red_of_line_id=${lineId} AND r.paper_kind='RED'`);
 try{return sumInvoiceAmount(rows.map(rowAmount));}catch{d2fail(503);}
}
export async function ticket(tx:Transaction,w:Scope,id:string){
 const [r]=await tx.query(sql`SELECT l.*, h.party_id,h.direction,h.paper_kind,h.issue_date,h.id AS paper_id,p.posted_ms FROM invoice_record_line l JOIN invoice_record p ON p.request_id=l.request_id JOIN invoice_record_request h ON h.id=l.request_id WHERE l.org_id=${w.orgId} AND l.project_id=${w.projectId} AND l.id=${id}`);
 if(!r)d2fail(404);if(r.paper_kind!=='BLUE')d2fail(422);
 const original=rowAmount(r),credited=await redTotal(tx,w,id),matched=await netMatching(tx,sql`l.org_id=${w.orgId} AND l.project_id=${w.projectId} AND l.invoice_line_id=${id}`);
 let effective:InvoiceAmount,remaining:InvoiceAmount;try{effective=subtractInvoiceAmount(original,credited);remaining=subtractInvoiceAmount(effective,matched);}catch{d2fail(503);}
 return {id,paperId:d2id(r.paper_id),partyId:d2id(r.party_id),direction:d2enum(r.direction,i23Directions),issueDate:d2text(r.issue_date),taxRateBps:d2n(r,'tax_rate_bps'),postedMs:d2n(r,'posted_ms'),original,credited,matched,effective,remaining};
}
export async function lockTickets(tx:Transaction,org:string,ids:readonly string[]){
 for(const id of [...new Set(ids)].sort()){
  const base=sql`SELECT id FROM invoice_record_line WHERE org_id=${org} AND id=${id}`;
  if((await tx.query({...base,postgres:base.postgres+' FOR UPDATE'})).length!==1)d2fail(404);
 }
}
export async function validParty(tx:Transaction,org:string,pid:string,party:string,direction:'PURCHASE'|'SALES',day:string){
 const rows=direction==='SALES'?await tx.query(sql`SELECT c.customer_id FROM project_customer c JOIN customer h ON h.org_id=c.org_id AND h.id=c.customer_id JOIN project_profile p ON p.org_id=c.org_id AND p.project_id=c.project_id WHERE c.org_id=${org} AND c.project_id=${pid} AND c.customer_id=${party} AND p.kind='BUSINESS' AND p.status='ACTIVE' AND p.valid_from<=${day} AND (p.valid_until_exclusive IS NULL OR p.valid_until_exclusive>${day}) AND c.status='ACTIVE' AND h.status='ACTIVE' AND c.valid_from<=${day} AND (c.valid_until_exclusive IS NULL OR c.valid_until_exclusive>${day})`):
 await tx.query(sql`SELECT c.supplier_id FROM project_supplier c JOIN supplier h ON h.org_id=c.org_id AND h.id=c.supplier_id JOIN project_profile p ON p.org_id=c.org_id AND p.project_id=c.project_id WHERE c.org_id=${org} AND c.project_id=${pid} AND c.supplier_id=${party} AND p.kind IN ('BUSINESS','COMMON_POOL') AND p.status='ACTIVE' AND p.valid_from<=${day} AND (p.valid_until_exclusive IS NULL OR p.valid_until_exclusive>${day}) AND c.status='ACTIVE' AND h.status='ACTIVE' AND c.valid_from<=${day} AND (c.valid_until_exclusive IS NULL OR c.valid_until_exclusive>${day})`);
 if(rows.length!==1)d2fail(422);
}
export async function validateRed(tx:Transaction,org:string,paper:{direction:'PURCHASE'|'SALES';partyId:string;redInvoiceRef:string|null;paperKind:'BLUE'|'RED';issueDate:string;rows:readonly ({projectId:string;redOfLineId:string|null;taxRateBps:bigint}&InvoiceAmount)[]},ms:bigint){
 if(paper.paperKind!=='RED')return;
 await lockTickets(tx,org,paper.rows.map(l=>l.redOfLineId!));
 for(const l of paper.rows){
  if(!l.redOfLineId)d2fail(503);
  const source=await ticket(tx,{orgId:org,projectId:l.projectId},l.redOfLineId);
  if(source.paperId!==paper.redInvoiceRef||source.partyId!==paper.partyId||source.direction!==paper.direction||source.taxRateBps!==l.taxRateBps||source.issueDate>paper.issueDate||source.postedMs>ms)d2fail(422);
  checked(()=>subtractInvoiceAmount(source.remaining,l));
 }
}
async function reversalRemaining(tx:Transaction,w:Scope,id:string){
 const [r]=await tx.query(sql`SELECT l.* FROM invoice_match_post_line b JOIN invoice_match_posting p ON p.request_id=b.request_id JOIN invoice_match_line l ON l.id=b.line_id WHERE l.org_id=${w.orgId} AND l.project_id=${w.projectId} AND l.id=${id}`);if(!r)d2fail(404);
 const reverse=await tx.query(sql`SELECT l.gross_cents,l.net_cents,l.tax_cents FROM invoice_match_reversal b JOIN invoice_match_posting p ON p.request_id=b.request_id JOIN invoice_match_line l ON l.id=b.line_id WHERE l.org_id=${w.orgId} AND l.project_id=${w.projectId} AND b.original_line_id=${id}`);
 let remaining:InvoiceAmount;try{remaining=subtractInvoiceAmount(rowAmount(r),sumInvoiceAmount(reverse.map(rowAmount)));}catch{d2fail(503);}
 return {line:matchingLine(r),remaining};
}
export type MatchCandidate={readonly kind:'MATCH'|'REVERSE';readonly rows:readonly ({itemKind:ItemKind;itemId:string;invoiceLineId:string;reversalOfLineId:string|null;expectedSourceVersion:bigint}&InvoiceAmount)[]};
export async function validateMatch(tx:Transaction,w:Scope,q:MatchCandidate,finance:InvoiceFinanceSources,ms:bigint):Promise<readonly ItemLock[]>{
 const refs=[...new Map(q.rows.map(l=>[l.itemKind+':'+l.itemId,{kind:l.itemKind,id:l.itemId}])).values()].sort((a,b)=>(a.kind+':'+a.id).localeCompare(b.kind+':'+b.id));
 const locks=await finance.lockOpenItems(tx,w,refs,ms);
 await lockTickets(tx,w.orgId,q.rows.map(l=>l.invoiceLineId));
 const allocated=new Map<string,InvoiceAmount>(),used=new Map<string,InvoiceAmount>();
 for(const l of q.rows){
  const ref={kind:l.itemKind,id:l.itemId},key=ref.kind+':'+ref.id,source=await invoiceItem(tx,w,ref,finance),line=await ticket(tx,w,l.invoiceLineId);
  if(source.sourceVersion!==l.expectedSourceVersion)d2fail(409);
  if(source.postedMs>ms||line.postedMs>ms||source.partyId!==line.partyId||source.taxRateBps!==line.taxRateBps||(ref.kind==='AR')!==(line.direction==='SALES'))d2fail(422);
  if(q.kind==='REVERSE'){
   if(!l.reversalOfLineId)d2fail(503);const r=await reversalRemaining(tx,w,l.reversalOfLineId);
   if(r.line.itemKind!==l.itemKind||r.line.itemId!==l.itemId||r.line.invoiceLineId!==l.invoiceLineId)d2fail(422);
   checked(()=>subtractInvoiceAmount(r.remaining,l));continue;
  }
  const sourceRemaining=checked(()=>subtractInvoiceAmount(source.effective,allocated.get(key)??ZERO_INVOICE_AMOUNT));
  // Compute already-sealed matching independently from requests still awaiting review.
  const net=await matchedForItem(tx,w,ref);
  const candidateRemaining=checked(()=>subtractInvoiceAmount(sourceRemaining,net)),
    lineRemaining=checked(()=>subtractInvoiceAmount(line.remaining,used.get(l.invoiceLineId)??ZERO_INVOICE_AMOUNT));
  checked(()=>matchInvoiceAmount(lineRemaining,candidateRemaining,l));
  allocated.set(key,checked(()=>addInvoiceAmount(allocated.get(key)??ZERO_INVOICE_AMOUNT,l)));
  used.set(l.invoiceLineId,checked(()=>addInvoiceAmount(used.get(l.invoiceLineId)??ZERO_INVOICE_AMOUNT,l)));
 }
 return locks;
}
