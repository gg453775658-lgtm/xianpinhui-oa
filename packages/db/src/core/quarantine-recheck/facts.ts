import type {Transaction} from '../../connection.js';
import {sql} from '../../sql.js';
import {d2fail,d2id,d2n,d2date,policyCurrent,readCurrentPolicy,requiredSlots,type PolicySlot,type TrustedD2Moment} from '../compliance-rule.js';
import {inspectStock} from '../fefo-candidate.js';
import {checkOutcomeTime} from '../outcome-facts.js';
import {signatureHistory} from '../signature-history.js';
import {signedLayers} from '../signed-returns/projections.js';
import {recheckSupplyChannel} from '../receipt-disposition.js';
import {currentReceiptEvidenceOptions} from '../receipt-report-options.js';
import {fromRow,type Attachment} from '../evidence-attachment.js';
import type {WarehouseScope} from '../reservation-ledger.js';

export const kinds=['PROCUREMENT','REFUSED_RETURN','SIGNED_RETURN'] as const;
export type Kind=typeof kinds[number];
export type Ref={slot:PolicySlot;recordId:string;version:string};
export type Check={slot:PolicySlot;recordId:string|null;version:string|null;revision:string|null;attachment:Attachment|null};
export async function physicalLayer(tx:Transaction,w:WarehouseScope,kind:Kind,id:string,now:TrustedD2Moment){
 let original=id,quantity:bigint|null=null,lot:string|null=null,received:string|null=null;
 if(kind==='SIGNED_RETURN'){
   const [item]=await signedLayers(tx,w,[id],false,now.ms);if(!item)d2fail(404);
   original=item.originalLayerId;quantity=item.onHandBaseQtyE3;lot=item.lotId;received=d2date(item.actualReturnDate);
 }else if(kind==='REFUSED_RETURN'){
   const [row]=await tx.query(sql`SELECT r.sku_id FROM rejected_return_post_line l JOIN rejected_return_request r ON r.id=l.request_id WHERE r.org_id=${w.orgId} AND r.project_id=${w.projectId} AND r.warehouse_id=${w.warehouseId} AND l.returned_layer_id=${id}`);
   if(!row)d2fail(404);const hist=await signatureHistory(tx,w,[d2id(row.sku_id)]),actual=hist.outcomes?.layers.get(id);
   if(!actual)d2fail(503);checkOutcomeTime(actual.request.source,now,actual.event);
   original=actual.transit.layer;quantity=actual.line.qty;lot=actual.transit.lot;received=actual.request.date;
 }
 const plan=await inspectStock(tx,w,{kind:'DETAIL',id:original,requested:null},now),entry=plan.layers[0];
 if(!entry||!plan.complete)d2fail(503);const l=entry.layer;
 if(kind==='PROCUREMENT'&&(l.bucket!=='QUARANTINE'||entry.reserved!==0n))d2fail(404);
 if(lot!==null&&lot!==l.lotId)d2fail(503);quantity??=entry.onHand;if(quantity<=0n)d2fail(409);
 return {id,kind,original,quantity,received:received??l.posted.day,l,currentScope:plan.scope.active&&entry.historyComplete};
}
export async function assess(tx:Transaction,w:WarehouseScope,p:Awaited<ReturnType<typeof physicalLayer>>,now:TrustedD2Moment,selected:readonly Ref[]|null){
 const l=p.l,policy=await readCurrentPolicy(tx,{...w,skuId:l.skuId});
 const current=policyCurrent(policy,now),slots=current?requiredSlots(policy):[],checks:Check[]=[];
 const options=current?await currentReceiptEvidenceOptions(tx,{...w,supplierId:l.supplierId},l.skuId,l.manufacturerId,{batchNo:l.batchNo,productionDate:l.productionDate},now.day,now.ms,false):[];
 if(selected?.some(r=>!slots.includes(r.slot)))d2fail(422);
 for(const slot of slots){
   const opt=options.find(v=>v.slot===slot),r=selected===null?opt:selected.find(v=>v.slot===slot);
   if(r&&(!opt||r.recordId!==opt.recordId||r.version!==opt.version))d2fail(409);
   if(!r){checks.push({slot,recordId:null,version:null,revision:null,attachment:null});continue;}
   const [row]=await tx.query(sql`SELECT a.*,e.revision AS evidence_revision FROM evidence_version v JOIN evidence_event e ON e.record_id=v.record_id AND e.version=v.version AND e.org_id=v.org_id AND e.project_id=v.project_id JOIN attachment a ON a.id=v.attachment_id AND a.org_id=v.org_id AND a.project_id=v.project_id AND a.uploader_id=v.maker_id WHERE v.org_id=${w.orgId} AND v.project_id=${w.projectId} AND v.record_id=${r.recordId} AND v.version=${BigInt(r.version)} ORDER BY e.revision DESC LIMIT 1`);
   if(!row)d2fail(503);checks.push({slot,recordId:r.recordId,version:r.version,revision:String(d2n(row,'evidence_revision')),attachment:fromRow(row)});
 }
 const remaining=(Date.parse(l.expiryExclusive+'T00:00:00Z')-Date.parse(now.day+'T00:00:00Z'))/86400000;
 const qualified=p.currentScope&&current&&slots.length>=3&&checks.every(v=>v.attachment!==null)&&remaining>0&&remaining>=policy.minimumRemainingDays!&&await recheckSupplyChannel(tx,w,l,now);
 return {qualified,checks,ruleVersion:current?String(policy.version):null,expiryExclusive:l.expiryExclusive,day:now.day};
}
export const states=['SUBMITTED','CANCELLED','REVIEWED_CONTINUE_QUARANTINE','REVIEWED_RELEASE_PENDING'] as const;
export const physicalResults=['CHECKED_NO_VISIBLE_ABNORMALITY','ABNORMAL','NOT_CONFIRMED'] as const;
export const reasons=['ROUTINE_RECHECK','QUANTITY_DIFFERENCE','EVIDENCE_INCOMPLETE','PRODUCT_CONDITION','SHELF_LIFE','OTHER_HOLD','CHECKS_CONFIRMED','ENTRY_WITHDRAWN'] as const;
