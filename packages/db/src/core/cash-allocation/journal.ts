import {randomUUID} from 'node:crypto';
import {cashJournal,type CashDirection,type CashOperation} from '@xph/domain';
import type {Transaction} from '../../connection.js';
import {sql} from '../../sql.js';
import type {Scope} from './balances.js';
import type {Event} from './common.js';
export interface LedgerSpec extends Scope {postingId:string;headerId:string;sourceLineId:string;occurrence:string;direction:CashDirection;kind:CashOperation;maker:string;reviewer:string;event:Event;cents:bigint;idem:string;hash:string}
export const postingKind=(kind:CashOperation)=>kind==='REGISTER'?'CASH_REGISTERED':kind==='CORRECT'?'CASH_REGISTRATION_CORRECTED':kind==='ALLOCATE'?'CASH_ALLOCATED':'CASH_ALLOCATION_REVERSED';
/** Existing typed journal/event ledger; no second GL. Every spec is one project
 * and its positive actual amount. Caller writes immutable source facts first. */
export async function sealCashJournal(tx:Transaction,p:LedgerSpec){
 const {orgId:o,projectId:j,postingId:id,sourceLineId:l,headerId:h,event:e,cents:c}=p,kind=postingKind(p.kind),postedAt=new Date(Number(e.ms)).toISOString();
 await tx.execute(sql`INSERT INTO doc_header(id,org_id,project_id,doc_type,doc_no,status,version,maker_id,approver_id) VALUES(${h},${o},${j},'CASH_INTERNAL',${'CASH-'+h},'APPROVED',1,${p.maker},${p.reviewer})`);
 await tx.execute(sql`INSERT INTO doc_line(id,org_id,project_id,header_id,line_no) VALUES(${l},${o},${j},${h},1)`);
 for(const [i,row] of cashJournal(p.direction,p.kind,c).entries())await tx.execute(sql`INSERT INTO journal_line(id,posting_id,org_id,project_id,line_no,account_code,currency,debit_cents,credit_cents) VALUES(${randomUUID()},${id},${o},${j},${i+1},${row.accountCode},'CNY',${row.debitCents},${row.creditCents})`);
 await tx.execute(sql`INSERT INTO journal_event(posting_id,org_id,project_id,line_count,total_cents) VALUES(${id},${o},${j},2,${c})`);
 await tx.execute(sql`INSERT INTO idempotency(posting_id,org_id,project_id,actor_id,operation,idem_key,request_hash) VALUES(${id},${o},${j},${e.actor},${kind},${p.idem},${p.hash})`);
 await tx.execute(sql`INSERT INTO outbox(posting_id,org_id,project_id,topic) VALUES(${id},${o},${j},'POSTING_RECORDED')`);
 await tx.execute(sql`INSERT INTO posting_event(id,org_id,project_id,source_line_id,event_kind,occurrence,actor_id,business_day,posted_at,request_hash) VALUES(${id},${o},${j},${l},${kind},${p.occurrence},${e.actor},${e.day},${postedAt},${p.hash})`);
}
