import {createHash} from 'node:crypto';
import {d2date,d2enum,d2fail,d2id,d2int,d2object,d2json} from '../compliance-rule.js';
import {invoiceAmount,sumInvoiceAmount,sameInvoiceAmount,InvoiceAmountError,type InvoiceAmount} from '@xph/domain';
export const i23Directions=['PURCHASE','SALES'] as const;
export const i23PaperKinds=['BLUE','RED'] as const;
export const i23InvoiceTypes=['PAPER_ORDINARY','PAPER_SPECIAL','ELECTRONIC_ORDINARY','ELECTRONIC_SPECIAL'] as const;
export const i23MatchKinds=['MATCH','REVERSE'] as const;
export const i23ItemKinds=['AR','AP'] as const;
export const i23Operations=['REQUESTED','APPROVED','REJECTED','CANCELLED','VOIDED','POSTED'] as const;
export const i23Reasons=['PAPER_DISAGREEMENT','STALE_SOURCE','NOT_NEEDED','OTHER_REVIEW'] as const;
export type Direction=typeof i23Directions[number];
export type PaperKind=typeof i23PaperKinds[number];
export type ItemKind=typeof i23ItemKinds[number];
export type Operation=typeof i23Operations[number];
export type Reason=typeof i23Reasons[number];
const amountKeys=['grossCents','netCents','taxCents'];
export function checked<T>(f:()=>T):T{try{return f();}catch(e){if(e instanceof InvoiceAmountError)d2fail(422);throw e;}}
export const amounts=(r:Record<string,unknown>)=>checked(()=>invoiceAmount(d2int(r.grossCents),d2int(r.netCents,true),d2int(r.taxCents,true)));
const digits=(v:unknown)=>{if(typeof v!=='string'||!/^\d{1,32}$/.test(v))d2fail(422);return v;};
function lines(v:unknown){if(!Array.isArray(v)||v.length<1||v.length>200)d2fail(422);return v;}
function unique(keys:string[]){if(new Set(keys).size!==keys.length)d2fail(422);}
export function paperInput(v:unknown){
 const r=d2object(v,['direction','paperKind','invoiceType','invoiceNumber','invoiceCode','partyId','issueDate','lines',...amountKeys],['redInvoiceRef']);
 const paperKind=d2enum(r.paperKind,i23PaperKinds),redInvoiceRef=r.redInvoiceRef===undefined?null:d2id(r.redInvoiceRef);
 if((paperKind==='RED')!==(redInvoiceRef!==null))d2fail(422);
 const rows=lines(r.lines).map((v)=>{
  const q=d2object(v,['projectId','taxRateBps',...amountKeys],['redOfLineId']),
    redOfLineId=q.redOfLineId===undefined?null:d2id(q.redOfLineId);
  if((paperKind==='RED')!==(redOfLineId!==null))d2fail(422);
  const taxRateBps=d2int(q.taxRateBps,true,10000n),amount=amounts(q);if(taxRateBps===0n&&amount.taxCents!==0n)d2fail(422);
  return {projectId:d2id(q.projectId),taxRateBps,redOfLineId,...amount};
 });
 if(paperKind==='RED')unique(rows.map(l=>l.redOfLineId!));
 const total=amounts(r);if(!checked(()=>sameInvoiceAmount(sumInvoiceAmount(rows),total)))d2fail(422);
 return {direction:d2enum(r.direction,i23Directions),paperKind,invoiceType:d2enum(r.invoiceType,i23InvoiceTypes),
  invoiceNumber:digits(r.invoiceNumber),invoiceCode:r.invoiceCode===null?'':digits(r.invoiceCode),partyId:d2id(r.partyId),
  issueDate:d2date(r.issueDate),redInvoiceRef,rows,...total};
}
export function matchInput(v:unknown){
 const r=d2object(v,['kind','lines']),kind=d2enum(r.kind,i23MatchKinds);
 const rows=lines(r.lines).map(v=>{
  const q=d2object(v,['invoiceLineId','itemKind','itemId','expectedSourceVersion',...amountKeys],['reversalOfLineId']),
   reversalOfLineId=q.reversalOfLineId===undefined?null:d2id(q.reversalOfLineId);
  if((kind==='REVERSE')!==(reversalOfLineId!==null))d2fail(422);
  return {invoiceLineId:d2id(q.invoiceLineId),itemKind:d2enum(q.itemKind,i23ItemKinds),itemId:d2id(q.itemId),
   expectedSourceVersion:d2int(q.expectedSourceVersion,true),reversalOfLineId,...amounts(q)};
 });
 unique(rows.map(l=>kind==='MATCH'?[l.invoiceLineId,l.itemKind,l.itemId].join(':'):l.reversalOfLineId!));
 checked(()=>sumInvoiceAmount(rows));
 return {kind,rows};
}
export function decisionInput(op:Operation,v:unknown){
 const reason=['REJECTED','CANCELLED','VOIDED'].includes(op),confirmed=['APPROVED','POSTED'].includes(op);
 const r=d2object(v,['expectedVersion',...(reason?['reason']:[]),...(confirmed?['manualReviewed']:[])]);
 if(confirmed&&r.manualReviewed!==true)d2fail(422);
 return {version:d2int(r.expectedVersion),reason:reason?d2enum(r.reason,i23Reasons):null};
}
export function hashCommand(input:unknown){return createHash('sha256').update(d2json(input)).digest('hex');}
export function rowAmount(r:Readonly<Record<string,unknown>>):InvoiceAmount {
 const parse=(v:unknown)=>{if(typeof v==='bigint')return v;if(typeof v==='string'&&/^(0|[1-9][0-9]*)$/.test(v))return BigInt(v);d2fail(503);};
 try{return invoiceAmount(parse(r.gross_cents),parse(r.net_cents),parse(r.tax_cents),true);}catch{d2fail(503);}
}
export const amountDto=(a:InvoiceAmount)=>({grossCents:String(a.grossCents),netCents:String(a.netCents),taxCents:String(a.taxCents)});
