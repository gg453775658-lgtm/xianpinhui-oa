import {dispatchLayerCost,dispatchPrefix} from '@xph/domain';
import {authorize,type AuthenticatedSubject} from '../authorization.js';
import {type Transaction,isUniqueViolation} from '../connection.js';
import {sql} from '../sql.js';
import type {AuthSessions} from '../session.js';
import {d2fail,d2id,d2int,d2key,d2moment,d2n,d2object,type D2Session,type TrustedD2Moment} from './compliance-rule.js';
import {hasDispatchSchema,KIND,dispatchHash} from './dispatch-history.js';
import {heldLedger,type WarehouseScope} from './reservation-ledger.js';
import {inspectStock,stockPlanFingerprint} from './fefo-candidate.js';
import {hashCommand} from './reservation-policy.js';
import {midnightShanghai} from './reservation-planning.js';
import {receipts,matchedReceipt,sources} from './stock-reservation.js';
import {type OutLine,dispatchReceipt,postDispatch} from './dispatch-posting.js';
import type {EvidenceFixtureStore} from './evidence-storage.js';

function command(body:unknown){
 const r=d2object(body,['expectedReservationVersion','expectedDispatchVersion','requestedBaseQtyE3','pickedAllocations']);
 if(!Array.isArray(r.pickedAllocations)||!r.pickedAllocations.length||r.pickedAllocations.length>200)d2fail(400);
 const picks=r.pickedAllocations.map(x=>{const p=d2object(x,['position','layerId','lotId','baseQtyE3']);if(typeof p.position!=='number'||!Number.isInteger(p.position)||p.position<1||p.position>200)d2fail(400);
 return {position:p.position,layerId:d2id(p.layerId),lotId:d2id(p.lotId),qty:d2int(p.baseQtyE3)};});
 const order=d2int(r.expectedReservationVersion);if(order!==2n)d2fail(409);
 return {picks,version:d2int(r.expectedDispatchVersion,true),qty:d2int(r.requestedBaseQtyE3)};
}
export async function dispatchReadGate(tx:Transaction,s:AuthenticatedSubject,w:WarehouseScope){
 const g=await authorize(tx,s,{action:'stock.dispatch.read',orgId:s.orgId,projectIds:[w.projectId],warehouseIds:[w.warehouseId]});
 if(!g||!await hasDispatchSchema(tx)||!(await tx.query(sql`SELECT a.warehouse_id FROM project_warehouse a JOIN project_profile p ON p.org_id=a.org_id AND p.project_id=a.project_id WHERE a.org_id=${s.orgId} AND a.project_id=${w.projectId} AND a.warehouse_id=${w.warehouseId} AND p.kind='BUSINESS'`)).length)d2fail(404);return g;
}
async function identify(tx:Transaction,s:AuthenticatedSubject,w:WarehouseScope,id:string,c:ReturnType<typeof command>,key:string){
 const g=await dispatchReadGate(tx,s,w);if(!g.roles.includes('WAREHOUSE'))d2fail(404);
 const row=(await receipts(tx,w,[id],true))[0]!,book=await heldLedger(tx,{...w,skuId:d2id(row.sku_id)}),r=matchedReceipt(row,book.records.get(id));
 if(!r.confirmed)d2fail(422);
 if([r.source.maker,r.source.approver].includes(s.userId)||!await authorize(tx,s,{action:'stock.dispatch',orgId:s.orgId,projectIds:[w.projectId],warehouseIds:[w.warehouseId],makerId:r.source.requester,approverId:r.events[1]!.actor}))d2fail(404);
 const hash=dispatchHash(w,s.userId,id,c.version,c.qty,c.picks),[old]=await tx.query(sql`SELECT i.request_hash,d.id,d.reservation_id FROM idempotency i LEFT JOIN stock_dispatch d ON d.posting_id=i.posting_id AND d.org_id=i.org_id AND d.project_id=i.project_id WHERE i.org_id=${s.orgId} AND i.project_id=${w.projectId} AND i.actor_id=${s.userId} AND i.operation=${KIND} AND i.idem_key=${key}`);
 if(old){if(old.request_hash!==hash||old.reservation_id!==id)d2fail(409);const v=book.dispatches.get(d2id(old.id));if(!v||v.hash!==hash||v.key!==key||v.actor!==s.userId)d2fail(503);
 return {r,book,hash,replay:dispatchReceipt(v.id,r.id,v.version,v.qty,v.ms,true)};}
 return {r,book,hash,replay:null};
}
async function plan(tx:Transaction,w:WarehouseScope,sc:Awaited<ReturnType<typeof identify>>,c:ReturnType<typeof command>,now:TrustedD2Moment){
 const {r,book}=sc;if(r.last!=='CONFIRMED'||r.dispatchVersion!==c.version||book.lastEventMs>now.ms||now.ms>=r.expires!)d2fail(409);
 if(c.qty>r.sum-r.dispatched)d2fail(422);
 const picks=dispatchPrefix(r.allocations.map(a=>({position:Number(a.position),layerId:d2id(a.layer_id),lotId:d2id(a.lot_id),reserved:d2n(a,'qty_e3'),dispatched:r.sentByPosition.get(Number(a.position))??0n})),c.qty);
 if(picks.length!==c.picks.length||picks.some((p,i)=>{const x=c.picks[i]!;return p.position!==x.position||p.layerId!==x.layerId||p.lotId!==x.lotId||p.qty!==x.qty;}))d2fail(422);
 const src=(await sources(tx,w,[r.line],now,true))[0]!,p=src.policy.row;
 if(!src.current||!p||p.decision_id!==r.source.policyId||src.policy.version!==r.source.policyVersion)d2fail(422);
 // Use original confirmed IDs only. A later receipt may not replace a held
 // layer, but it must invalidate the first snapshot before the physical post.
 const inv=await tx.query(sql`SELECT COUNT(*) AS layer_count FROM cost_layer WHERE org_id=${w.orgId} AND project_id=${w.projectId} AND warehouse_id=${w.warehouseId} AND sku_id=${r.source.sku}`);
 const st=await inspectStock(tx,w,{kind:'PICKS',id:r.source.sku,requested:null,ids:picks.map(x=>x.layerId)},now,book);
 if(!st.complete)d2fail(503);if(!st.scope.active)d2fail(422);
 const lines:OutLine[]=picks.map((pick,i)=>{const l=st.layers[i]!,x=l.layer,prior=book.out.get(pick.layerId);if(x.id!==pick.layerId||x.lotId!==pick.lotId||x.baseUnitId!==r.source.unit||!l.historyComplete)d2fail(503);
 if(!l.eligible||x.bucket!=='QUALIFIED'||x.expiryExclusive<=src.date||midnightShanghai(x.expiryExclusive)-midnightShanghai(src.date)<d2n(p,'minimum_remaining_days')*86400000n)d2fail(422);
 if(pick.qty>l.onHand||pick.qty>l.reserved)d2fail(503);
 const cost=dispatchLayerCost(x.qty,x.costCents,prior?.qty??0n,pick.qty);
 return {...pick,inMoveId:x.inMoveId,sequence:(prior?.seq??0n)+1n,...cost,proofs:l.proofRefs};});
 if(lines.reduce((n,x)=>n+x.cost,0n)>9223372036854775807n)d2fail(422);
 return {now,lines,date:src.date,files:st.files,fingerprint:hashCommand([now.day,r.id,sc.hash,book.generation,src,inv,stockPlanFingerprint(st),lines])};
}
export class StockDispatches {
 constructor(readonly sessions:AuthSessions,readonly store:EvidenceFixtureStore,readonly clock:()=>number=Date.now){if(!sessions.matchesEvidenceFixture(store))throw Error('Stock dispatch requires bound evidence');}
 async post(a:D2Session,pid:string,wid:string,rid:string,body:unknown,rawKey:unknown,trace:string){
  d2id(pid);d2id(wid);d2id(rid);d2id(trace);const c=command(body),key=d2key(rawKey),scope=(s:AuthenticatedSubject)=>({orgId:s.orgId,projectId:pid,warehouseId:wid});
  const first=await this.sessions.withWriteSession(a.channel,a.token,a.csrfToken,async(tx,s)=>{const w=scope(s),sc=await identify(tx,s,w,rid,c,key);
   return sc.replay?{replay:sc.replay,plan:null}:{replay:null,plan:await plan(tx,w,sc,c,d2moment(this.clock))};});
  if(first.replay)return first.replay;const before=first.plan;if(!before)d2fail(503);
  for(const f of before.files)await this.store.readVerified(f);
  const write=(priorError?:unknown)=>this.sessions.withWriteSession(a.channel,a.token,a.csrfToken,async(tx,s)=>{const w=scope(s),sc=await identify(tx,s,w,rid,c,key);if(sc.replay)return sc.replay;if(priorError)throw priorError;
   const now=d2moment(this.clock);if(now.ms<before.now.ms||now.day!==before.now.day)d2fail(409);
   const end=await plan(tx,w,sc,c,now);if(before.fingerprint!==end.fingerprint)d2fail(409);
   return postDispatch(tx,w,sc.r,s.userId,now,end.date,key,sc.hash,trace,end.lines);});
  try{return await write();}catch(e){if(!isUniqueViolation(e))throw e;return write(e);}
 }
}
