// [示例] Generated internal test identifiers and prices. Never seed production.
export const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
export const scope={orgId:id(1),projectId:id(2),customerId:id(3),warehouseId:id(4),projectVersion:'1',customerVersion:'1',warehouseVersion:'1',linkVersion:'1',warehouseLinkVersion:'1',businessDate:'2027-01-01',deliveryDate:'2027-01-02',gradeId:id(5),gradeVersion:'1'};
export const rule={orgId:id(1),projectId:id(2),skuId:id(6),id:id(8),version:'1',source:'[示例]',tier:'PROJECT_BASE',customerId:null,gradeId:null,baseUnitId:id(7),baseUnitVersion:'1',status:'APPROVED',makerId:id(9),approverId:id(10),validFrom:'2026-12-01',validUntilExclusive:null,taxBasis:'INCLUDED',taxRateBps:'1300',basis:{kind:'FIXED',priceE4:'40000'}};
export const line={input:{lineRef:id(12),skuId:id(6),skuVersion:'1',unitId:id(7),unitVersion:'1',qtyE3:'2500'},context:{orgId:id(1),projectId:id(2),customerId:id(3),skuId:id(6),gradeId:id(5),businessDate:'2027-01-01',qtyE3:'2500',unit:{orgId:id(1),skuId:id(6),unitId:id(7),version:'1',baseUnitId:id(7),baseUnitVersion:'1',numerator:'1',denominator:'1'}},rules:[rule]};
export const fails=reason=>err=>err.reason===reason;
