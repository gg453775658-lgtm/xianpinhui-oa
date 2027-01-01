import {fieldBigInt,type Transaction} from '../connection.js';
import {sql} from '../sql.js';
import type {PolicySlot} from './compliance-rule.js';

type Source=Readonly<{orgId:string;projectId:string;supplierId:string}>;
type Batch=Readonly<{batchNo:string;productionDate:string}>;
function text(v:unknown):string{if(typeof v!=='string')throw new Error('Invalid receipt report fact');return v;}
function slotFor(scope:unknown,type:unknown):PolicySlot{
 if(scope==='SUPPLIER_SUBJECT'&&type==='BUSINESS_LICENSE')return 'SUPPLIER_BUSINESS_LICENSE';
 if(scope==='MANUFACTURER_SUBJECT'&&type==='BUSINESS_LICENSE')return 'MANUFACTURER_BUSINESS_LICENSE';
 if(scope==='MANUFACTURER_SUBJECT'&&type==='SC_LICENSE')return 'MANUFACTURER_SC_LICENSE';
 if(scope==='PRODUCTION_BATCH'&&type==='INSPECTION_REPORT')return 'BATCH_INSPECTION_REPORT';
 if(scope==='PRODUCTION_BATCH'&&type==='CONFORMITY_CERTIFICATE')return 'BATCH_CONFORMITY_CERTIFICATE';
 throw new Error('Invalid receipt report slot');
}
/** Only call with a verified receipt source after normal role/scope/current-source checks. */
export async function currentReceiptEvidenceOptions(tx:Transaction,w:Source,skuId:string,manufacturerId:string,batch:Batch,day:string,now:bigint,batchOnly:boolean){
 const rows=await tx.query(sql`SELECT r.id,r.scope_kind,r.type,v.version,v.document_no FROM evidence_record r
   JOIN evidence_version v ON v.org_id=r.org_id AND v.project_id=r.project_id AND v.record_id=r.id
    AND v.version=(SELECT MAX(x.version) FROM evidence_version x WHERE x.org_id=r.org_id AND x.project_id=r.project_id AND x.record_id=r.id)
   JOIN evidence_event e ON e.org_id=v.org_id AND e.project_id=v.project_id AND e.record_id=v.record_id AND e.version=v.version
    AND e.revision=(SELECT MAX(y.revision) FROM evidence_event y WHERE y.org_id=v.org_id AND y.project_id=v.project_id AND y.record_id=v.record_id AND y.version=v.version)
   JOIN attachment a ON a.org_id=v.org_id AND a.project_id=v.project_id AND a.id=v.attachment_id AND a.uploader_id=v.maker_id
   WHERE r.org_id=${w.orgId} AND r.project_id=${w.projectId} AND r.source_supplier_id=${w.supplierId}
    AND ((r.scope_kind='PRODUCTION_BATCH' AND r.manufacturer_id=${manufacturerId} AND r.sku_id=${skuId}
      AND r.batch_no=${batch.batchNo} AND r.production_date=${batch.productionDate} AND r.type IN ('CONFORMITY_CERTIFICATE','INSPECTION_REPORT'))
      OR (${batchOnly?0:1}=1 AND ((r.scope_kind='SUPPLIER_SUBJECT' AND r.manufacturer_id IS NULL AND r.type='BUSINESS_LICENSE')
      OR (r.scope_kind='MANUFACTURER_SUBJECT' AND r.manufacturer_id=${manufacturerId} AND r.type IN ('BUSINESS_LICENSE','SC_LICENSE')))))
    AND e.after_state='APPROVED' AND e.occurred_ms<=${now} AND a.created_ms<=${now}
    AND v.issued_on<=${day} AND v.valid_from<=${day} AND v.end_exclusive>${day}
   ORDER BY r.scope_kind,r.type LIMIT 6`);
 const items=rows.map(r=>({slot:slotFor(r.scope_kind,r.type),recordId:text(r.id),version:fieldBigInt(r.version).toString(),type:text(r.type),documentNo:text(r.document_no),
  reviewState:'APPROVED',dateState:'CURRENT_PERIOD',notFoodSafetyApproval:true,physicalIntegrityNotRechecked:true} as const));
 if(items.length>(batchOnly?2:5)||new Set(items.map(r=>r.slot)).size!==items.length)throw new Error('Invalid current receipt evidence identity');
 return items;
}
export async function currentBatchReportOptions(tx:Transaction,w:Source,skuId:string,manufacturerId:string,batch:Batch,day:string,now:bigint){
 return (await currentReceiptEvidenceOptions(tx,w,skuId,manufacturerId,batch,day,now,true)).map(({slot,...item})=>{void slot;return item;});
}
