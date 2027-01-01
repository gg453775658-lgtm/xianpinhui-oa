import type {Transaction} from '../connection.js';
import {sql} from '../sql.js';
import {d2fail,d2id,d2text} from './compliance-rule.js';
import {boundIds,type WarehouseScope,type VerifiedReservation} from './reservation-ledger.js';
import type {VerifiedDispatch} from './dispatch-history.js';
import type {SignatureSource} from './signature-facts.js';
import {sourceQuantities} from './outcome-facts.js';
import {stamp} from './reservation-policy.js';

/** Only an already-authorized and independently verified actual dispatch may reach this projection. */
export async function deliveryPrintPreview(tx:Transaction,w:WarehouseScope,r:VerifiedReservation,v:VerifiedDispatch,signature?:SignatureSource){
 const source=r.source;
 const [line,...extra]=await tx.query(sql`SELECT h.project_name,h.customer_name,h.warehouse_name,h.planned_delivery_date,l.sku_name,l.base_unit_name
  FROM sales_order_revision h JOIN sales_order_revision_line l ON l.org_id=h.org_id AND l.project_id=h.project_id
   AND l.header_id=h.header_id AND l.content_version=h.content_version
  WHERE h.org_id=${w.orgId} AND h.project_id=${w.projectId} AND h.header_id=${source.sale}
   AND h.content_version=${source.content} AND h.customer_id=${source.customer} AND h.warehouse_id=${w.warehouseId}
   AND l.line_id=${r.line} AND l.sku_id=${source.sku} AND l.base_unit_id=${source.unit}`);
 if(!line||extra.length)d2fail(503);
 const ids=[...new Set(v.moves.map(m=>m.layer))];
 if(!ids.length||ids.length>200)d2fail(503);
 // Actual verified cost-layer provenance only: never select money, supplier, or other project details.
 const facts=await tx.query(boundIds(sql`SELECT c.id AS layer_id,lt.id AS lot_id,lt.batch_no,lt.production_date,lt.expiry_exclusive,lt.manufacturer_id,
    mf.name AS actual_manufacturer_name,p.expected_manufacturer_id,p.expected_manufacturer_name
   FROM cost_layer c JOIN production_lot lt ON lt.org_id=c.org_id AND lt.id=c.lot_id AND lt.sku_id=c.sku_id
   JOIN manufacturer mf ON mf.org_id=lt.org_id AND mf.id=lt.manufacturer_id
   JOIN purchase_order_revision_line p ON p.org_id=c.org_id AND p.project_id=c.project_id AND p.header_id=c.po_id
    AND p.content_version=c.po_content_version AND p.line_id=c.po_line_id AND p.sku_id=c.sku_id
   WHERE c.org_id=${w.orgId} AND c.warehouse_id=${w.warehouseId} AND c.sku_id=${source.sku} AND c.id IN (/*BOUND_IDS*/)`,ids));
 const byLayer=new Map(facts.map(x=>[d2id(x.layer_id),x]));
 if(byLayer.size!==ids.length||facts.length!==ids.length)d2fail(503);
 const sku=d2text(line.sku_name),unit=d2text(line.base_unit_name);
 const rows=v.moves.map(m=>{
  const x=byLayer.get(m.layer);if(!x||x.lot_id!==m.lot)d2fail(503);
  const same=x.expected_manufacturer_id===x.manufacturer_id&&x.expected_manufacturer_name!==null;
  return {position:m.pos,skuName:sku,baseUnitName:unit,manufacturerName:d2text(same?x.expected_manufacturer_name:x.actual_manufacturer_name),
   manufacturerNameBasis:same?'FROZEN_EXPECTED_MATCH':'CURRENT_MASTER_NOT_SNAPSHOT',
   batchNo:d2text(x.batch_no),productionDate:d2text(x.production_date),expiryExclusive:d2text(x.expiry_exclusive),baseQtyE3:m.qty.toString()} as const;
 }).sort((a,b)=>a.position-b.position);
 if(rows.reduce((sum,x)=>sum+BigInt(x.baseQtyE3),0n)!==v.qty)d2fail(503);
 const signed=signature?.signed??0n,status=signed===0n?'IN_TRANSIT':signed===v.qty?'FULLY_SIGNED':'PARTIALLY_SIGNED';
 const outcome=signature?.outcome?sourceQuantities(signature):null;
 return {previewKind:'INTERNAL_SOFTWARE_PREVIEW',notFormalDeliveryDocument:true,formalNumberIssued:false,printerReceiptAvailable:false,
  header:{projectName:d2text(line.project_name),customerName:d2text(line.customer_name),warehouseName:d2text(line.warehouse_name),
   plannedDeliveryDate:d2text(line.planned_delivery_date),businessDate:v.day,postedAt:stamp(v.ms),dispatchStatus:status,
   ...(outcome?{deliveryOutcomeStatus:outcome.deliveryOutcomeStatus,returnStatus:outcome.returnStatus}:{}),dispatchedBaseQtyE3:v.qty.toString()},rows} as const;
}
