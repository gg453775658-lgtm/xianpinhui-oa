import { fieldBigInt, type Transaction } from './connection.js';
import { sql } from './sql.js';
import { authorize, requireAccess, projectAuthorizedRecord, type AuthenticatedSubject } from './authorization.js';
import type { ActionCode } from './role-catalog.js';

export type DocumentKind='PURCHASE_ORDER'|'SALES_ORDER';
function kindAction(kind:unknown):ActionCode|null {
  if(kind==='PURCHASE_ORDER') return 'purchase.read';
  if(kind==='SALES_ORDER') return 'sales.read';
  return null;
}
function headerRow(row:Readonly<Record<string,unknown>>,kind:DocumentKind) {
  return {profile:kind==='PURCHASE_ORDER'?'PURCHASE':'SALES',id:row.id,orgId:row.org_id,projectId:row.project_id,docNo:row.doc_no,status:row.status,version:fieldBigInt(row.version)};
}
/** Private object reads resolve the actual row scope; not a public route or a business service. */
export async function readAuthorizedHeader(tx:Transaction,subject:AuthenticatedSubject,documentId:string) {
  if(typeof documentId!=='string'||documentId.length!==36) return null;
  const row=(await tx.query(sql`SELECT id,org_id,project_id,doc_type,doc_no,status,version FROM doc_header
    WHERE org_id=${subject.orgId} AND id=${documentId}`))[0];
  if(!row||typeof row.project_id!=='string') return null;
  const action=kindAction(row.doc_type);
  if(!action) return null;
  const grant=await authorize(tx,subject,{action,orgId:subject.orgId,projectIds:[row.project_id]});
  // Callers should return a uniform 404 for missing, foreign, and inaccessible private objects.
  return grant?projectAuthorizedRecord(tx,grant,headerRow(row,row.doc_type as DocumentKind)):null;
}
/** Scope restrictions are applied before selecting rows AND counting, not after pagination.
 * Kept internal as a concrete adapter example; no actual sales/purchase workflow in OA-011A.
 */
export async function listAuthorizedHeaders(tx:Transaction,subject:AuthenticatedSubject,kind:DocumentKind,projectId:string,limit=20,after='') {
  const action=kindAction(kind);
  if(!action||!Number.isInteger(limit)||limit<1||limit>200||typeof after!=='string'||(after!==''&&!/^[0-9a-f-]{36}$/.test(after))) {
    throw new TypeError('Invalid header query');
  }
  const grant=await requireAccess(tx,subject,{action,orgId:subject.orgId,projectIds:[projectId]});
  const rows=await tx.query(sql`SELECT id,org_id,project_id,doc_no,status,version FROM doc_header
    WHERE org_id=${subject.orgId} AND project_id=${projectId} AND doc_type=${kind} AND id>${after}
    ORDER BY id LIMIT ${limit}`);
  const count=(await tx.query(sql`SELECT COUNT(*) AS total FROM doc_header
    WHERE org_id=${subject.orgId} AND project_id=${projectId} AND doc_type=${kind}`))[0];
  return Object.freeze({items:Object.freeze(rows.map(row=>projectAuthorizedRecord(tx,grant,headerRow(row,kind)))),
    total:fieldBigInt(count?.total).toString()});
}
