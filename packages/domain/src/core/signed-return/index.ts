import {halfUp} from '../goods-receipt-allocation.js';

const MAX=(1n<<63n)-1n;
export type SignedFragment = Readonly<{id:string,lotId:string,qty:bigint,cost:bigint}>;
export type SignedOrigin = Readonly<{id:string,qty:bigint,gross:bigint,net:bigint,tax:bigint,cost:bigint,fragments:readonly SignedFragment[]}>;
export type SignedHistory = Readonly<{physical:ReadonlyMap<string,bigint>,financialCorrectionId:string|null}>;
export type SignedRequest = Readonly<{kind:'VALUE_CORRECTION'}>|Readonly<{kind:'PHYSICAL_RETURN',picks:readonly {id:string,lotId:string,qty:bigint}[]}>;
export type ReceivableUse = Readonly<{state:'KNOWN',cash:bigint,invoice:bigint}>|Readonly<{state:'UNKNOWN'}>;
export class SignedReturnError extends Error {
 constructor(readonly code:'INVALID_ORIGIN'|'INVALID_HISTORY'|'INVALID_RETURN'|'CREDIT_UNAVAILABLE'){super(code);}
}
const range=(n:bigint)=>typeof n==='bigint'&&n>=0n&&n<=MAX;
const sum=(v:Iterable<bigint>)=>{let s=0n;for(const n of v)s+=n;return s;};
function need(b:unknown,code:SignedReturnError['code']):asserts b {if(!b)throw new SignedReturnError(code);}
function prefix(s:SignedOrigin,q:bigint){
 const gross=halfUp(s.gross*q,s.qty),net=s.gross===0n?0n:halfUp(s.net*gross,s.gross);
 return {gross,net,tax:gross-net};
}
/** The sole source of sale/cost amounts is one sealed 019 receipt, not a current
 * SKU price, sale-line-wide prefix, warehouse stock balance or caller total. */
export function planSignedReturn(s:SignedOrigin,h:SignedHistory,r:SignedRequest,use:ReceivableUse){
 need(s.id&&[s.qty,s.gross,s.net,s.tax,s.cost].every(range)&&s.qty>0n&&s.net+s.tax===s.gross&&s.fragments.length>0&&s.fragments.length<=200,'INVALID_ORIGIN');
 const source=new Map(s.fragments.map(f=>[f.id,f]));
 need(source.size===s.fragments.length&&s.fragments.every(f=>f.id&&f.lotId&&range(f.qty)&&f.qty>0n&&range(f.cost))&&sum(s.fragments.map(f=>f.qty))===s.qty&&sum(s.fragments.map(f=>f.cost))===s.cost,'INVALID_ORIGIN');
 for(const [id,n] of h.physical){const f=source.get(id);need(f&&range(n)&&n<=f.qty,'INVALID_HISTORY');}
 need(h.financialCorrectionId===null||typeof h.financialCorrectionId==='string'&&h.financialCorrectionId.length>0,'INVALID_HISTORY');
 const before=sum(h.physical.values()),physical=r.kind==='PHYSICAL_RETURN';
 const picks=physical?r.picks:[];
 need(r.kind==='VALUE_CORRECTION'||physical&&picks.length>0&&picks.length<=source.size,'INVALID_RETURN');
 need(new Set(picks.map(p=>p.id)).size===picks.length,'INVALID_RETURN');
 const lines=picks.map(p=>{
  const f=source.get(p.id),b=h.physical.get(p.id)??0n;
  need(f&&f.lotId===p.lotId&&range(p.qty)&&p.qty>0n&&p.qty<=f.qty-b,'INVALID_RETURN');
  const a=b+p.qty,cb=halfUp(f.cost*b,f.qty),ca=halfUp(f.cost*a,f.qty);
  return {id:f.id,lotId:f.lotId,beforeQty:b,qty:p.qty,afterQty:a,beforeCost:cb,afterCost:ca,cost:ca-cb};
 });
 const qty=sum(lines.map(l=>l.qty)),cost=sum(lines.map(l=>l.cost)),after=before+qty;
 const a=prefix(s,h.financialCorrectionId?s.qty:before),b=prefix(s,!physical||h.financialCorrectionId?s.qty:after);
 const gross=b.gross-a.gross,net=b.net-a.net,tax=b.tax-a.tax;
 need(physical||(!h.financialCorrectionId&&gross>0n),'INVALID_RETURN');
 // A prior accounting correction settled the credit entirely: verified physical
 // receipt still moves original cost to quarantine without granting a second credit.
 need(use.state==='KNOWN'&&range(use.cash)&&range(use.invoice),'CREDIT_UNAVAILABLE');
 need(use.cash<=s.gross-a.gross&&use.invoice<=s.gross-a.gross,'INVALID_HISTORY');
 need(use.cash===0n&&use.invoice===0n,'CREDIT_UNAVAILABLE');
 const total=gross+cost;need(range(total),'INVALID_ORIGIN');
 const rows=([] as {account:string,debit:bigint,credit:bigint}[]);
 const add=(account:string,debit:bigint,credit:bigint)=>{if(debit||credit)rows.push({account,debit,credit});};
 add('SALES_REVENUE',net,0n);add('SALES_TAX_CLEARING',tax,0n);add('ACCOUNTS_RECEIVABLE',0n,gross);
 add('INVENTORY_ASSET',cost,0n);add('COST_OF_GOODS_SOLD',0n,cost);
 return {kind:r.kind,qty,beforeQty:before,afterQty:after,lines,cost,gross,net,tax,
  grossBefore:a.gross,grossAfter:b.gross,netBefore:a.net,netAfter:b.net,
  remainingReceivable:s.gross-b.gross,priorCorrectionId:h.financialCorrectionId,
  journal:{total,rows},quarantine:physical};
}
