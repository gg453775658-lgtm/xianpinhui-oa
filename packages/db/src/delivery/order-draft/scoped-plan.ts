import {planOrdinaryDraft,isDraftId,isVersion,type CurrentLine,type DraftScope} from '@xph/domain';
import {fieldBigInt,type Transaction} from '../../connection.js';
import {type AuthenticatedSubject} from '../../authorization.js';
import {d2moment} from '../../core/compliance-rule.js';
import {makerWarehouse,resolveHeader,pricedUnitRow} from '../../core/sales-order.js';
import {gradeForDraft} from '../../core/customer-grade.js';
import {requireDraftCapability,DraftAccessError} from './capability.js';
import {loadScopedTerms} from './price-store.js';

export interface Selection{readonly lineRef:string;readonly skuId:string;readonly unitId:string;readonly qtyE3:string}
export interface Target{readonly projectId:string;readonly warehouseId:string;readonly customerId:string;readonly deliveryDate:string}
export async function scopeDraft(tx:Transaction,s:AuthenticatedSubject,origin:'SMART_TEXT'|'INTERNAL_PROXY'|'DELIVERY_FILE'|'SMART_IMAGE',objectId:string,version:string,target:Target,picks:readonly Selection[],at:ReturnType<typeof d2moment>){
 const {projectId,customerId,warehouseId,deliveryDate}=target;
 if(![projectId,customerId,warehouseId,objectId].every(isDraftId)||!isVersion(version)||picks.length===0||picks.length>200)throw new DraftAccessError(422);
 await requireDraftCapability(tx,s,origin==='DELIVERY_FILE'?'delivery.fileImport':origin==='SMART_IMAGE'?'smart.imageIntake':origin==='SMART_TEXT'?'smart.aiIntake':'delivery.orders','SALESPERSON',projectId,warehouseId);
 await makerWarehouse(tx,s,projectId,[warehouseId]);const entity={orgId:s.orgId,projectId};
 const h=await resolveHeader(tx,entity,{basisReference:'SO-SRC-'+objectId,customerId,plannedWarehouseId:warehouseId,plannedDeliveryDate:deliveryDate},at.day);
 const grade=await gradeForDraft(tx,s,projectId,customerId,at);
 const scope:DraftScope={orgId:s.orgId,projectId,customerId,warehouseId,businessDate:at.day,deliveryDate,
  projectVersion:h.projectVersion.toString(),customerVersion:h.customerVersion.toString(),linkVersion:h.customerLinkVersion.toString(),
  warehouseVersion:h.warehouseVersion.toString(),warehouseLinkVersion:h.warehouseLinkVersion.toString(),...grade};
 const currentLines:CurrentLine[]=[],rulesBySku=new Map<string,Awaited<ReturnType<typeof loadScopedTerms>>>();
 for(const pick of picks){
  if(![pick.lineRef,pick.skuId,pick.unitId].every(isDraftId)||!isVersion(pick.qtyE3))throw new DraftAccessError(422);
  const u=await pricedUnitRow(tx,entity,pick,at.day),n=(k:string)=>fieldBigInt(u[k]).toString();
  const baseUnitId=u.base_unit_id;if(!isDraftId(baseUnitId))throw new DraftAccessError(503);
  let rules=rulesBySku.get(pick.skuId);if(!rules){rules=await loadScopedTerms(tx,s.orgId,projectId,pick.skuId);rulesBySku.set(pick.skuId,rules);}
  currentLines.push({input:{...pick,skuVersion:n('sku_version'),unitVersion:n('unit_version')},rules,context:{orgId:s.orgId,projectId,customerId,
   gradeId:scope.gradeId,businessDate:at.day,skuId:pick.skuId,qtyE3:pick.qtyE3,
   unit:{orgId:s.orgId,skuId:pick.skuId,unitId:pick.unitId,version:n('unit_version'),baseUnitId,baseUnitVersion:n('base_unit_version'),numerator:n('numerator'),denominator:n('denominator')}}});
 }
 return {scope,currentLines,plan:planOrdinaryDraft(scope,origin,objectId,version,currentLines)};
}
