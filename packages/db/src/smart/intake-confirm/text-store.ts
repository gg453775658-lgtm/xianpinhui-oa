import {createHash,randomUUID} from 'node:crypto';
import {parseTextCandidates} from '@xph/domain';
import {type Transaction,fieldBigInt} from '../../connection.js';
import {type AuthenticatedSubject} from '../../authorization.js';
import {sql} from '../../sql.js';
import {AuthSessions} from '../../session.js';
import {DraftAccessError,requireDraftCapability,type IntakeSession} from '../../delivery/order-draft/capability.js';

export type { IntakeSession } from '../../delivery/order-draft/capability.js';
const id=(v:unknown):v is string=>typeof v==='string'&&v.length===36&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const hash=(v:string)=>createHash('sha256').update(v,'utf8').digest('hex');
const fail=(s:400|404|409|422|503):never=>{throw new DraftAccessError(s);};
export function validateDay(clock:Date):string{
 if(!Number.isSafeInteger(clock.getTime())||clock.getTime()<=0)throw new DraftAccessError(503);
 return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(clock);
}
export async function activeScope(tx:Transaction,s:AuthenticatedSubject,projectId:string,customerId:string,warehouseId:string,day:string){
 // Check the actual current customer, warehouse and their links; no user-supplied org or role.
 const rows=await tx.query(sql`SELECT 1 AS live FROM project_profile p
  JOIN project_customer pc ON pc.org_id=p.org_id AND pc.project_id=p.project_id JOIN customer c ON c.org_id=pc.org_id AND c.id=pc.customer_id
  JOIN project_warehouse pw ON pw.org_id=p.org_id AND pw.project_id=p.project_id JOIN warehouse_profile w ON w.org_id=pw.org_id AND w.warehouse_id=pw.warehouse_id
  WHERE p.org_id=${s.orgId} AND p.project_id=${projectId} AND pc.customer_id=${customerId} AND w.warehouse_id=${warehouseId}
  AND p.kind='BUSINESS' AND p.status='ACTIVE' AND c.status='ACTIVE' AND pc.status='ACTIVE' AND pw.status='ACTIVE' AND w.status='ACTIVE'
  AND p.valid_from<=${day} AND (p.valid_until_exclusive IS NULL OR p.valid_until_exclusive>${day})
  AND pc.valid_from<=${day} AND (pc.valid_until_exclusive IS NULL OR pc.valid_until_exclusive>${day})
  AND pw.valid_from<=${day} AND (pw.valid_until_exclusive IS NULL OR pw.valid_until_exclusive>${day})
  AND w.valid_from<=${day} AND (w.valid_until_exclusive IS NULL OR w.valid_until_exclusive>${day})`);
 if(rows.length!==1)return fail(404);
}
export class TextIntakeCapture{
 constructor(private readonly sessions:AuthSessions,private readonly now:()=>Date=()=>new Date()){
  if(!(sessions instanceof AuthSessions))throw new Error('Authenticated sessions required');
 }
 async capture(a:IntakeSession,projectId:string,customerId:string,warehouseId:string,source:string,requestId:string){
  if(![projectId,customerId,warehouseId,requestId].every(id))return fail(400);
  const parsed=parseTextCandidates(source);if(!parsed.ok)return fail(422);
  const fingerprint=hash(source);
  return this.sessions.withWriteSession(a.channel,a.token,a.csrfToken,async(tx,s)=>{
   await requireDraftCapability(tx,s,'smart.aiIntake','SALESPERSON',projectId,warehouseId);
   const now=this.now();await activeScope(tx,s,projectId,customerId,warehouseId,validateDay(now));
   const prev=(await tx.query(sql`SELECT id,version,source_sha,customer_id,warehouse_id FROM ai_intake_job WHERE org_id=${s.orgId} AND project_id=${projectId} AND maker_id=${s.userId} AND request_id=${requestId}`))[0];
   if(prev){if(prev.source_sha!==fingerprint||prev.customer_id!==customerId||prev.warehouse_id!==warehouseId)return fail(409);
    if(!id(prev.id))return fail(503);return {taskId:prev.id,version:fieldBigInt(prev.version).toString(),orderCreated:false,replayed:true};}
   const task=randomUUID();
   await tx.execute(sql`INSERT INTO ai_intake_job(org_id,project_id,id,version,warehouse_id,customer_id,maker_id,source_text,source_sha,request_id,created_ms)
    VALUES(${s.orgId},${projectId},${task},1,${warehouseId},${customerId},${s.userId},${source},${fingerprint},${requestId},${BigInt(now.getTime())})`);
   for(const row of parsed.lines)await tx.execute(sql`INSERT INTO ai_intake_line(org_id,project_id,job_id,job_version,position,line_kind) VALUES(${s.orgId},${projectId},${task},1,${row.lineNumber},${row.kind})`);
   return {taskId:task,version:'1',orderCreated:false,replayed:false};
  });
 }
}
