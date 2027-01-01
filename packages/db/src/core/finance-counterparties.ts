import type {AuthSessions} from '../session.js';
import {authorize} from '../authorization.js';
import {sql} from '../sql.js';
import {cashTime} from './cash-allocation/common.js';
import {hasCashSchema} from './cash-allocation/balances.js';
import {hasInvoiceSchema} from './invoice-reconcile/schema.js';
import {d2enum,d2fail,d2id,d2page,d2text,d2moment,type D2Session} from './compliance-rule.js';

const purposes=['CASH_REGISTRATION','INVOICE_REGISTRATION'] as const;
const kinds=['CUSTOMER','SUPPLIER'] as const;

/** Read-only choices for the actual current finance registration role, independent of AR/AP. */
export class FinanceCounterparties {
 constructor(readonly sessions:AuthSessions,readonly clock:()=>number=Date.now){}
 async list(a:D2Session,pid:string,purposeValue:unknown,partyKindValue:unknown,limit=25,after=''){
  d2id(pid);if(after)d2id(after);d2page(limit);
  const purpose=d2enum(purposeValue,purposes),partyKind=d2enum(partyKindValue,kinds);
  const cash=purpose==='CASH_REGISTRATION';
  const now=cash?cashTime(this.clock):d2moment(this.clock),day=now.day;
  return this.sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
   const action=cash?'cash.registration.request':'invoice.register.request';
   const grant=await authorize(tx,s,{action,orgId:s.orgId,projectIds:[pid]});
   if(!grant||!grant.roles.includes('FINANCE')||!(cash?await hasCashSchema(tx):await hasInvoiceSchema(tx)))d2fail(404);
   const [project,...extra]=await tx.query(sql`SELECT kind FROM project_profile WHERE org_id=${s.orgId} AND project_id=${pid}
    AND kind IN ('BUSINESS','COMMON_POOL') AND status='ACTIVE' AND valid_from<=${day}
    AND (valid_until_exclusive IS NULL OR valid_until_exclusive>${day})`);
   if(!project||extra.length)d2fail(404);
   if(!cash&&partyKind==='CUSTOMER'&&project.kind!=='BUSINESS')return {items:[],nextAfter:null};
   const rows=await tx.query(partyKind==='CUSTOMER'?sql`SELECT c.id,c.name,c.code FROM project_customer l
    JOIN customer c ON c.org_id=l.org_id AND c.id=l.customer_id
    WHERE l.org_id=${s.orgId} AND l.project_id=${pid} AND l.status='ACTIVE' AND c.status='ACTIVE'
     AND l.valid_from<=${day} AND (l.valid_until_exclusive IS NULL OR l.valid_until_exclusive>${day})
     AND c.id>${after} ORDER BY c.id LIMIT ${limit+1}`:
    sql`SELECT c.id,c.name,c.code FROM project_supplier l
    JOIN supplier c ON c.org_id=l.org_id AND c.id=l.supplier_id
    WHERE l.org_id=${s.orgId} AND l.project_id=${pid} AND l.status='ACTIVE' AND c.status='ACTIVE'
     AND l.valid_from<=${day} AND (l.valid_until_exclusive IS NULL OR l.valid_until_exclusive>${day})
     AND c.id>${after} ORDER BY c.id LIMIT ${limit+1}`);
   const items=rows.slice(0,limit).map(r=>({id:d2id(r.id),name:d2text(r.name),code:d2text(r.code),status:'ACTIVE' as const}));
   return {items,nextAfter:rows.length>limit?items.at(-1)!.id:null};
  });
 }
}
