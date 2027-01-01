import type {Transaction} from '../../connection.js';
import {sql} from '../../sql.js';
import {d2fail,d2n} from '../compliance-rule.js';
import {actualOpenItem,cashPartFacts,type Scope,type ItemRef} from './balances.js';
type GuardKind=ItemRef['kind']|'CASH_PART';
export type GuardRef={kind:GuardKind;id:string};
export type GuardLock=GuardRef&{generation:bigint};
async function lock(tx:Transaction,w:Scope,ref:GuardRef,created:bigint,now:bigint):Promise<GuardLock>{
 await tx.execute(sql`INSERT INTO finance_item_guard(org_id,project_id,item_kind,item_id,generation,last_event_ms) VALUES(${w.orgId},${w.projectId},${ref.kind},${ref.id},0,${created}) ON CONFLICT(org_id,project_id,item_kind,item_id) DO NOTHING`);
 const query=sql`SELECT generation,last_event_ms FROM finance_item_guard WHERE org_id=${w.orgId} AND project_id=${w.projectId} AND item_kind=${ref.kind} AND item_id=${ref.id}`;
 const [r]=await tx.query(tx.dialect==='postgres'?{...query,postgres:query.postgres+' FOR UPDATE'}:query);
 if(!r||d2n(r,'last_event_ms')>now)d2fail(409);
 return {kind:ref.kind,id:ref.id,generation:d2n(r,'generation')};
}
/** C2 and C4 use this same lock after actual scoped item resolution. All AR
 * signature guards acquired first in stable order, then all consumption guards. */
export async function lockOpenItems(tx:Transaction,w:Scope,refs:readonly ItemRef[],nowMs:bigint):Promise<readonly GuardLock[]>{
 const distinct=[...new Map(refs.map(r=>[r.kind+':'+r.id,r])).values()];
 const facts=[];for(const r of distinct)facts.push(await actualOpenItem(tx,w,r.kind,r.id));
 for(const f of facts.filter(f=>f.kind==='AR').sort((a,b)=>a.originId.localeCompare(b.originId))){
  const query=sql`SELECT signature_id FROM signed_return_guard WHERE signature_id=${f.originId}`;
  // Existing signed AR may not yet have a correction guard; shared item row
  // below serializes first use; C2 creates its own guard on legitimate correction.
  await tx.query(tx.dialect==='postgres'?{...query,postgres:query.postgres+' FOR UPDATE'}:query);
 }
 const locks:GuardLock[]=[];for(const f of facts.sort((a,b)=>(a.kind+':'+a.id).localeCompare(b.kind+':'+b.id)))locks.push(await lock(tx,w,f,f.postedMs,nowMs));
 return locks;
}
export async function lockCashParts(tx:Transaction,w:Scope,ids:readonly string[],nowMs:bigint){
 const locks:GuardLock[]=[];for(const id of [...new Set(ids)].sort()){const p=await cashPartFacts(tx,w,id);locks.push(await lock(tx,w,{kind:'CASH_PART',id},p.postedMs,nowMs));}return locks;
}
export async function advanceOpenItems(tx:Transaction,w:Scope,locks:readonly GuardLock[],nowMs:bigint){
 for(const l of locks){await tx.execute(sql`UPDATE finance_item_guard SET generation=${l.generation+1n},last_event_ms=${nowMs} WHERE org_id=${w.orgId} AND project_id=${w.projectId} AND item_kind=${l.kind} AND item_id=${l.id} AND generation=${l.generation}`);const [r]=await tx.query(sql`SELECT generation,last_event_ms FROM finance_item_guard WHERE org_id=${w.orgId} AND project_id=${w.projectId} AND item_kind=${l.kind} AND item_id=${l.id}`);if(!r||d2n(r,'generation')!==l.generation+1n||d2n(r,'last_event_ms')!==nowMs)d2fail(409);}
}
