import {fieldBigInt,type Transaction} from '../connection.js';
import {sql,type SqlStatement} from '../sql.js';
type Source=Readonly<{orgId:string;projectId:string;supplierId:string}>;
/** Same active current channel predicates for actual receipt-source manufacturer candidates. */
export async function eligibleReceiptManufacturers(tx:Transaction,src:Source,skuId:string,day:string,limit:number,after:string){
 const base=sql`SELECT mf.id,mf.name FROM supplier_manufacturer ch
   JOIN manufacturer mf ON mf.org_id=ch.org_id AND mf.id=ch.manufacturer_id
   JOIN supplier sp ON sp.org_id=ch.org_id AND sp.id=ch.supplier_id
   JOIN project_supplier ps ON ps.org_id=sp.org_id AND ps.supplier_id=sp.id AND ps.project_id=${src.projectId}
   JOIN project_sku sk ON sk.org_id=ch.org_id AND sk.project_id=${src.projectId} AND sk.sku_id=${skuId}
   JOIN sku k ON k.org_id=sk.org_id AND k.id=sk.sku_id
   JOIN project_profile pr ON pr.org_id=ch.org_id AND pr.project_id=${src.projectId}
   WHERE ch.org_id=${src.orgId} AND ch.supplier_id=${src.supplierId} AND mf.status='ACTIVE' AND sp.status='ACTIVE' AND k.status='ACTIVE'
    AND ch.status='ACTIVE' AND ch.valid_from<=${day} AND (ch.valid_until_exclusive IS NULL OR ch.valid_until_exclusive>${day})
    AND ps.status='ACTIVE' AND ps.valid_from<=${day} AND (ps.valid_until_exclusive IS NULL OR ps.valid_until_exclusive>${day})
    AND sk.status='ACTIVE' AND sk.valid_from<=${day} AND (sk.valid_until_exclusive IS NULL OR sk.valid_until_exclusive>${day})
    AND pr.status='ACTIVE' AND pr.valid_from<=${day} AND (pr.valid_until_exclusive IS NULL OR pr.valid_until_exclusive>${day})`;
 const wrap=(prefix:string,suffix:string,pgSuffix=suffix,values:SqlStatement['values']=[]):SqlStatement=>({
  sqlite:prefix+'('+base.sqlite+') eligible'+suffix,postgres:prefix+'('+base.postgres+') eligible'+pgSuffix,values:[...base.values,...values]});
 const [count]=await tx.query(wrap('SELECT COUNT(*) AS n FROM ',''));
 const countBindings=base.values.length;
 const rows=await tx.query(wrap('SELECT id,name FROM ',' WHERE id>? ORDER BY id LIMIT ?',` WHERE id>$${countBindings+1} ORDER BY id LIMIT $${countBindings+2}`,[after,limit]));
 if(!count)throw new Error('Missing manufacturer count');
 return {items:rows.map(x=>{
  if(typeof x.id!=='string'||typeof x.name!=='string')throw new Error('Invalid manufacturer candidate');
  return {manufacturerId:x.id,manufacturerName:x.name};
 }),total:fieldBigInt(count.n).toString()};
}
