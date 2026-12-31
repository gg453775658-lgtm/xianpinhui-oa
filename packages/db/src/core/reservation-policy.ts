import {createHash,randomUUID} from 'node:crypto';
import {authorize,projectAuthorizedRecord,type AuthenticatedSubject,type AccessGrant} from '../authorization.js';
import {AuthSessions} from '../session.js';
import {isUniqueViolation,type Transaction} from '../connection.js';
import {sql,type SqlStatement} from '../sql.js';
import {d2date,d2enum,d2fail,d2id,d2int,d2key,d2moment,d2n,d2object,d2page,type D2Session,type TrustedD2Moment,type Row} from './compliance-rule.js';
export const STOCK_SCHEMA='20261230001700_core_stock_reservation';
export type PolicyScope={orgId:string;projectId:string;customerId:string;skuId:string};
const VMAX=9223372036854775806n;
const versions=['project_version','customer_version','customer_link_version','sku_version','sku_link_version'] as const;
export async function hasHoldSchema(tx:Transaction){return (await tx.query(sql`SELECT migration_name FROM _prisma_migrations WHERE migration_name=${STOCK_SCHEMA} AND finished_at IS NOT NULL AND rolled_back_at IS NULL`)).length===1;}
export function stamp(v:unknown):string|null {if(v===null||v===undefined)return null;const n=BigInt(String(v));if(n<946656000000n||n>253402185599999n)d2fail(503);return new Date(Number(n)).toISOString();}
export function hashCommand(value:unknown){return createHash('sha256').update(JSON.stringify(value,(_k,x:unknown)=>typeof x==='bigint'?x.toString():x!==null&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a===b?0:a<b?-1:1)):x)).digest('hex');}
type W=Pick<PolicyScope,'orgId'|'projectId'>;
export function shelfKey(w:Pick<PolicyScope,'customerId'|'skuId'>){return w.customerId+'|'+w.skuId;}
function tuples(base:SqlStatement,ks:readonly PolicyScope[]){
 if(!ks.length||ks.length>200)throw Error('Unexpected internal shelf page');
 return {sqlite:base.sqlite.replace('/*SHELF_KEYS*/',ks.map(()=>'(?,?)').join(',')),postgres:base.postgres.replace('/*SHELF_KEYS*/',ks.map((_,i)=>'($'+(base.values.length+2*i+1)+',$'+(base.values.length+2*i+2)+')').join(',')),values:[...base.values,...ks.flatMap(k=>[k.customerId,k.skuId])]};
}
async function parents(tx:Transaction,w:W,keys:readonly PolicyScope[],now:TrustedD2Moment){
 const rows=await tx.query(tuples(sql`SELECT c.id AS customer, s.id AS sku,p.version AS project_version,c.version AS customer_version,pc.version AS customer_link_version,s.version AS sku_version,ps.version AS sku_link_version,p.status AS project_status,c.status AS customer_status,pc.status AS customer_link_status,s.status AS sku_status,ps.status AS sku_link_status,p.valid_from AS p_from,p.valid_until_exclusive AS p_end,pc.valid_from AS c_from,pc.valid_until_exclusive AS c_end,ps.valid_from AS s_from,ps.valid_until_exclusive AS s_end,
 CASE WHEN EXISTS(SELECT 1 FROM master_audit_event a WHERE a.org_id=p.org_id AND a.occurred_ms>${now.ms} AND ((a.project_id=p.project_id AND a.customer_id IS NULL AND a.after_version=p.version) OR (a.project_id IS NULL AND a.customer_id=c.id AND a.after_version=c.version) OR (a.project_id=p.project_id AND a.customer_id=c.id AND a.after_version=pc.version))) OR EXISTS(SELECT 1 FROM sku_master_audit_event a WHERE a.org_id=p.org_id AND a.occurred_ms>${now.ms} AND a.sku_id=s.id AND a.unit_id IS NULL AND ((a.project_id IS NULL AND a.after_version=s.version) OR (a.project_id=p.project_id AND a.after_version=ps.version))) THEN 1 ELSE 0 END AS future_parent
 FROM project_profile p JOIN project_customer pc ON pc.org_id=p.org_id AND pc.project_id=p.project_id JOIN customer c ON c.org_id=p.org_id AND c.id=pc.customer_id JOIN project_sku ps ON ps.org_id=p.org_id AND ps.project_id=p.project_id JOIN sku s ON s.org_id=p.org_id AND s.id=ps.sku_id
 WHERE p.org_id=${w.orgId} AND p.project_id=${w.projectId} AND p.kind='BUSINESS' AND (pc.customer_id,ps.sku_id) IN (/*SHELF_KEYS*/)`,keys));
 return new Map(rows.map(r=>{const future=d2n(r,'future_parent')===1n,active=!future&&['project','customer','customer_link','sku','sku_link'].every(k=>r[k+'_status']==='ACTIVE')&&['p','c','s'].every(k=>String(r[k+'_from'])<=now.day&&(r[k+'_end']===null||String(r[k+'_end'])>now.day));
 return [shelfKey({customerId:d2id(r.customer),skuId:d2id(r.sku)}),{r,active,future}];}));
}
// Resolve an authoritative decision independently of its referenced request.
// Never let a missing inner-join partner turn the latest decision into an older policy.
async function decisionHeads(tx:Transaction,w:PolicyScope,mode:'LATEST'|'VERSION'|'VERSIONS',version=0n,limit=1){
 const scope=sql`SELECT id,request_id,result_version FROM stock_reservation_policy_decision WHERE org_id=${w.orgId} AND project_id=${w.projectId} AND customer_id=${w.customerId} AND sku_id=${w.skuId} AND result_version IS NOT NULL`;
 const op=mode==='VERSION'?'=':'>',order=mode==='LATEST'?' DESC':' ASC';
 return tx.query({sqlite:scope.sqlite+' AND result_version'+op+'? ORDER BY result_version'+order+' LIMIT ?',postgres:scope.postgres+' AND result_version'+op+'$5 ORDER BY result_version'+order+' LIMIT $6',values:[...scope.values,version,limit]});
}
function canonicalScope(w:PolicyScope){return {orgId:w.orgId,projectId:w.projectId,customerId:w.customerId,skuId:w.skuId};}
function sealed(w:PolicyScope,r:Row){
 try{
  const scope=canonicalScope(w),id=d2id(r.id),maker=d2id(r.maker_id),trace=d2id(r.trace),expected=d2n(r,'expected_version');
  if(r.org_id!==w.orgId||r.project_id!==w.projectId||r.customer_id!==w.customerId||r.sku_id!==w.skuId||expected<0n||expected>VMAX||versions.some(k=>d2n(r,k)<1n))throw Error();
  const body={expectedVersion:String(expected),state:r.state,minimumRemainingDays:r.minimum_remaining_days===null?null:Number(r.minimum_remaining_days),maxHoldMinutes:r.max_hold_minutes===null?null:Number(r.max_hold_minutes),validUntilExclusive:r.valid_until_exclusive,basisReference:r.basis_reference};terms(body);if(!stamp(r.created_ms))throw Error();
  if(r.rq_trace!==trace||r.rq_actor!==maker||r.rq_hash!==hashCommand([scope,maker,'REQUESTED',null,body])||!d2key(r.rq_key))throw Error();
  if(r.decision_id===null){if(r.dc_trace!==null||r.result_version!==null||r.decided_ms!==null)throw Error();return r;}
  const dec=d2id(r.decision_id),actor=d2id(r.reviewer_id),op=d2enum(r.operation,['APPROVED','REJECTED'] as const);
  if(!dec||actor===maker||r.d_org!==w.orgId||r.d_project!==w.projectId||r.d_customer!==w.customerId||r.d_sku!==w.skuId||r.d_req!==id||!stamp(r.decided_ms)||d2n(r,'decided_ms')<d2n(r,'created_ms'))throw Error();
  const reason=op==='APPROVED'?null:d2enum(r.reason,['STALE_VERSION','POLICY_NOT_ACCEPTABLE','REQUEST_NOT_NEEDED'] as const);
  if(op==='APPROVED'?(r.reason!==null||d2n(r,'result_version')!==expected+1n):r.result_version!==null)throw Error();
  if(r.dc_trace!==d2id(r.d_trace)||r.dc_actor!==actor||r.dc_op!==op||!d2key(r.dc_key)||r.dc_hash!==hashCommand([scope,actor,op,id,{expectedVersion:String(expected),...(reason===null?{}:{reason})}]))throw Error();
  return r;
 }catch{d2fail(503);}
}
/** One bound query per page, including both actual command seals. Preserves
 * caller's authoritative order and treats missing known members as corruption. */
async function batchSeals(tx:Transaction,w:W,expected:ReadonlyMap<string,PolicyScope>,privateMissing=false){
 const ids=[...expected.keys()];
 if(!ids.length)return [];
 const set=sql`SELECT p.*,d.id AS decision_id,d.org_id AS d_org,d.project_id AS d_project,d.customer_id AS d_customer,d.sku_id AS d_sku,d.request_id AS d_req,d.reviewer_id,d.trace AS d_trace,d.result_version,d.decided_ms,d.operation,d.reason,
  rq.actor_id AS rq_actor,rq.trace AS rq_trace,rq.request_hash AS rq_hash,rq.idem_key AS rq_key,dc.actor_id AS dc_actor,dc.operation AS dc_op,dc.trace AS dc_trace,dc.request_hash AS dc_hash,dc.idem_key AS dc_key
 FROM stock_reservation_policy_request p LEFT JOIN stock_reservation_policy_decision d ON d.request_id=p.id
 LEFT JOIN stock_reservation_policy_command rq ON rq.org_id=p.org_id AND rq.project_id=p.project_id AND rq.request_id=p.id AND rq.operation='REQUESTED'
 LEFT JOIN stock_reservation_policy_command dc ON dc.org_id=p.org_id AND dc.project_id=p.project_id AND dc.request_id=p.id AND dc.operation IN ('APPROVED','REJECTED')
 WHERE p.org_id=${w.orgId} AND p.project_id=${w.projectId}`;
 const rows=await tx.query({sqlite:set.sqlite+' AND p.id IN ('+ids.map(()=>'?').join(',')+')',postgres:set.postgres+' AND p.id IN ('+ids.map((_,i)=>'$'+(i+3)).join(',')+')',values:[...set.values,...ids]});
 const byId=new Map<string,Row>();for(const r of rows){const k=String(r.id);const key=expected.get(k);if(!key||byId.has(k))d2fail(503);if(key.customerId!==r.customer_id||key.skuId!==r.sku_id)d2fail(privateMissing?404:503);byId.set(k,sealed(key,r));}
 return ids.map(k=>{const r=byId.get(k);if(!r)d2fail(privateMissing?404:503);return r;});
}
async function sealedRequests(tx:Transaction,w:PolicyScope,ids:readonly string[],privateMissing=false){return batchSeals(tx,w,new Map(ids.map(id=>[id,w])),privateMissing);}
/** Historical reservation references are validated at their frozen version,
 * never against today's policy. No business terms are exposed by this call. */
export async function verifyHistoricalPolicies(tx:Transaction,w:W,rows:readonly Row[]){
 try{const groups=new Map<string,{w:PolicyScope;ver:bigint}>();for(const r of rows){const k=d2id(r.policy_decision_id),scope={...w,customerId:d2id(r.customer_id),skuId:d2id(r.sku_id)},ver=d2n(r,'policy_version'),old=groups.get(k);if(old&&(shelfKey(old.w)!==shelfKey(scope)||old.ver!==ver))d2fail(503);groups.set(k,{w:scope,ver});}
 if(!groups.size)return;const historicalIds=[...groups.keys()],base=sql`SELECT id,request_id,customer_id,sku_id,result_version,operation FROM stock_reservation_policy_decision WHERE org_id=${w.orgId} AND project_id=${w.projectId}`;
 // Every reference matters, not just the current row/page. Keep each bound
 // parameter set portable without limiting the number of historical policies.
 for(let start=0;start<historicalIds.length;start+=200){const ids=historicalIds.slice(start,start+200);
 const heads=await tx.query({sqlite:base.sqlite+' AND id IN ('+ids.map(()=>'?').join(',')+')',postgres:base.postgres+' AND id IN ('+ids.map((_,i)=>'$'+(3+i)).join(',')+')',values:[...base.values,...ids]});
 if(heads.length!==ids.length)d2fail(503);const req=new Map<string,PolicyScope>(),wantedIds=new Set(ids);
 for(const h of heads){const id=d2id(h.id),rid=d2id(h.request_id),wanted=groups.get(id);if(!wanted||!wantedIds.delete(id)||req.has(rid)||h.operation!=='APPROVED'||h.customer_id!==wanted.w.customerId||h.sku_id!==wanted.w.skuId||d2n(h,'result_version')!==wanted.ver)d2fail(503);req.set(rid,wanted.w);}
 if(wantedIds.size)d2fail(503);
 const documents=new Map((await batchSeals(tx,w,req)).map(r=>[String(r.id),r]));for(const head of heads){const r=documents.get(String(head.request_id));if(!r||r.decision_id!==head.id)d2fail(503);}}
 }catch{d2fail(503);}
}
async function checkedDecisions(tx:Transaction,w:PolicyScope,heads:readonly Row[]){
 const requests=await sealedRequests(tx,w,heads.map(r=>String(r.request_id)));
 for(const [i,r] of requests.entries()){const h=heads[i]!;if(r.decision_id!==h.id||r.operation!=='APPROVED'||d2n(r,'result_version')!==d2n(h,'result_version'))d2fail(503);}return requests;
}
/** Bounded, true same-transaction read: one parent, one authoritative head,
 * one dangling-outcome and one command-seal query for the whole page. */
export async function liveShelfPolicies(tx:Transaction,w:W,keys:readonly PolicyScope[],now:TrustedD2Moment,knownSource=false){
 const groups=new Map(keys.map(k=>[shelfKey(k),k])),ks=[...groups.values()];type Item={parent:{r:Row;active:boolean;future:boolean};row:Row|null;current:boolean;version:bigint};const out=new Map<string,Item>();if(!ks.length)return out;
 const par=await parents(tx,w,ks,now);
 const heads=await tx.query(tuples(sql`SELECT d.id,d.request_id,d.result_version,d.customer_id,d.sku_id FROM stock_reservation_policy_decision d WHERE d.org_id=${w.orgId} AND d.project_id=${w.projectId} AND (d.customer_id,d.sku_id) IN (/*SHELF_KEYS*/) AND d.result_version=(SELECT MAX(h.result_version) FROM stock_reservation_policy_decision h WHERE h.org_id=d.org_id AND h.project_id=d.project_id AND h.customer_id=d.customer_id AND h.sku_id=d.sku_id)`,ks));
 const missing=await tx.query(tuples(sql`SELECT c.trace FROM stock_reservation_policy_request p JOIN stock_reservation_policy_command c ON c.request_id=p.id AND c.org_id=p.org_id AND c.project_id=p.project_id AND c.operation='APPROVED' LEFT JOIN stock_reservation_policy_decision d ON d.trace=c.trace AND d.request_id=p.id AND d.operation='APPROVED' AND d.result_version IS NOT NULL WHERE p.org_id=${w.orgId} AND p.project_id=${w.projectId} AND (p.customer_id,p.sku_id) IN (/*SHELF_KEYS*/) AND d.id IS NULL LIMIT 1`,ks));if(missing.length)d2fail(503);
 const requests=new Map<string,PolicyScope>(),byKey=new Map<string,Row>();for(const h of heads){const k=shelfKey({customerId:d2id(h.customer_id),skuId:d2id(h.sku_id)}),sc=groups.get(k);if(!sc||requests.has(String(h.request_id))||byKey.has(k))d2fail(503);requests.set(String(h.request_id),sc);byKey.set(k,h);}
 const checked=await batchSeals(tx,w,requests),docs=new Map(checked.map(r=>[String(r.id),r]));
 for(const [k] of groups){const p=par.get(k);if(!p)d2fail(knownSource?503:404);const head=byKey.get(k),row=head?docs.get(String(head.request_id))??null:null;
  if(head&&(!row||row.decision_id!==head.id||row.operation!=='APPROVED'||d2n(row,'result_version')!==d2n(head,'result_version')))d2fail(503);
  const current=row!==null&&row.state==='ACTIVE'&&p.active&&d2n(row,'decided_ms')<=now.ms&&String(row.valid_until_exclusive)>now.day&&versions.every(v=>d2n(row,v)===d2n(p.r,v));
  out.set(k,{parent:p,row,current,version:row?d2n(row,'result_version'):0n});}return out;
}
export async function liveShelfPolicy(tx:Transaction,w:PolicyScope,now:TrustedD2Moment){return (await liveShelfPolicies(tx,w,[w],now)).get(shelfKey(w))!;}
type Op='REQUESTED'|'APPROVED'|'REJECTED';
function dto(tx:Transaction,g:AccessGrant,w:PolicyScope,r:Row|null,current=false){
 return projectAuthorizedRecord(tx,g,{profile:'SHELF_POLICY',...w,id:r?.id??null,state:r?.state??'UNCONFIGURED',decision:r?.operation??null,decisionId:r?.decision_id??null,
 policyVersion:r?.result_version??null,expectedVersion:r?.expected_version??null,minimumRemainingDays:r?.minimum_remaining_days===undefined||r?.minimum_remaining_days===null?null:Number(r.minimum_remaining_days),maxHoldMinutes:r?.max_hold_minutes===undefined||r?.max_hold_minutes===null?null:Number(r.max_hold_minutes),validUntilExclusive:r?.valid_until_exclusive??null,basisReference:r?.basis_reference??null,reason:r?.reason??null,requestedAt:stamp(r?.created_ms),decidedAt:stamp(r?.decided_ms),current});
}
function terms(body:unknown){
 const r=d2object(body,['state','expectedVersion','minimumRemainingDays','maxHoldMinutes','validUntilExclusive','basisReference']); const state=d2enum(r.state,['ACTIVE','DISABLED'] as const),expected=d2int(r.expectedVersion,true,VMAX);
 if(state==='DISABLED'){if(expected===0n||['minimumRemainingDays','maxHoldMinutes','validUntilExclusive','basisReference'].some(k=>r[k]!==null))d2fail(422);return {state,expected,min:null,hold:null,end:null,basis:null};}
 const min=r.minimumRemainingDays,hold=r.maxHoldMinutes,basis=r.basisReference;
 if(typeof min!=='number'||!Number.isInteger(min)||min<0||min>3660||typeof hold!=='number'||!Number.isInteger(hold)||hold<1||hold>10080||typeof basis!=='string'||basis.length!==19||!/^RSV-POL-20[0-9]{2}-(?!000000$)[0-9]{6}$/.test(basis))d2fail(422);
 return {state,expected,min,hold,end:d2date(r.validUntilExclusive),basis};
}
async function gate(tx:Transaction,s:AuthenticatedSubject,w:PolicyScope,act:'read'|'request'|'review',maker?:string){
 if(!await hasHoldSchema(tx))d2fail(404);const g=await authorize(tx,s,{action:`stock.reservation.policy.${act}`,orgId:s.orgId,projectIds:[w.projectId],...(maker===undefined?{}:{makerId:maker})});if(!g)d2fail(404);return g;
}
function bounds(w:PolicyScope){d2id(w.projectId);d2id(w.customerId);d2id(w.skuId);}
async function getRequest(tx:Transaction,w:PolicyScope,id:string){
 return (await sealedRequests(tx,w,[id],true))[0]!;
}
export class ReservationPolicies {
 constructor(readonly sessions:AuthSessions,readonly clock:()=>number=Date.now){}
 async read(a:D2Session,scope:Omit<PolicyScope,'orgId'>,mode:'CURRENT'|'REQUEST'|'REQUESTS'|'VERSION'|'VERSIONS',target?:string,limit=50,after=''){
  return this.sessions.withReadSession(a.channel,a.token,async(tx,s)=>{const w={...scope,orgId:s.orgId};bounds(w);const g=await gate(tx,s,w,'read'),live=await liveShelfPolicy(tx,w,d2moment(this.clock));
   if(mode==='CURRENT')return {policy:dto(tx,g,w,live.row,live.current)};
   if(mode==='REQUEST')return {item:dto(tx,g,w,await getRequest(tx,w,d2id(target)))};
   d2page(limit);if(mode==='REQUESTS'){if(after)d2id(after);const ids=await tx.query(sql`SELECT id FROM stock_reservation_policy_request WHERE org_id=${w.orgId} AND project_id=${w.projectId} AND customer_id=${w.customerId} AND sku_id=${w.skuId} AND id>${after} ORDER BY id LIMIT ${limit}`);return {items:(await sealedRequests(tx,w,ids.map(r=>d2id(r.id)))).map(r=>dto(tx,g,w,r))};}
   const ver=mode==='VERSION'?d2int(target):after?d2int(after,true):0n;const heads=await decisionHeads(tx,w,mode==='VERSION'?'VERSION':'VERSIONS',ver,mode==='VERSION'?1:limit);const rows=await checkedDecisions(tx,w,heads);
   if(mode==='VERSION'){const r=rows[0];if(!r)d2fail(404);return {policy:dto(tx,g,w,r,ver===live.version&&live.current)};}
   return {items:rows.map(r=>dto(tx,g,w,r,d2n(r,'result_version')===live.version&&live.current))};
  });
 }
 async mutate(a:D2Session,scope:Omit<PolicyScope,'orgId'>,op:Op,rid:string|undefined,body:unknown,key:unknown,trace:string){
  const k=d2key(key);d2id(trace);if(op!=='REQUESTED')d2id(rid);
  const p=op==='REQUESTED'?terms(body):null, decision=p?null:d2object(body,op==='REJECTED'?['expectedVersion','reason']:['expectedVersion']);
  const expected=p?.expected??d2int(decision?.expectedVersion,true,VMAX),reason=op==='REJECTED'?d2enum(decision?.reason,['STALE_VERSION','POLICY_NOT_ACCEPTABLE','REQUEST_NOT_NEEDED'] as const):null;
  const write=(priorError?:unknown)=>this.sessions.withWriteSession(a.channel,a.token,a.csrfToken,async(tx,s)=>{
   const w={...scope,orgId:s.orgId};bounds(w);await gate(tx,s,w,'read');const target=rid?await getRequest(tx,w,rid):null;
   await gate(tx,s,w,op==='REQUESTED'?'request':'review',target?d2id(target.maker_id):undefined);const h=hashCommand([w,s.userId,op,rid??null,body]);
   const prior=(await tx.query(sql`SELECT request_hash,request_id FROM stock_reservation_policy_command WHERE org_id=${w.orgId} AND project_id=${w.projectId} AND actor_id=${s.userId} AND operation=${op} AND idem_key=${k}`))[0];
   if(prior){if(prior.request_hash!==h)d2fail(409);const prev=await getRequest(tx,w,d2id(prior.request_id));return {id:d2id(prev.id),operation:op,resultVersion:op==='APPROVED'?String(prev.result_version):null,replayed:true};}
   if(priorError)throw priorError;const now=d2moment(this.clock),live=await liveShelfPolicy(tx,w,now);const id=target?d2id(target.id):randomUUID();
   if(op!=='REJECTED'&&expected!==live.version)d2fail(409);
   if(live.row&&d2n(live.row,'decided_ms')>now.ms)d2fail(409);
   if(p){const r=live.parent.r;if(live.parent.future||p.state==='ACTIVE'&&(!live.parent.active||!p.end||p.end<=now.day||['p_end','c_end','s_end'].some(e=>r[e]!==null&&String(r[e])<p.end!)))d2fail(422);
    await tx.execute(sql`INSERT INTO stock_reservation_policy_request(id,org_id,project_id,customer_id,sku_id,maker_id,state,expected_version,project_version,customer_version,customer_link_version,sku_version,sku_link_version,minimum_remaining_days,max_hold_minutes,valid_until_exclusive,basis_reference,created_ms,trace) VALUES(${id},${w.orgId},${w.projectId},${w.customerId},${w.skuId},${s.userId},${p.state},${expected},${d2n(r,'project_version')},${d2n(r,'customer_version')},${d2n(r,'customer_link_version')},${d2n(r,'sku_version')},${d2n(r,'sku_link_version')},${p.min},${p.hold},${p.end},${p.basis},${now.ms},${trace})`);
   }else{if(!target||target.decision_id!==null||d2n(target,'expected_version')!==expected||d2n(target,'created_ms')>now.ms)d2fail(409);
    if(op==='APPROVED'){const maker=(await tx.query(sql`SELECT u.id FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='OWNER' JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='stock.reservation.policy.request' WHERE u.org_id=${w.orgId} AND u.id=${d2id(target.maker_id)} AND u.enabled=1`))[0];if(!maker||live.parent.future||versions.some(z=>d2n(target,z)!==d2n(live.parent.r,z))||target.state==='ACTIVE'&&(!live.parent.active||String(target.valid_until_exclusive)<=now.day))d2fail(422);}
    await tx.execute(sql`INSERT INTO stock_reservation_policy_decision(id,org_id,project_id,customer_id,sku_id,request_id,reviewer_id,operation,result_version,reason,decided_ms,trace) VALUES(${randomUUID()},${w.orgId},${w.projectId},${w.customerId},${w.skuId},${id},${s.userId},${op},${op==='APPROVED'?expected+1n:null},${reason},${now.ms},${trace})`);
   }
   await tx.execute(sql`INSERT INTO stock_reservation_policy_command(org_id,project_id,request_id,actor_id,operation,idem_key,request_hash,trace) VALUES(${w.orgId},${w.projectId},${id},${s.userId},${op},${k},${h},${trace})`);
   return {id,operation:op,resultVersion:op==='APPROVED'?(expected+1n).toString():null,replayed:false};});
  try{return await write();}catch(e){if(!isUniqueViolation(e))throw e;return write(e);}
 }
}
