// D-B3a: fixture-only two checked snapshots, with real original verification between reads.
import {authorize,narrowAccess,type AuthenticatedSubject} from '../../authorization.js';
import type {Transaction} from '../../connection.js';
import type {AuthSessions} from '../../session.js';
import {d2date,d2fail,d2id,d2json,d2moment,d2n,type D2Session} from '../../core/compliance-rule.js';
import {EvidenceError,type EvidenceFixtureStore} from '../../core/evidence-storage.js';
import {currentLines,page,sources} from '../../core/stock-reservation.js';
import {heldLedger,type WarehouseScope} from '../../core/reservation-ledger.js';
import {hasHoldSchema} from '../../core/reservation-policy.js';
import {inspectStock,stockPlanFingerprint} from '../../core/fefo-candidate.js';
import {signatureHistory} from '../../core/signature-history.js';
import {checkOutcomeTime} from '../../core/outcome-facts.js';
import {hasSignedReturns} from '../../core/signed-returns/schema.js';
import {signedLayers} from '../../core/signed-returns/projections.js';
import {candidateCoverage,type DemandRow} from './coverage.js';

const MAX_LINES=200;
async function readGrants(tx:Transaction,s:AuthenticatedSubject,w:WarehouseScope){
 const target={orgId:s.orgId,projectIds:[w.projectId],warehouseIds:[w.warehouseId]};
 const reservation=await authorize(tx,s,{...target,action:'stock.reservation.read'}),inventory=await authorize(tx,s,{...target,action:'inventory.read'});
 if(!reservation||!inventory)d2fail(404);
 const same=reservation.roles.filter(r=>inventory.roles.includes(r)&&(r==='OWNER'||r==='WAREHOUSE'||r==='FINANCE'));
 if(!same.length)d2fail(404);
 // Both opaque grants must be genuinely issued for this tx. Reuse existing roles; no feature keys are enabled.
 narrowAccess(tx,reservation,same);narrowAccess(tx,inventory,same);
 if(!await hasHoldSchema(tx)||!await hasSignedReturns(tx))d2fail(404);
}
const incompleteSummary={approvedBaseQtyE3:null,heldBaseQtyE3:null,dispatchedBaseQtyE3:null,remainingBaseQtyE3:null,
 knownDemandUnheldBaseQtyE3:null,reviewRequiredUnheldBaseQtyE3:null,verifiedCandidateCoverageBaseQtyE3:null,knownDemandUncoveredBaseQtyE3:null,
 quarantineBaseQtyE3:null,stockReviewRequiredBaseQtyE3:null,confirmedInboundBaseQtyE3:null,netPurchaseGapBaseQtyE3:null} as const;
async function snapshot(tx:Transaction,s:AuthenticatedSubject,pid:string,wid:string,skuId:string,throughDay:string,clock:()=>number){
 const now=d2moment(clock),w={orgId:s.orgId,projectId:pid,warehouseId:wid};
 await readGrants(tx,s,w);if(throughDay<now.day)d2fail(422);
 const book=await heldLedger(tx,{...w,skuId});
 if(!book.dispatchSchema)d2fail(404);
 const stock=await inspectStock(tx,w,{kind:'FEFO',id:skuId,requested:1n},now,book);
 if(stock.scope.projectKind!=='BUSINESS')d2fail(404);
 const common={scope:{projectId:pid,warehouseId:wid,skuId,baseUnitId:stock.scope.baseUnitId,throughDay},
  asOfBusinessDay:now.day,checkedAtUTC:new Date(Number(now.ms)).toISOString(),supplyState:'UNCONFIRMED' as const,
  snapshotOnly:true,notReservation:true,notPurchaseTask:true,notDispatch:true,notPosted:true,notFutureAvailabilityGuarantee:true};
 const incomplete=()=>({response:{...common,calculationState:'INCOMPLETE' as const,summary:incompleteSummary,rows:[]},files:[],fingerprint:'INCOMPLETE',moment:now.ms});
 if(!stock.complete||!stock.scope.active||book.lastEventMs>now.ms||[...book.out.keys(),...book.layers.keys()].some(id=>!stock.sampledIds.includes(id)))return incomplete();
 const frontier=await page(tx,currentLines(w,{skuId,throughDay}),'',MAX_LINES);
 if(BigInt(frontier.total)>BigInt(MAX_LINES)||BigInt(frontier.rows.length)!==BigInt(frontier.total))return incomplete();
 const raw=await sources(tx,w,frontier.rows.map(x=>d2id(x.id)),now),lines:DemandRow[]=raw.map(z=>{
  const r=z.r,line=d2id(r.line_id);
  if(z.skuId!==skuId||r.base_unit_id!==stock.scope.baseUnitId||z.date>throughDay)d2fail(503);
  return {saleId:d2id(r.sale_id),saleLineId:line,skuId,baseUnitId:stock.scope.baseUnitId,plannedDeliveryDate:z.date,
   approved:d2n(r,'base_qty_e3'),held:book.lines.get(line)??0n,sent:book.sentLines.get(line)??0n,
   policyState:z.policy.row?(z.current?'VALID':'REVIEW_REQUIRED'):'UNCONFIGURED',minimumDays:z.current?Number(z.policy.row?.minimum_remaining_days):null};
 });
 // Original quarantined physical quantity plus actual returned quarantine, with
 // the same verification ancestry used by ReturnInventoryReads. Neither is candidate stock.
 const states=await signatureHistory(tx,w,[skuId],new Map([[skuId,book]]));
 if(!states.outcomes)d2fail(503);
 const returned:{id:string;qty:bigint;origin:string}[]=[];
 for(const l of states.outcomes.layers.values()){
  if(l.request.source.sale.sku!==skuId||l.request.source.sale.unit!==stock.scope.baseUnitId||!stock.sampledIds.includes(l.transit.layer))d2fail(503);
  checkOutcomeTime(l.request.source,now,l.event);returned.push({id:l.id,qty:l.line.qty,origin:l.transit.layer});
 }
 for(const l of await signedLayers(tx,w,[skuId],true,now.ms)){
  if(l.skuId!==skuId||l.baseUnitId!==stock.scope.baseUnitId||!stock.sampledIds.includes(l.originalLayerId))d2fail(503);
  returned.push({id:l.id,qty:l.quantityE3,origin:l.originalLayerId});
 }
 if(new Set(returned.map(x=>x.id)).size!==returned.length||returned.some(x=>x.qty<=0n))d2fail(503);
 returned.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 const quarantine=stock.layers.reduce((n,z)=>n+(z.layer.bucket==='QUARANTINE'?z.onHand:0n),0n)+returned.reduce((n,z)=>n+z.qty,0n);
 const layers=stock.layers.map(z=>({id:z.layer.id,captureDay:z.layer.captureDay,expiryExclusive:z.layer.expiryExclusive,eligible:z.eligible&&z.layer.bucket==='QUALIFIED',available:z.available}));
 const result=candidateCoverage(lines,layers,quarantine);
 const stockReview=stock.layers.reduce((n,z)=>n+(z.reason==='REVIEW_REQUIRED'&&z.layer.bucket==='QUALIFIED'?z.available:0n),0n);
 if(stockReview<0n||stockReview>9223372036854775807n)d2fail(503);
 const calculationState=stockReview>0n?'REVIEW_REQUIRED' as const:result.calculationState;
 return {response:{...common,...result,calculationState,summary:{...result.summary,stockReviewRequiredBaseQtyE3:String(stockReview)}},files:stock.files,fingerprint:d2json([stockPlanFingerprint(stock),raw,lines,returned]),moment:now.ms};
}
export class DemandBoardCandidate {
 constructor(readonly sessions:AuthSessions,readonly store:EvidenceFixtureStore,readonly clock:()=>number=Date.now){
  if(!sessions.matchesEvidenceFixture(store))throw Error('Demand board requires an isolated evidence-bound fixture');
 }
 async read(a:D2Session,pid:string,wid:string,sku:string,day:string){
  d2id(pid);d2id(wid);d2id(sku);d2date(day);
  const take=()=>this.sessions.withReadSession(a.channel,a.token,(tx,s)=>snapshot(tx,s,pid,wid,sku,day,this.clock));
  const first=await take();
  if(first.response.calculationState==='INCOMPLETE')return first.response;
  let verified=true;
  for(const file of first.files){try{await this.store.readVerified(file);}catch(e){if(!(e instanceof EvidenceError))throw e;verified=false;break;}}
  const final=await take();
  if(final.moment<first.moment||final.fingerprint!==first.fingerprint)d2fail(409);
  if(!verified)return {...final.response,calculationState:'INCOMPLETE' as const,summary:incompleteSummary,rows:[]};
  return final.response;
 }
}
