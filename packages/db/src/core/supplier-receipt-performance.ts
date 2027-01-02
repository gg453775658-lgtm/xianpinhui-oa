import {authorize,type AuthenticatedSubject} from '../authorization.js';
import type {Transaction} from '../connection.js';
import {sql} from '../sql.js';
import {d2date,d2fail,d2id,d2moment,d2n,d2text,requireD2Schema} from './compliance-rule.js';
const MAX_SPLITS=1000;
const blankCounts=()=>({confirmedArrivalDocumentsN:0,planDateKnownDocumentsN:0,atOrBeforePlanN:0,afterPlanN:0,confirmedSplitN:0,completedDispositionSplitN:0,fullyApprovedQualifiedSplitN:0,withImmediateRejectN:0,withLaterRejectN:0,withApprovedQuarantineN:0,pendingDispositionSplitN:0});
const blankQty=()=>({arrivedBaseQtyE3:0n,immediateRejectedBaseQtyE3:0n,temporaryCustodyBaseQtyE3:0n,approvedQualifiedBaseQtyE3:0n,approvedQuarantineBaseQtyE3:0n,approvedRejectedBaseQtyE3:0n,remainingTemporaryBaseQtyE3:0n});
type Qty=ReturnType<typeof blankQty>;
type Counts=ReturnType<typeof blankCounts>;
type Document={receiptId:string,contentVersion:string,poId:string,approvedPoContentVersion:string,captureDay:string,plannedDay:string|null,frozenName:string,splitN:number};
type Unit={skuId:string,baseUnitId:string,baseUnitVersion:string,qty:Qty};
type Group={supplierId:string,frozenName:string,counts:Counts,documents:Map<string,Document>,units:Map<string,Unit>};
export async function supplierReceiptPerformance(tx:Transaction,s:AuthenticatedSubject,pid:string,wid:string,from:unknown,through:unknown,filter:unknown,clock:()=>number){
 const projectId=d2id(pid),warehouseId=d2id(wid),fromDay=d2date(from),throughDay=d2date(through),supplierId=filter===undefined?null:d2id(filter),now=d2moment(clock);
 if(fromDay>throughDay||throughDay>now.day)d2fail(400);
 await requireD2Schema(tx);
 const base={orgId:s.orgId,projectIds:[projectId]};
 const p=await authorize(tx,s,{...base,action:'purchase.read'});
 const a=await authorize(tx,s,{...base,warehouseIds:[warehouseId],action:'receipt.read'});
 const d=await authorize(tx,s,{...base,warehouseIds:[warehouseId],action:'receipt.disposition.read'});
 if(!p||!a||!d||!p.roles.some(role=>a.roles.includes(role)&&d.roles.includes(role)))d2fail(404);
 if(!(await tx.query(sql`SELECT p.project_id FROM project_profile p JOIN project_warehouse w ON w.org_id=p.org_id AND w.project_id=p.project_id WHERE p.org_id=${s.orgId} AND p.project_id=${projectId} AND w.warehouse_id=${warehouseId} AND p.kind IN ('BUSINESS','COMMON_POOL')`)).length)d2fail(404);
 const meta={scope:{projectId,warehouseId,fromDay,throughDay,supplierId},asOfBusinessDay:now.day,asOfUTC:new Date(Number(now.ms)).toISOString()};
 const incomplete=()=>({...meta,dataComplete:false,reason:'INCOMPLETE',items:[]});
 const rows=await tx.query(sql`SELECT f.header_id,f.content_version,f.line_id,r.line_count,h.po_id,h.po_content_version,h.supplier_id,h.capture_day,
   po.supplier_name,po.planned_delivery_date, l.sku_id,l.base_unit_id,l.base_unit_version,l.arrived_base_qty_e3,l.rejected_base_qty_e3,l.custody_base_qty_e3,
   COALESCE(t.qualified,0) AS qualified,COALESCE(t.quarantine,0) AS quarantine,COALESCE(t.rejected,0) AS later_reject
 FROM receipt_arrival_fact f
 JOIN receipt_arrival h ON h.org_id=f.org_id AND h.project_id=f.project_id AND h.id=f.header_id
 JOIN receipt_arrival_revision r ON r.org_id=f.org_id AND r.project_id=f.project_id AND r.header_id=f.header_id AND r.content_version=f.content_version
 JOIN receipt_arrival_revision_line l ON l.org_id=f.org_id AND l.project_id=f.project_id AND l.header_id=f.header_id AND l.content_version=f.content_version AND l.line_id=f.line_id
 JOIN receipt_arrival_event re ON re.org_id=f.org_id AND re.project_id=f.project_id AND re.header_id=f.header_id AND re.header_version=f.approval_header_version AND re.content_version=f.content_version AND re.operation='APPROVE'
 JOIN purchase_order_revision po ON po.org_id=h.org_id AND po.project_id=h.project_id AND po.header_id=h.po_id AND po.content_version=h.po_content_version AND po.supplier_id=h.supplier_id AND po.warehouse_id=h.warehouse_id
 JOIN purchase_order_event pe ON pe.org_id=h.org_id AND pe.project_id=h.project_id AND pe.header_id=h.po_id AND pe.content_version=h.po_content_version AND pe.header_version=h.po_approval_version AND pe.operation='APPROVE'
 LEFT JOIN (
 SELECT q.org_id,q.project_id,q.receipt_id,q.receipt_content_version,q.split_id,
 SUM(CASE WHEN q.target='READY_OWNED_QUALIFIED' THEN q.qty_e3 ELSE 0 END) AS qualified,
 SUM(CASE WHEN q.target='READY_OWNED_QUARANTINE' THEN q.qty_e3 ELSE 0 END) AS quarantine,
 SUM(CASE WHEN q.target='REJECTED' THEN q.qty_e3 ELSE 0 END) AS rejected
 FROM receipt_disposition q JOIN receipt_disposition_event e ON e.org_id=q.org_id AND e.project_id=q.project_id AND e.disposition_id=q.id AND e.operation='APPROVED'
 WHERE q.org_id=${s.orgId} AND q.project_id=${projectId} AND q.warehouse_id=${warehouseId}
 GROUP BY q.org_id,q.project_id,q.receipt_id,q.receipt_content_version,q.split_id
 ) t ON t.org_id=f.org_id AND t.project_id=f.project_id AND t.receipt_id=f.header_id AND t.receipt_content_version=f.content_version AND t.split_id=f.line_id
 WHERE f.org_id=${s.orgId} AND f.project_id=${projectId} AND h.warehouse_id=${warehouseId}
 AND h.capture_day>=${fromDay} AND h.capture_day<=${throughDay} AND (${supplierId??''}='' OR h.supplier_id=${supplierId??''})
 ORDER BY h.supplier_id,h.capture_day,f.header_id,f.content_version,f.line_id LIMIT ${MAX_SPLITS+1}`);
 if(rows.length>MAX_SPLITS)return incomplete();
 // Source count must match joined evidence, not a truncated or dropped inner join.
 const [expected]=await tx.query(sql`SELECT COUNT(*) AS n FROM receipt_arrival_fact f JOIN receipt_arrival h ON h.org_id=f.org_id AND h.project_id=f.project_id AND h.id=f.header_id
 WHERE f.org_id=${s.orgId} AND f.project_id=${projectId} AND h.warehouse_id=${warehouseId} AND h.capture_day>=${fromDay} AND h.capture_day<=${throughDay} AND (${supplierId??''}='' OR h.supplier_id=${supplierId??''})`);
 if(!expected||d2n(expected,'n')!==BigInt(rows.length))return incomplete();
 const groups=new Map<string,Group>(),seen=new Set<string>(),size=new Map<string,{actual:number,expected:bigint}>();
 for(const r of rows){
  const supplier=d2id(r.supplier_id),receipt=d2id(r.header_id),line=d2id(r.line_id),version=d2n(r,'content_version').toString(),docKey=receipt+':'+version,factKey=docKey+':'+line;
  if(seen.has(factKey))return incomplete();seen.add(factKey);
  const lineCount=d2n(r,'line_count'),count=size.get(docKey)??{actual:0,expected:lineCount};if(count.expected!==lineCount)return incomplete();count.actual++;size.set(docKey,count);
  const name=d2text(r.supplier_name),capture=d2date(r.capture_day),plan=r.planned_delivery_date===null?null:d2date(r.planned_delivery_date);
  let g=groups.get(supplier);if(!g){g={supplierId:supplier,frozenName:name,counts:blankCounts(),documents:new Map(),units:new Map()};groups.set(supplier,g);}
  // Most recent sampled approved PO label is displayed; individual source labels remain in document list.
  g.frozenName=name;
  const c=g.counts;
  let doc=g.documents.get(docKey);
  if(!doc){doc={receiptId:receipt,contentVersion:version,poId:d2id(r.po_id),approvedPoContentVersion:d2n(r,'po_content_version').toString(),captureDay:capture,plannedDay:plan,frozenName:name,splitN:0};
   g.documents.set(docKey,doc);c.confirmedArrivalDocumentsN++;if(plan!==null){c.planDateKnownDocumentsN++;if(capture<=plan)c.atOrBeforePlanN++;else c.afterPlanN++;}
  }
  doc.splitN++;
  const arrived=d2n(r,'arrived_base_qty_e3'),immediate=d2n(r,'rejected_base_qty_e3'),custody=d2n(r,'custody_base_qty_e3'),qualified=d2n(r,'qualified'),quarantine=d2n(r,'quarantine'),rejected=d2n(r,'later_reject'),remaining=custody-qualified-quarantine-rejected;
  if(arrived<=0n||immediate<0n||custody<0n||immediate+custody!==arrived||qualified<0n||quarantine<0n||rejected<0n||remaining<0n)return incomplete();
  c.confirmedSplitN++;if(remaining===0n)c.completedDispositionSplitN++;else c.pendingDispositionSplitN++;
  if(qualified===arrived)c.fullyApprovedQualifiedSplitN++;
  if(immediate>0n)c.withImmediateRejectN++;if(rejected>0n)c.withLaterRejectN++;if(quarantine>0n)c.withApprovedQuarantineN++;
  const skuId=d2id(r.sku_id),baseUnitId=d2id(r.base_unit_id),baseUnitVersion=d2n(r,'base_unit_version').toString(),key=skuId+':'+baseUnitId+':'+baseUnitVersion;
  const unit=g.units.get(key)??{skuId,baseUnitId,baseUnitVersion,qty:blankQty()};
  const q=unit.qty;q.arrivedBaseQtyE3+=arrived;q.immediateRejectedBaseQtyE3+=immediate;q.temporaryCustodyBaseQtyE3+=custody;q.approvedQualifiedBaseQtyE3+=qualified;q.approvedQuarantineBaseQtyE3+=quarantine;q.approvedRejectedBaseQtyE3+=rejected;q.remainingTemporaryBaseQtyE3+=remaining;
  g.units.set(key,unit);
 }
 if([...size.values()].some(x=>BigInt(x.actual)!==x.expected))return incomplete();
 return {...meta,dataComplete:true,items:[...groups.values()].map(g=>({supplierId:g.supplierId,frozenName:g.frozenName,...g.counts,documents:[...g.documents.values()],units:[...g.units.values()].map(({qty,...unit})=>({...unit,...Object.fromEntries(Object.entries(qty).map(([k,v])=>[k,v.toString()]))}))}))};
}
